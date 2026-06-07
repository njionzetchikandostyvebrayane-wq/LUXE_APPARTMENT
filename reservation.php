<?php
/* ================================================================
   LUXE APARTMENT — By Résidence Meli
   Fichier PHP Principal — reservation.php
   Description : Traitement des réservations côté serveur
   
   STRUCTURE DES FICHIERS PHP :
   ├── reservation.php      ← Ce fichier (traitement réservations)
   ├── admin_api.php        ← API pour le panneau admin
   ├── config.php           ← Configuration base de données
   └── send_whatsapp.php    ← Notification WhatsApp (optionnel)
   
   PRÉREQUIS SERVEUR :
   - PHP 7.4 ou supérieur
   - Extension PDO + PDO_MySQL
   - Extension mbstring
   - Accès en écriture sur le dossier /uploads/
================================================================ */


/* ================================================================
   1. CONFIGURATION — Base de données et paramètres
================================================================ */

/* --- Paramètres de connexion à la base de données --- */
/* ⚠️  Modifiez ces valeurs avec vos vrais identifiants d'hébergement */
define('DB_HOST',     'localhost');          // Hôte MySQL
define('DB_NAME',     'luxe_apartment');     // Nom de la base de données
define('DB_USER',     'root');              // Utilisateur MySQL
define('DB_PASS',     '');                  // Mot de passe MySQL
define('DB_CHARSET',  'utf8mb4');           // Encodage UTF-8 complet

/* --- Numéro WhatsApp de l'établissement --- */
/* ⚠️  Remplacez par votre vrai numéro (format international sans +) */
define('WHATSAPP_NUMBER', '237XXXXXXXXX');

/* --- Email de notification (optionnel) --- */
define('ADMIN_EMAIL', 'contact@luxeapartment.cm');

/* --- Dossier d'upload des photos --- */
define('UPLOAD_DIR',  __DIR__ . '/uploads/');
define('UPLOAD_URL',  '/uploads/');

/* --- Taille maximale des photos (10 Mo) --- */
define('MAX_FILE_SIZE', 10 * 1024 * 1024);

/* --- Types de fichiers autorisés pour les photos --- */
define('ALLOWED_TYPES', ['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

/* --- Fuseau horaire : Cameroun (WAT = UTC+1) --- */
date_default_timezone_set('Africa/Douala');

/* --- Mode debug (mettre à false en production) --- */
define('DEBUG_MODE', false);

/* ================================================================
   2. HEADERS — CORS, JSON, Sécurité
================================================================ */

/* Autoriser les requêtes depuis votre domaine */
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Requested-With');
header('Content-Type: application/json; charset=utf-8');

/* Sécurité : masquer la version PHP */
header_remove('X-Powered-By');

/* Gérer les requêtes OPTIONS (pré-vol CORS) */
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

/* ================================================================
   3. CONNEXION BASE DE DONNÉES — PDO
================================================================ */

/**
 * Créer et retourner une connexion PDO à la base de données.
 * Utilise le pattern Singleton pour éviter les connexions multiples.
 * 
 * @return PDO
 * @throws RuntimeException si la connexion échoue
 */
function getDB(): PDO {
    static $pdo = null;  // Instance unique (Singleton)

    if ($pdo === null) {
        $dsn = sprintf(
            'mysql:host=%s;dbname=%s;charset=%s',
            DB_HOST, DB_NAME, DB_CHARSET
        );

        $options = [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,  // Lancer des exceptions
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,         // Fetch en tableau associatif
            PDO::ATTR_EMULATE_PREPARES   => false,                    // Requêtes préparées natives
            PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES utf8mb4"       // Encodage UTF-8
        ];

        try {
            $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
        } catch (PDOException $e) {
            /* Ne jamais exposer les détails de connexion en production */
            if (DEBUG_MODE) {
                throw new RuntimeException('Erreur DB: ' . $e->getMessage());
            } else {
                throw new RuntimeException('Erreur de connexion à la base de données.');
            }
        }
    }

    return $pdo;
}

/* ================================================================
   4. INITIALISATION — Créer les tables si elles n'existent pas
================================================================ */

/**
 * Crée toutes les tables nécessaires à l'application.
 * Appelée automatiquement au premier lancement.
 */
function initDatabase(): void {
    $pdo = getDB();

    /* --- Table des réservations --- */
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS reservations (
            id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            nom          VARCHAR(120)  NOT NULL COMMENT 'Nom complet du client',
            whatsapp     VARCHAR(30)   NOT NULL COMMENT 'Numéro WhatsApp du client',
            service      VARCHAR(80)   NOT NULL COMMENT 'Service réservé',
            date_arrivee DATE          NOT NULL COMMENT 'Date d arrivée',
            date_depart  DATE          NULL     COMMENT 'Date de départ (optionnelle)',
            message      TEXT          NULL     COMMENT 'Message / demandes spéciales',
            statut       ENUM('en_attente','confirmee','annulee') 
                         NOT NULL DEFAULT 'en_attente' COMMENT 'Statut de la réservation',
            ip_client    VARCHAR(45)   NULL     COMMENT 'Adresse IP du client',
            created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at   DATETIME      NULL     ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_date_arrivee (date_arrivee),
            INDEX idx_statut       (statut),
            INDEX idx_created_at   (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
          COMMENT='Réservations des clients de Luxe Apartment'
    ");

    /* --- Table des photos par service --- */
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS photos (
            id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            service      VARCHAR(50)   NOT NULL COMMENT 'Clé du service (ex: appartements)',
            filename     VARCHAR(255)  NOT NULL COMMENT 'Nom du fichier sur le serveur',
            original_name VARCHAR(255) NULL     COMMENT 'Nom original du fichier',
            ordre        TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Ordre d affichage',
            created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_service (service),
            INDEX idx_ordre   (service, ordre)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
          COMMENT='Photos des services de Luxe Apartment'
    ");

    /* --- Table des prix par service --- */
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS prix (
            id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            service      VARCHAR(50)   NOT NULL UNIQUE COMMENT 'Clé du service',
            valeur       DECIMAL(12,2) NOT NULL COMMENT 'Prix en FCFA',
            unite        VARCHAR(50)   NOT NULL COMMENT 'Unité (nuit, jour, etc.)',
            updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP 
                         ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_service (service)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
          COMMENT='Prix des services de Luxe Apartment'
    ");

    /* --- Table des statistiques de visites --- */
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS visites (
            id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            date_visite  DATE          NOT NULL UNIQUE COMMENT 'Date de la visite',
            nombre       INT UNSIGNED  NOT NULL DEFAULT 1  COMMENT 'Nombre de visites ce jour',
            PRIMARY KEY (id),
            UNIQUE KEY uk_date (date_visite)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
          COMMENT='Compteur de visites journalières'
    ");

    /* Créer le dossier uploads s'il n'existe pas */
    if (!is_dir(UPLOAD_DIR)) {
        mkdir(UPLOAD_DIR, 0755, true);

        /* Protéger le dossier uploads avec un .htaccess */
        file_put_contents(UPLOAD_DIR . '.htaccess',
            "# Sécurité : autoriser seulement les images\n" .
            "Options -Indexes\n" .
            "<FilesMatch \"\.(php|php5|phtml|sh)$\">\n" .
            "    Order Allow,Deny\n" .
            "    Deny from all\n" .
            "</FilesMatch>\n"
        );
    }
}

/* ================================================================
   5. ROUTEUR — Dispatcher les actions
================================================================ */

/**
 * Point d'entrée principal.
 * Lit le paramètre "action" et dispatche vers la bonne fonction.
 */
function router(): void {
    try {
        /* Initialiser la base de données (tables) */
        initDatabase();

        /* Lire l'action depuis GET ou POST */
        $action = $_REQUEST['action'] ?? '';

        switch ($action) {

            /* Actions publiques (sans authentification) */
            case 'reserver':          handleReservation();      break;
            case 'get_prix':          handleGetPrix();           break;
            case 'get_photos':        handleGetPhotos();         break;
            case 'compter_visite':    handleCompteurVisite();    break;

            /* Actions admin (authentification requise) */
            case 'admin_login':       handleAdminLogin();        break;
            case 'admin_logout':      handleAdminLogout();       break;
            case 'admin_photos':      requireAdmin(); handleAdminPhotos();  break;
            case 'admin_prix':        requireAdmin(); handleAdminPrix();    break;
            case 'get_reservations':  requireAdmin(); handleGetReservations(); break;
            case 'get_stats':         requireAdmin(); handleGetStats();     break;
            case 'update_statut':     requireAdmin(); handleUpdateStatut(); break;

            /* Action inconnue */
            default:
                sendResponse(false, 'Action inconnue : ' . htmlspecialchars($action), null, 400);
                break;
        }

    } catch (RuntimeException $e) {
        sendResponse(false, $e->getMessage(), null, 500);
    } catch (PDOException $e) {
        $msg = DEBUG_MODE ? $e->getMessage() : 'Erreur base de données';
        sendResponse(false, $msg, null, 500);
    } catch (Exception $e) {
        $msg = DEBUG_MODE ? $e->getMessage() : 'Erreur serveur';
        sendResponse(false, $msg, null, 500);
    }
}

/* ================================================================
   6. RÉSERVATION — Créer une nouvelle réservation
================================================================ */

/**
 * Traite la soumission du formulaire de réservation.
 * Méthode : POST
 * Champs requis : nom, whatsapp, service, date_arrivee
 */
function handleReservation(): void {

    /* Accepter seulement les requêtes POST */
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        sendResponse(false, 'Méthode non autorisée', null, 405);
        return;
    }

    /* --- Récupérer et nettoyer les données du formulaire --- */
    $nom         = trim($_POST['nom']          ?? '');
    $whatsapp    = trim($_POST['whatsapp']      ?? '');
    $service     = trim($_POST['service']       ?? '');
    $dateArrivee = trim($_POST['date_arrivee']  ?? '');
    $dateDepart  = trim($_POST['date_depart']   ?? '') ?: null;
    $message     = trim($_POST['message']       ?? '') ?: null;

    /* --- Validation des champs --- */
    $errors = [];

    /* Nom : 2 à 120 caractères */
    if (empty($nom)) {
        $errors[] = 'Le nom est obligatoire.';
    } elseif (mb_strlen($nom) < 2 || mb_strlen($nom) > 120) {
        $errors[] = 'Le nom doit contenir entre 2 et 120 caractères.';
    }

    /* WhatsApp : format numéro de téléphone */
    if (empty($whatsapp)) {
        $errors[] = 'Le numéro WhatsApp est obligatoire.';
    } elseif (!preg_match('/^\+?[\d\s\-\(\)]{8,20}$/', $whatsapp)) {
        $errors[] = 'Numéro WhatsApp invalide.';
    }

    /* Service : doit être dans la liste autorisée */
    $servicesAutorises = [
        'Appartement Meublé', 'Studio Meublé', 'Chambre Meublée',
        'Suite de Luxe', 'Salle de Fête (sans traiteur)',
        'Salle de Fête (avec traiteur)', 'Piscine', 'Restaurant',
        'Location de Voiture'
    ];
    if (empty($service)) {
        $errors[] = 'Le service est obligatoire.';
    } elseif (!in_array($service, $servicesAutorises)) {
        $errors[] = 'Service invalide.';
    }

    /* Date d'arrivée : format valide et >= aujourd'hui */
    if (empty($dateArrivee)) {
        $errors[] = 'La date d\'arrivée est obligatoire.';
    } elseif (!validateDate($dateArrivee)) {
        $errors[] = 'Format de date d\'arrivée invalide.';
    } elseif ($dateArrivee < date('Y-m-d')) {
        $errors[] = 'La date d\'arrivée ne peut pas être dans le passé.';
    }

    /* Date de départ : si fournie, doit être >= date d'arrivée */
    if ($dateDepart !== null) {
        if (!validateDate($dateDepart)) {
            $errors[] = 'Format de date de départ invalide.';
        } elseif ($dateDepart < $dateArrivee) {
            $errors[] = 'La date de départ doit être après la date d\'arrivée.';
        }
    }

    /* Message : longueur maximale */
    if ($message !== null && mb_strlen($message) > 1000) {
        $errors[] = 'Le message est trop long (maximum 1000 caractères).';
    }

    /* Retourner les erreurs si la validation échoue */
    if (!empty($errors)) {
        sendResponse(false, implode(' | ', $errors), null, 422);
        return;
    }

    /* --- Protection anti-spam : vérifier si même numéro a réservé dans les 5 min --- */
    $pdo = getDB();
    $spamCheck = $pdo->prepare("
        SELECT COUNT(*) FROM reservations
        WHERE whatsapp = :whatsapp
          AND created_at >= DATE_SUB(NOW(), INTERVAL 5 MINUTE)
    ");
    $spamCheck->execute([':whatsapp' => $whatsapp]);
    if ($spamCheck->fetchColumn() > 0) {
        sendResponse(false, 'Trop de réservations récentes. Attendez quelques minutes.', null, 429);
        return;
    }

    /* --- Enregistrer la réservation en base de données --- */
    $stmt = $pdo->prepare("
        INSERT INTO reservations 
            (nom, whatsapp, service, date_arrivee, date_depart, message, ip_client)
        VALUES 
            (:nom, :whatsapp, :service, :date_arrivee, :date_depart, :message, :ip)
    ");

    $stmt->execute([
        ':nom'          => sanitizeText($nom),
        ':whatsapp'     => sanitizePhone($whatsapp),
        ':service'      => $service,
        ':date_arrivee' => $dateArrivee,
        ':date_depart'  => $dateDepart,
        ':message'      => $message ? sanitizeText($message) : null,
        ':ip'           => getClientIP()
    ]);

    $reservationId = $pdo->lastInsertId();

    /* --- Construire le lien WhatsApp de confirmation --- */
    $whatsappLink = buildWhatsAppLink($nom, $service, $dateArrivee, $dateDepart, $message);

    /* --- Réponse de succès --- */
    sendResponse(true, 'Réservation enregistrée avec succès !', [
        'id'            => (int) $reservationId,
        'whatsapp_link' => $whatsappLink,
        'message'       => 'Notre équipe vous contactera sur WhatsApp très prochainement.'
    ]);
}

/* ================================================================
   7. PHOTOS — Gestion par l'administrateur
================================================================ */

/**
 * Gère l'upload de photos par l'admin.
 * Méthode : POST
 * Champs : service (string), photo (file)
 */
function handleAdminPhotos(): void {
    $method = $_SERVER['REQUEST_METHOD'];

    if ($method === 'POST') {
        /* --- Upload d'une ou plusieurs photos --- */
        $service = trim($_POST['service'] ?? '');

        $servicesValides = [
            'appartements', 'studios', 'chambres', 'suites',
            'salle-fete', 'piscine', 'restaurant', 'voitures'
        ];

        if (!in_array($service, $servicesValides)) {
            sendResponse(false, 'Service invalide', null, 422);
            return;
        }

        if (empty($_FILES['photos'])) {
            sendResponse(false, 'Aucune photo reçue', null, 422);
            return;
        }

        /* Vérifier le nombre de photos existantes pour ce service */
        $pdo = getDB();
        $countStmt = $pdo->prepare("SELECT COUNT(*) FROM photos WHERE service = :s");
        $countStmt->execute([':s' => $service]);
        $currentCount = (int) $countStmt->fetchColumn();

        if ($currentCount >= 20) {
            sendResponse(false, 'Limite de 20 photos atteinte pour ce service', null, 422);
            return;
        }

        $uploaded    = [];
        $errors      = [];
        $maxToUpload = 20 - $currentCount;

        /* Normaliser le tableau de fichiers (gérer multiple files) */
        $files = normalizeFilesArray($_FILES['photos']);

        foreach (array_slice($files, 0, $maxToUpload) as $file) {
            $result = uploadPhoto($file, $service);
            if ($result['success']) {
                /* Enregistrer en base de données */
                $insertStmt = $pdo->prepare("
                    INSERT INTO photos (service, filename, original_name, ordre)
                    VALUES (:service, :filename, :original, :ordre)
                ");
                $insertStmt->execute([
                    ':service'   => $service,
                    ':filename'  => $result['filename'],
                    ':original'  => $result['original_name'],
                    ':ordre'     => $currentCount + count($uploaded)
                ]);
                $uploaded[] = $result['filename'];
            } else {
                $errors[] = $result['error'];
            }
        }

        if (!empty($uploaded)) {
            sendResponse(true, count($uploaded) . ' photo(s) uploadée(s)', [
                'uploaded' => $uploaded,
                'errors'   => $errors
            ]);
        } else {
            sendResponse(false, 'Échec de l\'upload : ' . implode(', ', $errors), null, 422);
        }

    } elseif ($method === 'DELETE') {
        /* --- Supprimer une photo --- */
        $data = json_decode(file_get_contents('php://input'), true);
        $photoId = (int) ($data['id'] ?? 0);

        if ($photoId <= 0) {
            sendResponse(false, 'ID photo invalide', null, 422);
            return;
        }

        $pdo = getDB();
        $selectStmt = $pdo->prepare("SELECT filename FROM photos WHERE id = :id");
        $selectStmt->execute([':id' => $photoId]);
        $photo = $selectStmt->fetch();

        if (!$photo) {
            sendResponse(false, 'Photo introuvable', null, 404);
            return;
        }

        /* Supprimer le fichier physique */
        $filePath = UPLOAD_DIR . $photo['filename'];
        if (file_exists($filePath)) {
            unlink($filePath);
        }

        /* Supprimer de la base de données */
        $deleteStmt = $pdo->prepare("DELETE FROM photos WHERE id = :id");
        $deleteStmt->execute([':id' => $photoId]);

        sendResponse(true, 'Photo supprimée avec succès');
    }
}

/**
 * Upload physique d'un fichier photo avec validation.
 * 
 * @param array  $file    Tableau $_FILES d'un fichier
 * @param string $service Nom du service
 * @return array ['success' => bool, 'filename' => string|null, 'error' => string|null]
 */
function uploadPhoto(array $file, string $service): array {
    /* Vérifier les erreurs d'upload PHP */
    if ($file['error'] !== UPLOAD_ERR_OK) {
        return ['success' => false, 'error' => 'Erreur upload PHP: ' . $file['error']];
    }

    /* Vérifier la taille du fichier */
    if ($file['size'] > MAX_FILE_SIZE) {
        return ['success' => false, 'error' => 'Fichier trop volumineux (max 10 Mo)'];
    }

    /* Vérifier le type MIME réel (pas seulement l'extension) */
    $finfo    = finfo_open(FILEINFO_MIME_TYPE);
    $mimeType = finfo_file($finfo, $file['tmp_name']);
    finfo_close($finfo);

    if (!in_array($mimeType, ALLOWED_TYPES)) {
        return ['success' => false, 'error' => 'Type de fichier non autorisé: ' . $mimeType];
    }

    /* Générer un nom de fichier unique et sécurisé */
    $extension = match ($mimeType) {
        'image/jpeg' => 'jpg',
        'image/png'  => 'png',
        'image/webp' => 'webp',
        'image/gif'  => 'gif',
        default      => 'jpg'
    };

    $filename = $service . '_' . uniqid('', true) . '_' . time() . '.' . $extension;
    $destPath = UPLOAD_DIR . $filename;

    /* Déplacer le fichier uploadé vers le dossier final */
    if (!move_uploaded_file($file['tmp_name'], $destPath)) {
        return ['success' => false, 'error' => 'Impossible de déplacer le fichier'];
    }

    /* Définir les permissions du fichier */
    chmod($destPath, 0644);

    return [
        'success'       => true,
        'filename'      => $filename,
        'original_name' => basename($file['name']),
        'url'           => UPLOAD_URL . $filename
    ];
}

/**
 * Normalise le tableau $_FILES pour gérer plusieurs fichiers.
 * PHP structure différemment les fichiers multiples.
 */
function normalizeFilesArray(array $files): array {
    if (!is_array($files['name'])) {
        return [$files];
    }

    $normalized = [];
    $count = count($files['name']);
    for ($i = 0; $i < $count; $i++) {
        $normalized[] = [
            'name'     => $files['name'][$i],
            'type'     => $files['type'][$i],
            'tmp_name' => $files['tmp_name'][$i],
            'error'    => $files['error'][$i],
            'size'     => $files['size'][$i],
        ];
    }
    return $normalized;
}

/* ================================================================
   8. GET PHOTOS — Récupérer les photos d'un service
================================================================ */

/**
 * Retourne les photos d'un ou tous les services.
 * Méthode : GET
 * Paramètre optionnel : service
 */
function handleGetPhotos(): void {
    $service = trim($_GET['service'] ?? '');
    $pdo     = getDB();

    if ($service) {
        /* Photos d'un seul service */
        $stmt = $pdo->prepare("
            SELECT id, filename, original_name, ordre,
                   CONCAT(:base_url, filename) AS url
            FROM photos
            WHERE service = :service
            ORDER BY ordre ASC, created_at ASC
        ");
        $stmt->execute([':service' => $service, ':base_url' => UPLOAD_URL]);
    } else {
        /* Photos de tous les services */
        $stmt = $pdo->prepare("
            SELECT id, service, filename, original_name, ordre,
                   CONCAT(:base_url, filename) AS url
            FROM photos
            ORDER BY service ASC, ordre ASC
        ");
        $stmt->execute([':base_url' => UPLOAD_URL]);
    }

    $photos = $stmt->fetchAll();

    /* Organiser par service si on récupère tout */
    if (!$service) {
        $organized = [];
        foreach ($photos as $p) {
            $organized[$p['service']][] = $p;
        }
        sendResponse(true, 'OK', ['photos' => $organized]);
    } else {
        sendResponse(true, 'OK', ['photos' => $photos]);
    }
}

/* ================================================================
   9. PRIX — Récupérer et mettre à jour les prix
================================================================ */

/**
 * Retourne tous les prix depuis la base de données.
 * Méthode : GET
 */
function handleGetPrix(): void {
    $pdo  = getDB();
    $stmt = $pdo->query("SELECT service, valeur, unite FROM prix ORDER BY service");
    $rows = $stmt->fetchAll();

    $prix = [];
    foreach ($rows as $row) {
        $prix[$row['service']] = [
            'valeur'    => (float) $row['valeur'],
            'unite'     => $row['unite'],
            'formate'   => number_format($row['valeur'], 0, ',', ' ') . ' FCFA'
        ];
    }

    sendResponse(true, 'OK', ['prix' => $prix]);
}

/**
 * Met à jour les prix (admin uniquement).
 * Méthode : POST
 */
function handleAdminPrix(): void {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        sendResponse(false, 'Méthode non autorisée', null, 405);
        return;
    }

    /* Lire le JSON du body */
    $data = json_decode(file_get_contents('php://input'), true);
    if (!$data || !isset($data['prix'])) {
        sendResponse(false, 'Données invalides', null, 422);
        return;
    }

    $pdo = getDB();

    /* Services et unités autorisés */
    $servicesConfig = [
        'appartements'   => 'FCFA / nuit',
        'studios'        => 'FCFA / nuit',
        'chambres'       => 'FCFA / nuit',
        'suites'         => 'FCFA / nuit',
        'salle-fete'     => 'FCFA / événement',
        'salle-traiteur' => 'FCFA / événement',
        'piscine'        => 'FCFA / personne',
        'restaurant'     => 'FCFA / couvert',
        'voitures'       => 'FCFA / jour'
    ];

    $updated = 0;

    /* INSERT OR UPDATE (UPSERT) pour chaque prix */
    $stmt = $pdo->prepare("
        INSERT INTO prix (service, valeur, unite)
        VALUES (:service, :valeur, :unite)
        ON DUPLICATE KEY UPDATE valeur = :valeur2, unite = :unite2
    ");

    foreach ($data['prix'] as $service => $valeur) {
        if (!array_key_exists($service, $servicesConfig)) continue;
        $val = filter_var($valeur, FILTER_VALIDATE_FLOAT);
        if ($val === false || $val < 0) continue;

        $stmt->execute([
            ':service' => $service,
            ':valeur'  => $val,
            ':unite'   => $servicesConfig[$service],
            ':valeur2' => $val,
            ':unite2'  => $servicesConfig[$service]
        ]);
        $updated++;
    }

    sendResponse(true, $updated . ' prix mis à jour');
}

/* ================================================================
   10. RÉSERVATIONS ADMIN — Lister et modifier
================================================================ */

/**
 * Retourne les réservations avec filtres optionnels.
 * Méthode : GET
 * Paramètres optionnels : date, statut, page, limite
 */
function handleGetReservations(): void {
    $pdo    = getDB();
    $where  = ['1=1'];
    $params = [];

    /* Filtre par date d'arrivée */
    $date = trim($_GET['date'] ?? '');
    if ($date && validateDate($date)) {
        $where[]             = 'r.date_arrivee = :date';
        $params[':date']     = $date;
    }

    /* Filtre par statut */
    $statut = trim($_GET['statut'] ?? '');
    $statutsValides = ['en_attente', 'confirmee', 'annulee'];
    if ($statut && in_array($statut, $statutsValides)) {
        $where[]             = 'r.statut = :statut';
        $params[':statut']   = $statut;
    }

    /* Pagination */
    $page    = max(1, (int) ($_GET['page']  ?? 1));
    $limite  = min(100, max(10, (int) ($_GET['limite'] ?? 50)));
    $offset  = ($page - 1) * $limite;

    /* Compter le total pour la pagination */
    $countSQL = "SELECT COUNT(*) FROM reservations r WHERE " . implode(' AND ', $where);
    $countStmt = $pdo->prepare($countSQL);
    $countStmt->execute($params);
    $total = (int) $countStmt->fetchColumn();

    /* Récupérer les réservations */
    $sql = "
        SELECT 
            r.id,
            r.nom,
            r.whatsapp,
            r.service,
            DATE_FORMAT(r.date_arrivee, '%d/%m/%Y') AS date_arrivee_fr,
            DATE_FORMAT(r.date_depart,  '%d/%m/%Y') AS date_depart_fr,
            r.date_arrivee,
            r.date_depart,
            r.message,
            r.statut,
            DATE_FORMAT(r.created_at, '%d/%m/%Y à %H:%i') AS cree_le
        FROM reservations r
        WHERE " . implode(' AND ', $where) . "
        ORDER BY r.created_at DESC
        LIMIT :limite OFFSET :offset
    ";

    $stmt = $pdo->prepare($sql);
    foreach ($params as $key => $val) {
        $stmt->bindValue($key, $val);
    }
    $stmt->bindValue(':limite', $limite, PDO::PARAM_INT);
    $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
    $stmt->execute();

    $reservations = $stmt->fetchAll();

    sendResponse(true, 'OK', [
        'reservations' => $reservations,
        'pagination'   => [
            'total'   => $total,
            'page'    => $page,
            'limite'  => $limite,
            'pages'   => ceil($total / $limite)
        ]
    ]);
}

/**
 * Met à jour le statut d'une réservation.
 * Méthode : POST
 */
function handleUpdateStatut(): void {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        sendResponse(false, 'Méthode non autorisée', null, 405);
        return;
    }

    $data   = json_decode(file_get_contents('php://input'), true);
    $id     = (int) ($data['id']     ?? 0);
    $statut = trim($data['statut']   ?? '');

    if ($id <= 0 || !in_array($statut, ['en_attente', 'confirmee', 'annulee'])) {
        sendResponse(false, 'Données invalides', null, 422);
        return;
    }

    $pdo  = getDB();
    $stmt = $pdo->prepare("UPDATE reservations SET statut = :statut WHERE id = :id");
    $stmt->execute([':statut' => $statut, ':id' => $id]);

    if ($stmt->rowCount() === 0) {
        sendResponse(false, 'Réservation introuvable', null, 404);
        return;
    }

    sendResponse(true, 'Statut mis à jour : ' . $statut);
}

/* ================================================================
   11. STATISTIQUES ADMIN
================================================================ */

/**
 * Retourne les statistiques globales du site.
 */
function handleGetStats(): void {
    $pdo = getDB();

    /* Total des réservations */
    $totalRes = (int) $pdo->query("SELECT COUNT(*) FROM reservations")->fetchColumn();

    /* Réservations du jour */
    $todayRes = (int) $pdo->query(
        "SELECT COUNT(*) FROM reservations WHERE date_arrivee = CURDATE()"
    )->fetchColumn();

    /* Réservations cette semaine */
    $weekRes = (int) $pdo->query(
        "SELECT COUNT(*) FROM reservations WHERE date_arrivee >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)"
    )->fetchColumn();

    /* Service le plus demandé */
    $popularStmt = $pdo->query("
        SELECT service, COUNT(*) as nb
        FROM reservations
        GROUP BY service
        ORDER BY nb DESC
        LIMIT 1
    ");
    $popular = $popularStmt->fetch();

    /* Total des visites */
    $totalVisites = (int) $pdo->query("SELECT SUM(nombre) FROM visites")->fetchColumn();

    /* Visites aujourd'hui */
    $todayVisites = (int) $pdo->query(
        "SELECT nombre FROM visites WHERE date_visite = CURDATE()"
    )->fetchColumn();

    /* Réservations par service (pour graphique) */
    $byServiceStmt = $pdo->query("
        SELECT service, COUNT(*) as nb
        FROM reservations
        GROUP BY service
        ORDER BY nb DESC
    ");
    $byService = $byServiceStmt->fetchAll();

    /* Réservations des 7 derniers jours */
    $last7Stmt = $pdo->query("
        SELECT DATE_FORMAT(created_at, '%d/%m') AS jour, COUNT(*) AS nb
        FROM reservations
        WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
        GROUP BY DATE(created_at)
        ORDER BY DATE(created_at) ASC
    ");
    $last7 = $last7Stmt->fetchAll();

    sendResponse(true, 'OK', [
        'reservations' => [
            'total'      => $totalRes,
            'aujourd_hui' => $todayRes,
            'semaine'    => $weekRes,
            'par_service' => $byService,
            '7_jours'    => $last7
        ],
        'service_populaire' => $popular ? $popular['service'] : '—',
        'visites'      => [
            'total'      => $totalVisites ?: 0,
            'aujourd_hui' => $todayVisites ?: 0
        ]
    ]);
}

/* ================================================================
   12. COMPTEUR DE VISITES
================================================================ */

/**
 * Incrémente le compteur de visites pour aujourd'hui.
 * Méthode : POST
 */
function handleCompteurVisite(): void {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        sendResponse(false, 'Méthode non autorisée', null, 405);
        return;
    }

    $pdo = getDB();

    /* INSERT OR UPDATE : ajouter 1 à la date du jour */
    $pdo->exec("
        INSERT INTO visites (date_visite, nombre)
        VALUES (CURDATE(), 1)
        ON DUPLICATE KEY UPDATE nombre = nombre + 1
    ");

    /* Retourner le total */
    $total = (int) $pdo->query("SELECT SUM(nombre) FROM visites")->fetchColumn();

    sendResponse(true, 'Visite comptée', ['total' => $total]);
}

/* ================================================================
   13. AUTHENTIFICATION ADMIN
================================================================ */

/* Durée de session admin (en secondes) : 4 heures */
define('SESSION_DURATION', 4 * 3600);

/**
 * Démarrer la session sécurisée.
 */
function startSecureSession(): void {
    if (session_status() === PHP_SESSION_NONE) {
        session_set_cookie_params([
            'lifetime' => SESSION_DURATION,
            'path'     => '/',
            'secure'   => isset($_SERVER['HTTPS']),   // HTTPS uniquement en production
            'httponly' => true,                        // Inaccessible depuis JavaScript
            'samesite' => 'Strict'
        ]);
        session_start();
    }
}

/**
 * Gère la connexion de l'administrateur.
 * Méthode : POST
 * Champs : username, password
 */
function handleAdminLogin(): void {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        sendResponse(false, 'Méthode non autorisée', null, 405);
        return;
    }

    startSecureSession();

    $username = trim($_POST['username'] ?? '');
    $password = trim($_POST['password'] ?? '');

    /*
     * ⚠️  IDENTIFIANTS PAR DÉFAUT : admin / 12345
     * 
     * EN PRODUCTION :
     * 1. Stockez le mot de passe hashé avec password_hash() dans la DB
     * 2. Utilisez password_verify() pour vérifier
     * 3. Changez ces identifiants immédiatement après déploiement
     * 
     * Exemple pour hasher : echo password_hash('votre_mdp', PASSWORD_BCRYPT);
     */
    $validUsername = 'admin';
    $validPassword = '12345';

    if ($username === $validUsername && $password === $validPassword) {
        /* Régénérer l'ID de session pour éviter la fixation de session */
        session_regenerate_id(true);

        /* Enregistrer les infos de session */
        $_SESSION['admin_logged_in'] = true;
        $_SESSION['admin_login_time'] = time();
        $_SESSION['admin_ip']         = getClientIP();

        sendResponse(true, 'Connexion réussie', ['role' => 'admin']);
    } else {
        /* Délai anti brute-force : 1 seconde */
        sleep(1);
        sendResponse(false, 'Identifiants incorrects', null, 401);
    }
}

/**
 * Déconnecte l'administrateur.
 */
function handleAdminLogout(): void {
    startSecureSession();
    $_SESSION = [];
    session_destroy();
    sendResponse(true, 'Déconnexion réussie');
}

/**
 * Vérifie que l'utilisateur est bien un admin connecté.
 * Redirige avec une erreur 401 si non authentifié.
 */
function requireAdmin(): void {
    startSecureSession();

    $loggedIn  = $_SESSION['admin_logged_in'] ?? false;
    $loginTime = $_SESSION['admin_login_time'] ?? 0;

    /* Vérifier la validité de la session (expiration) */
    if (!$loggedIn || (time() - $loginTime) > SESSION_DURATION) {
        /* Nettoyer la session expirée */
        $_SESSION = [];
        if (session_status() === PHP_SESSION_ACTIVE) session_destroy();

        sendResponse(false, 'Session expirée. Veuillez vous reconnecter.', null, 401);
        exit();
    }

    /* Vérifier que la session vient de la même IP (protection supplémentaire) */
    if (isset($_SESSION['admin_ip']) && $_SESSION['admin_ip'] !== getClientIP()) {
        sendResponse(false, 'Session invalide.', null, 401);
        exit();
    }
}

/* ================================================================
   14. FONCTIONS UTILITAIRES
================================================================ */

/**
 * Envoie une réponse JSON standardisée.
 * 
 * @param bool   $success  Succès ou échec
 * @param string $message  Message lisible
 * @param mixed  $data     Données supplémentaires (optionnel)
 * @param int    $httpCode Code HTTP (200, 400, 422, 500...)
 */
function sendResponse(bool $success, string $message, $data = null, int $httpCode = 200): void {
    http_response_code($httpCode);
    echo json_encode([
        'success'   => $success,
        'message'   => $message,
        'data'      => $data,
        'timestamp' => date('c')  // Format ISO 8601
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit();
}

/**
 * Valide le format d'une date (YYYY-MM-DD).
 */
function validateDate(string $date): bool {
    $d = DateTime::createFromFormat('Y-m-d', $date);
    return $d && $d->format('Y-m-d') === $date;
}

/**
 * Nettoie et sécurise une chaîne de texte.
 */
function sanitizeText(string $text): string {
    return htmlspecialchars(strip_tags(trim($text)), ENT_QUOTES, 'UTF-8');
}

/**
 * Nettoie un numéro de téléphone (garde seulement + et chiffres).
 */
function sanitizePhone(string $phone): string {
    return preg_replace('/[^\d\+]/', '', $phone);
}

/**
 * Obtenir l'adresse IP réelle du client
 * (gère les proxies et CDN).
 */
function getClientIP(): string {
    $ipKeys = [
        'HTTP_CLIENT_IP',
        'HTTP_X_FORWARDED_FOR',
        'HTTP_X_FORWARDED',
        'HTTP_FORWARDED_FOR',
        'HTTP_FORWARDED',
        'REMOTE_ADDR'
    ];

    foreach ($ipKeys as $key) {
        if (!empty($_SERVER[$key])) {
            $ip = trim(explode(',', $_SERVER[$key])[0]);
            if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                return $ip;
            }
        }
    }

    return $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
}

/**
 * Construit le lien WhatsApp pour contacter l'équipe après réservation.
 */
function buildWhatsAppLink(
    string  $nom,
    string  $service,
    string  $dateArr,
    ?string $dateDep,
    ?string $message
): string {
    $text = "Bonjour Luxe Apartment ! 🏨\n\n";
    $text .= "Je viens de faire une réservation en ligne :\n";
    $text .= "• Nom : " . $nom . "\n";
    $text .= "• Service : " . $service . "\n";
    $text .= "• Arrivée : " . formatDatePhp($dateArr) . "\n";
    if ($dateDep) {
        $text .= "• Départ : " . formatDatePhp($dateDep) . "\n";
    }
    if ($message) {
        $text .= "• Message : " . $message . "\n";
    }
    $text .= "\nMerci de confirmer ma réservation.";

    return "https://wa.me/" . WHATSAPP_NUMBER . "?text=" . rawurlencode($text);
}

/**
 * Formate une date SQL (Y-m-d) en format français (d/m/Y).
 */
function formatDatePhp(string $date): string {
    $d = DateTime::createFromFormat('Y-m-d', $date);
    return $d ? $d->format('d/m/Y') : $date;
}

/* ================================================================
   15. POINT D'ENTRÉE — Lancer le routeur
================================================================ */

/* Démarrer le routeur principal */
router();

/*
 * ================================================================
 * INSTRUCTIONS D'INSTALLATION ET DE DÉPLOIEMENT
 * ================================================================
 * 
 * 1. CRÉER LA BASE DE DONNÉES MySQL :
 *    CREATE DATABASE luxe_apartment CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
 * 
 * 2. MODIFIER config.php avec vos vrais identifiants d'hébergeur :
 *    DB_HOST, DB_NAME, DB_USER, DB_PASS
 * 
 * 3. CRÉER LE DOSSIER uploads/ à la racine du site :
 *    mkdir uploads && chmod 755 uploads
 * 
 * 4. METTRE À JOUR le numéro WhatsApp :
 *    Remplacer 237XXXXXXXXX par votre vrai numéro (sans +)
 * 
 * 5. METTRE À JOUR les URLs dans script.js :
 *    Remplacer 'https://wa.me/237XXXXXXXXX' par votre vrai numéro
 * 
 * 6. EN PRODUCTION :
 *    - Mettre DEBUG_MODE à false
 *    - Changer les identifiants admin (admin/12345)
 *    - Activer HTTPS sur votre hébergeur
 *    - Mettre à jour WHATSAPP_NUMBER
 * 
 * 7. STRUCTURE DES FICHIERS SUR LE SERVEUR :
 *    /
 *    ├── index.html
 *    ├── style.css
 *    ├── script.js
 *    ├── reservation.php     ← Ce fichier
 *    └── uploads/            ← Photos (créé automatiquement)
 *        └── .htaccess       ← Sécurité (créé automatiquement)
 * 
 * ================================================================
 */
?>