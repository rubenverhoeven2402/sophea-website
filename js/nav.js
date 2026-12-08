// SCROLL LOCK — gedeeld door menu, zoek en winkelwagen overlays.
// Gebruikt position: fixed i.p.v. overflow: hidden op body, want
// overflow: hidden (ook tijdelijk) breekt position: sticky permanent
// in Safari/iOS voor de rest van de sessie. Telt op/af zodat het ook
// klopt als er per ongeluk twee overlays kort na elkaar open/dicht gaan.
let scrollLockCount = 0;
let scrollLockY = 0;

function lockScroll() {
  if (scrollLockCount === 0) {
    scrollLockY = window.scrollY;
    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollLockY}px`;
    document.body.style.width = '100%';
  }
  scrollLockCount++;
}

function unlockScroll() {
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount === 0) {
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.width = '';
    window.scrollTo({ top: scrollLockY, behavior: 'instant' });
  }
}

// HAMBURGER MENU
const hamburgerBtn = document.getElementById('hamburgerBtn');
const navOverlay = document.getElementById('navOverlay');
const navBackdrop = document.getElementById('navBackdrop');

function openMenu() {
  navOverlay?.classList.add('is-open');
  navBackdrop?.classList.add('is-open');
  hamburgerBtn?.classList.add('is-open');
  lockScroll();
}

function closeMenu() {
  navOverlay?.classList.remove('is-open');
  navBackdrop?.classList.remove('is-open');
  hamburgerBtn?.classList.remove('is-open');
  unlockScroll();
}

hamburgerBtn?.addEventListener('click', () => {
  if (navOverlay?.classList.contains('is-open')) {
    closeMenu();
  } else {
    openMenu();
  }
});

navBackdrop?.addEventListener('click', closeMenu);

navOverlay?.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', closeMenu);
});

// Blokkeert horizontaal swipen binnen het menu (bv. Safari's "swipe vanaf
// de rand = terug"-gebaar) zonder verticaal scrollen te hinderen. Puur CSS
// (touch-action) kan dit browser-navigatiegebaar niet tegenhouden, dus dat
// doen we hier expliciet zelf.
(function () {
  let startX = null;
  let startY = null;
  let blokkeerHorizontaal = false;

  [navOverlay, document.getElementById('collectieSubmenu')].forEach(el => {
    if (!el) return;
    el.addEventListener('touchstart', (e) => {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      blokkeerHorizontaal = false;
    }, { passive: true });

    el.addEventListener('touchmove', (e) => {
      if (startX === null) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!blokkeerHorizontaal && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
        blokkeerHorizontaal = true;
      }
      if (blokkeerHorizontaal) {
        e.preventDefault();
      }
    }, { passive: false });
  });
})();

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeMenu();
    sluitZoek();
    sluitCart();
  }
});

// BACK TO TOP
const backToTop = document.getElementById('backToTop');
if (backToTop) {
  window.addEventListener('scroll', () => {
    if (window.scrollY > 400) {
      backToTop.classList.add('is-visible');
    } else {
      backToTop.classList.remove('is-visible');
    }
  });
  backToTop.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

// CART BADGE
function updateCartBadge() {
  const badge = document.getElementById('cartBadge');
  if (!badge) return;
  const cart = JSON.parse(localStorage.getItem('sophea-cart') || '[]');
  // Extra's (zoals de kerstverpakking) tellen niet mee in het bolletje
  const totaal = cart.filter(item => !item.extra).reduce((sum, item) => sum + item.aantal, 0);
  if (totaal > 0) {
    badge.textContent = totaal;
    badge.style.display = 'flex';
  } else {
    badge.style.display = 'none';
  }
}

updateCartBadge();

const sluitBtn = document.getElementById('sluitBtn');
if (sluitBtn) sluitBtn.addEventListener('click', closeMenu);

// COLLECTIE SUBMENU
const collectieBtn = document.getElementById('collectieBtn');
const collectieSubmenu = document.getElementById('collectieSubmenu');
const submenuTerug = document.getElementById('submenuTerug');

if (collectieBtn) {
  // Onderscheid een echte tik van een sleepbeweging (swipe) die toevallig
  // over deze rij gaat — browsers vuren anders alsnog een click-event af
  // bij een korte drag, waardoor het submenu per ongeluk opende.
  let collectieBtnStartX = null;
  let collectieBtnStartY = null;
  let collectieBtnWasSwipe = false;

  collectieBtn.addEventListener('touchstart', (e) => {
    collectieBtnStartX = e.touches[0].clientX;
    collectieBtnStartY = e.touches[0].clientY;
    collectieBtnWasSwipe = false;
  }, { passive: true });

  collectieBtn.addEventListener('touchmove', (e) => {
    if (collectieBtnStartX === null) return;
    const dx = Math.abs(e.touches[0].clientX - collectieBtnStartX);
    const dy = Math.abs(e.touches[0].clientY - collectieBtnStartY);
    if (dx > 10 || dy > 10) collectieBtnWasSwipe = true;
  }, { passive: true });

  collectieBtn.addEventListener('click', (e) => {
    if (collectieBtnWasSwipe) {
      e.preventDefault();
      return;
    }
    collectieSubmenu.classList.add('is-open');
  });
}

if (submenuTerug) {
  submenuTerug.addEventListener('click', () => {
    collectieSubmenu.classList.remove('is-open');
  });
}

// COLLECTIES AUTOMATISCH VULLEN — op basis van collectie:-tags in Shopify
async function vulCollectiesMenu() {
  // Zoek de nav-submenu__groep met het label "COLLECTIES", ongeacht welke
  // pagina dit is — geen vaste id nodig, werkt overal waar nav.js draait.
  const groepen = document.querySelectorAll('.nav-submenu__groep');
  let collectiesGroep = null;
  groepen.forEach(g => {
    const label = g.querySelector('.nav-submenu__label');
    if (label && label.textContent.trim().toUpperCase() === 'COLLECTIES') {
      collectiesGroep = g;
    }
  });
  if (!collectiesGroep) return;

  const PRODUCTS = await window.sopheaProductsPromise;

  const mooieNaam = (slug) => slug
    .split('-')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

  // Alle losse collecties — uit ALLE collectie:-tags van een product, niet
  // alleen de eerste (anders mis je een collectie die bij een product
  // alleen als 2e tag voorkomt, bv. bij een combi-product).
  const collecties = [...new Set(PRODUCTS.flatMap(p => p.collecties || []).filter(Boolean))];

  // Combinaties: producten met 2+ collectie-tags samen (bv. Côte + Capri).
  const combosMap = new Map();
  PRODUCTS.forEach(p => {
    if (p.collecties && p.collecties.length >= 2) {
      const tags = [...p.collecties].sort();
      const key = tags.join(',');
      if (!combosMap.has(key)) combosMap.set(key, tags);
    }
  });

  if (collecties.length === 0 && combosMap.size === 0) {
    // Nog geen enkele collectie:-tag gebruikt — hele sectie verbergen
    collectiesGroep.style.display = 'none';
    return;
  }

  // Vaste volgorde: Côte en Capri altijd bovenaan (in die volgorde), hun
  // combinatie(s) er direct achteraan, en de rest gewoon alfabetisch.
  const PRIORITEIT = ['côte', 'capri'];
  const prioriteitsCollecties = PRIORITEIT.filter(c => collecties.includes(c));
  const overigeCollecties = collecties.filter(c => !PRIORITEIT.includes(c)).sort();

  const label = collectiesGroep.querySelector('.nav-submenu__label');
  collectiesGroep.innerHTML = '';
  if (label) collectiesGroep.appendChild(label);

  function voegLinkToe(href, tekst) {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = tekst;
    link.addEventListener('click', closeMenu);
    collectiesGroep.appendChild(link);
  }

  prioriteitsCollecties.forEach(slug => voegLinkToe(`collectie.html?collectie=${slug}`, mooieNaam(slug)));
  // Combinatie-tags in dezelfde volgorde tonen als PRIORITEIT (dus Côte
  // vóór Capri), niet alfabetisch — anders zou het "Capri x Côte" worden.
  function sorteerOpPrioriteit(tags) {
    return [...tags].sort((a, b) => {
      const ia = PRIORITEIT.indexOf(a);
      const ib = PRIORITEIT.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  }

  combosMap.forEach(tags => {
    const weergaveVolgorde = sorteerOpPrioriteit(tags);
    voegLinkToe(`collectie.html?collectie=${weergaveVolgorde.join(',')}`, weergaveVolgorde.map(mooieNaam).join(' x '));
  });
  overigeCollecties.forEach(slug => voegLinkToe(`collectie.html?collectie=${slug}`, mooieNaam(slug)));
}

vulCollectiesMenu();


// NAV SCROLL ANIMATIE
window.addEventListener('scroll', () => {
  const nav = document.querySelector('.nav');
  if (!nav) return;
  if (window.scrollY > 10) {
    nav.classList.add('nav--scrolled');
  } else {
    nav.classList.remove('nav--scrolled');
  }
});

// =====================
// ZOEK OVERLAY
// =====================
function zoekProductCard(p) {
  return `
    <a href="product.html?handle=${p.handle}" class="product-card">
      <div class="product-card__img-wrap">
        ${p.image
          ? `<img src="${p.image}" alt="${p.naam}" />`
          : `<div class="product-card__foto-placeholder" style="width:100%;height:100%;background:var(--clr-border);display:flex;align-items:center;justify-content:center;font-size:0.6rem;opacity:0.3;letter-spacing:0.15em;">FOTO</div>`
        }
      </div>
      <div class="product-card__body">
        <span class="product-card__naam">${p.naam}</span>
        <span class="product-card__prijs">€ ${p.prijs}</span>
      </div>
    </a>
  `;
}

async function openZoek() {
  document.getElementById('zoekOverlay')?.classList.add('is-open');
  document.getElementById('zoekBackdrop')?.classList.add('is-open');
  lockScroll();
  setTimeout(() => document.getElementById('zoekInput')?.focus(), 100);

  const populair = document.getElementById('zoekPopulair');
  if (populair && !populair.innerHTML) {
    const PRODUCTS = await window.sopheaProductsPromise;
    const bestsellers = PRODUCTS.filter(p => p.badges && p.badges.includes('bestseller'));
    // Vult aan met overige producten als er (nog) minder dan 4 bestsellers zijn,
    // zodat de sectie nooit leeg of te kort oogt.
    const populaireProducten = bestsellers.length >= 4
      ? bestsellers.slice(0, 4)
      : bestsellers.concat(PRODUCTS.filter(p => !bestsellers.includes(p)).slice(0, 4 - bestsellers.length));
    populair.innerHTML = populaireProducten.map(p => zoekProductCard(p)).join('');
  }
}

function sluitZoek() {
  document.getElementById('zoekOverlay')?.classList.remove('is-open');
  document.getElementById('zoekBackdrop')?.classList.remove('is-open');
  unlockScroll();
  const input = document.getElementById('zoekInput');
  if (input) input.value = '';
  const leeg = document.getElementById('zoekLeeg');
  const gevonden = document.getElementById('zoekGevonden');
  const niets = document.getElementById('zoekNiets');
  const wis = document.getElementById('zoekWis');
  if (leeg) leeg.style.display = 'block';
  if (gevonden) gevonden.style.display = 'none';
  if (niets) niets.style.display = 'none';
  if (wis) wis.classList.remove('zichtbaar');
}

function zoekNormaliseer(tekst) {
  return tekst.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

async function zoekQuery(term) {
  term = zoekNormaliseer(term.trim().toLowerCase());
  document.getElementById('zoekWis')?.classList.toggle('zichtbaar', term.length > 0);

  if (term.length === 0) {
    sluitZoek();
    openZoek();
    return;
  }

  const PRODUCTS = await window.sopheaProductsPromise;
  const resultaten = PRODUCTS.filter(p => zoekNormaliseer(p.naam.toLowerCase()).includes(term));

  document.getElementById('zoekLeeg').style.display = 'none';

  if (resultaten.length === 0) {
    document.getElementById('zoekGevonden').style.display = 'none';
    document.getElementById('zoekNiets').style.display = 'block';
    document.getElementById('zoekNietsTerm').textContent = term;
  } else {
    document.getElementById('zoekNiets').style.display = 'none';
    document.getElementById('zoekGevonden').style.display = 'block';
    document.getElementById('zoekLabel').textContent = `${resultaten.length} resultaat${resultaten.length !== 1 ? 'en' : ''} voor "${term}"`;
    document.getElementById('zoekGrid').innerHTML = resultaten.map(p => zoekProductCard(p)).join('');
  }
}

document.querySelectorAll('.nav__search').forEach(btn => {
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    openZoek();
  });
});

document.getElementById('zoekSluit')?.addEventListener('click', sluitZoek);
document.getElementById('zoekBackdrop')?.addEventListener('click', sluitZoek);
document.getElementById('zoekWis')?.addEventListener('click', () => {
  const input = document.getElementById('zoekInput');
  if (input) { input.value = ''; input.focus(); }
  document.getElementById('zoekLeeg').style.display = 'block';
  document.getElementById('zoekGevonden').style.display = 'none';
  document.getElementById('zoekNiets').style.display = 'none';
  document.getElementById('zoekWis')?.classList.remove('zichtbaar');
});
document.getElementById('zoekInput')?.addEventListener('input', (e) => zoekQuery(e.target.value));

// =====================
// WINKELWAGEN OVERLAY
// =====================
function laadCartData() {
  return JSON.parse(localStorage.getItem('sophea-cart') || '[]');
}

// =====================
// KERSTVERPAKKING (extra's met de tag extra:...)
// =====================
// Opmaak staat hier in JS, zodat het op elke pagina werkt zonder extra CSS.
(function () {
  const style = document.createElement('style');
  style.textContent = `
    .cart-extra { margin: 0 0 1rem; padding: 0.9rem 1rem; border: 1px solid var(--clr-gold); border-radius: 12px; background: rgba(201,169,110,0.08); }
    .cart-extra__kop { margin: 0 0 0.6rem; font-family: var(--font-sans); font-size: 0.66rem; font-weight: 500; letter-spacing: 0.18em; text-transform: uppercase; color: var(--clr-gold); }
    .cart-extra__rij { display: flex; align-items: center; gap: 0.85rem; }
    .cart-extra__img { position: relative; flex-shrink: 0; width: 3.75rem; height: 3.75rem; padding: 0; border: 0; border-radius: 8px; overflow: hidden; background: var(--clr-border); cursor: zoom-in; }
    .cart-extra__img img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .cart-extra__img::after { content: '⤢'; position: absolute; right: 3px; bottom: 3px; width: 1.1rem; height: 1.1rem; display: grid; place-items: center; border-radius: 50%; background: rgba(255,255,255,0.9); color: #271018; font-size: 0.65rem; line-height: 1; }
    .cart-extra__tekst { flex: 1; min-width: 0; font-family: var(--font-sans); font-size: 0.84rem; line-height: 1.35; }
    .cart-extra__tekst small { display: block; opacity: 0.7; font-size: 0.76rem; }
    .cart-extra__knop { flex-shrink: 0; padding: 0.55rem 0.95rem; border: 1px solid var(--clr-text); border-radius: 999px; background: var(--clr-text); color: var(--clr-bg); font-family: var(--font-sans); font-size: 0.68rem; letter-spacing: 0.1em; text-transform: uppercase; cursor: pointer; }
    .cart-extra--aan .cart-extra__knop { background: transparent; color: var(--clr-text); }
    .cart-extra__uitleg { margin: 0.65rem 0 0; font-family: var(--font-sans); font-size: 0.72rem; font-weight: 300; line-height: 1.5; opacity: 0.75; }
    .cart-extra__aantal { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; margin-top: 0.75rem; padding-top: 0.75rem; border-top: 1px solid rgba(201,169,110,0.4); font-family: var(--font-sans); font-size: 0.8rem; }
    .cart-extra__aantal select, .verpakking-popup select { padding: 0.45rem 1.8rem 0.45rem 0.8rem; border: 1px solid var(--clr-text); border-radius: 999px; background: transparent; font: inherit; color: inherit; cursor: pointer; }

    .verpakking-popup { position: fixed; inset: 0; z-index: 10000; display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgba(20,8,12,0.6); opacity: 0; pointer-events: none; transition: opacity 0.25s ease; }
    .verpakking-popup.is-open { opacity: 1; pointer-events: auto; }
    .verpakking-popup__kaart { position: relative; width: 100%; max-width: 420px; max-height: calc(100vh - 2rem); overflow-y: auto; border-radius: 16px; background: var(--clr-bg); color: var(--clr-text); box-shadow: 0 30px 80px rgba(0,0,0,0.35); transform: translateY(16px); transition: transform 0.3s ease; }
    .verpakking-popup.is-open .verpakking-popup__kaart { transform: none; }
    .verpakking-popup__foto { display: block; width: 100%; padding: 0; border: 0; aspect-ratio: 4/3; background: var(--clr-border); cursor: zoom-in; position: relative; }
    .verpakking-popup__foto img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .verpakking-popup__foto span { position: absolute; right: 0.75rem; bottom: 0.75rem; padding: 0.35rem 0.7rem; border-radius: 999px; background: rgba(255,255,255,0.92); color: #271018; font-family: var(--font-sans); font-size: 0.68rem; letter-spacing: 0.06em; }
    .verpakking-popup__sluit { position: absolute; top: 0.6rem; right: 0.6rem; z-index: 2; width: 2.2rem; height: 2.2rem; border: 0; border-radius: 50%; background: rgba(255,255,255,0.92); color: #271018; font-size: 1rem; cursor: pointer; }
    .verpakking-popup__body { padding: 1.4rem 1.5rem 1.5rem; text-align: center; }
    .verpakking-popup__eyebrow { margin: 0 0 0.4rem; font-family: var(--font-sans); font-size: 0.66rem; letter-spacing: 0.22em; text-transform: uppercase; color: var(--clr-gold); }
    .verpakking-popup__titel { margin: 0 0 0.6rem; font-family: var(--font-serif); font-size: 1.6rem; font-weight: 400; line-height: 1.15; }
    .verpakking-popup__tekst { margin: 0 0 1rem; font-family: var(--font-sans); font-size: 0.85rem; font-weight: 300; line-height: 1.6; }
    .verpakking-popup__aantal { display: flex; align-items: center; justify-content: center; gap: 0.75rem; margin-bottom: 1.1rem; font-family: var(--font-sans); font-size: 0.85rem; }
    .verpakking-popup__ja, .verpakking-popup__nee { display: block; width: 100%; font-family: var(--font-sans); cursor: pointer; }
    .verpakking-popup__ja { padding: 0.95rem 1rem; border: 0; border-radius: 999px; background: var(--clr-text); color: var(--clr-bg); font-size: 0.72rem; letter-spacing: 0.16em; text-transform: uppercase; }
    .verpakking-popup__nee { margin-top: 0.7rem; padding: 0.4rem; border: 0; background: none; color: inherit; font-size: 0.78rem; text-decoration: underline; opacity: 0.7; }

    .verpakking-zoom { position: fixed; inset: 0; z-index: 10001; display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgba(10,4,6,0.88); opacity: 0; pointer-events: none; transition: opacity 0.2s ease; cursor: zoom-out; }
    .verpakking-zoom.is-open { opacity: 1; pointer-events: auto; }
    .verpakking-zoom img { max-width: 100%; max-height: 100%; border-radius: 10px; object-fit: contain; }
    .verpakking-zoom button { position: absolute; top: 1rem; right: 1rem; width: 2.5rem; height: 2.5rem; border: 0; border-radius: 50%; background: rgba(255,255,255,0.92); color: #271018; font-size: 1.1rem; cursor: pointer; }
  `;
  document.head.appendChild(style);
})();

const MAX_EXTRA = 10;
const formatEuro = (bedrag) => bedrag.toFixed(2).replace('.', ',');

async function haalAlleProducten() {
  return await (window.sopheaAlleProductenPromise || window.sopheaProductsPromise);
}

// Aantal sieraden in de winkelwagen (zonder extra's) — gebruikt als
// voorstel voor het aantal doosjes in de pop-up.
function aantalSieraden(cart) {
  return cart.filter(i => !i.extra).reduce((som, i) => som + i.aantal, 0);
}

// Foto vergroten (op de foto in de winkelwagen of in de pop-up tikken)
function openVerpakkingZoom(src) {
  let zoom = document.getElementById('verpakkingZoom');
  if (!zoom) {
    zoom = document.createElement('div');
    zoom.id = 'verpakkingZoom';
    zoom.className = 'verpakking-zoom';
    zoom.innerHTML = `<button type="button" aria-label="Sluiten">✕</button><img alt="Kerstverpakking" />`;
    zoom.addEventListener('click', () => zoom.classList.remove('is-open'));
    document.body.appendChild(zoom);
  }
  zoom.querySelector('img').src = src;
  zoom.classList.add('is-open');
}

async function renderCartOverlay() {
  // Ook de extra's ophalen (die staan niet in sopheaProductsPromise)
  const PRODUCTS = await haalAlleProducten();
  const getP = (id) => PRODUCTS.find(p => p.id === id);
  const EXTRAS = PRODUCTS.filter(p => p.extra && p.beschikbaar !== false);

  let cart = laadCartData();

  // Alleen nog een extra in de winkelwagen (alle sieraden verwijderd)?
  // Dan de extra ook weghalen: een verpakking zonder sieraad is zinloos.
  if (cart.length > 0 && cart.every(item => getP(item.productId)?.extra)) {
    cart = [];
    localStorage.setItem('sophea-cart', '[]');
    updateCartBadge();
  }
  const itemsEl = document.getElementById('cartItems');
  const leegEl = document.getElementById('cartLeeg');
  const footerEl = document.getElementById('cartFooter');
  const verzendBalk = document.getElementById('cartVerzendBalk');

  if (!itemsEl) return;

  if (cart.length === 0) {
    itemsEl.style.display = 'none';
    leegEl.style.display = 'flex';
    footerEl.style.display = 'none';
    if (verzendBalk) verzendBalk.style.display = 'none';
    return;
  }

  leegEl.style.display = 'none';
  itemsEl.style.display = 'block';
  footerEl.style.display = 'flex';
  if (verzendBalk) verzendBalk.style.display = 'block';

  const sieradenHTML = cart.map(item => {
    const p = getP(item.productId);
    if (!p || p.extra) return '';
    return `
      <div class="cart-item">
        <div class="cart-item__img">
          ${p.image
            ? `<img src="${p.image}" alt="${p.naam}" />`
            : `<div class="cart-item__img-placeholder">FOTO</div>`
          }
        </div>
        <div class="cart-item__info">
          <a href="product.html?handle=${p.handle}" class="cart-item__naam">${p.naam}</a>
          <p class="cart-item__prijs">€ ${formatEuro(p.prijs)}</p>
          <div class="cart-item__acties">
            <div class="cart-item__aantal">
              <button onclick="cartUpdateAantal('${p.id}', -1)">−</button>
              <span>${item.aantal}</span>
              <button onclick="cartUpdateAantal('${p.id}', 1)">+</button>
            </div>
            <button class="cart-item__verwijder" onclick="cartVerwijder('${p.id}')">Verwijderen</button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  // Extra's (kerstverpakking) BOVENAAN de winkelwagen, zodat ze direct
  // opvallen — ook op telefoon, zonder eerst naar beneden te scrollen.
  const extrasHTML = EXTRAS.map(p => {
    const item = cart.find(i => i.productId === p.id);
    const aan = !!item;
    const aantal = item ? item.aantal : 1;
    const opties = Array.from({ length: MAX_EXTRA }, (_, i) => i + 1)
      .map(n => `<option value="${n}" ${n === aantal ? 'selected' : ''}>${n}</option>`).join('');
    return `
      <div class="cart-extra ${aan ? 'cart-extra--aan' : ''}">
        <p class="cart-extra__kop">🎁 Maak er een cadeau van</p>
        <div class="cart-extra__rij">
          ${p.image ? `<button type="button" class="cart-extra__img" onclick="openVerpakkingZoom('${p.image}')" aria-label="Foto vergroten"><img src="${p.image}" alt="${p.naam}" /></button>` : ''}
          <span class="cart-extra__tekst">${p.naam}<small>€ ${formatEuro(p.prijs)} per doosje${aan ? ` · totaal € ${formatEuro(p.prijs * aantal)}` : ''}</small></span>
          <button type="button" class="cart-extra__knop" onclick="cartWisselExtra('${p.id}', ${aan ? 'false' : 'true'})">${aan ? 'Verwijder' : 'Toevoegen'}</button>
        </div>
        ${aan ? `
        <div class="cart-extra__aantal">
          <label for="extraAantal-${p.id}">Aantal doosjes</label>
          <select id="extraAantal-${p.id}" onchange="cartZetExtraAantal('${p.id}', this.value)">${opties}</select>
        </div>` : ''}
        <p class="cart-extra__uitleg">Er past 1 sieraad in een doosje. Heb je een set en wil je elk sieraad apart verpakt? Kies dan net zoveel doosjes als sieraden.</p>
      </div>
    `;
  }).join('');

  itemsEl.innerHTML = extrasHTML + sieradenHTML;

  const subtotaal = cart.reduce((sum, item) => {
    const p = getP(item.productId);
    return sum + (p ? p.prijs * item.aantal : 0);
  }, 0);
  const verzending = subtotaal >= 50 ? 'Gratis' : '€ 3,95';
  const totaal = subtotaal >= 50 ? subtotaal : subtotaal + 3.95;

  document.getElementById('cartSubtotaal').textContent = `€ ${formatEuro(subtotaal)}`;
  document.getElementById('cartVerzending').textContent = verzending;
  document.getElementById('cartTotaal').textContent = `€ ${formatEuro(totaal)}`;

  const grensVerzending = 50;
  const progressPct = Math.min((subtotaal / grensVerzending) * 100, 100);
  const progressBar = document.getElementById('cartProgressBar');
  const verzendTekst = document.getElementById('cartVerzendTekst');

  if (progressBar && verzendTekst) {
    progressBar.style.width = `${progressPct}%`;
    if (subtotaal >= grensVerzending) {
      progressBar.classList.add('cart-overlay__progress-bar--vol');
      verzendTekst.innerHTML = 'Je hebt <span>gratis verzending</span>!';
    } else {
      progressBar.classList.remove('cart-overlay__progress-bar--vol');
      const nog = formatEuro(grensVerzending - subtotaal);
      verzendTekst.innerHTML = `Voeg nog <span>€ ${nog}</span> toe voor gratis verzending`;
    }
  }
}

// Extra (bv. kerstverpakking) aan- of uitzetten. Bij aanzetten stellen we
// direct het aantal sieraden voor (1 doosje per sieraad); dat kan de klant
// daarna aanpassen in de dropdown.
function cartWisselExtra(productId, aan, aantal) {
  let cart = laadCartData().filter(i => i.productId !== productId);
  if (aan) {
    const voorstel = aantal || Math.min(MAX_EXTRA, Math.max(1, aantalSieraden(cart)));
    cart.push({ productId, aantal: voorstel, extra: true });
  }
  localStorage.setItem('sophea-cart', JSON.stringify(cart));
  renderCartOverlay();
  updateCartBadge();
}

function cartZetExtraAantal(productId, aantal) {
  const cart = laadCartData();
  const item = cart.find(i => i.productId === productId);
  if (!item) return;
  item.aantal = Math.max(1, parseInt(aantal, 10) || 1);
  localStorage.setItem('sophea-cart', JSON.stringify(cart));
  renderCartOverlay();
}

function cartUpdateAantal(productId, delta) {
  let cart = laadCartData();
  const item = cart.find(i => i.productId === productId);
  if (!item) return;
  item.aantal += delta;
  if (item.aantal <= 0) cart = cart.filter(i => i.productId !== productId);
  localStorage.setItem('sophea-cart', JSON.stringify(cart));
  renderCartOverlay();
  updateCartBadge();
}

function cartVerwijder(productId) {
  let cart = laadCartData().filter(i => i.productId !== productId);
  localStorage.setItem('sophea-cart', JSON.stringify(cart));
  renderCartOverlay();
  updateCartBadge();
}

async function openCart() {
  await renderCartOverlay();
  document.getElementById('cartOverlay')?.classList.add('is-open');
  document.getElementById('cartBackdrop')?.classList.add('is-open');
  lockScroll();
}

function sluitCart() {
  document.getElementById('cartOverlay')?.classList.remove('is-open');
  document.getElementById('cartBackdrop')?.classList.remove('is-open');
  unlockScroll();
}

document.querySelectorAll('.nav__cart').forEach(btn => {
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    openCart();
  });
});

document.getElementById('cartSluit')?.addEventListener('click', sluitCart);
document.getElementById('cartBackdrop')?.addEventListener('click', sluitCart);

// Naar de Shopify-checkout met alles wat nu in de winkelwagen staat
async function gaNaarAfrekenen() {
  const cart = laadCartData();
  if (cart.length === 0) return;

  const PRODUCTS = await haalAlleProducten();
  const items = cart.map(item => {
    const p = PRODUCTS.find(pr => pr.id === item.productId);
    return p ? { variantId: p.variantId, aantal: item.aantal } : null;
  });

  if (items.some(i => !i || !i.variantId)) {
    alert('Er ontbreekt nog productdata om af te rekenen. Probeer het later opnieuw.');
    return;
  }

  const cartString = items.map(i => `${i.variantId}:${i.aantal}`).join(',');
  window.location.href = `https://${SHOPIFY_DOMEIN}/cart/${cartString}`;
}

// POP-UP bij afrekenen: heeft de klant nog geen verpakking gekozen, dan
// bieden we die één keer aan, met grote foto en aantal doosjes.
function toonVerpakkingPopup(p, voorstel) {
  document.getElementById('verpakkingPopup')?.remove();

  const opties = Array.from({ length: MAX_EXTRA }, (_, i) => i + 1)
    .map(n => `<option value="${n}" ${n === voorstel ? 'selected' : ''}>${n}</option>`).join('');

  const popup = document.createElement('div');
  popup.id = 'verpakkingPopup';
  popup.className = 'verpakking-popup';
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-modal', 'true');
  popup.setAttribute('aria-labelledby', 'verpakkingPopupTitel');
  popup.innerHTML = `
    <div class="verpakking-popup__kaart">
      <button type="button" class="verpakking-popup__sluit" aria-label="Sluiten">✕</button>
      ${p.image ? `
      <button type="button" class="verpakking-popup__foto" aria-label="Foto vergroten">
        <img src="${p.image}" alt="${p.naam}" />
        <span>⤢ Vergroot</span>
      </button>` : ''}
      <div class="verpakking-popup__body">
        <p class="verpakking-popup__eyebrow">Maak er een cadeau van</p>
        <h2 class="verpakking-popup__titel" id="verpakkingPopupTitel">${p.naam}</h2>
        <p class="verpakking-popup__tekst">Laat je sieraad verpakken in ons luxe doosje, klaar om cadeau te geven. Er past 1 sieraad in een doosje, dus heb je een set, kies dan een doosje per sieraad.</p>
        <div class="verpakking-popup__aantal">
          <label for="verpakkingPopupAantal">Aantal doosjes</label>
          <select id="verpakkingPopupAantal">${opties}</select>
        </div>
        <button type="button" class="verpakking-popup__ja" id="verpakkingPopupJa">Ja, voeg toe · € ${formatEuro(p.prijs * voorstel)}</button>
        <button type="button" class="verpakking-popup__nee" id="verpakkingPopupNee">Nee bedankt, verder naar afrekenen</button>
      </div>
    </div>
  `;
  document.body.appendChild(popup);
  requestAnimationFrame(() => popup.classList.add('is-open'));

  const select = popup.querySelector('#verpakkingPopupAantal');
  const jaKnop = popup.querySelector('#verpakkingPopupJa');
  select.addEventListener('change', () => {
    jaKnop.textContent = `Ja, voeg toe · € ${formatEuro(p.prijs * parseInt(select.value, 10))}`;
  });

  const sluit = () => {
    popup.classList.remove('is-open');
    setTimeout(() => popup.remove(), 250);
  };

  popup.querySelector('.verpakking-popup__foto')?.addEventListener('click', () => openVerpakkingZoom(p.image));
  popup.querySelector('.verpakking-popup__sluit').addEventListener('click', sluit);
  popup.addEventListener('click', (e) => { if (e.target === popup) sluit(); });

  jaKnop.addEventListener('click', () => {
    cartWisselExtra(p.id, true, parseInt(select.value, 10));
    jaKnop.textContent = 'Even geduld...';
    gaNaarAfrekenen();
  });
  popup.querySelector('#verpakkingPopupNee').addEventListener('click', () => {
    sluit();
    gaNaarAfrekenen();
  });
}

document.getElementById('cartAfrekenen')?.addEventListener('click', async () => {
  const cart = laadCartData();
  if (cart.length === 0) return;

  const PRODUCTS = await haalAlleProducten();
  const extra = PRODUCTS.find(p => p.extra && p.beschikbaar !== false);
  const heeftAlExtra = extra && cart.some(i => i.productId === extra.id);

  if (extra && !heeftAlExtra) {
    const voorstel = Math.min(MAX_EXTRA, Math.max(1, aantalSieraden(cart)));
    toonVerpakkingPopup(extra, voorstel);
    return;
  }
  gaNaarAfrekenen();
});

// Escape sluit ook de pop-up en de vergrote foto
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  document.getElementById('verpakkingZoom')?.classList.remove('is-open');
  const popup = document.getElementById('verpakkingPopup');
  if (popup) { popup.classList.remove('is-open'); setTimeout(() => popup.remove(), 250); }
});
