/* ================================================================
   LUXE APARTMENT — By Résidence Meli
   script.js — Version corrigée et unifiée
   
   ARCHITECTURE :
   - Toutes les réservations sont sauvegardées en localStorage
   - Si PHP disponible : aussi envoyées au serveur
   - Le panneau admin lit TOUJOURS le localStorage en priorité
   - Ainsi ça fonctionne avec ou sans PHP
================================================================ */


/* ================================================================
   CLÉS LOCALSTORAGE — Stockage centralisé
================================================================ */
var LS_RESERVATIONS = 'luxe_reservations';
var LS_PRICES       = 'luxe_prices';
var LS_PHOTOS       = 'luxe_photos';
var LS_VISITS       = 'luxe_visits';

/* URL PHP (mise à jour depuis SITE_CONFIG dans index.html) */
var PHP_URL = 'reservation.php';

/* Données photos globales */
var photosData = {};


/* ================================================================
   INITIALISATION — DOMContentLoaded
================================================================ */
document.addEventListener('DOMContentLoaded', function () {

    /* Config depuis index.html */
    if (typeof SITE_CONFIG !== 'undefined' && SITE_CONFIG.php_url) {
        PHP_URL = SITE_CONFIG.php_url;
    }

    initPreloader();
    initCursor();
    initNavbar();
    initAdminClickCounter();
    initParticles();
    initScrollReveal();
    initScrollTopBtn();
    initServiceButtons();
    initFormDateMin();
    initReservationForm();   /* ← Formulaire relié au localStorage + PHP */
    loadPricesDisplay();
    loadPhotosDisplay();
    trackVisit();
    updateWhatsAppLinks();

    console.log('✦ Luxe Apartment — Initialisé');
});


/* ================================================================
   FORMULAIRE DE RÉSERVATION — Entièrement unifié
   Sauvegarde localStorage + envoi PHP
================================================================ */

function initReservationForm() {
    var form = document.getElementById('reservationForm');
    if (!form) return;

    /* Supprimer l'attribut action pour empêcher le rechargement de page */
    form.removeAttribute('action');
    form.removeAttribute('method');

    /* Écouter la soumission */
    form.addEventListener('submit', function (e) {
        e.preventDefault();       /* BLOQUER le rechargement de page */
        e.stopPropagation();
        traiterReservation();
    });
}

/* Traiter la réservation — fonction principale */
function traiterReservation() {
    /* --- Lire les champs --- */
    var nom      = (document.getElementById('resNom').value || '').trim();
    var whatsapp = (document.getElementById('resWhatsapp').value || '').trim();
    var service  = document.getElementById('resService').value || '';
    var dateArr  = document.getElementById('resDateArrivee').value || '';
    var dateDep  = document.getElementById('resDateDepart').value || '';
    var message  = (document.getElementById('resMessage').value || '').trim();

    /* --- Validation --- */
    if (!nom) {
        showFormMessage('error', '⚠ Veuillez entrer votre nom complet.');
        return;
    }
    if (!whatsapp) {
        showFormMessage('error', '⚠ Veuillez entrer votre numéro WhatsApp.');
        return;
    }
    if (!service) {
        showFormMessage('error', '⚠ Veuillez choisir un service.');
        return;
    }
    if (!dateArr) {
        showFormMessage('error', '⚠ Veuillez choisir une date d\'arrivée.');
        return;
    }

    /* --- Construire l'objet réservation --- */
    var reservation = {
        id:        Date.now(),
        nom:       nom,
        whatsapp:  whatsapp,
        service:   service,
        dateArr:   dateArr,
        dateDep:   dateDep || 'Non précisé',
        message:   message || 'Aucun',
        statut:    'en_attente',
        createdAt: new Date().toLocaleString('fr-FR')
    };

    /* --- 1. Sauvegarder IMMÉDIATEMENT en localStorage --- */
    sauvegarderReservation(reservation);

    /* --- 2. Afficher le succès --- */
    showFormMessage(
        'success',
        '✦ Réservation enregistrée ! Notre équipe vous contactera sur WhatsApp très prochainement.'
    );

    /* --- 3. Réinitialiser le formulaire --- */
    document.getElementById('reservationForm').reset();
    initFormDateMin();

    /* --- 4. Mettre à jour les stats dans le panneau admin --- */
    rafraichirStatsAdmin();

    /* --- 5. Ouvrir WhatsApp automatiquement (après 1.5s) --- */
    setTimeout(function () {
        var numero = (typeof SITE_CONFIG !== 'undefined') ? SITE_CONFIG.whatsapp : '237XXXXXXXXX';
        var txt = encodeURIComponent(
            'Bonjour Luxe Apartment ! 🏨\n' +
            'Je viens de faire une réservation :\n' +
            '• Nom : ' + nom + '\n' +
            '• Service : ' + service + '\n' +
            '• Arrivée : ' + formatDateFR(dateArr) +
            (dateDep ? '\n• Départ : ' + formatDateFR(dateDep) : '') +
            (message ? '\n• Message : ' + message : '') +
            '\n\nMerci de confirmer ma réservation.'
        );
        window.open('https://wa.me/' + numero + '?text=' + txt, '_blank');
    }, 1500);

    /* --- 6. En parallèle : essayer d'envoyer au PHP (optionnel) --- */
    envoyerReservationPHP(reservation);
}

/* Sauvegarder une réservation dans localStorage */
function sauvegarderReservation(reservation) {
    var toutes = obtenirToutesReservations();
    toutes.push(reservation);
    localStorage.setItem(LS_RESERVATIONS, JSON.stringify(toutes));
}

/* Obtenir toutes les réservations depuis localStorage */
function obtenirToutesReservations() {
    try {
        var saved = localStorage.getItem(LS_RESERVATIONS);
        return saved ? JSON.parse(saved) : [];
    } catch (e) {
        return [];
    }
}

/* Envoi optionnel au PHP — ne bloque pas si échoue */
function envoyerReservationPHP(reservation) {
    var formData = new FormData();
    formData.append('action',       'reserver');
    formData.append('nom',          reservation.nom);
    formData.append('whatsapp',     reservation.whatsapp);
    formData.append('service',      reservation.service);
    formData.append('date_arrivee', reservation.dateArr);
    formData.append('date_depart',  reservation.dateDep !== 'Non précisé' ? reservation.dateDep : '');
    formData.append('message',      reservation.message !== 'Aucun' ? reservation.message : '');

    fetch(PHP_URL, { method: 'POST', body: formData })
        .then(function (r) { return r.json(); })
        .then(function (data) {
            if (data.success) {
                console.log('✦ Réservation aussi sauvegardée sur le serveur PHP');
            }
        })
        .catch(function () {
            console.log('ℹ PHP non disponible — réservation sauvegardée localement uniquement');
        });
}

/* Formater une date YYYY-MM-DD en JJ/MM/AAAA */
function formatDateFR(dateStr) {
    if (!dateStr || dateStr === 'Non précisé') return dateStr || '';
    var p = dateStr.split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : dateStr;
}

/* Afficher le message succès/erreur dans le formulaire */
function showFormMessage(type, text) {
    var el = document.getElementById('formMessage');
    if (!el) return;
    el.className    = 'form-message ' + type;
    el.textContent  = text;
    el.style.display = 'block';
    setTimeout(function () { el.style.display = 'none'; }, 8000);
}

/* Date minimum = aujourd'hui */
function initFormDateMin() {
    var today   = new Date().toISOString().split('T')[0];
    var arr     = document.getElementById('resDateArrivee');
    var dep     = document.getElementById('resDateDepart');
    if (arr) arr.min = today;
    if (dep) dep.min = today;
    if (arr) {
        arr.addEventListener('change', function () {
            if (dep) {
                dep.min = arr.value;
                if (dep.value && dep.value < arr.value) dep.value = arr.value;
            }
        });
    }
}


/* ================================================================
   PANNEAU ADMIN — Réservations
   Lit depuis localStorage (toujours disponible)
================================================================ */

/* Charger toutes les réservations dans le tableau admin */
function loadAllReservations() {
    var toutes = obtenirToutesReservations();
    afficherTableauReservations(toutes);

    /* En parallèle : essayer de récupérer depuis PHP et fusionner */
    fetch(PHP_URL + '?action=get_reservations')
        .then(function (r) { return r.json(); })
        .then(function (data) {
            if (data.success && data.data && data.data.reservations && data.data.reservations.length > 0) {
                /* Fusionner PHP + localStorage sans doublons */
                var fusionnees = fusionnerReservations(toutes, data.data.reservations);
                afficherTableauReservationsPHP(fusionnees);
            }
        })
        .catch(function () {
            /* PHP non dispo : on garde localStorage — déjà affiché */
        });
}

/* Fusionner réservations localStorage + PHP sans doublons */
function fusionnerReservations(locales, serveur) {
    var map = {};
    /* Ajouter d'abord les locales */
    locales.forEach(function (r) {
        var cle = r.nom + r.whatsapp + r.dateArr;
        map[cle] = r;
    });
    /* Ajouter celles du serveur si pas déjà présentes */
    serveur.forEach(function (r) {
        var cle = r.nom + r.whatsapp + (r.date_arrivee || r.dateArr);
        if (!map[cle]) map[cle] = r;
    });
    return Object.values(map);
}

/* Afficher le tableau depuis localStorage avec boutons Accepter / Annuler */
function afficherTableauReservations(reservations) {
    var tbody = document.getElementById('reservationsTableBody');
    if (!tbody) return;

    tbody.innerHTML = '';

    if (!reservations || reservations.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="admin-empty">Aucune réservation pour le moment.</td></tr>';
        return;
    }

    /* Trier du plus récent au plus ancien */
    var triees = reservations.slice().sort(function (a, b) {
        return (b.id || 0) - (a.id || 0);
    });

    triees.forEach(function (r, i) {

        /* Couleur et libellé selon le statut */
        var statut = r.statut || 'en_attente';
        var statutColor = statut === 'confirmee' ? 'var(--color-success)'
                        : statut === 'annulee'   ? 'var(--color-error)'
                        : 'var(--color-gold)';
        var statutLabel = statut === 'confirmee' ? '✔ Confirmée'
                        : statut === 'annulee'   ? '✖ Annulée'
                        : '⏳ En attente';

        var numero = (r.whatsapp || '').replace(/[\s\-\(\)]/g, '');

        /* Construire les boutons d'action selon le statut actuel */
        var boutons = '';
        if (statut === 'en_attente') {
            /* En attente → peut être confirmée ou annulée */
            boutons =
                '<button class="btn-accept" onclick="changerStatut(' + r.id + ', \'confirmee\')" title="Accepter">' +
                    '<i class="fas fa-check"></i> Accepter' +
                '</button>' +
                '<button class="btn-cancel" onclick="changerStatut(' + r.id + ', \'annulee\')" title="Annuler">' +
                    '<i class="fas fa-times"></i> Annuler' +
                '</button>';
        } else if (statut === 'confirmee') {
            /* Confirmée → peut être annulée ou remise en attente */
            boutons =
                '<button class="btn-cancel" onclick="changerStatut(' + r.id + ', \'annulee\')" title="Annuler">' +
                    '<i class="fas fa-times"></i> Annuler' +
                '</button>' +
                '<button class="btn-pending" onclick="changerStatut(' + r.id + ', \'en_attente\')" title="Remettre en attente">' +
                    '<i class="fas fa-undo"></i> Attente' +
                '</button>';
        } else if (statut === 'annulee') {
            /* Annulée → peut être réactivée */
            boutons =
                '<button class="btn-accept" onclick="changerStatut(' + r.id + ', \'confirmee\')" title="Réactiver">' +
                    '<i class="fas fa-redo"></i> Réactiver' +
                '</button>' +
                '<button class="btn-delete" onclick="supprimerReservation(' + r.id + ')" title="Supprimer définitivement">' +
                    '<i class="fas fa-trash"></i>' +
                '</button>';
        }

        /* Message WhatsApp automatique lors de confirmation */
        var numero_wa = (typeof SITE_CONFIG !== 'undefined') ? SITE_CONFIG.whatsapp : '237XXXXXXXXX';
        var msgConfirm = encodeURIComponent(
            'Bonjour ' + (r.nom || '') + ' ! 🏨\n' +
            'Votre réservation chez Luxe Apartment a été CONFIRMÉE ✅\n' +
            '• Service : ' + (r.service || '') + '\n' +
            '• Arrivée : ' + formatDateFR(r.dateArr || '') + '\n' +
            'Nous vous attendons ! À bientôt 😊'
        );

        var tr = document.createElement('tr');
        tr.setAttribute('data-id', r.id);
        tr.setAttribute('data-statut', statut);

        tr.innerHTML =
            '<td>' + (i + 1) + '</td>' +
            '<td><strong>' + escapeHtml(r.nom || '') + '</strong></td>' +
            '<td>' +
                '<a href="https://wa.me/' + escapeHtml(numero) + '?text=' + msgConfirm + '" target="_blank" ' +
                   'style="color:var(--color-whatsapp);font-weight:600;display:flex;align-items:center;gap:4px;">' +
                    '<i class="fab fa-whatsapp"></i>' +
                    escapeHtml(r.whatsapp || '') +
                '</a>' +
            '</td>' +
            '<td>' + escapeHtml(r.service || '') + '</td>' +
            '<td>' +
                '<strong>' + formatDateFR(r.dateArr || r.date_arrivee || '') + '</strong>' +
                (r.dateDep && r.dateDep !== 'Non précisé'
                    ? '<br><small style="color:var(--color-gray);">→ ' + formatDateFR(r.dateDep) + '</small>'
                    : '') +
            '</td>' +
            '<td>' +
                '<small style="color:var(--color-gray);font-size:0.68rem;">' +
                    (r.createdAt || '') +
                '</small>' +
            '</td>' +
            '<td>' +
                '<span class="statut-badge statut-' + statut + '" ' +
                      'style="color:' + statutColor + ';font-weight:700;font-size:0.78rem;' +
                             'background:' + (statut === 'confirmee' ? 'rgba(76,175,130,0.1)' : statut === 'annulee' ? 'rgba(224,82,82,0.1)' : 'rgba(201,168,76,0.1)') + ';' +
                             'padding:3px 8px;border-radius:20px;white-space:nowrap;">' +
                    statutLabel +
                '</span>' +
            '</td>' +
            '<td>' +
                '<div class="action-btns">' + boutons + '</div>' +
            '</td>';

        tbody.appendChild(tr);
    });
}

/* ================================================================
   CHANGER LE STATUT D'UNE RÉSERVATION
================================================================ */
function changerStatut(id, nouveauStatut) {
    /* 1. Mettre à jour dans localStorage */
    var toutes = obtenirToutesReservations();
    var index  = toutes.findIndex(function (r) { return r.id === id; });

    if (index === -1) {
        showToast('⚠ Réservation introuvable');
        return;
    }

    var reservation = toutes[index];
    var ancienStatut = reservation.statut;
    toutes[index].statut = nouveauStatut;
    localStorage.setItem(LS_RESERVATIONS, JSON.stringify(toutes));

    /* 2. Rafraîchir le tableau immédiatement */
    afficherTableauReservations(toutes);
    rafraichirStatsAdmin();

    /* 3. Message de confirmation */
    var messages = {
        'confirmee':   '✔ Réservation de ' + reservation.nom + ' CONFIRMÉE',
        'annulee':     '✖ Réservation de ' + reservation.nom + ' annulée',
        'en_attente':  '⏳ Réservation remise en attente'
    };
    showToast(messages[nouveauStatut] || 'Statut mis à jour');

    /* 4. Si confirmée → proposer d'envoyer un message WhatsApp au client */
    if (nouveauStatut === 'confirmee') {
        envoyerWhatsAppConfirmation(reservation);
    }

    /* 5. En parallèle : essayer de mettre à jour sur le serveur PHP */
    fetch(PHP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_statut', id: id, statut: nouveauStatut })
    })
    .then(function (r) { return r.json(); })
    .then(function (data) {
        if (data.success) console.log('✦ Statut mis à jour sur le serveur');
    })
    .catch(function () {
        console.log('ℹ Statut mis à jour localement uniquement');
    });
}

/* ================================================================
   SUPPRIMER UNE RÉSERVATION (annulées seulement)
================================================================ */
function supprimerReservation(id) {
    /* Demander confirmation */
    if (!confirm('Supprimer définitivement cette réservation ?')) return;

    var toutes  = obtenirToutesReservations();
    var filtrees = toutes.filter(function (r) { return r.id !== id; });
    localStorage.setItem(LS_RESERVATIONS, JSON.stringify(filtrees));

    afficherTableauReservations(filtrees);
    rafraichirStatsAdmin();
    showToast('🗑 Réservation supprimée');
}

/* ================================================================
   NOTIFICATION WHATSAPP AU CLIENT APRÈS CONFIRMATION
================================================================ */
function envoyerWhatsAppConfirmation(reservation) {
    var numero     = (typeof SITE_CONFIG !== 'undefined') ? SITE_CONFIG.whatsapp : '237XXXXXXXXX';
    var numeroClient = (reservation.whatsapp || '').replace(/[\s\-\(\)]/g, '');

    /* Toast avec lien WhatsApp cliquable */
    var toast = document.getElementById('toastNotif');
    var msgEl = document.getElementById('toastMessage');
    if (toast && msgEl) {
        /* Message de confirmation à envoyer au client */
        var texteWA = encodeURIComponent(
            'Bonjour ' + (reservation.nom || 'Client') + ' ! 🏨✨\n\n' +
            'Votre réservation chez *Luxe Apartment by Résidence Meli* est CONFIRMÉE ✅\n\n' +
            '📋 Détails :\n' +
            '• Service : ' + (reservation.service || '') + '\n' +
            '• Date d\'arrivée : ' + formatDateFR(reservation.dateArr || '') + '\n' +
            (reservation.dateDep && reservation.dateDep !== 'Non précisé'
                ? '• Date de départ : ' + formatDateFR(reservation.dateDep) + '\n'
                : '') +
            '\n📍 Adresse : Carrefour Abou de Bangui, Douala\n' +
            '\nNous vous attendons avec impatience ! 😊\n' +
            '— *Équipe Luxe Apartment*'
        );

        /* Créer un toast spécial avec bouton WhatsApp */
        toast.innerHTML =
            '<i class="fab fa-whatsapp" style="color:var(--color-whatsapp);font-size:1.2rem;"></i>' +
            '<span>Réservation confirmée ! </span>' +
            '<a href="https://wa.me/' + numeroClient + '?text=' + texteWA + '" target="_blank" ' +
               'style="color:var(--color-whatsapp);font-weight:700;text-decoration:underline;margin-left:4px;">' +
                'Notifier le client WhatsApp →' +
            '</a>';

        toast.style.display = 'flex';
        requestAnimationFrame(function () {
            requestAnimationFrame(function () { toast.classList.add('show'); });
        });

        /* Garder le toast visible 8 secondes (plus long car action requise) */
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
            toast.classList.remove('show');
            setTimeout(function () {
                toast.style.display = 'none';
                /* Restaurer le contenu normal du toast */
                toast.innerHTML = '<i class="fas fa-check-circle toast-icon"></i><span id="toastMessage"></span>';
            }, 500);
        }, 8000);
    }
}

/* Afficher tableau depuis PHP (format légèrement différent) */
function afficherTableauReservationsPHP(reservations) {
    afficherTableauReservations(reservations);
}

/* Filtre par date */
function filterReservations() {
    var dateFilter = document.getElementById('reservationDateFilter');
    if (!dateFilter || !dateFilter.value) {
        loadAllReservations();
        return;
    }
    var filtre  = dateFilter.value;
    var toutes  = obtenirToutesReservations();
    var filtrees = toutes.filter(function (r) {
        return (r.dateArr || r.date_arrivee || '') === filtre;
    });
    afficherTableauReservations(filtrees);
}


/* ================================================================
   STATS ADMIN — Depuis localStorage
================================================================ */

function rafraichirStatsAdmin() {
    var toutes  = obtenirToutesReservations();
    var today   = new Date().toISOString().split('T')[0];
    var visits  = parseInt(localStorage.getItem(LS_VISITS) || '0', 10);

    /* Réservations du jour */
    var aujRes = toutes.filter(function (r) {
        return (r.dateArr || r.date_arrivee || '') === today;
    }).length;

    /* Service populaire */
    var comptage = {};
    toutes.forEach(function (r) {
        var s = r.service || 'Inconnu';
        comptage[s] = (comptage[s] || 0) + 1;
    });
    var populaire = '—';
    var max = 0;
    Object.keys(comptage).forEach(function (s) {
        if (comptage[s] > max) { max = comptage[s]; populaire = s; }
    });

    setText('visitCount',       visits);
    setText('statVisits',       visits);
    setText('statReservations', toutes.length);
    setText('statTodayRes',     aujRes);
    setText('statPopular',      populaire);
}

/* Alias pour compatibilité */
function updateAdminStats() { rafraichirStatsAdmin(); }


/* ================================================================
   PRIX — Affichage et sauvegarde
================================================================ */

function loadPricesDisplay() {
    /* 1. Essayer depuis PHP */
    fetch(PHP_URL + '?action=get_prix')
        .then(function (r) { return r.json(); })
        .then(function (data) {
            if (data.success && data.data && data.data.prix) {
                var prix = data.data.prix;
                Object.keys(prix).forEach(function (service) {
                    updatePriceDisplay(service, prix[service].valeur, prix[service].unite);
                });
            }
        })
        .catch(function () {
            /* 2. Fallback localStorage */
            loadPricesFromStorage();
        });
}

function loadPricesFromStorage() {
    try {
        var saved = localStorage.getItem(LS_PRICES);
        if (!saved) return;
        var prices = JSON.parse(saved);
        Object.keys(prices).forEach(function (s) {
            updatePriceDisplay(s, prices[s].value, prices[s].unit);
        });
    } catch (e) {}
}

function loadPricesIntoAdmin() {
    try {
        var saved = localStorage.getItem(LS_PRICES);
        if (!saved) return;
        var prices = JSON.parse(saved);
        Object.keys(prices).forEach(function (s) {
            var input = document.getElementById('price-' + s);
            if (input) input.value = prices[s].value;
        });
    } catch (e) {}
}

function savePrices() {
    var services = [
        { key: 'appartements',   unit: 'FCFA / nuit' },
        { key: 'studios',        unit: 'FCFA / nuit' },
        { key: 'chambres',       unit: 'FCFA / nuit' },
        { key: 'suites',         unit: 'FCFA / nuit' },
        { key: 'salle-fete',     unit: 'FCFA / événement' },
        { key: 'salle-traiteur', unit: 'FCFA / événement' },
        { key: 'piscine',        unit: 'FCFA / personne' },
        { key: 'restaurant',     unit: 'FCFA / couvert' },
        { key: 'voitures',       unit: 'FCFA / jour' }
    ];

    var stored  = {};
    var prixPHP = {};

    services.forEach(function (s) {
        var input = document.getElementById('price-' + s.key);
        if (!input || input.value.trim() === '') return;
        var val = parseInt(input.value, 10);
        if (isNaN(val) || val <= 0) return;
        stored[s.key]  = { value: val, unit: s.unit };
        prixPHP[s.key] = val;
        updatePriceDisplay(s.key, val, s.unit);
    });

    /* Sauvegarder localStorage */
    localStorage.setItem(LS_PRICES, JSON.stringify(stored));

    /* Essayer PHP */
    fetch(PHP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'admin_prix', prix: prixPHP })
    })
    .then(function (r) { return r.json(); })
    .then(function (data) {
        showToast(data.success ? '✦ Prix enregistrés (serveur + local)' : '✦ Prix enregistrés localement');
    })
    .catch(function () {
        showToast('✦ Prix enregistrés localement');
    });
}

function updatePriceDisplay(service, value, unit) {
    var priceKey = service === 'salle-traiteur' ? 'salle-fete' : service;
    var el = document.getElementById('display-price-' + priceKey);
    if (!el) return;

    var formatted = formatPrice(value);

    if (service === 'salle-traiteur') {
        var existing = el.querySelector('.price-traiteur');
        if (!existing) {
            existing = document.createElement('div');
            existing.className = 'price-traiteur';
            existing.style.cssText = 'margin-top:4px;font-size:0.72rem;color:var(--color-gray);';
            el.appendChild(existing);
        }
        existing.innerHTML = 'Avec traiteur : <span style="color:var(--color-gold);font-weight:600;">' + formatted + ' FCFA</span>';
    } else {
        el.innerHTML =
            '<span class="price-value">' + formatted + '</span>' +
            '<span class="price-unit"> FCFA — ' + (unit || '') + '</span>';
    }
}

function formatPrice(num) {
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}


/* ================================================================
   PHOTOS — Upload et galerie
================================================================ */

function loadPhotosDisplay() {
    /* 1. Depuis localStorage d'abord (rapide) */
    loadPhotosFromStorage();

    /* 2. Puis depuis PHP */
    fetch(PHP_URL + '?action=get_photos')
        .then(function (r) { return r.json(); })
        .then(function (data) {
            if (data.success && data.data && data.data.photos) {
                var photos = data.data.photos;
                Object.keys(photos).forEach(function (service) {
                    var urls = photos[service].map(function (p) { return p.url; });
                    photosData[service] = urls;
                    renderServiceGallery(service);
                });
            }
        })
        .catch(function () {});
}

function loadPhotosFromStorage() {
    try {
        var saved = localStorage.getItem(LS_PHOTOS);
        if (!saved) return;
        photosData = JSON.parse(saved);
        Object.keys(photosData).forEach(function (s) { renderServiceGallery(s); });
    } catch (e) {}
}

function savePhotosToStorage() {
    localStorage.setItem(LS_PHOTOS, JSON.stringify(photosData));
}

function handlePhotoUpload(event) {
    var files   = event.target.files;
    var service = document.getElementById('photoServiceSelect').value;
    if (!service) { showToast('⚠ Choisissez un service d\'abord'); event.target.value = ''; return; }
    if (!files || files.length === 0) return;

    var current   = photosData[service] ? photosData[service].length : 0;
    var remaining = 20 - current;
    if (remaining <= 0) { showToast('⚠ Limite de 20 photos atteinte'); return; }

    Array.from(files).slice(0, remaining).forEach(function (file) {
        if (!file.type.startsWith('image/')) return;
        var reader = new FileReader();
        reader.onload = function (e) {
            var b64 = e.target.result;
            if (!photosData[service]) photosData[service] = [];
            photosData[service].push(b64);
            renderAdminPhotoPreview(service, b64, photosData[service].length - 1);
        };
        reader.readAsDataURL(file);
    });

    showToast('✦ Photos chargées — cliquez "Enregistrer"');
}

function uploadPhotos() {
    var service = document.getElementById('photoServiceSelect').value;
    if (!service) { showToast('⚠ Choisissez un service'); return; }
    if (!photosData[service] || photosData[service].length === 0) { showToast('⚠ Aucune photo'); return; }
    savePhotosToStorage();
    renderServiceGallery(service);
    showToast('✦ Photos enregistrées pour ' + getServiceLabel(service));
}

function renderAdminPhotoPreview(service, base64, index) {
    var preview = document.getElementById('photoPreviewGrid');
    if (!preview) return;
    var item   = document.createElement('div');
    item.className = 'admin-photo-preview-item';
    var img    = document.createElement('img');
    img.src    = base64;
    var delBtn = document.createElement('button');
    delBtn.className = 'admin-photo-delete';
    delBtn.innerHTML = '✕';
    delBtn.onclick = function () {
        if (photosData[service]) photosData[service].splice(index, 1);
        savePhotosToStorage();
        renderServiceGallery(service);
        item.remove();
    };
    item.appendChild(img);
    item.appendChild(delBtn);
    preview.appendChild(item);
}

function deletePhoto(service, index) {
    if (photosData[service]) photosData[service].splice(index, 1);
    savePhotosToStorage();
    renderServiceGallery(service);
}

function renderServiceGallery(service) {
    var photos  = photosData[service];
    var mainEl  = document.getElementById('gallery-main-' + service);
    var thumbEl = document.getElementById('gallery-thumbs-' + service);
    if (!mainEl || !photos || photos.length === 0) return;

    mainEl.innerHTML = '';
    var mainImg = document.createElement('img');
    mainImg.src = photos[0];
    mainImg.alt = getServiceLabel(service);
    mainImg.style.cssText = 'width:100%;height:100%;object-fit:cover;transition:transform 0.6s ease;';
    mainEl.appendChild(mainImg);

    if (thumbEl) {
        thumbEl.innerHTML = '';
        photos.forEach(function (src, i) {
            var thumb = document.createElement('img');
            thumb.src = src;
            thumb.className = 'gallery-thumb' + (i === 0 ? ' active' : '');
            thumb.addEventListener('click', function () {
                mainImg.src = src;
                thumbEl.querySelectorAll('.gallery-thumb').forEach(function (t) { t.classList.remove('active'); });
                thumb.classList.add('active');
            });
            thumbEl.appendChild(thumb);
        });
    }
}

function getServiceLabel(key) {
    var labels = {
        'appartements': 'Appartements Meublés', 'studios': 'Studios Meublés',
        'chambres': 'Chambres Meublées', 'suites': 'Suites de Luxe',
        'salle-fete': 'Salle de Fête', 'piscine': 'Piscine',
        'restaurant': 'Restaurant', 'voitures': 'Location de Voitures'
    };
    return labels[key] || key;
}

document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'photoServiceSelect') {
        var service = e.target.value;
        var preview = document.getElementById('photoPreviewGrid');
        if (preview) preview.innerHTML = '';
        if (service && photosData[service]) {
            photosData[service].forEach(function (src, i) { renderAdminPhotoPreview(service, src, i); });
        }
    }
});


/* ================================================================
   ADMIN — Modal et Panel
================================================================ */

var adminClickCount = 0;
var adminClickTimer = null;

function initAdminClickCounter() {
    var trigger = document.getElementById('adminTrigger');
    if (!trigger) return;
    trigger.addEventListener('click', function (e) {
        e.preventDefault();
        adminClickCount++;
        clearTimeout(adminClickTimer);
        adminClickTimer = setTimeout(function () { adminClickCount = 0; }, 3000);
        if (adminClickCount >= 5) {
            adminClickCount = 0;
            if (sessionStorage.getItem('adminLoggedIn') === 'true') openAdminPanel();
            else openAdminModal();
        }
    });
}

function openAdminModal() {
    var modal = document.getElementById('adminModal');
    if (!modal) return;
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    var u = document.getElementById('adminUsername');
    var p = document.getElementById('adminPassword');
    var err = document.getElementById('adminError');
    if (u) u.value = '';
    if (p) p.value = '';
    if (err) err.style.display = 'none';
    setTimeout(function () { if (u) u.focus(); }, 100);
}

function closeAdminModal() {
    var modal = document.getElementById('adminModal');
    if (modal) { modal.style.display = 'none'; document.body.style.overflow = ''; }
}

function adminLogin() {
    var username = (document.getElementById('adminUsername').value || '').trim();
    var password = (document.getElementById('adminPassword').value || '').trim();
    var errDiv   = document.getElementById('adminError');

    if (username === 'admin' && password === '12345') {
        sessionStorage.setItem('adminLoggedIn', 'true');
        closeAdminModal();
        openAdminPanel();
        showToast('✦ Connexion administrateur réussie');
    } else {
        if (errDiv) errDiv.style.display = 'flex';
        var box = document.querySelector('.admin-modal-box');
        if (box) {
            box.style.animation = 'none';
            box.offsetHeight;
            box.style.animation = 'shake 0.4s ease';
        }
    }
}

document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeAdminModal(); closeMobileMenu(); }
    var modal = document.getElementById('adminModal');
    if (modal && modal.style.display !== 'none' && e.key === 'Enter') adminLogin();
});

function openAdminPanel() {
    var panel = document.getElementById('adminPanel');
    if (!panel) return;
    panel.style.display = 'block';
    document.body.style.paddingTop = (panel.offsetHeight + 10) + 'px';
    loadAllReservations();
    rafraichirStatsAdmin();
    loadPricesIntoAdmin();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function adminLogout() {
    sessionStorage.removeItem('adminLoggedIn');
    var panel = document.getElementById('adminPanel');
    if (panel) { panel.style.display = 'none'; document.body.style.paddingTop = ''; }
    showToast('Déconnexion effectuée');
}

window.addEventListener('load', function () {
    if (sessionStorage.getItem('adminLoggedIn') === 'true') openAdminPanel();
});

function showAdminTab(tabName) {
    document.querySelectorAll('.admin-tab-content').forEach(function (c) { c.classList.remove('active'); });
    document.querySelectorAll('.admin-tab').forEach(function (t) { t.classList.remove('active'); });
    var content = document.getElementById('adminTab-' + tabName);
    if (content) content.classList.add('active');
    var btn = document.querySelector('[onclick="showAdminTab(\'' + tabName + '\')"]');
    if (btn) btn.classList.add('active');
    if (tabName === 'reservations') loadAllReservations();
    if (tabName === 'stats') rafraichirStatsAdmin();
}


/* ================================================================
   PRELOADER
================================================================ */
function initPreloader() {
    var preloader = document.getElementById('preloader');
    if (!preloader) return;
    window.addEventListener('load', function () {
        setTimeout(function () {
            preloader.classList.add('hidden');
            setTimeout(function () { if (preloader.parentNode) preloader.parentNode.removeChild(preloader); }, 900);
        }, 1200);
    });
}


/* ================================================================
   CURSEUR PERSONNALISÉ
================================================================ */
function initCursor() {
    if (window.matchMedia('(max-width: 1024px)').matches || 'ontouchstart' in window) return;
    var dot  = document.getElementById('cursorDot');
    var ring = document.getElementById('cursorRing');
    if (!dot || !ring) return;
    var mx = 0, my = 0, rx = 0, ry = 0;
    document.addEventListener('mousemove', function (e) {
        mx = e.clientX; my = e.clientY;
        dot.style.left = mx + 'px'; dot.style.top = my + 'px';
    });
    (function animRing() {
        rx += (mx - rx) * 0.12; ry += (my - ry) * 0.12;
        ring.style.left = rx + 'px'; ring.style.top = ry + 'px';
        requestAnimationFrame(animRing);
    })();
}


/* ================================================================
   NAVBAR
================================================================ */
function initNavbar() {
    var header = document.getElementById('mainHeader');
    if (!header) return;
    window.addEventListener('scroll', function () {
        if (window.scrollY > 80) header.classList.add('scrolled');
        else header.classList.remove('scrolled');
        var btn = document.getElementById('scrollTopBtn');
        if (btn) {
            if (window.scrollY > 400) btn.classList.add('visible');
            else btn.classList.remove('visible');
        }
    });
}

function toggleMobileMenu() {
    var navLinks  = document.getElementById('navLinks');
    var hamburger = document.getElementById('navHamburger');
    if (!navLinks) return;
    if (navLinks.classList.contains('open')) { closeMobileMenu(); return; }
    navLinks.classList.add('open');
    if (hamburger) hamburger.classList.add('active');
    document.body.style.overflow = 'hidden';
}

function closeMobileMenu() {
    var navLinks  = document.getElementById('navLinks');
    var hamburger = document.getElementById('navHamburger');
    if (navLinks)  navLinks.classList.remove('open');
    if (hamburger) hamburger.classList.remove('active');
    document.body.style.overflow = '';
}

document.addEventListener('click', function (e) {
    var navLinks  = document.getElementById('navLinks');
    var hamburger = document.getElementById('navHamburger');
    if (navLinks && navLinks.classList.contains('open')) {
        if (!navLinks.contains(e.target) && hamburger && !hamburger.contains(e.target)) closeMobileMenu();
    }
});


/* ================================================================
   SMOOTH SCROLL
================================================================ */
document.addEventListener('click', function (e) {
    var link = e.target.closest('a[href^="#"]');
    if (!link) return;
    var href = link.getAttribute('href');
    if (href === '#') return;
    var target = document.querySelector(href);
    if (target) {
        e.preventDefault();
        var headerH = (document.getElementById('mainHeader') || {}).offsetHeight || 80;
        var adminH  = 0;
        var panel   = document.getElementById('adminPanel');
        if (panel && panel.style.display !== 'none') adminH = panel.offsetHeight;
        var top = target.getBoundingClientRect().top + window.pageYOffset - headerH - adminH - 20;
        window.scrollTo({ top: top, behavior: 'smooth' });
        closeMobileMenu();
    }
});


/* ================================================================
   BOUTONS RÉSERVER — Pré-remplir le formulaire
================================================================ */
function initServiceButtons() {
    document.querySelectorAll('.service-book-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var serviceName = btn.getAttribute('data-service');
            if (!serviceName) return;
            var select = document.getElementById('resService');
            if (select) {
                for (var i = 0; i < select.options.length; i++) {
                    if (select.options[i].value === serviceName ||
                        select.options[i].value.indexOf(serviceName.split(' ')[0]) !== -1) {
                        select.selectedIndex = i;
                        break;
                    }
                }
            }
            var form = document.getElementById('reservation');
            if (form) form.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    });
}


/* ================================================================
   PARTICULES HERO
================================================================ */
function initParticles() {
    var container = document.getElementById('heroParticles');
    if (!container) return;
    var count = window.innerWidth < 768 ? 15 : 35;
    for (var i = 0; i < count; i++) {
        var p = document.createElement('div');
        p.className = 'particle';
        var size = Math.random() * 3 + 1;
        p.style.cssText =
            'width:' + size + 'px;height:' + size + 'px;' +
            'left:' + (Math.random() * 100) + '%;' +
            '--duration:' + (Math.random() * 10 + 6) + 's;' +
            '--delay:' + (Math.random() * 8) + 's;' +
            '--x-drift:' + ((Math.random() - 0.5) * 100) + 'px;opacity:0;';
        container.appendChild(p);
    }
}


/* ================================================================
   SCROLL REVEAL
================================================================ */
function initScrollReveal() {
    var selectors = ['.service-card','.about-grid','.about-number','.section-header',
                     '.location-address-card','.contact-card','.reservation-form-card',
                     '.reservation-text','.footer-col'];
    selectors.forEach(function (s) {
        document.querySelectorAll(s).forEach(function (el, i) {
            el.classList.add('reveal');
            if (i < 4) el.classList.add('reveal-delay-' + (i + 1));
        });
    });
    var obs = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
            if (entry.isIntersecting) { entry.target.classList.add('visible'); obs.unobserve(entry.target); }
        });
    }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });
    document.querySelectorAll('.reveal').forEach(function (el) { obs.observe(el); });
}


/* ================================================================
   SCROLL TOP & TOAST
================================================================ */
function initScrollTopBtn() {}

function scrollToTop() { window.scrollTo({ top: 0, behavior: 'smooth' }); }

var toastTimer = null;
function showToast(message) {
    var toast = document.getElementById('toastNotif');
    var msgEl = document.getElementById('toastMessage');
    if (!toast || !msgEl) return;
    msgEl.textContent = message;
    toast.style.display = 'flex';
    requestAnimationFrame(function () { requestAnimationFrame(function () { toast.classList.add('show'); }); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
        toast.classList.remove('show');
        setTimeout(function () { toast.style.display = 'none'; }, 500);
    }, 3000);
}


/* ================================================================
   COMPTEUR DE VISITES
================================================================ */
function trackVisit() {
    if (sessionStorage.getItem('visited')) return;
    sessionStorage.setItem('visited', '1');
    var v = parseInt(localStorage.getItem(LS_VISITS) || '0', 10) + 1;
    localStorage.setItem(LS_VISITS, v.toString());
    setText('visitCount', v);
    setText('statVisits', v);

    /* Aussi côté PHP */
    fetch(PHP_URL, { method: 'POST', body: new URLSearchParams({ action: 'compter_visite' }) })
        .then(function (r) { return r.json(); })
        .then(function (data) {
            if (data.success && data.data) { setText('visitCount', data.data.total); setText('statVisits', data.data.total); }
        })
        .catch(function () {});
}


/* ================================================================
   WHATSAPP — Mise à jour dynamique depuis SITE_CONFIG
================================================================ */
function updateWhatsAppLinks() {
    if (typeof SITE_CONFIG === 'undefined') return;
    var numero = SITE_CONFIG.whatsapp;
    if (!numero || numero.indexOf('XXX') !== -1) return;

    document.querySelectorAll('a[href*="wa.me"]').forEach(function (link) {
        var href = link.getAttribute('href');
        var textPart = href.indexOf('?text=') !== -1 ? href.substring(href.indexOf('?text=')) : '';
        link.setAttribute('href', 'https://wa.me/' + numero + textPart);
        if (link.textContent.indexOf('XXX') !== -1) link.textContent = '+' + numero;
    });
}


/* ================================================================
   UTILITAIRES
================================================================ */
function setText(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = value;
}

function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
              .replace(/"/g,'&quot;').replace(/'/g,'&#039;');
}

/* Animation shake pour le modal admin */
(function () {
    var s = document.createElement('style');
    s.textContent = '@keyframes shake{0%,100%{transform:translateX(0)}15%{transform:translateX(-8px)}30%{transform:translateX(8px)}45%{transform:translateX(-6px)}60%{transform:translateX(6px)}75%{transform:translateX(-3px)}90%{transform:translateX(3px)}}';
    document.head.appendChild(s);
})();

/* Responsive : fermer menu si on redimensionne */
window.addEventListener('resize', function () {
    if (window.innerWidth > 1024) closeMobileMenu();
    var panel = document.getElementById('adminPanel');
    if (panel && panel.style.display !== 'none') document.body.style.paddingTop = (panel.offsetHeight + 10) + 'px';
});

/* Désactiver clic droit sur images */
document.addEventListener('contextmenu', function (e) { if (e.target.tagName === 'IMG') e.preventDefault(); });

/* ================================================================
   FIN — Luxe Apartment by Résidence Meli
================================================================ */