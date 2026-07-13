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
 * La classe est écrite en ES5 volontaire (pas de sucre syntaxique caché)
 * pour rester simple à lire, patcher et tester (Node/Jest + jsdom).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LinkPreviewCard = factory();
  }
}(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  // ---------------------------------------------------------------------
  // Style injecté par le plugin (palette douce / rêveuse, sans traits noirs)
  // ---------------------------------------------------------------------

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
    '  width: 176px;',
    '  box-sizing: border-box;',
    '  padding: 16px 14px 14px;',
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
    '  width: 72px;',
    '  height: 72px;',
    '  flex: 0 0 auto;',
    '  margin-bottom: 10px;',
    '  border-radius: 50%;',
    '  overflow: hidden;',
    '  background: #ffffff;',
    '  box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.8), 0 6px 16px rgba(148, 130, 255, 0.25);',
    '}',
    '.lpc-avatar-img {',
    '  width: 100%;',
    '  height: 100%;',
    '  object-fit: cover;',
    '  display: none;',
    '}',
    '.lpc-avatar-fallback {',
    '  width: 100%;',
    '  height: 100%;',
    '  display: none;',
    '  align-items: center;',
    '  justify-content: center;',
    '  font-size: 26px;',
    '  font-weight: 700;',
    '  color: #ffffff;',
    '  background: linear-gradient(135deg, #c4b5fd, #93c5fd);',
    '}',
    '.lpc-body {',
    '  text-align: center;',
    '  max-width: 100%;',
    '}',
    '.lpc-title {',
    '  font-size: 14.5px;',
    '  font-weight: 700;',
    '  color: #4c3b6b;',
    '  line-height: 1.3;',
    '  white-space: nowrap;',
    '  overflow: hidden;',
    '  text-overflow: ellipsis;',
    '}',
    '.lpc-subtitle {',
    '  margin-top: 2px;',
    '  font-size: 10.5px;',
    '  font-weight: 600;',
    '  color: #ec7fb3;',
    '  text-transform: uppercase;',
    '  letter-spacing: 0.06em;',
    '}',
    '.lpc-desc {',
    '  margin-top: 8px;',
    '  font-size: 12px;',
    '  line-height: 1.4;',
    '  color: #8b81a8;',
    '}'
  ].join('\n');

  /**
   * Injecte le <style> du plugin une seule fois dans le document donné.
   * Exposée en statique pour être testable (jsdom) sans dépendre d'un vrai navigateur.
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

  // ---------------------------------------------------------------------
  // Fonctions pures (faciles à tester unitairement, sans DOM réel)
  // ---------------------------------------------------------------------

  /**
   * Détermine si l'appareil courant permet un vrai survol à la souris.
   * On désactive volontairement la card sur mobile/tactile.
   */
  function isHoverCapable(win) {
    win = win || (typeof window !== 'undefined' ? window : null);
    if (!win || !win.matchMedia) {
      return false;
    }
    return win.matchMedia('(hover: hover) and (pointer: fine)').matches;
  }

  /**
   * Calcule la position de la card par rapport au lien survolé,
   * en évitant de sortir de l'écran. La card est centrée horizontalement
   * sur le lien ; si elle doit être recalée pour rester dans l'écran,
   * `tailLeft` indique où repositionner la pointe (en px, relatif au bord
   * gauche de la card) pour qu'elle continue à pointer vers le lien.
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

    // Position de la pointe relative au bord gauche de la card, bornée
    // pour ne jamais sortir visuellement du corps arrondi de la bulle.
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
   * Première lettre visible d'un titre, utilisée comme avatar de repli
   * quand aucune image n'est fournie.
   */
  function initialOf(title) {
    var trimmed = (title || '').trim();
    return trimmed ? trimmed.charAt(0).toUpperCase() : '?';
  }

  // ---------------------------------------------------------------------
  // Classe principale
  // ---------------------------------------------------------------------

  var DEFAULTS = {
    selector: 'a[data-card-title], a[data-card-image]',
    showDelay: 150,
    hideDelay: 120,
    offset: 12,
    container: null // par défaut document.body
  };

  function LinkPreviewCard(options) {
    var opts = {};
    var key;
    for (key in DEFAULTS) {
      if (Object.prototype.hasOwnProperty.call(DEFAULTS, key)) {
        opts[key] = DEFAULTS[key];
      }
    }
    if (options) {
      for (key in options) {
        if (Object.prototype.hasOwnProperty.call(options, key)) {
          opts[key] = options[key];
        }
      }
    }
    this.options = opts;

    this.card = null;
    this.currentTarget = null;
    this.showTimer = null;
    this.hideTimer = null;
    this.enabled = false;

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
    this.card = null;
    this.currentTarget = null;
    this.enabled = false;
  };

  LinkPreviewCard.prototype._buildCard = function () {
    var card = document.createElement('div');
    card.className = 'lpc-card';
    card.setAttribute('role', 'tooltip');
    card.innerHTML =
      '<div class="lpc-avatar">' +
        '<img class="lpc-avatar-img" alt="" referrerpolicy="no-referrer" loading="lazy" />' +
        '<span class="lpc-avatar-fallback"></span>' +
      '</div>' +
      '<div class="lpc-body">' +
        '<div class="lpc-title"></div>' +
        '<div class="lpc-subtitle"></div>' +
        '<div class="lpc-desc"></div>' +
      '</div>';

    card.addEventListener('mouseenter', this._onCardMouseEnter);
    card.addEventListener('mouseleave', this._onCardMouseLeave);

    var container = this.options.container || document.body;
    container.appendChild(card);
    this.card = card;
  };

  LinkPreviewCard.prototype._onMouseOver = function (event) {
    var target = event.target.closest ? event.target.closest(this.options.selector) : null;
    if (!target || target === this.currentTarget) {
      return;
    }

    clearTimeout(this.hideTimer);
    this.currentTarget = target;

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

    var related = event.relatedTarget;
    var stillInside = related && (target.contains(related) || (this.card && this.card.contains(related)));
    if (stillInside) {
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

  LinkPreviewCard.prototype._fillContent = function (target) {
    var data = readCardData(target);

    var img = this.card.querySelector('.lpc-avatar-img');
    var fallback = this.card.querySelector('.lpc-avatar-fallback');
    var titleEl = this.card.querySelector('.lpc-title');
    var subtitleEl = this.card.querySelector('.lpc-subtitle');
    var descEl = this.card.querySelector('.lpc-desc');

    var showFallback = function () {
      img.style.display = 'none';
      fallback.style.display = 'flex';
      fallback.textContent = initialOf(data.title);
    };

    // on retire l'ancien handler pour éviter les doublons entre deux survols
    img.onerror = null;

    if (data.image) {
      img.onerror = showFallback; // URL cassée / expirée / bloquée -> repli propre
      img.style.display = 'block';
      fallback.style.display = 'none';
      img.src = data.image;
    } else {
      img.removeAttribute('src');
      showFallback();
    }

    titleEl.textContent = data.title;

    subtitleEl.textContent = data.subtitle;
    subtitleEl.style.display = data.subtitle ? '' : 'none';

    descEl.textContent = data.desc;
    descEl.style.display = data.desc ? '' : 'none';
  };

  LinkPreviewCard.prototype._show = function (target) {
    if (!this.card) {
      return;
    }
    this._fillContent(target);

    this.card.style.visibility = 'hidden';
    this.card.style.display = 'flex';

    var triggerRect = target.getBoundingClientRect();
    var cardRect = this.card.getBoundingClientRect();
    var viewport = { width: window.innerWidth, height: window.innerHeight };
    var pos = computePosition(
      triggerRect,
      { width: cardRect.width, height: cardRect.height },
      viewport,
      this.options.offset
    );

    this.card.style.top = (pos.top + window.scrollY) + 'px';
    this.card.style.left = (pos.left + window.scrollX) + 'px';
    this.card.style.setProperty('--lpc-tail-left', pos.tailLeft + 'px');
    this.card.setAttribute('data-placement', pos.placement);

    this.card.style.visibility = 'visible';
    this.card.classList.add('lpc-visible');
  };

  LinkPreviewCard.prototype._hide = function () {
    if (!this.card) {
      return;
    }
    this.card.classList.remove('lpc-visible');
    this.currentTarget = null;

    var card = this.card;
    setTimeout(function () {
      if (!card.classList.contains('lpc-visible')) {
        card.style.display = 'none';
      }
    }, 150);
  };

  // Exposées pour les tests unitaires (fonctions pures, sans DOM complet requis)
  LinkPreviewCard.isHoverCapable = isHoverCapable;
  LinkPreviewCard.computePosition = computePosition;
  LinkPreviewCard.readCardData = readCardData;
  LinkPreviewCard.initialOf = initialOf;
  LinkPreviewCard.injectStyles = injectStyles;

  return LinkPreviewCard;
}));