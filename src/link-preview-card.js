/**
 * LinkPreviewCard
 * ----------------
 * Petit plugin JS vanilla, 100% autonome : affiche une bulle (avatar +
 * nom + sous-titre) au survol d'un lien, via des data-attributs.
 * Le style est injecté par le plugin lui-même (un seul <style> ajouté
 * une fois dans le <head>) : aucun fichier CSS à lier.
 * Désactivé automatiquement sur mobile / tactile (pas de "hover" fiable).
 *
 * Utilisation minimale :
 *   <a href="..." data-card-title="Maimy" data-card-image="/img/maimy.jpg" data-card-subtitle="YouTube">...</a>
 *   <script src="link-preview-card.js"></script>
 *   <script>new LinkPreviewCard().init();</script>
 *
 * Data-attributs supportés sur le lien :
 *   data-card-title    (texte principal, ex: nom de la chaîne)
 *   data-card-image    (URL de l'avatar / photo de profil)
 *   data-card-subtitle (texte secondaire, ex: "YouTube")
 *   data-card-desc     (description courte, optionnelle)
 *
 * ---------------------------------------------------------------------
 * Organisation du fichier (pensée pour le test unitaire) :
 *   1. Style injecté (CSS_TEXT + injectStyles)
 *   2. Fonctions PURES (aucun DOM, aucun effet de bord) : orientation,
 *      positionnement, fusion d'options, garde-fous de survol...
 *   3. Fonctions "cache" (sessionStorage, effets de bord isolés et
 *      protégés par try/catch)
 *   4. Fonctions DOM courtes, à responsabilité unique (une seule tâche :
 *      afficher l'image, afficher le repli, remplir le texte...)
 *   5. Classe LinkPreviewCard : ses méthodes ne font qu'ORCHESTRER les
 *      fonctions ci-dessus, elles ne portent quasiment aucune logique
 *      propre. Chaque fonction ci-dessus est exposée en statique sur
 *      LinkPreviewCard pour pouvoir être testée indépendamment du DOM
 *      réel (jsdom) ou avec de simples objets/mocks.
 * ---------------------------------------------------------------------
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LinkPreviewCard = factory();
  }
}(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  // =======================================================================
  // 1. STYLE INJECTÉ (palette douce / rêveuse, sans traits noirs)
  // =======================================================================

  var STYLE_ELEMENT_ID = 'lpc-injected-styles';

  var CSS_TEXT = [
    '.lpc-card {',
    '  position: absolute;',
    '  top: 0;',
    '  left: 0;',
    '  z-index: 9999;',
    '  display: none;',
    '  flex-direction: column;',
    '  align-items: center;',
    '  width: 208px;',
    '  box-sizing: border-box;',
    '  padding: 20px 16px 16px;',
    '  border-radius: 22px;',
    '  background: linear-gradient(160deg, #fdf4ff 0%, #f2f4ff 55%, #eefcf7 100%);',
    '  box-shadow: 0 14px 34px rgba(148, 130, 255, 0.20), 0 2px 8px rgba(148, 130, 255, 0.10);',
    '  border: 1px solid rgba(255, 255, 255, 0.7);',
    '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;',
    '  opacity: 0;',
    '  transform: translateY(6px) scale(0.97);',
    '  transition: opacity 160ms ease, transform 160ms ease;',
    '  pointer-events: none;',
    '}',
    '.lpc-card.lpc-visible {',
    '  opacity: 1;',
    '  transform: translateY(0) scale(1);',
    '  pointer-events: auto;',
    '}',
    '.lpc-card::after {',
    '  content: "";',
    '  position: absolute;',
    '  left: var(--lpc-tail-left, 50%);',
    '  width: 16px;',
    '  height: 16px;',
    '  background: #f0eefc;',
    '  border-radius: 4px;',
    '  transform: translateX(-50%) rotate(45deg);',
    '  box-shadow: 3px 3px 8px rgba(148, 130, 255, 0.12);',
    '}',
    '.lpc-card[data-placement="bottom"]::after {',
    '  top: -8px;', /* la card est sous le lien -> la pointe remonte vers lui */
    '}',
    '.lpc-card[data-placement="top"]::after {',
    '  bottom: -8px;', /* la card est au-dessus du lien -> la pointe descend vers lui */
    '}',
    '.lpc-avatar {',
    '  position: relative;',
    '  width: 104px;',
    '  height: 104px;',
    '  flex: 0 0 auto;',
    '  margin-bottom: 12px;',
    '  border-radius: 50%;',
    '  overflow: hidden;',
    '  background: #ffffff;',
    '  box-shadow: 0 0 0 5px rgba(255, 255, 255, 0.85), 0 8px 20px rgba(148, 130, 255, 0.28);',
    '  transition: width 140ms ease, height 140ms ease, border-radius 140ms ease;',
    '}',
    /* Portrait très vertical : on sort du cercle strict pour un format
       "badge" plus haut que large, ce qui réduit le zoom de object-fit
       et évite de couper le visage (cf. rendu IMDB à corriger). */
    '.lpc-card[data-avatar-orientation="portrait"] .lpc-avatar {',
    '  width: 100px;',
    '  height: 132px;',
    '  border-radius: 30px;',
    '}',
    /* Paysage large : légère variante, plus basse que haute, cohérente
       avec le crop object-position appliqué plus bas. */
    '.lpc-card[data-avatar-orientation="landscape"] .lpc-avatar {',
    '  width: 112px;',
    '  height: 92px;',
    '  border-radius: 24px;',
    '}',
    '.lpc-avatar-img {',
    '  width: 100%;',
    '  height: 100%;',
    '  object-fit: cover;',
    '  object-position: center center;',
    '  display: none;',
    '}',
    /* Portrait : on ancre le crop vers le haut pour garder le visage
       plutôt que de centrer brutalement (qui coupe souvent le front). */
    '.lpc-card[data-avatar-orientation="portrait"] .lpc-avatar-img {',
    '  object-position: center 15%;',
    '}',
    /* Paysage très large : on ancre légèrement vers le haut aussi,
       les sujets étant rarement collés au bord inférieur du cadre. */
    '.lpc-card[data-avatar-orientation="landscape"] .lpc-avatar-img {',
    '  object-position: center 35%;',
    '}',
    '.lpc-avatar-fallback {',
    '  width: 100%;',
    '  height: 100%;',
    '  display: none;',
    '  align-items: center;',
    '  justify-content: center;',
    '  font-size: 36px;',
    '  font-weight: 700;',
    '  color: #ffffff;',
    '  background: linear-gradient(135deg, #c4b5fd, #93c5fd);',
    '  transition: opacity 120ms ease;',
    '}',
    /* État de chargement : le fallback (lettre) sert aussi de placeholder
       pendant le fetch de la nouvelle image, légèrement estompé pour
       signaler "en cours" sans figer sur une lettre à pleine opacité. */
    '.lpc-avatar-fallback.lpc-loading {',
    '  opacity: 0.55;',
    '}',
    '.lpc-body {',
    '  text-align: center;',
    '  max-width: 100%;',
    '}',
    '.lpc-title {',
    '  font-size: 15.5px;',
    '  font-weight: 700;',
    '  color: #4c3b6b;',
    '  line-height: 1.3;',
    '  white-space: nowrap;',
    '  overflow: hidden;',
    '  text-overflow: ellipsis;',
    '}',
    '.lpc-subtitle {',
    '  margin-top: 3px;',
    '  font-size: 11px;',
    '  font-weight: 600;',
    '  color: #ec7fb3;',
    '  text-transform: uppercase;',
    '  letter-spacing: 0.06em;',
    '}',
    '.lpc-desc {',
    '  margin-top: 9px;',
    '  font-size: 12.5px;',
    '  line-height: 1.4;',
    '  color: #8b81a8;',
    '}',
    /* -------------------------------------------------------------- */
    /* Style des liens porteurs d'une card : on veut qu'ils se          */
    /* distinguent d'un lien "normal" du site (affordance visuelle),    */
    /* dans la même palette douce que les cards (violet/rose), sans     */
    /* dépendre d'une classe ajoutée manuellement par l'intégrateur --  */
    /* on cible directement les data-attributs utilisés par le plugin.  */
    'a[data-card-title], a[data-card-image] {',
    '  position: relative;',
    '  color: inherit;',
    '  text-decoration: none;',
    '  background-image: linear-gradient(90deg, #c4b5fd, #ec7fb3);',
    '  background-repeat: no-repeat;',
    '  background-position: 0 100%;',
    '  background-size: 100% 1px;',
    '  padding-bottom: 1px;',
    '  transition: background-size 160ms ease, color 160ms ease;',
    '}',
    /* petit indicateur qui rappelle visuellement l'avatar de la card */
    'a[data-card-title]::after, a[data-card-image]::after {',
    '  content: "";',
    '  display: inline-block;',
    '  width: 5px;',
    '  height: 5px;',
    '  margin-left: 4px;',
    '  margin-bottom: 2px;',
    '  border-radius: 50%;',
    '  background: linear-gradient(135deg, #c4b5fd, #93c5fd);',
    '  vertical-align: middle;',
    '  opacity: 0.75;',
    '  transition: opacity 160ms ease, transform 160ms ease;',
    '}',
    /* survol direct du lien : renforce le dégradé + l'indicateur */
    'a[data-card-title]:hover, a[data-card-image]:hover {',
    '  background-size: 100% 2px;',
    '}',
    'a[data-card-title]:hover::after, a[data-card-image]:hover::after {',
    '  opacity: 1;',
    '  transform: scale(1.3);',
    '}',
    /* état actif : posé/retiré par le plugin tant que la card associée */
    /* est affichée (y compris quand la souris est passée sur la card   */
    /* elle-même) -- garde le lien visuellement "connecté" à sa card.   */
    'a[data-card-title].lpc-link-active, a[data-card-image].lpc-link-active {',
    '  color: #6d5bd0;',
    '  background-size: 100% 2px;',
    '}',
    'a[data-card-title].lpc-link-active::after, a[data-card-image].lpc-link-active::after {',
    '  opacity: 1;',
    '  transform: scale(1.3);',
    '}'
  ].join('\n');

  /**
   * Injecte le <style> du plugin une seule fois dans le document donné.
   */
  function injectStyles(doc) {
    doc = doc || (typeof document !== 'undefined' ? document : null);
    if (!doc || doc.getElementById(STYLE_ELEMENT_ID)) {
      return;
    }
    var style = doc.createElement('style');
    style.id = STYLE_ELEMENT_ID;
    style.textContent = CSS_TEXT;
    doc.head.appendChild(style);
  }

  // =======================================================================
  // 2. FONCTIONS PURES — aucun DOM, aucun effet de bord, faciles à tester
  //    avec de simples valeurs/objets (pas besoin de jsdom).
  // =======================================================================

  /**
   * Détermine si l'appareil courant permet un vrai survol à la souris.
   */
  function isHoverCapable(win) {
    win = win || (typeof window !== 'undefined' ? window : null);
    if (!win || !win.matchMedia) {
      return false;
    }
    return win.matchMedia('(hover: hover) and (pointer: fine)').matches;
  }

  /**
   * Classe une image en 'portrait' / 'landscape' / 'square' à partir de
   * ses dimensions naturelles.
   */
  function classifyOrientation(width, height, tolerance) {
    tolerance = typeof tolerance === 'number' ? tolerance : 0.08;
    if (!width || !height) {
      return 'square';
    }
    var ratio = width / height;
    if (Math.abs(ratio - 1) <= tolerance) {
      return 'square';
    }
    return ratio > 1 ? 'landscape' : 'portrait';
  }

  /**
   * Construit l'entrée de cache correspondant à une image chargée avec
   * succès (orientation calculée à partir de ses dimensions naturelles).
   */
  function buildAvatarCacheEntry(naturalWidth, naturalHeight, tolerance) {
    return { ok: true, orientation: classifyOrientation(naturalWidth, naturalHeight, tolerance) };
  }

  /**
   * Calcule la position de la card par rapport au lien survolé, en
   * évitant de sortir de l'écran.
   *
   * @param {{top:number,bottom:number,left:number,right:number,width:number}} triggerRect
   * @param {{width:number,height:number}} cardSize
   * @param {{width:number,height:number}} viewport
   * @param {number} offset
   */
  function computePosition(triggerRect, cardSize, viewport, offset) {
    offset = typeof offset === 'number' ? offset : 12;

    var triggerCenter = triggerRect.left + triggerRect.width / 2;
    var left = triggerCenter - cardSize.width / 2;

    if (left + cardSize.width > viewport.width - offset) {
      left = viewport.width - cardSize.width - offset;
    }
    if (left < offset) {
      left = offset;
    }

    var placement = 'bottom';
    var top = triggerRect.bottom + offset;

    if (top + cardSize.height > viewport.height) {
      var topAbove = triggerRect.top - cardSize.height - offset;
      if (topAbove >= offset) {
        top = topAbove;
        placement = 'top';
      }
    }

    var minTail = 18;
    var maxTail = cardSize.width - 18;
    var tailLeft = triggerCenter - left;
    if (tailLeft < minTail) {
      tailLeft = minTail;
    }
    if (tailLeft > maxTail) {
      tailLeft = maxTail;
    }

    return { top: top, left: left, placement: placement, tailLeft: tailLeft };
  }

  /**
   * Choisit, parmi les rects renvoyés par getClientRects(), celui qui
   * correspond réellement à la ligne survolée par le curseur (un lien
   * inline qui wrap sur plusieurs lignes renvoie sinon une boîte
   * englobante fausse via getBoundingClientRect()).
   */
  function pickRectForPointer(target, pointerY) {
    var rects = target.getClientRects ? target.getClientRects() : null;

    if (!rects || rects.length === 0) {
      return target.getBoundingClientRect();
    }
    if (rects.length === 1) {
      return rects[0];
    }
    if (typeof pointerY !== 'number') {
      return rects[0];
    }

    var i;
    for (i = 0; i < rects.length; i++) {
      if (pointerY >= rects[i].top && pointerY <= rects[i].bottom) {
        return rects[i];
      }
    }

    var closest = rects[0];
    var best = Math.abs((rects[0].top + rects[0].bottom) / 2 - pointerY);
    for (i = 1; i < rects.length; i++) {
      var d = Math.abs((rects[i].top + rects[i].bottom) / 2 - pointerY);
      if (d < best) {
        best = d;
        closest = rects[i];
      }
    }
    return closest;
  }

  /**
   * Lit les data-attributs d'un lien et retourne un objet de contenu simple.
   */
  function readCardData(target) {
    var title = target.getAttribute('data-card-title');
    if (!title) {
      title = (target.textContent || '').trim();
    }
    return {
      title: title,
      image: target.getAttribute('data-card-image') || '',
      subtitle: target.getAttribute('data-card-subtitle') || '',
      desc: target.getAttribute('data-card-desc') || ''
    };
  }

  /**
   * Première lettre visible d'un titre, utilisée comme avatar de repli.
   */
  function initialOf(title) {
    var trimmed = (title || '').trim();
    return trimmed ? trimmed.charAt(0).toUpperCase() : '?';
  }

  /**
   * Fusionne deux objets d'options à plat (overrides > defaults),
   * sans muter aucun des deux arguments.
   */
  function mergeOptions(defaults, overrides) {
    var result = {};
    var key;
    for (key in defaults) {
      if (Object.prototype.hasOwnProperty.call(defaults, key)) {
        result[key] = defaults[key];
      }
    }
    if (overrides) {
      for (key in overrides) {
        if (Object.prototype.hasOwnProperty.call(overrides, key)) {
          result[key] = overrides[key];
        }
      }
    }
    return result;
  }

  /**
   * Garde-fou du survol : faut-il ignorer cet événement mouseover ?
   * (pas de cible correspondant au sélecteur, ou déjà sur la même cible)
   */
  function shouldIgnoreHover(target, currentTarget) {
    return !target || target === currentTarget;
  }

  /**
   * Sur mouseout : la souris est-elle en fait restée "à l'intérieur"
   * logique du lien ou de la card (donc pas une vraie sortie) ?
   */
  function isStillInsideOnMouseOut(relatedTarget, target, card) {
    if (!relatedTarget) {
      return false;
    }
    if (target && target.contains(relatedTarget)) {
      return true;
    }
    return !!(card && card.contains(relatedTarget));
  }

  /**
   * Construit un objet {width, height} de viewport à partir d'un objet
   * window-like (window par défaut). Isolé pour rester testable avec un
   * simple mock {innerWidth, innerHeight}.
   */
  function getViewportSize(win) {
    win = win || (typeof window !== 'undefined' ? window : null);
    return {
      width: win ? win.innerWidth : 0,
      height: win ? win.innerHeight : 0
    };
  }

  // =======================================================================
  // 3. CACHE (sessionStorage) — effets de bord isolés et protégés
  // =======================================================================
  //
  // On ne met PAS les octets de l'image en cache ici (ça nécessiterait de
  // dessiner l'image dans un <canvas> pour en extraire un data URI, ce qui
  // échoue avec une erreur de sécurité "tainted canvas" sur la plupart des
  // CDN d'avatars qui n'envoient pas d'en-tête CORS Access-Control-Allow-
  // Origin). On met en cache uniquement le RÉSULTAT (succès/échec +
  // orientation détectée) pour une URL donnée, le temps de la session.

  var CACHE_KEY_PREFIX = 'lpc:img:';

  /** Construit la clé de stockage pour une URL d'image donnée. */
  function buildCacheKey(url) {
    return CACHE_KEY_PREFIX + url;
  }

  /** JSON.parse défensif : ne lève jamais, retourne null en cas d'échec. */
  function safeJsonParse(raw) {
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  /**
   * Retourne le sessionStorage si disponible et réellement utilisable,
   * sinon null (SSR, navigation privée stricte, stockage désactivé...).
   */
  function getSessionStore() {
    try {
      if (typeof sessionStorage === 'undefined' || !sessionStorage) {
        return null;
      }
      var probeKey = CACHE_KEY_PREFIX + '__probe__';
      sessionStorage.setItem(probeKey, '1');
      sessionStorage.removeItem(probeKey);
      return sessionStorage;
    } catch (e) {
      return null;
    }
  }

  /**
   * Lit le résultat en cache pour une URL d'image donnée.
   * Retourne { ok: true, orientation: string } | { ok: false } | null.
   */
  function readImageCache(url) {
    var store = getSessionStore();
    if (!store || !url) {
      return null;
    }
    try {
      return safeJsonParse(store.getItem(buildCacheKey(url)));
    } catch (e) {
      return null;
    }
  }

  /**
   * Écrit le résultat de chargement d'une URL d'image dans le cache.
   * Échoue silencieusement (quota dépassé, stockage désactivé...).
   */
  function writeImageCache(url, entry) {
    var store = getSessionStore();
    if (!store || !url) {
      return;
    }
    try {
      store.setItem(buildCacheKey(url), JSON.stringify(entry));
    } catch (e) {
      // quota dépassé ou stockage restreint -> on continue sans cache
    }
  }

  // =======================================================================
  // 4. FONCTIONS DOM — chacune fait UNE seule chose sur des éléments déjà
  //    résolus (aucune ne va chercher elle-même les éléments dans le
  //    document ; elles reçoivent un objet `elements` déjà construit par
  //    queryCardElements). Ça les rend testables avec de faux objets
  //    {style:{}, classList:{...}} sans dépendre d'un vrai DOM.
  // =======================================================================

  /** Le HTML interne de la card (avatar + zone de texte), sans le survol/wrapper. */
  function buildCardMarkup() {
    return (
      '<div class="lpc-avatar">' +
        '<img class="lpc-avatar-img" alt="" />' +
        '<span class="lpc-avatar-fallback"></span>' +
      '</div>' +
      '<div class="lpc-body">' +
        '<div class="lpc-title"></div>' +
        '<div class="lpc-subtitle"></div>' +
        '<div class="lpc-desc"></div>' +
      '</div>'
    );
  }

  /** Regroupe les références DOM utilisées dans une card, en un seul endroit. */
  function queryCardElements(card) {
    return {
      card: card,
      img: card.querySelector('.lpc-avatar-img'),
      fallback: card.querySelector('.lpc-avatar-fallback'),
      titleEl: card.querySelector('.lpc-title'),
      subtitleEl: card.querySelector('.lpc-subtitle'),
      descEl: card.querySelector('.lpc-desc')
    };
  }

  function setCardOrientation(card, orientation) {
    card.setAttribute('data-avatar-orientation', orientation);
  }

  function clearCardOrientation(card) {
    card.removeAttribute('data-avatar-orientation');
  }

  /** Affiche l'image (déjà chargée) et masque le repli. */
  function showAvatarImage(elements) {
    elements.img.style.display = 'block';
    elements.fallback.style.display = 'none';
    elements.fallback.classList.remove('lpc-loading');
  }

  /** Affiche le repli (lettre) et masque l'image ; réinitialise l'orientation. */
  function showAvatarFallback(elements, title) {
    elements.img.style.display = 'none';
    elements.fallback.style.display = 'flex';
    elements.fallback.classList.remove('lpc-loading');
    elements.fallback.textContent = initialOf(title);
    clearCardOrientation(elements.card);
  }

  /** Bascule l'indicateur visuel "chargement en cours" sur le repli. */
  function setFallbackLoading(elements, isLoading) {
    if (isLoading) {
      elements.fallback.classList.add('lpc-loading');
    } else {
      elements.fallback.classList.remove('lpc-loading');
    }
  }

  /**
   * Réinitialisation SYNCHRONE de l'avatar, à appeler avant toute nouvelle
   * requête image. Sans ça, l'ancienne image reste affichée pendant tout
   * le chargement de la nouvelle : d'où le "flash" de l'avatar du lien
   * précédent quand on survole rapidement deux liens qui s'enchaînent.
   * On détache aussi les anciens handlers : un onload/onerror qui
   * arriverait en retard pour l'image précédente ne doit jamais toucher
   * la card une fois qu'on est passé au contenu suivant.
   */
  function resetAvatarForNewContent(elements, title) {
    elements.img.onerror = null;
    elements.img.onload = null;
    elements.img.removeAttribute('src');
    showAvatarFallback(elements, title);
  }

  /** Remplit titre / sous-titre / description (et leur visibilité). */
  function fillTextFields(elements, data) {
    elements.titleEl.textContent = data.title;
    elements.subtitleEl.textContent = data.subtitle;
    elements.subtitleEl.style.display = data.subtitle ? '' : 'none';
    elements.descEl.textContent = data.desc;
    elements.descEl.style.display = data.desc ? '' : 'none';
  }

  /**
   * Construit les handlers onload/onerror pour le chargement d'une image
   * d'avatar donnée (fonctions courtes, chacune un seul rôle : mettre à
   * jour le cache puis basculer l'affichage).
   */
  function createAvatarLoadHandlers(elements, data, options) {
    var cacheEnabled = !!options.useSessionCache;

    function onError() {
      if (cacheEnabled) {
        writeImageCache(data.image, { ok: false });
      }
      showAvatarFallback(elements, data.title);
    }

    function onLoad() {
      var entry = buildAvatarCacheEntry(
        elements.img.naturalWidth,
        elements.img.naturalHeight,
        options.orientationTolerance
      );
      if (cacheEnabled) {
        writeImageCache(data.image, entry);
      }
      setCardOrientation(elements.card, entry.orientation);
      showAvatarImage(elements);
    }

    return { onLoad: onLoad, onError: onError };
  }

  /**
   * Orchestration du chargement d'un avatar : consulte le cache pour
   * éviter de retenter une URL connue en échec, sinon attache les
   * handlers et lance la requête.
   */
  function loadAvatar(elements, data, options) {
    var cacheEnabled = !!options.useSessionCache;
    var cached = cacheEnabled ? readImageCache(data.image) : null;

    if (cached && cached.ok === false) {
      showAvatarFallback(elements, data.title);
      return;
    }

    setFallbackLoading(elements, true);
    var handlers = createAvatarLoadHandlers(elements, data, options);
    elements.img.onerror = handlers.onError;
    elements.img.onload = handlers.onLoad;
    elements.img.src = data.image;
  }

  /** Applique les styles de position calculés par computePosition() à la card. */
  function applyCardPosition(card, pos, scrollX, scrollY) {
    card.style.top = (pos.top + scrollY) + 'px';
    card.style.left = (pos.left + scrollX) + 'px';
    card.style.setProperty('--lpc-tail-left', pos.tailLeft + 'px');
    card.setAttribute('data-placement', pos.placement);
  }

  function setLinkActive(el) {
    if (el) {
      el.classList.add('lpc-link-active');
    }
  }

  function clearLinkActive(el) {
    if (el) {
      el.classList.remove('lpc-link-active');
    }
  }

  // =======================================================================
  // 5. CLASSE PRINCIPALE — chaque méthode orchestre les fonctions
  //    ci-dessus, elle ne porte quasiment aucune logique propre.
  // =======================================================================

  var DEFAULTS = {
    selector: 'a[data-card-title], a[data-card-image]',
    showDelay: 150,
    hideDelay: 120,
    offset: 12,
    orientationTolerance: 0.08,
    // '' = on ne pose PAS l'attribut referrerpolicy, on laisse le
    // comportement par défaut du navigateur. Forcer "no-referrer" casse
    // le chargement sur de nombreux CDN (YouTube, IMDB, etc.) qui
    // appliquent une protection anti-hotlink refusant les requêtes sans
    // en-tête Referer -> onerror -> repli silencieux sur la lettre.
    imgReferrerPolicy: '',
    // Cache (sessionStorage) du résultat de chargement par URL d'image,
    // pour ne pas rejouer tout le cycle repli/chargement sur un lien déjà
    // vu pendant la session. Mettre à false pour désactiver.
    useSessionCache: true,
    container: null // par défaut document.body
  };

  function LinkPreviewCard(options) {
    this.options = mergeOptions(DEFAULTS, options);

    this.card = null;
    this.currentTarget = null;
    this.showTimer = null;
    this.hideTimer = null;
    this.enabled = false;
    this._lastPointerY = null;
    this._activeLink = null;

    this._onMouseOver = this._onMouseOver.bind(this);
    this._onMouseOut = this._onMouseOut.bind(this);
    this._onCardMouseEnter = this._onCardMouseEnter.bind(this);
    this._onCardMouseLeave = this._onCardMouseLeave.bind(this);
  }

  LinkPreviewCard.prototype.init = function () {
    if (!isHoverCapable()) {
      this.enabled = false;
      return this;
    }
    this.enabled = true;
    injectStyles();
    this._buildCard();
    document.addEventListener('mouseover', this._onMouseOver);
    document.addEventListener('mouseout', this._onMouseOut);
    return this;
  };

  LinkPreviewCard.prototype.destroy = function () {
    document.removeEventListener('mouseover', this._onMouseOver);
    document.removeEventListener('mouseout', this._onMouseOut);
    clearTimeout(this.showTimer);
    clearTimeout(this.hideTimer);
    if (this.card && this.card.parentNode) {
      this.card.parentNode.removeChild(this.card);
    }
    this._clearActiveLink();
    this.card = null;
    this.currentTarget = null;
    this.enabled = false;
  };

  LinkPreviewCard.prototype._buildCard = function () {
    var card = document.createElement('div');
    card.className = 'lpc-card';
    card.setAttribute('role', 'tooltip');
    card.innerHTML = buildCardMarkup();

    card.addEventListener('mouseenter', this._onCardMouseEnter);
    card.addEventListener('mouseleave', this._onCardMouseLeave);

    if (this.options.imgReferrerPolicy) {
      var img = card.querySelector('.lpc-avatar-img');
      img.referrerPolicy = this.options.imgReferrerPolicy;
    }

    var container = this.options.container || document.body;
    container.appendChild(card);
    this.card = card;
  };

  LinkPreviewCard.prototype._onMouseOver = function (event) {
    var target = event.target.closest ? event.target.closest(this.options.selector) : null;
    if (shouldIgnoreHover(target, this.currentTarget)) {
      return;
    }

    clearTimeout(this.hideTimer);
    this.currentTarget = target;
    this._lastPointerY = typeof event.clientY === 'number' ? event.clientY : null;

    var self = this;
    clearTimeout(this.showTimer);
    this.showTimer = setTimeout(function () {
      self._show(target);
    }, this.options.showDelay);
  };

  LinkPreviewCard.prototype._onMouseOut = function (event) {
    var target = event.target.closest ? event.target.closest(this.options.selector) : null;
    if (!target) {
      return;
    }
    if (isStillInsideOnMouseOut(event.relatedTarget, target, this.card)) {
      return;
    }

    clearTimeout(this.showTimer);
    this._scheduleHide();
  };

  LinkPreviewCard.prototype._onCardMouseEnter = function () {
    clearTimeout(this.hideTimer);
  };

  LinkPreviewCard.prototype._onCardMouseLeave = function () {
    this._scheduleHide();
  };

  LinkPreviewCard.prototype._scheduleHide = function () {
    var self = this;
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(function () {
      self._hide();
    }, this.options.hideDelay);
  };

  /** Remplit la card (avatar + textes) pour le lien donné. Orchestration pure. */
  LinkPreviewCard.prototype._fillContent = function (target) {
    var data = readCardData(target);
    var elements = queryCardElements(this.card);

    resetAvatarForNewContent(elements, data.title);
    fillTextFields(elements, data);

    if (data.image) {
      loadAvatar(elements, data, this.options);
    }
  };

  /** Marque `target` comme "actif" (et retire l'état de l'ancien lien actif). */
  LinkPreviewCard.prototype._setActiveLink = function (target) {
    if (this._activeLink && this._activeLink !== target) {
      clearLinkActive(this._activeLink);
    }
    setLinkActive(target);
    this._activeLink = target;
  };

  LinkPreviewCard.prototype._clearActiveLink = function () {
    clearLinkActive(this._activeLink);
    this._activeLink = null;
  };

  LinkPreviewCard.prototype._show = function (target) {
    if (!this.card) {
      return;
    }
    this._fillContent(target);

    this.card.style.visibility = 'hidden';
    this.card.style.display = 'flex';

    // getClientRects() : un rect par ligne réellement affichée, pour ne
    // pas se faire piéger par un lien inline qui wrap sur plusieurs lignes.
    var triggerRect = pickRectForPointer(target, this._lastPointerY);
    var cardRect = this.card.getBoundingClientRect();
    var viewport = getViewportSize(window);
    var pos = computePosition(
      triggerRect,
      { width: cardRect.width, height: cardRect.height },
      viewport,
      this.options.offset
    );

    applyCardPosition(this.card, pos, window.scrollX, window.scrollY);

    this.card.style.visibility = 'visible';
    this.card.classList.add('lpc-visible');

    this._setActiveLink(target);
  };

  LinkPreviewCard.prototype._hide = function () {
    if (!this.card) {
      return;
    }
    this.card.classList.remove('lpc-visible');
    this.currentTarget = null;
    this._clearActiveLink();

    var card = this.card;
    setTimeout(function () {
      if (!card.classList.contains('lpc-visible')) {
        card.style.display = 'none';
      }
    }, 150);
  };

  // -----------------------------------------------------------------------
  // Exposées en statique : chaque fonction ci-dessus est testable seule,
  // sans instancier LinkPreviewCard ni dépendre du reste du fichier.
  // -----------------------------------------------------------------------
  LinkPreviewCard.isHoverCapable = isHoverCapable;
  LinkPreviewCard.classifyOrientation = classifyOrientation;
  LinkPreviewCard.buildAvatarCacheEntry = buildAvatarCacheEntry;
  LinkPreviewCard.computePosition = computePosition;
  LinkPreviewCard.pickRectForPointer = pickRectForPointer;
  LinkPreviewCard.readCardData = readCardData;
  LinkPreviewCard.initialOf = initialOf;
  LinkPreviewCard.mergeOptions = mergeOptions;
  LinkPreviewCard.shouldIgnoreHover = shouldIgnoreHover;
  LinkPreviewCard.isStillInsideOnMouseOut = isStillInsideOnMouseOut;
  LinkPreviewCard.getViewportSize = getViewportSize;

  LinkPreviewCard.buildCacheKey = buildCacheKey;
  LinkPreviewCard.safeJsonParse = safeJsonParse;
  LinkPreviewCard.readImageCache = readImageCache;
  LinkPreviewCard.writeImageCache = writeImageCache;

  LinkPreviewCard.buildCardMarkup = buildCardMarkup;
  LinkPreviewCard.queryCardElements = queryCardElements;
  LinkPreviewCard.setCardOrientation = setCardOrientation;
  LinkPreviewCard.clearCardOrientation = clearCardOrientation;
  LinkPreviewCard.showAvatarImage = showAvatarImage;
  LinkPreviewCard.showAvatarFallback = showAvatarFallback;
  LinkPreviewCard.setFallbackLoading = setFallbackLoading;
  LinkPreviewCard.resetAvatarForNewContent = resetAvatarForNewContent;
  LinkPreviewCard.fillTextFields = fillTextFields;
  LinkPreviewCard.createAvatarLoadHandlers = createAvatarLoadHandlers;
  LinkPreviewCard.loadAvatar = loadAvatar;
  LinkPreviewCard.applyCardPosition = applyCardPosition;
  LinkPreviewCard.setLinkActive = setLinkActive;
  LinkPreviewCard.clearLinkActive = clearLinkActive;
  LinkPreviewCard.injectStyles = injectStyles;

  return LinkPreviewCard;
}));
