import { buildSearch, catalogHash, catalogState, recommendations, ingredient } from './assets/catalog.js';
import { validWeight } from './assets/checkout.js';

import {rates, shipping, purchase, transition, stock, parseStoredOrders} from './assets/orders.js';

(() => {
  'use strict';

  const data = window.SITE_DATA;
  if (!data) return;

  const CART_KEY = 'corte_cart_v1';
  const GROUP_PAGE = 6;
  const GROUP_STEP = 12;
  const money = new Intl.NumberFormat('ru-RU');
  const priceText = (value) => `${money.format(value)}\u00A0₽`;
  const perKgText = (value) => `${priceText(value)}/кг`;
  const displayTitleOf = (product) => product.displayTitle ?? product.title;
  const isWeight = (product) => product.kind === 'weight';

  const byId = new Map(data.products.map((product) => [product.id, product]));
  const jamon = { cat: 'jamon', title: 'Весь хамон', short: 'Хамон' };
  const isJamon = (product) => ['piece', 'sliced', 'leg'].includes(product?.cat);
  jamon.count = data.products.filter(isJamon).length;
  const categoryTitle = new Map(data.categories.map((category) => [category.cat, category.title]));
  categoryTitle.set(jamon.cat, jamon.title);
  const categoryShort = new Map(data.categories.map((category) => [category.cat, category.short]));
  const categoryOrder = new Map(data.categories.map((category, index) => [category.cat, index]));

  const categoryBlurbs = {
    piece: 'Цельный кусок. Режем под заказ и упаковываем в вакуум.',
    sliced: 'Нарезано и упаковано. Открыли — и на стол.',
    leg: 'Окорок целиком. Для тех, кто режет сам.',
    cheese: 'Твёрдые и мягкие сыры для нарезки и наборов.',
    olives: 'Банки, брускетты и антипасти.',
    snacks: 'Паштеты, рийеты и хлебные палочки.',
    oils: 'Оливковое масло для хлеба и салатов.',
    spices: 'Соль, перец и смеси для гриля.',
    sweets: 'Вяленые фрукты и орехи к чаю.',
    chocolate: 'KREOLA. Плитка к кофе.',
    extras: 'Ножи, доски и хамонеры.',
    certificate: 'Пусть выбирает тот, кому дарите.',
  };

  const el = {
    head: document.querySelector('[data-head]'),
    menuBtn: document.querySelector('[data-menu-btn]'),
    mobileNav: document.querySelector('[data-mobile-nav]'),
    navCatalog: document.querySelectorAll('[data-nav="catalog"]'),
    picker: document.querySelector('[data-category-picker]'),
    chips: document.querySelector('[data-chips]'),
    search: document.querySelector('[data-search]'),
    groups: document.querySelector('[data-groups]'),
    catalogStatus: document.querySelector('[data-catalog-status]'),
    catalogEmpty: document.querySelector('[data-catalog-empty]'),
    catalogLede: document.querySelector('[data-catalog-lede]'),
    kit: document.querySelector('[data-kit]'),
    kitTitle: document.querySelector('[data-kit-title]'),
    kitBlurb: document.querySelector('[data-kit-blurb]'),
    kitTotal: document.querySelector('[data-kit-total]'),
    kitAdd: document.querySelector('[data-kit-add]'),
    kitClear: document.querySelector('[data-kit-clear]'),
    product: document.querySelector('[data-product]'),
    orderForm: document.querySelector('[data-order-form]'),
    checkoutEmpty: document.querySelector('[data-checkout-empty]'),
    checkoutLines: document.querySelector('[data-checkout-lines]'),
    checkoutTotal: document.querySelector('[data-checkout-total]'),
    summaryCount: document.querySelector('[data-summary-count]'),
    summaryMethod: document.querySelector('[data-summary-method]'),
    summaryPayment: document.querySelector('[data-summary-payment]'),
    approxNote: document.querySelector('[data-approx-note]'),
    checkoutStatus: document.querySelector('[data-checkout-status]'),
    cart: document.querySelector('[data-cart]'),
    cartBody: document.querySelector('[data-cart-body]'),
    cartFoot: document.querySelector('[data-cart-foot]'),
    cartNote: document.querySelector('[data-cart-note]'),
    total: document.querySelector('[data-total]'),
    closeCart: document.querySelector('[data-close]'),
    goCheckout: document.querySelector('[data-go-checkout]'),
    count: document.querySelector('[data-count]'),
    toast: document.querySelector('[data-toast]'),
    cartButton: document.querySelector('[data-open-cart]'),

    mini: document.querySelector('[data-mini]'),
    miniLines: document.querySelector('[data-mini-lines]'),
    miniTotal: document.querySelector('[data-mini-total]'),
    miniClose: document.querySelector('[data-mini-close]'),
    miniOpen: document.querySelector('[data-mini-open]'),
    miniCheckout: document.querySelector('[data-mini-checkout]'),
    quickDialog: document.querySelector('[data-quick-dialog]'),
    quickKicker: document.querySelector('[data-quick-kicker]'),
    quickTitle: document.querySelector('[data-quick-title]'),
    quickBody: document.querySelector('[data-quick-body]'),
    quickClose: document.querySelector('[data-quick-close]'),
  };

  const views = [...document.querySelectorAll('[data-view]')];
  const state = { cat: 'all', q: '', kit: null, menuOpen: false, miniOpen: false };
  const groupLimits = new Map();
  const desktopQuery = window.matchMedia('(min-width: 880px)');

  // iOS < 15.4 не знает <dialog>: showModal/close/open эмулируются атрибутом,
  // иначе корзина и быстрый просмотр падают с TypeError, а закрытые панели остаются в потоке.
  if (typeof document.createElement('dialog').showModal !== 'function') {
    document.documentElement.classList.add('legacy-modal');
    for (const dlg of [el.cart, el.quickDialog, document.querySelector('#demo-receipt')]) {
      if (!dlg) continue;
      Object.defineProperties(dlg, {
        open: {
          get() { return this.hasAttribute('open'); },
          set(value) {
            if (value) this.showModal();
            else this.close();
          },
          configurable: true,
        },
        showModal: {
          value() {
            this.setAttribute('open', '');
            document.documentElement.classList.add('legacy-open');
          },
          configurable: true,
          writable: true,
        },
        close: {
          value() {
            this.removeAttribute('open');
            if (!document.querySelector('dialog[open]')) {
              document.documentElement.classList.remove('legacy-open');
            }
            this.dispatchEvent(new Event('close'));
          },
          configurable: true,
          writable: true,
        },
      });
    }
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      document.querySelector('dialog[open]')?.close();
    });
    document.addEventListener('click', (event) => {
      const open = document.querySelector('dialog[open]');
      if (open && !open.contains(event.target)) open.close();
    }, true);
  }

  let routeName = 'home';
  let renderedProductId = null;
  let productQty = 1;
  let quickProductId = null;
  let quickQty = 1;
  const searchCatalog = buildSearch(data);
  let searchTimer = 0;
  let firstRoute = true;
  let navigationId = 0;
  let toastTimer = 0;
  let cartOpener = null;
  let quickOpener = null;
  let miniOpener = null;
  let scrollTicking = false;
  let lastScrollY = window.scrollY;
  let backNavigation = false;
  let currentRouteKey = null;
  const scrollMemory = new Map();

  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  const plural = (n, forms) => {
    const abs = Math.abs(n) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return forms[2];
    if (last === 1) return forms[0];
    if (last >= 2 && last <= 4) return forms[1];
    return forms[2];
  };

  const reducedMotion = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const arrowIcon = () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.6');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M2.5 8h10M8.5 3.5 13 8l-4.5 4.5');
    svg.append(path);
    return svg;
  };

  const quickIcon = () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.6');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const eye = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    eye.setAttribute('d', 'M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z');
    const pupil = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    pupil.setAttribute('cx', '12');
    pupil.setAttribute('cy', '12');
    pupil.setAttribute('r', '2.6');
    svg.append(eye, pupil);
    return svg;
  };

  /* ---------- Моушн ---------- */

  const revealSeen = new WeakSet();
  const revealReady = !reducedMotion() && 'IntersectionObserver' in window;
  let revealObserver = null;

  if (revealReady) {
    document.documentElement.classList.add('reveal-ready');
    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-in');
          revealObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -36px 0px' },
    );
  }

  const scanReveals = (root = document) => {
    const nodes = root.matches?.('[data-reveal]')
      ? [root]
      : [...root.querySelectorAll('[data-reveal]')];
    nodes.forEach((node) => {
      if (revealSeen.has(node)) return;
      revealSeen.add(node);
      if (!revealReady) {
        node.classList.add('is-in');
        return;
      }
      const siblings = node.parentElement ? [...node.parentElement.children] : [];
      node.style.setProperty('--reveal-i', String(Math.min(siblings.indexOf(node), 8)));
      revealObserver.observe(node);
    });
  };

  const flyToCart = (source, product, text = '+1') => {
    if (!source || !el.count || reducedMotion()) return;
    const from = source.getBoundingClientRect();
    const to = el.count.getBoundingClientRect();
    if (!from.width || !to.width) return;
    if (to.bottom < 8 || to.top > window.innerHeight - 8) return;
    const node = make('span', 'fly', text);
    const fruit = ingredient(product.title);
    if (fruit) {
      node.classList.add('fly-fruit');
      node.dataset.ingredient = fruit;
      node.prepend(make('i', 'fruit'));
    } else if (product.image) {
      const photo = make('img');
      photo.src = product.image;
      photo.alt = '';
      node.prepend(photo);
    }
    node.setAttribute('aria-hidden', 'true');
    node.style.left = `${from.left + from.width / 2}px`;
    node.style.top = `${from.top + from.height / 2}px`;
    (el.quickDialog?.open ? el.quickDialog : document.body).append(node);
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const arc = { pepper: 64, olive: 32, tomato: 48, plum: 56 }[fruit] ?? 34;
    const spin = { pepper: -52, olive: 155, tomato: 30, plum: -92 }[fruit] ?? 0;
    try {
      const anim = node.animate(
        [
          { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
          {
            transform: `translate(calc(-50% + ${dx * 0.42}px), calc(-50% + ${dy * 0.42 - arc}px)) rotate(${spin}deg) scale(1.22)`,
            opacity: 1,
            offset: 0.55,
          },
          {
            transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${spin * 2}deg) scale(.35)`,
            opacity: 0,
          },
        ],
        { duration: 680, easing: 'cubic-bezier(.2,.7,.25,1)' },
      );
      anim.addEventListener('finish', () => node.remove(), { once: true });
    } catch {
      node.remove();
    }
    window.setTimeout(() => node.remove(), 900);
  };

  const scrollInstant = (top) => {
    const root = document.documentElement;
    const prev = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo({ top, left: 0 });
    root.style.scrollBehavior = prev;
  };

  const animateRouteIn = () => {
    const active = document.querySelector('[data-view]:not([hidden])');
    if (!active || reducedMotion()) return;
    active.classList.remove('route-in');
    void active.offsetWidth;
    active.classList.add('route-in');
    active.addEventListener('animationend', () => active.classList.remove('route-in'), { once: true });
  };

  /* ---------- Карточки товара ---------- */

  const sortKey = (product) => categoryOrder.get(product.cat) ?? 99;

  const metaText = (product) => {
    const parts = [];
    const title = displayTitleOf(product);
    if (product.aging && !new RegExp(`${product.aging}\\s*мес`, 'i').test(title)) {
      parts.push(`${product.aging} мес.`);
    }
    if (product.kind === 'quote') parts.push(`${categoryShort.get(product.cat) ?? 'под заказ'} · под заказ`);
    else if (isWeight(product)) parts.push(`${product.label} · по весу`);
    else parts.push(product.label);
    return parts.join(' · ');
  };

  const monogram = (product, large = false) => {
    const box = make('span', large ? 'monogram monogram--large' : 'monogram');
    box.setAttribute('aria-hidden', 'true');
    const age = isJamon(product) && product.aging;
    box.dataset.category = product?.cat ?? '';
    const short = { chocolate: 'K', extras: 'CT', certificate: '№', oils: 'O', sweets: 'CT', olives: 'О' };
    const letters = make('span', 'monogram-letters', age ? String(age) : short[product?.cat] ?? 'CT');
    const category = make('span', 'monogram-cat', age ? 'мес. выдержки' : categoryShort.get(product?.cat) ?? '');
    box.append(letters, category);
    if (large) {
      box.append(make('small', 'monogram-note', 'Фото пока нет'));
    }
    return box;
  };

  const appendQuoteLinks = (actions, product) => {
    actions.classList.add('quote-links');
    const request = make('button', 'btn btn-solid', 'В корзину для согласования');
    request.type = 'button';
    request.dataset.add = product.id;
    actions.append(request, make('p', 'quote-question', 'Стоимость этой позиции согласуется отдельно.'));
  };

  const appendPhoto = (media, img, product) => {
    media.append(img);
    if (!product.image.startsWith('assets/img/corte-')) return;
    media.classList.add('corte-photo');
    if (product.aging) {
      const age = make('span', 'photo-aging', product.aging + ' мес.');
      age.setAttribute('aria-hidden', 'true');
      media.append(age);
    }
  };

  const syncCatalogButtonStock = (button) => {
    const soldOut = availability.get(button.dataset.add) === 0;
    if (soldOut && document.activeElement === button) {
      // A disabled control cannot retain focus; stay with the same product.
      button.closest('.card')?.querySelector('.card-media')?.focus({ preventScroll: true });
    }
    button.disabled = soldOut;
    button.textContent = soldOut ? 'Нет в наличии' : 'В корзину';
  };

  const makeCard = (product) => {
    const card = make('article', 'card');
    card.dataset.reveal = '';
    const title = displayTitleOf(product);

    const media = make('a', 'card-media');
    media.href = `#/p/${encodeURIComponent(product.id)}`;
    media.setAttribute('aria-label', `${title} — подробнее`);

    if (product.image) {
      const img = make('img');
      img.src = product.thumb ?? product.image;
      img.alt = title;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.fetchPriority = 'low';
      img.width = 640;
      img.height = 640;
      if (product.portrait) media.classList.add('portrait-pack');
      appendPhoto(media, img, product);
    } else {
      media.classList.add('card-noimg');
      media.append(monogram(product));
    }

    const body = make('div', 'card-body');

    const heading = make('h3', 'card-title');
    const titleLink = make('a', null, title);
    titleLink.href = `#/p/${encodeURIComponent(product.id)}`;
    titleLink.title = product.title;
    heading.append(titleLink);

    const meta = make(
      'p',
      'card-meta',
      isWeight(product) ? `${product.label} · цена за кг` : metaText(product),
    );
    const buy = make('div', 'card-buy');
    const price = make('span', 'card-price');

    if (product.kind === 'quote') {
      price.classList.add('is-quote');
      price.textContent = 'по запросу';
      const ask = make('button', 'ask-quote');
      ask.type = 'button';
      ask.dataset.quick = product.id;
      ask.setAttribute('aria-label', `Уточнить наличие «${title}»`);
      ask.append('Уточнить наличие', arrowIcon());
      buy.append(price, ask);
    } else {
      if (isWeight(product)) price.classList.add('is-weight');
      price.textContent = isWeight(product) ? perKgText(product.perKg) : priceText(product.price);
      const add = make('button', 'add');
      add.type = 'button';
      add.dataset.add = product.id;
      syncCatalogButtonStock(add);
      add.setAttribute('aria-label', `Добавить «${title}», ${product.label}`);
      buy.append(price, add);
    }

    body.append(heading, meta, buy);
    const quick = make('button', 'quick-open');
    quick.type = 'button';
    quick.dataset.quick = product.id;
    quick.setAttribute('aria-label', `Быстрый просмотр «${title}»`);
    quick.append(quickIcon());
    card.append(media, quick, body);
    return card;
  };

  /* ---------- Каталог ---------- */

  const GROUP_BATCH = 3;
  let visibleGroups = GROUP_BATCH;
  const resetGroupLimits = () => {
    visibleGroups = GROUP_BATCH;
    groupLimits.clear();
  };

  const catalogList = () => {
    let list = data.products.slice().sort((a, b) => sortKey(a) - sortKey(b));

    if (state.kit) {
      const kit = data.kits.find((item) => item.id === state.kit);
      if (kit) {
        const order = new Map(kit.items.map((item, index) => [item.id, index]));
        list = list
          .filter((product) => order.has(product.id))
          .sort((a, b) => order.get(a.id) - order.get(b.id));
      }
    } else if (state.cat !== 'all') {
      list = list.filter(state.cat === jamon.cat ? isJamon : (product) => product.cat === state.cat);
    }

    return list;
  };

  const updateCatalogLede = () => {
    let text = '';
    if (state.kit) {
      const kit = data.kits.find((item) => item.id === state.kit);
      if (kit) {
        text = `${kit.label} · ${kit.items.length} ${plural(kit.items.length, ['позиция', 'позиции', 'позиций'])} в наборе`;
      }
    } else if (state.q.trim()) {
      const category = state.cat === 'all' ? '' : ` · ${categoryTitle.get(state.cat) ?? ''}`;
      text = `Результаты по запросу «${state.q.trim()}»${category}.`;
    } else if (state.cat !== 'all') {
      const category = [jamon, ...data.categories].find((item) => item.cat === state.cat);
      if (category) {
        text = `${category.title} · ${category.count} ${plural(category.count, ['позиция', 'позиции', 'позиций'])}`;
      }
    }
    el.catalogLede.textContent = text;
    el.catalogLede.hidden = !text;
  };

  const updateCatalogStatus = (total) => {
    let text = `${total} ${plural(total, ['позиция', 'позиции', 'позиций'])}`;
    if (state.kit) {
      text = `Набор · ${text}`;
    } else if (state.q.trim()) {
      text = `${text} по запросу «${state.q.trim()}»`;
    } else if (state.cat !== 'all') {
      const title = categoryTitle.get(state.cat);
      if (title) text = `${title} · ${text}`;
    } else {
      text = `${text} · ${data.categories.length} групп`;
    }
    el.catalogStatus.textContent = text;
    el.catalogEmpty.hidden = total !== 0;
  };

  const makeGroup = (category, products) => {
    const section = make('section', 'group');
    section.id = `group-${category.cat}`;

    const head = make('header', 'group-head');
    const title = make('h2', null, category.title);
    const count = make('span', 'group-count', String(products.length));
    title.append(' ', count);
    const blurb = make('p', 'group-blurb', categoryBlurbs[category.cat] ?? '');
    head.append(title, blurb);

    const limit = groupLimits.get(category.cat) ?? GROUP_PAGE;
    const grid = make('div', 'grid grid--catalog');
    products.slice(0, limit).forEach((product) => grid.append(makeCard(product)));
    section.append(head, grid);

    if (products.length > limit) {
      const wrap = make('div', 'group-more-wrap');
      const more = make(
        'button',
        'btn btn-ghost btn-sm',
        `Показать ещё ${Math.min(GROUP_STEP, products.length - limit)}`,
      );
      more.type = 'button';
      more.dataset.groupMore = category.cat;
      wrap.append(more);
      section.append(wrap);
    }

    scanReveals(section);
    return section;
  };

  const renderCatalog = () => {
    const candidates = catalogList();
    const result = state.q.trim() ? searchCatalog(state.q, candidates) : { products: candidates, kits: [] };
    const list = result.products;
    el.groups.replaceChildren();
    updateCatalogStatus(list.length);
    if (state.cat === 'all' && result.kits.length) {
      for (const kit of result.kits) {
        const link = make('a', 'kit-match', 'Набор «' + kit.label + '» · ' + priceText(kit.total) + ' →');
        link.href = catalogHash({ kit: kit.id });
        el.groups.append(link);
      }
      el.catalogEmpty.hidden = true;
      el.catalogStatus.textContent = list.length ? el.catalogStatus.textContent + ' и наборы' : 'Подходящие наборы';
    }
    if (!list.length) return;

    if (state.kit || state.q.trim()) {
      const grid = make('div', 'grid grid--catalog');
      list.forEach((product) => grid.append(makeCard(product)));
      el.groups.append(grid);
      scanReveals(grid);
      return;
    }

    const categories =
      state.cat === 'all' || state.cat === jamon.cat
        ? data.categories
        : data.categories.filter((category) => category.cat === state.cat);

    const browsing = state.cat === 'all';
    categories.slice(0, browsing ? visibleGroups : categories.length).forEach((category) => {
      const products = list.filter((product) => product.cat === category.cat);
      if (products.length) el.groups.append(makeGroup(category, products));
    });
    if (browsing && visibleGroups < categories.length) {
      const more = make('button', 'btn btn-ghost more-categories',
        'Дальше — ' + categories.slice(visibleGroups, visibleGroups + GROUP_BATCH).map(c => c.title.toLowerCase()).join(', '));
      more.type = 'button';
      more.dataset.moreCategories = '';
      el.groups.append(more);
    }
  };

  const syncChips = () => {
    el.picker.value = state.kit ? '' : state.cat;
    el.chips.querySelectorAll('[data-cat]').forEach((chip) => {
      chip.setAttribute('aria-pressed', String(chip.dataset.cat === state.cat && !state.kit));
    });
  };

  const renderChips = () => {
    const fragment = document.createDocumentFragment();
    [{ cat: 'all', short: 'Всё', title: 'Все позиции', count: data.products.length }, jamon, ...data.categories].forEach(
      (category) => {
        el.picker.add(new Option(category.title, category.cat));
        const chip = make('button', 'chip', category.short);
        chip.type = 'button';
        chip.dataset.cat = category.cat;
        chip.setAttribute('aria-pressed', String(category.cat === 'all'));
        chip.setAttribute('aria-label', `${category.short}, ${category.count} ${plural(category.count, ['позиция', 'позиции', 'позиций'])}`);
        fragment.append(chip);
      },
    );
    el.chips.append(fragment);
  };

  const showCatalog = (filters) => {
    window.clearTimeout(searchTimer);
    if (catalogHash(state) !== catalogHash(filters)) resetGroupLimits();
    Object.assign(state, filters);
    el.search.value = state.q;
    const kit = data.kits.find(item => item.id === state.kit);
    el.kit.hidden = !kit;
    if (kit) {
      el.kitTitle.textContent = kit.title;
      el.kitBlurb.textContent = kit.blurb;
      el.kitTotal.textContent = 'Набор · ' + priceText(kit.total);
    }
    syncChips();
    updateCatalogLede();
    renderCatalog();
    const active = el.chips.querySelector('[aria-pressed=true]');
    el.chips.scrollLeft = active ? active.offsetLeft - el.chips.offsetLeft : 0;
    document.title = (kit?.title || categoryTitle.get(state.cat) || 'Каталог') + ' — CORTE';
  };

  const setCatalogCat = (cat) => {
    const filters = { cat, kit: null, q: el.search.value };
    const hash = catalogHash(filters);
    if (hash !== location.hash) history.pushState(null, '', hash);
    currentRouteKey = hash;
    showCatalog(filters);
    scrollInstant(0);
  };

  /* ---------- Корзина ---------- */

  const normalizeLine = (line) => {
    if (!line || typeof line.id !== 'string') return null;
    const product = byId.get(line.id);
    if (!product) return null;
    const kind = product.kind;
    // Use today's catalog even when a browser has kept an older cart.
    const price = kind === 'quote' || kind === 'weight' ? null : product.price;
    if (kind !== 'weight' && kind !== 'quote' && !Number.isFinite(price)) return null;
    const label = product.label;
    return {
      key: product.id + '|' + label,
      id: product.id,
      title: displayTitleOf(product),
      label,
      price,
      kind,
      perKg: product.perKg ?? line.perKg ?? null,
      image: product.thumb ?? product.image ?? line.image ?? null,
      qty: Math.min(99, Math.max(1, Math.round(Number(line.qty) || 1))),
      ...(kind === 'weight' ? { weightG: validWeight(line.weightG) ? line.weightG : line.weightG === undefined ? 50 : null } : {}),
    };
  };

  const readCartSnapshot = () => {
    let revision;
    try { revision = localStorage.getItem(CART_KEY); }
    catch { return null; }
    let lines = [];
    try {
      const parsed = JSON.parse(revision || '[]');
      if (Array.isArray(parsed)) lines = parsed.map(normalizeLine).filter(Boolean);
    } catch { /* damaged storage is not a cart */ }
    return { revision, lines };
  };
  const initialCart = readCartSnapshot();
  let storedCart = initialCart?.revision;
  let cartStorageAvailable = initialCart !== null;
  let cartEpoch = 0;
  let cart = initialCart?.lines ?? [];
  const cartCount = () => cart.reduce((sum, line) => sum + line.qty, 0);
  const needsQuote = () => cart.some(line => line.kind === 'quote');
  const deliveryRates = rates;
  const availability = new Map();
  const orderKey = 'corte_orders_v1';
  let orderRevision, renderedOrderRevision;
  const readOrders = () => {
    orderRevision = undefined;
    orderRevision = localStorage.getItem(orderKey);
    return parseStoredOrders(orderRevision);
  };
  let orders = [];
  let historyError = null;
  try { orders = readOrders(); } catch (err) { historyError = err; }
  function refreshStock() {
    for (const product of byId.values()) {
      const left = stock(product, orders);
      availability.set(product.id, product.kind === 'weight' ? Math.floor(left / 50) : left);
    }
  }
  refreshStock();

  async function saveOrders(update, checkout = false, reset = null) {
    const save = () => {
      const previousRaw = localStorage.getItem(orderKey);
      if (reset && previousRaw !== reset.revision) {
        throw Error('История изменилась. Проверьте список заказов и подтвердите сброс заново.');
      }
      const current = reset ? [] : parseStoredOrders(previousRaw);
      const updated = update(current);
      const updatedRaw = JSON.stringify(updated);
      localStorage.setItem(orderKey, updatedRaw);
      if (checkout) {
        try {
          localStorage.removeItem(CART_KEY);
        } catch (cleanupError) {
          // The order was written before cart cleanup. Compensate while holding
          // the order lock, but never overwrite a different order revision.
          try {
            if (localStorage.getItem(orderKey) !== updatedRaw) throw Error('order revision changed');
            if (previousRaw === null) localStorage.removeItem(orderKey);
            else localStorage.setItem(orderKey, previousRaw);
            orderRevision = previousRaw;
            orders = current;
            historyError = null;
            refreshStock();
          } catch (rollbackError) {
            // The saved outcome may be uncertain. Avoid a blind retry and
            // direct the customer to check local order history first.
            cartStorageAvailable = false;
            try { orders = readOrders(); historyError = null; }
            catch (readError) { orders = updated; historyError = readError; }
            refreshStock();
            throw Error('Не удалось завершить сохранение. Проверьте историю демо-заказов перед повтором.');
          }
          throw cleanupError;
        }
        storedCart = null;
        cartStorageAvailable = true;
        cartEpoch++;
      }
      orderRevision = updatedRaw;
      orders = updated;
      historyError = null;
      refreshStock();
    };
    if (navigator.locks) await navigator.locks.request(orderKey, save);
    else save();
  }

  const states = {declined:'Платёж отклонён', new:'Принят', packing:'В сборке',
    ready:'Готов к выдаче', done:'Получен', cancelled:'Отменён'};
  const advance = {declined:['Повторить оплату','new'], new:['Начать сборку','packing'],
    packing:['Завершить сборку','ready'], ready:['Подтвердить получение','done']};
  const methods = {pickup:'Самовывоз', cdek:'Пункт выдачи', yandex:'Курьер', drivee:'Экспресс'};
  const orderList = document.querySelector('[data-orders]');
  const storageError = error => error instanceof DOMException || error instanceof SyntaxError
    ? 'Браузер не смог сохранить заказ. Проверьте доступ к локальному хранилищу.' : error.message;
  function renderOrders() {
    renderedOrderRevision = orderRevision;
    orderList.replaceChildren();
    const inventory = document.querySelector('[data-stock]');
    inventory.replaceChildren();
    if (historyError) {
      orderList.append(make('p', 'lede', storageError(historyError)));
      inventory.append(make('p', 'lede', 'Остатки недоступны: не удалось прочитать историю заказов.'));
      return;
    }
    if (!orders.length) orderList.append(make('p', 'lede', 'Заказов пока нет. Соберите корзину и оформите первый демозаказ.'));
    for (const order of orders) {
      const card = make('article', 'ticket');
      const delivery = order.carrier !== 'pickup';
      const status = delivery && order.state === 'ready' ? 'В пути' : states[order.state];
      const payment = order.refunded ? 'Возврат' : order.paid ? 'Оплачено' :
        order.state === 'cancelled' ? 'Без списания' : 'Не оплачено';
      card.append(make('p','kicker', '№ ' + order.number + ' · ' + new Date(order.date).toLocaleString('ru-RU')),
        make('h2', null, status), make('p',null, methods[order.carrier] + ' · ' + paymentText(order.payment) + ' · ' + payment));
      for (const line of order.lines) {
        const row = make('div','ticket-row');
        const p = byId.get(line.id);
        const qty = line.grams ? line.qty + ' × ' + line.grams + ' г' : line.qty + ' шт.';
        const title = p ? make('a',null,displayTitleOf(p)) : make('span',null,'Товар больше не в каталоге');
        if (p) title.href = '#/p/' + p.id;
        const info = make('div');
        const available = p ? ' · На складе ' + stock(p,orders) + (line.grams ? ' г' : ' шт.') : '';
        info.append(title,make('small',null, qty + available));
        row.append(info,make('strong',null,priceText(line.sum)));
        card.append(row);
      }
      const total = make('div','ticket-row');
      total.append(make('span',null,'Доставка ' + priceText(order.delivery)),make('strong',null,'Итого ' + priceText(order.total)));
      card.append(total);
      const actions = make('div','ticket-actions');
      const button = (text, action, primary) => {
        const btn = make('button','btn btn-sm ' + (primary ? 'btn-solid' : 'btn-ghost'),text);
        btn.type = 'button';
        btn.onclick = async () => {
          btn.disabled = true;
          try {
            await saveOrders(all => {
              const item = all.find(o => o.number === order.number && o.date === order.date);
              if (!item || item.state !== order.state) throw Error('Заказ изменился в другой вкладке');
              return all.map(o => o === item ? transition(o,action) : o);
            });
            renderOrders();
            orderList.querySelector('[data-number="' + order.number + '"] h2')?.focus({preventScroll:true});
          } catch (err) { btn.disabled = false; showToast(storageError(err)); }
        };
        actions.append(btn);
      };
      card.dataset.number = order.number;
      card.querySelector('h2').tabIndex = -1;
      if (advance[order.state]) {
        const [text, action] = advance[order.state];
        button(delivery && action === 'ready' ? 'Передать в доставку' :
          action === 'done' && !order.paid ? 'Оплатить и получить' : text,action,true);
        button(order.paid ? 'Отменить и вернуть оплату' : 'Отменить заказ','cancelled',false);
      }
      card.append(actions);
      orderList.append(card);
    }
    for (const p of byId.values()) {
      const row = make('div','ticket-row');
      const title = make('a',null,displayTitleOf(p));
      title.href = '#/p/' + p.id;
      row.append(title,make('strong',null,stock(p,orders) + (p.kind === 'weight' ? ' г' : ' шт.')));
      inventory.append(row);
    }
  }
  document.querySelector('[data-reset-shop]').onclick = async () => {
    // A queued reset may clear only the history this tab offered to erase.
    const reset = {revision: renderedOrderRevision};
    if (!confirm('Очистить историю демозаказов и восстановить все остатки?')) return;
    try { await saveOrders(() => [], false, reset); renderOrders(); } catch (err) { showToast(storageError(err)); }
  };
  window.addEventListener('storage', e => {
    if (e.key === CART_KEY || e.key === null) {
      hideToast();
      refreshCartRevision();
      el.orderForm.elements.consent.checked = false;
      syncCart();
    }
    if (e.key !== orderKey && e.key !== null) return;
    try { orders = readOrders(); historyError = null; }
    catch (err) { historyError = err; if (routeName === 'orders') renderOrders(); showToast(storageError(err)); return; }
    refreshStock();
    if (routeName === 'orders') renderOrders();
    // Inventory only affects the add controls. Preserve the active link/dialog opener.
    if (routeName === 'catalog') el.groups.querySelectorAll('button[data-add]').forEach(syncCatalogButtonStock);
  });

  const canAdd = (id, extra = 1) => {
    const line = cart.find(item => item.id === id);
    const limit = Math.min(20, line?.kind === 'weight'
      ? Math.floor(stock(byId.get(id), orders) / (line.weightG || 50))
      : availability.get(id) ?? 20);
    if ((line?.qty || 0) + extra <= limit) return true;
    const name = displayTitleOf(byId.get(id));
    if (line?.kind === 'weight') {
      showToast(name + ' · на складе ' + stock(byId.get(id),orders) + ' г');
      return false;
    }
    showToast(limit ? name + ' · можно добавить до ' + limit + ' шт. всего' : name + ' · закончился');
    return false;
  };
  const cartHasWeight = () => cart.some((line) => line.kind === 'weight');
  const cartFixedTotal = () =>
    cart.reduce((sum, line) => sum + (Number.isFinite(line.price) ? line.price * line.qty : 0), 0);

  const weightEstimate = (line) => validWeight(line.weightG) && Number.isFinite(line.perKg)
    ? Math.round(line.perKg * line.weightG / 1000) * line.qty
    : null;
  const pricedSubtotal = () => {
    const fixed = cartFixedTotal();
    const weights = cart.filter(line => line.kind === 'weight').map(weightEstimate);
    if (!weights.length) return priceText(fixed);
    const estimate = fixed + weights.reduce((sum, value) => sum + (value ?? 0), 0);
    if (weights.includes(null)) return estimate > 0 ? `≈ ${priceText(estimate)} + по весу` : 'по весу';
    return `≈ ${priceText(estimate)}`;
  };
  const totalText = () => {
    if (!needsQuote()) return pricedSubtotal();
    return cart.every(line => line.kind === 'quote') ? 'По запросу' : pricedSubtotal() + ' + по запросу';
  };
  const totalLabel = () => needsQuote() ? 'До согласования' : cartHasWeight() ? 'Ориентир по товарам' : 'Товары';
  const confirmationNote = () => needsQuote()
    ? 'Согласуем наличие, вес и цену позиций по запросу вместе с остальным заказом. Оплата после подтверждения.'
    : 'Стоимость рассчитывается по весу каждой порции.';
  const lineSumText = (line) => {
    if (line.kind === 'quote') return 'По запросу';
    if (line.kind !== 'weight') return priceText(line.price * line.qty);
    const estimate = weightEstimate(line);
    return estimate === null ? 'по весу' : `≈ ${priceText(estimate)}`;
  };
  const lineQuantityText = (line) => line.kind === 'quote' ? line.qty + ' шт.' : line.kind === 'weight' && validWeight(line.weightG)
    ? `${line.weightG} г × ${line.qty} = ${line.weightG * line.qty} г`
    : `${line.label} × ${line.qty}`;
  const persist = () => {
    if (!ensureCartRevision()) return false;
    try {
      const raw = JSON.stringify(cart);
      localStorage.setItem(CART_KEY, raw);
      storedCart = raw;
      cartStorageAvailable = true;
    } catch {
      cartStorageAvailable = false;
      /* приватный режим — корзина живёт до перезагрузки */
    }
    cartEpoch++;
    return true;
  };

  const hideToast = () => {
    el.toast.classList.remove('is-shown');
    el.toast.querySelector('.toast-action')?.remove();
  };

  const showToast = (text, action = null) => {
    el.toast.replaceChildren(make('span', 'toast-text', text));
    if (action) {
      const button = make('button', 'toast-action', action.label);
      button.type = 'button';
      button.addEventListener('click', () => {
        hideToast();
        action.onClick();
      });
      el.toast.append(button);
    }
    const host = el.cart.open ? el.cart : el.quickDialog?.open ? el.quickDialog : document.body;
    if (el.toast.parentElement !== host) host.append(el.toast);
    el.toast.classList.add('is-shown');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(hideToast, action ? 7000 : 1900);
  };

  const updateBadge = (animate = false) => {
    const count = cartCount();
    document.querySelectorAll('[data-count]').forEach((node) => {
      node.textContent = String(count);
    });
    document.querySelectorAll('[data-open-cart]').forEach((button) => {
      button.setAttribute('aria-controls', desktopQuery.matches && count && !el.cart.open ? el.mini.id : el.cart.id);
      button.setAttribute('aria-expanded', String(el.cart.open || state.miniOpen));
      button.setAttribute(
        'aria-label',
        `Корзина, ${count} ${plural(count, ['позиция', 'позиции', 'позиций'])}`,
      );
    });
    if (animate && el.count) {
      el.count.classList.remove('pop');
      void el.count.offsetWidth;
      el.count.classList.add('pop');
    }
  };

  const makeLine = (line) => {
    const row = make('div', 'cart-line');
    row.dataset.key = line.key;

    const thumb = make('div', 'thumb');
    if (line.image) {
      const img = make('img');
      img.src = line.image;
      img.alt = '';
      img.width = 160;
      img.height = 160;
      img.loading = 'lazy';
      thumb.append(img);
    } else {
      thumb.classList.add('thumb--noimg');
      thumb.append(monogram(byId.get(line.id)));
    }

    const main = make('div', 'line-main');
    const title = make('p', 'line-title', line.title);
    const meta = make('p', 'line-meta', line.kind === 'weight' ? perKgText(line.perKg) : line.label);

    const stepper = make('div', 'stepper');
    const dec = make('button', null, '−');
    dec.type = 'button';
    dec.dataset.dec = '';
    dec.setAttribute(
      'aria-label',
      line.qty === 1 ? `Удалить «${line.title}»` : `Уменьшить количество «${line.title}»`,
    );
    const output = make('output', null, String(line.qty));
    output.setAttribute('aria-label', `Количество: ${line.qty}`);
    const inc = make('button', null, '+');
    inc.type = 'button';
    inc.dataset.inc = '';
    inc.setAttribute('aria-label', `Увеличить количество «${line.title}»`);
    stepper.append(dec, output, inc);

    main.append(title, meta);
    if (line.kind === 'weight') {
      row.classList.add('cart-line--weight');
      const controls = make('div', 'weight-controls');
      const field = make('label', 'weight-field', 'Вес порции, г');
      const input = make('input');
      Object.assign(input, { type: 'number', inputMode: 'numeric', min: '50', max: '2000', step: '1',
        value: line.weightG ?? '', name: 'weight-' + line.id, required: true });
      input.dataset.lineWeight = '';
      input.setAttribute('aria-label', `Вес порции для «${line.title}», г`);
      if (!validWeight(line.weightG)) input.setAttribute('aria-invalid', 'true');
      const quantity = make('div', 'weight-field');
      quantity.append(make('span', null, 'Количество'), stepper);
      field.append(input);
      controls.append(field, quantity);
      const measured = make('p', 'weight-reading', lineQuantityText(line));
      measured.dataset.lineMeasurement = '';
      main.append(controls, measured);
    } else {
      main.append(stepper);
    }

    const side = make('div', 'line-side');
    const sum = make('span', 'line-price', lineSumText(line));
    sum.dataset.lineSum = '';
    const remove = make('button', 'line-remove', 'Удалить');
    remove.type = 'button';
    remove.dataset.remove = '';
    remove.setAttribute('aria-label', `Удалить «${line.title}»`);
    side.append(sum, remove);

    row.append(thumb, main, side);
    return row;
  };

  // The cart and checkout deliberately rebuild line DOM after state changes.
  // Keep the keyboard position only when the focused control belonged to that
  // list; a background refresh must not steal another control's focus.
  const preserveLineFocus = (container, emptyTarget) => {
    const focused = document.activeElement;
    const row = focused?.closest('.cart-line');
    const attribute = ['data-inc', 'data-dec', 'data-remove', 'data-line-weight']
      .find(name => focused?.hasAttribute(name));
    if (!row || !container.contains(row) || !attribute) return () => {};
    const index = [...container.querySelectorAll('.cart-line')].indexOf(row);
    const key = row.dataset.key;
    return () => {
      const rows = [...container.querySelectorAll('.cart-line')];
      const same = rows.find(item => item.dataset.key === key);
      const adjacent = rows[Math.min(index, rows.length - 1)];
      // After deletion, prefer a non-destructive increment on the neighbour.
      const target = same?.querySelector(`[${attribute}]:not(:disabled)`) ||
        (same || adjacent)?.querySelector('[data-inc]:not(:disabled)') ||
        (same || adjacent)?.querySelector('[data-dec]:not(:disabled)');
      (target || emptyTarget())?.focus({ preventScroll: true });
    };
  };

  const renderCart = () => {
    const refocus = preserveLineFocus(el.cartBody, () => el.cartBody.querySelector('a[href="#/catalog"]') || el.closeCart);
    const empty = cart.length === 0;
    el.cartBody.replaceChildren();
    el.cart.querySelector('[data-cart-storage-note]').hidden = cartStorageAvailable;
    el.cartFoot.hidden = empty;

    if (empty) {
      const box = make('div', 'cart-empty');
      const mark = make('span', 'brand-mark');
      mark.setAttribute('aria-hidden', 'true');
      const text = make('p', null, 'Пока пусто. Выберите набор или загляните в каталог.');
      const actions = make('div', 'cart-empty-actions');
      const toCatalog = make('a', 'btn btn-solid btn-sm', 'В каталог');
      toCatalog.href = '#/catalog';
      toCatalog.dataset.closeCart = '';
      const toScenarios = make('a', 'btn btn-ghost btn-sm', 'К наборам');
      toScenarios.href = '#scenarios';
      toScenarios.dataset.closeCart = '';
      actions.append(toCatalog, toScenarios);
      box.append(mark, text, actions);
      el.cartBody.append(box);
      refocus();
      return;
    }

    cart.forEach((line) => el.cartBody.append(makeLine(line)));
    refocus();
    el.total.textContent = totalText();
    el.cart.querySelector('[data-cart-total-label]').textContent = totalLabel();
    el.cartNote.hidden = !cartHasWeight() && !needsQuote();
    el.cartNote.textContent = confirmationNote();
    el.goCheckout.textContent = needsQuote() ? 'Согласовать заказ' : 'Оформить заказ';
  };

  const renderCheckoutLines = () => {
    el.checkoutLines.replaceChildren();
    cart.forEach((line) => el.checkoutLines.append(makeLine(line)));
  };

  const updateCheckoutTotals = () => {
    const count = cart.length;
    el.summaryCount.textContent = `${count} ${plural(count, ['позиция', 'позиции', 'позиций'])}`;
    el.checkoutTotal.textContent = totalText();
    el.orderForm.querySelector('[data-summary-title]').textContent = totalLabel();
    el.approxNote.hidden = !cartHasWeight() && !needsQuote();
    el.approxNote.textContent = confirmationNote();
    syncDeliveryEstimate();
  };

  const renderCheckout = () => {
    const refocus = preserveLineFocus(el.checkoutLines, () => el.checkoutEmpty.querySelector('a[href="#/catalog"]'));
    const has = cart.length > 0;
    el.checkoutEmpty.hidden = has;
    el.orderForm.hidden = !has;
    document.querySelector('[data-checkout-storage-note]').hidden = cartStorageAvailable;
    renderCheckoutLines();
    refocus();
    if (!has) {
      el.checkoutStatus.textContent = '';
      return;
    }
    updateCheckoutTotals();
    syncMethod();
    syncPayment();
  };

  const renderMini = () => {
    if (!el.mini) return;
    el.miniLines.replaceChildren();
    const shown = cart.slice(0, 3);
    shown.forEach((line) => {
      const row = make('div', 'mini-line');
      const thumb = make('span', 'mini-thumb');
      if (line.image) {
        const img = make('img');
        img.src = line.image;
        img.alt = '';
        img.width = 80;
        img.height = 80;
        img.loading = 'lazy';
        thumb.append(img);
      } else {
        thumb.classList.add('mini-thumb--noimg');
        thumb.append(monogram(byId.get(line.id)));
      }
      const copy = make('span', 'mini-copy');
      copy.append(
        make('span', 'mini-name', line.title),
        make('span', 'mini-qty', `${line.label} × ${line.qty}`),
      );
      row.append(thumb, copy, make('span', 'mini-price', lineSumText(line)));
      el.miniLines.append(row);
    });
    if (cart.length > 3) {
      el.miniLines.append(make('p', 'mini-more', `Ещё ${cart.length - 3} ${plural(cart.length - 3, ['позиция', 'позиции', 'позиций'])}`));
    }
    el.miniTotal.textContent = totalText();
    el.mini.querySelector('.mini-total span').textContent = totalLabel();
    el.miniCheckout.textContent = needsQuote() ? 'Согласовать заказ' : 'Оформить';
    if (el.miniCheckout) el.miniCheckout.hidden = cart.length === 0;
  };

  const syncCart = (animate = false) => {
    updateBadge(animate);
    renderCart();
    if (state.miniOpen) renderMini();
    if (routeName === 'checkout') {
      clearCheckoutResult();
      renderCheckout();
    }
  };

  // Storage events are asynchronous; a click can arrive before the event from
  // another tab. Refresh and reject a stale edit instead of losing that tab's cart.
  function refreshCartRevision() {
    const saved = readCartSnapshot();
    if (!saved) { cartStorageAvailable = false; return true; }
    // Retain the last durable revision even after a failed write. If storage
    // returns with another tab's newer cart, never overwrite it from memory.
    if (storedCart === undefined && saved.revision === null) {
      storedCart = null;
      return true;
    }
    if (saved.revision === storedCart) return true;
    cart = saved.lines;
    storedCart = saved.revision;
    cartStorageAvailable = true;
    cartEpoch++;
    el.orderForm.elements.consent.checked = false;
    syncCart();
    return false;
  }

  function ensureCartRevision() {
    if (refreshCartRevision()) return true;
    showToast('Корзина изменилась в другой вкладке. Повторите действие.');
    return false;
  }

  const appendCartLine = (productId, options = {}) => {
    const product = byId.get(productId);
    if (!product || !canAdd(productId, options.qty ?? 1)) return false;
    const kind = product.kind;
    const label = options.label ?? product.label;
    const price = kind === 'weight' ? null : (options.price ?? product.price);
    if (kind !== 'weight' && kind !== 'quote' && !Number.isFinite(price)) return false;
    const key = `${product.id}|${label}`;
    const existing = cart.find((line) => line.key === key);
    if (existing) {
      existing.qty += options.qty ?? 1;
    } else {
      cart.push({
        key,
        id: product.id,
        title: options.title ?? displayTitleOf(product),
        label,
        price,
        kind,
        perKg: product.perKg ?? null,
        image: product.thumb ?? product.image ?? null,
        qty: options.qty ?? 1,
        ...(kind === 'weight' ? { weightG: 50 } : {}),
      });
    }
    return true;
  };

  const addToCart = (productId, options = {}) => {
    if (!ensureCartRevision() || !appendCartLine(productId, options) || !persist()) return false;
    syncCart(true);
    return true;
  };

  const removeWithUndo = (key) => {
    if (!ensureCartRevision()) return;
    const index = cart.findIndex((item) => item.key === key);
    if (index < 0) return;
    const [line] = cart.splice(index, 1);
    if (!persist()) return;
    const epoch = cartEpoch;
    syncCart(false);
    showToast(`«${line.title}» удалено`, {
      label: 'Вернуть',
      onClick: () => {
        // Validate both our local mutation generation and the durable revision.
        if (epoch !== cartEpoch || !ensureCartRevision() || cart.some(item => item.key === key)) {
          showToast('Корзина изменилась. Проверьте её перед восстановлением товара.');
          return;
        }
        cart.splice(Math.min(index, cart.length), 0, line);
        if (!persist()) return;
        syncCart(true);
      },
    });
  };

  const changeQty = (key, delta) => {
    if (!ensureCartRevision()) return;
    const line = cart.find((item) => item.key === key);
    if (!line) return;
    const next = line.qty + delta;
    if (next <= 0) removeWithUndo(key);
    else {
      if (delta > 0 && !canAdd(line.id, delta)) return;
      line.qty = next;
      if (!persist()) return;
      syncCart(false);
    }
  };

  const removeLine = (key) => removeWithUndo(key);

  /* ---------- Карточка товара ---------- */

  const productAddLabel = (product, qty) => {
    if (isWeight(product)) return 'В корзину';
    return `В корзину · ${priceText(product.price * qty)}`;
  };

  const syncProductQty = () => {
    const output = el.product.querySelector('[data-product-qty]');
    if (output) output.textContent = String(productQty);
    const add = el.product.querySelector('[data-product-add]');
    const product = byId.get(renderedProductId);
    if (add && product) add.textContent = productAddLabel(product, productQty);
  };

  const renderProduct = (id) => {
    const product = byId.get(id);
    if (!product) return;

    renderedProductId = id;
    productQty = 1;
    el.product.replaceChildren();
    const titleText = displayTitleOf(product);

    const crumbs = make('nav', 'crumbs');
    crumbs.setAttribute('aria-label', 'Хлебные крошки');
    const homeLink = make('a', null, 'Главная');
    homeLink.href = '#/';
    const catLink = make('a', null, categoryTitle.get(product.cat) ?? 'Каталог');
    catLink.href = catalogHash({ cat: product.cat });
    const current = make('span', null, titleText);
    current.setAttribute('aria-current', 'page');
    crumbs.append(homeLink, make('span', 'crumb-sep', '/'), catLink, make('span', 'crumb-sep', '/'), current);

    const layout = make('div', 'product');

    const media = make('div', 'product-media');
    if (product.image) {
      const img = make('img');
      img.src = product.image;
      img.alt = titleText;
      img.width = 640;
      img.height = 640;
      img.decoding = 'async';
      if (product.portrait) media.classList.add('portrait-pack');
      appendPhoto(media, img, product);
    } else {
      media.classList.add('product-noimg');
      media.append(monogram(product, true));
    }

    const info = make('div', 'product-info');
    const kicker = make('p', 'kicker', categoryTitle.get(product.cat) ?? 'Лавка');
    const title = make('h1', null, titleText);
    title.id = 'product-title';
    title.tabIndex = -1;
    const meta = make('p', 'product-meta', metaText(product));
    const desc = make('p', 'product-desc', product.desc || categoryBlurbs[product.cat] || '');

    const buy = make('div', 'product-buy');
    const price = make('p', 'product-price');

    if (product.kind === 'quote') {
      price.append(make('strong', null, 'по запросу'));
      const actions = make('div', 'product-actions');
      appendQuoteLinks(actions, product);
      buy.append(price, actions);
    } else {
      if (isWeight(product)) {
        price.append(
          make('strong', null, perKgText(product.perKg)),
          make('span', null, `${product.label} · цена за кг`),
        );
      } else {
        price.append(
          make('strong', null, priceText(product.price)),
          make('span', null, product.label),
        );
      }

      const actions = make('div', 'product-actions');

      const qty = make('div', 'qty');
      const dec = make('button', null, '−');
      dec.type = 'button';
      dec.dataset.productDec = '';
      dec.setAttribute('aria-label', 'Уменьшить количество');
      const output = make('output', null, '1');
      output.dataset.productQty = '';
      output.setAttribute('aria-label', 'Количество: 1');
      const inc = make('button', null, '+');
      inc.type = 'button';
      inc.dataset.productInc = '';
      inc.setAttribute('aria-label', 'Увеличить количество');
      qty.append(dec, output, inc);

      const add = make('button', 'btn btn-solid product-add', productAddLabel(product, 1));
      add.type = 'button';
      add.dataset.productAdd = product.id;

      actions.append(qty, add);
      buy.append(price, actions);
      if (isWeight(product)) {
        buy.append(
          make(
            'p',
            'product-note',
            'Выберите вес порции в корзине. Сумма пересчитается сразу.',
          ),
        );
      }
    }

    const facts = make('dl', 'product-facts');
    const fact = (label, value) => {
      const row = make('div');
      row.append(make('dt', null, label), make('dd', null, value));
      facts.append(row);
    };
    fact('Категория', categoryTitle.get(product.cat) ?? 'Лавка');
    if (product.aging) fact('Выдержка', `${product.aging} мес.`);
    if (isWeight(product)) {
      fact('Нарезка', 'от 50 г, по весу');
      fact('Цена за кг', priceText(product.perKg));
    } else {
      fact('Порция', product.label);
    }
    fact('Получение', 'Самовывоз или доставка');

    info.append(kicker, title);
    if (!isWeight(product)) info.append(meta);
    info.append(desc, buy, facts);
    layout.append(media, info);

    const { kit, related } = recommendations(product, data);
    const kitBanner = make('aside', 'product-kit');
    if (kit) {
      const copy = make('div');
      copy.append(
        make('p', 'kicker', 'Входит в набор'),
        make('h2', null, kit.label),
        make('p', null, `${kit.blurb} Набор — ${priceText(kit.total)}.`),
      );
      const kitButton = make('button', 'btn btn-ghost', 'Собрать набор');
      kitButton.type = 'button';
      kitButton.dataset.openKit = kit.id;
      kitBanner.append(copy, kitButton);
    }

    el.product.append(crumbs, layout);

    if (kit) el.product.append(kitBanner);

    if (related.length) {
      const section = make('section', 'related');
      const head = make('header', 'section-head section-head--split');
      const copy = make('div');
      copy.append(make('h2', null, product.cat === 'leg' ? 'Для нарезки и подачи' : 'Что взять в дополнение'));
      head.append(copy);
      const grid = make('div', 'grid grid--catalog');
      related.forEach((item) => grid.append(makeCard(item)));
      section.append(head, grid);
      el.product.append(section);
    }

    scanReveals(el.product);
    document.title = `${titleText} — CORTE`;
  };

  /* ---------- Оформление ---------- */

  const setFieldError = (name, message) => {
    const field = el.orderForm.querySelector(`[data-error-for="${name}"]`);
    const input = el.orderForm.elements.namedItem(name);
    if (field) field.textContent = message;
    if (input && input instanceof HTMLElement) {
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
  };

  const clearErrors = () => {
    setFieldError('consent', '');
  };

  const selectedMethod = () =>
    el.orderForm.querySelector('input[name="method"]:checked')?.value ?? 'pickup';

  const selectedPayment = () => el.orderForm.elements.bankMethod.value;
  const paymentText = value => ({card:'Картой',sbp:'СБП',pay_on_pickup:'При самовывозе'})[value];

  const carrierName = () => el.orderForm.elements.carrier.selectedOptions[0].textContent;

  const syncDeliveryEstimate = () => {
    const delivery = selectedMethod() === 'delivery';
    const option = deliveryRates?.deliveryOptions?.find(item => item.id === el.orderForm.elements.carrier.value);
    const weights = cart.filter(line => line.kind === 'weight').map(weightEstimate);
    const sum = cartFixedTotal() + weights.reduce((acc, cost) => acc + (cost ?? 0), 0);
    const complete = !needsQuote() && !weights.includes(null);
    const threshold = option?.freeEligible ? deliveryRates.freeFrom : null;
    const cost = shipping(delivery ? option.id : 'pickup', sum);
    const known = Number.isFinite(cost);
    el.orderForm.querySelector('[data-shipping-cost]').textContent = known ? priceText(cost) : 'По согласованию';
    el.orderForm.querySelector('[data-estimate]').textContent = known && complete
      ? (cartHasWeight() ? '≈ ' : '') + priceText(sum + cost) : 'После согласования';
    el.orderForm.querySelector('[data-shipping-threshold]').textContent = threshold
      ? 'Бесплатно от ' + priceText(threshold) + '.' : '';
  };

  const syncMethod = () => {
    const delivery = selectedMethod() === 'delivery';
    el.orderForm.querySelector('[data-carrier-field]').hidden = !delivery;
    const pickupBank = el.orderForm.querySelector('[data-pay-pickup]');
    pickupBank.hidden = delivery;
    pickupBank.querySelector('input').disabled = delivery;
    el.orderForm.querySelector('[data-delivery-note]').hidden = !delivery;
    el.orderForm.querySelector('[data-delivery-note]').textContent='Демонстрационный тариф. Данные остаются в браузере.';
    if (delivery && selectedPayment() === 'pay_on_pickup') el.orderForm.elements.bankMethod.value='card';
    syncPayment();
    syncDeliveryEstimate();
    if (el.summaryMethod) el.summaryMethod.textContent = delivery ? carrierName() : 'Самовывоз';
  };

  const syncPayment = () => {
    el.orderForm.querySelector('[data-outcome]').hidden = selectedPayment() === 'pay_on_pickup';
    if (el.summaryPayment) el.summaryPayment.textContent = paymentText(selectedPayment());
  };

  const clearCheckoutResult = () => {
    el.checkoutStatus.textContent = '';
    el.checkoutStatus.classList.remove('is-error');
  };

  const resetCheckoutFeedback = () => {
    clearErrors();
    clearCheckoutResult();
  };

  const focusField = (input) => {
    if (!input) return;
    input.focus({ preventScroll: true });
    input.scrollIntoView({
      block: 'center',
      behavior: reducedMotion() ? 'auto' : 'smooth',
    });
  };

  const setCheckoutStatus = (text, isError = false) => {
    el.checkoutStatus.textContent = text;
    el.checkoutStatus.classList.toggle('is-error', isError);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!cart.length) return;

    clearErrors();
    clearCheckoutResult();
    const form = el.orderForm;
    const consent = form.elements.consent;
    const invalid = el.checkoutLines.querySelector('[data-line-weight][aria-invalid="true"]');
    if (invalid || !consent.checked) {
      if (!consent.checked) setFieldError('consent', 'Подтвердите деморежим');
      setCheckoutStatus(invalid ? 'Укажите вес от 50 до 2 000 г.' : 'Подтвердите деморежим.', true);
      focusField(invalid || consent);
      return;
    }
    const submit = form.querySelector('.summary-submit');
    if (submit.disabled) return;
    const carrier = selectedMethod() === 'delivery' ? form.elements.carrier.value : 'pickup';
    const payment = selectedPayment();
    const declined = form.elements.outcome.value === 'declined';
    if (!cartStorageAvailable) { setCheckoutStatus('Корзина не сохранена. Проверьте хранилище и измените корзину, чтобы сохранить её.', true); return; }
    const snapshot = storedCart;
    // Freeze the reviewed choices before waiting for another tab's write lock.
    const enabled = [...form.elements].filter(control => control.matches('input, select, button') && !control.disabled);
    enabled.forEach(control => { control.disabled = true; });
    form.setAttribute('aria-busy', 'true');
    try {
      await saveOrders(all => {
        if (!cartStorageAvailable || !snapshot || snapshot !== storedCart || snapshot !== localStorage.getItem(CART_KEY) || !cart.length)
          throw Error('Корзина изменилась или недоступна. Проверьте её перед оформлением.');
        return [purchase(byId,all,cart,carrier,payment,declined), ...all];
      }, true);
    } catch (error) {
      setCheckoutStatus(storageError(error), true);
      return;
    } finally {
      enabled.forEach(control => { control.disabled = false; });
      form.setAttribute('aria-busy', 'false');
    }
    const order = orders[0];
    document.querySelector('#receipt-title').textContent = '№ ' + order.number + ' · ' + states[order.state];
    const receipt = document.querySelector('#demo-receipt');
    receipt.querySelector('button').textContent = order.state === 'declined' ? 'К повторной оплате' : 'Открыть заказ';
    const content = receipt.querySelector('[data-demo-lines]');
    content.replaceChildren();
    for (const line of cart) content.append(make('p', null, line.title + ' · ' + lineQuantityText(line)));
    receipt.querySelector('[data-demo-total]').textContent = paymentText(payment) + ' · ' + priceText(order.total);
    receipt.querySelector('button').onclick = () => {
      receipt.close();
      location.hash = '/orders';
    };
    cart = [];
    el.orderForm.reset();
    syncCart();
    receipt.showModal();
  };

  const copyText = async (text) => {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        /* ниже — запасной способ */
      }
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  };

  document.querySelector('[data-copy-catalog]').addEventListener('click', async () => {
    const url = new URL(location.href);
    url.search = '';
    url.hash = catalogHash(state);
    const copied = await copyText(url.href);
    showToast(copied ? 'Ссылка скопирована' : 'Скопируйте адрес из строки браузера');
  });

  /* ---------- Маршруты ---------- */

  const parseRoute = () => {
    const hash = location.hash.replace(/^#/, '');
    if (!hash || hash === '/' || hash === 'top') return { name: 'home' };
    if (hash.startsWith('/p/')) {
      try { return { name: 'product', id: decodeURIComponent(hash.slice(3)) }; }
      catch { return { name: 'catalog', filters: catalogState('', data) }; }
    }
    if (/^\/catalog\/?(?:\?|$)/.test(hash)) return { name: 'catalog', filters: catalogState(hash, data) };
    if (hash === '/checkout' || hash === '/checkout/') return { name: 'checkout' };
    if (hash === '/orders') return {name:'orders'};
    if (hash === '/privacy' || hash === '/privacy/') return { name: 'privacy' };
    if (!hash.startsWith('/')) return { name: 'home', target: hash };
    return { name: 'home' };
  };

  const updateNav = () => {
    const orderLink = document.querySelector('[data-nav="orders"]');
    if (routeName === 'orders') orderLink.setAttribute('aria-current', 'page');
    else orderLink.removeAttribute('aria-current');
    el.navCatalog.forEach((link) => {
      if (routeName === 'catalog') link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  };

  const setTitle = (route) => {
    if (route.name === 'catalog') document.title = 'Каталог — CORTE';
    else if (route.name === 'checkout') document.title = 'Оформление заказа — CORTE';
    else if (route.name === 'orders') document.title = 'Заказы и склад — CORTE';
    else if (route.name === 'privacy') document.title = 'О деморежиме — CORTE';
    else if (route.name === 'home') document.title = 'CORTE — лавка деликатесов';
  };

  const routeKeyOf = (parsed) => parsed.filters ? catalogHash(parsed.filters) :
    `${parsed.name}${parsed.id ? `:${parsed.id}` : ''}${parsed.target ? `#${parsed.target}` : ''}`;

  const applyRoute = (parsed) => {
    routeName = parsed.name;
    setMenu(false);
    closeMini();
    views.forEach((view) => {
      view.hidden = view.dataset.view !== parsed.name;
    });
    document.body.dataset.route = parsed.name;
    updateNav();
    setTitle(parsed);

    if (parsed.name === 'orders') renderOrders();
    if (parsed.name === 'product') renderProduct(parsed.id);
    if (parsed.name === 'checkout') {
      resetCheckoutFeedback();
      renderCheckout();
    }

    if (parsed.name === 'catalog') showCatalog(parsed.filters);
  };

  const route = () => {
    const parsed = parseRoute();

    if (parsed.name === 'product' && !byId.has(parsed.id)) {
      showToast('Такой позиции не нашлось — открыли каталог');
      location.replace('#/catalog');
      return;
    }

    const navigation = ++navigationId;
    const nextKey = routeKeyOf(parsed);
    if (currentRouteKey) scrollMemory.set(currentRouteKey, window.scrollY);
    const restore = backNavigation && scrollMemory.has(nextKey) ? scrollMemory.get(nextKey) : null;
    backNavigation = false;

    closeCart();
    if (el.quickDialog?.open) closeQuick();

    const finalize = () => {
      requestAnimationFrame(() => {
        if (navigation !== navigationId) return;
        // A shopper may have focused the weight field before the first paint.
        const editing = () => document.activeElement?.matches('input, textarea, select, [contenteditable=true]');
        const scrollTop = () => {
          if (navigation === navigationId && !editing()) scrollInstant(restore != null ? restore : 0);
        };
        if (restore != null) {
          scrollTop();
          requestAnimationFrame(scrollTop);
          window.setTimeout(scrollTop, 220);
        } else if (parsed.target) {
          document.getElementById(parsed.target)?.scrollIntoView({
            behavior: reducedMotion() ? 'auto' : 'smooth',
            block: 'start',
          });
        } else {
          scrollTop();
          requestAnimationFrame(scrollTop);
        }

        if (!editing() && !firstRoute && !restore && parsed.name !== 'home' && !parsed.target) {
          const heading = document.querySelector(`[data-view="${parsed.name}"] h1`);
          if (heading) {
            heading.setAttribute('tabindex', '-1');
            heading.focus({ preventScroll: true });
          }
        }
        firstRoute = false;
        currentRouteKey = nextKey;
      });
    };

    const canTransition =
      typeof document.startViewTransition === 'function' &&
      !reducedMotion() &&
      !firstRoute &&
      restore == null &&
      !parsed.target && parsed.name !== 'catalog';
    const initialLoad = firstRoute;

    if (canTransition) {
      try {
        const transition = document.startViewTransition(() => applyRoute(parsed));
        transition.updateCallbackDone.finally(finalize);
      } catch {
        applyRoute(parsed);
        finalize();
        animateRouteIn();
      }
    } else {
      applyRoute(parsed);
      if (!initialLoad) animateRouteIn();
      finalize();
    }
  };

  /* ---------- Меню ---------- */

  const contact = document.querySelector('.contact');
  document.addEventListener('click', (event) => {
    if (!contact.contains(event.target) || event.target.closest('a')) contact.open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && contact.open) {
      contact.open = false;
      contact.querySelector('summary').focus();
    }
  });
  contact.addEventListener('toggle', () => {
    if (contact.open) {
      closeMini();
      setMenu(false);
    }
  });

  const setMenu = (open) => {
    if (!el.menuBtn || !el.mobileNav) return;
    if (state.menuOpen === open) return;
    state.menuOpen = open;
    el.menuBtn.setAttribute('aria-expanded', String(open));
    el.menuBtn.setAttribute(
      'aria-label',
      open ? 'Закрыть меню' : 'Открыть меню',
    );
    el.mobileNav.hidden = !open;
    document.documentElement.classList.toggle('menu-open', open);
    if (open) {
      requestAnimationFrame(() => {
        el.mobileNav.querySelector('a, button')?.focus({ preventScroll: true });
      });
    }
  };

  /* ---------- Диалог ---------- */

  const lockScroll = (on) => {
    document.documentElement.style.overflow = on ? 'hidden' : '';
  };

  const openCart = () => {
    if (el.cart.open) return;
    const opener = document.activeElement;
    closeMini();
    closeQuick();
    setMenu(false);
    cartOpener = opener && opener !== document.body && !opener.closest('.mini')
      ? opener
      : el.cartButton;
    if (typeof el.cart.showModal !== 'function') {
      location.hash = '#/checkout';
      return;
    }
    renderCart();
    el.cart.showModal();
    updateBadge(false);
    lockScroll(true);
  };

  const closeCart = () => {
    if (el.cart.open) el.cart.close();
  };

  const closeMini = (restore = false) => {
    if (!el.mini || !state.miniOpen) return;
    state.miniOpen = false;
    el.mini.hidden = true;
    el.cartButton?.setAttribute('aria-expanded', 'false');
    if (restore) (miniOpener || el.cartButton)?.focus({ preventScroll: true });
    miniOpener = null;
  };

  const openMini = () => {
    if (!desktopQuery.matches || !cart.length || !el.mini) {
      openCart();
      return;
    }
    closeQuick();
    setMenu(false);
    closeMini();
    miniOpener = document.activeElement;
    renderMini();
    el.mini.hidden = false;
    state.miniOpen = true;
    el.cartButton?.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => el.miniCheckout?.focus({ preventScroll: true }));
  };

  const quickPriceText = (product) => {
    if (product.kind === 'quote') return 'по запросу';
    if (isWeight(product)) return perKgText(product.perKg);
    return priceText(product.price);
  };

  const quickAddLabel = (product) => {
    if (isWeight(product)) return 'В корзину';
    return `В корзину · ${priceText(product.price * quickQty)}`;
  };

  const renderQuick = () => {
    const product = byId.get(quickProductId);
    if (!product || !el.quickDialog) return;
    const titleText = displayTitleOf(product);
    el.quickKicker.textContent = categoryTitle.get(product.cat) ?? 'Лавка';
    el.quickTitle.textContent = titleText;
    el.quickBody.replaceChildren();

    const media = make('div', 'quick-media');
    if (product.image) {
      const img = make('img');
      img.src = product.image;
      img.alt = titleText;
      img.width = 480;
      img.height = 480;
      img.decoding = 'async';
      if (product.portrait) media.classList.add('portrait-pack');
      appendPhoto(media, img, product);
    } else {
      media.classList.add('quick-media--noimg');
      media.append(monogram(product, true));
    }

    const info = make('div', 'quick-info');
    const meta = make('p', 'quick-meta', metaText(product));
    const desc = make('p', 'quick-desc', product.desc || categoryBlurbs[product.cat] || '');
    const price = make('p', 'quick-price', quickPriceText(product));
    if (isWeight(product)) price.append(make('span', null, `${product.label} · по весу`));

    const actions = make('div', 'quick-actions');
    if (product.kind === 'quote') {
      appendQuoteLinks(actions, product);
    } else {
      const qty = make('div', 'qty');
      const dec = make('button', null, '−');
      dec.type = 'button';
      dec.dataset.quickDec = '';
      dec.setAttribute('aria-label', 'Уменьшить количество');
      const output = make('output', null, String(quickQty));
      output.dataset.quickQty = '';
      output.setAttribute('aria-label', `Количество: ${quickQty}`);
      const inc = make('button', null, '+');
      inc.type = 'button';
      inc.dataset.quickInc = '';
      inc.setAttribute('aria-label', 'Увеличить количество');
      qty.append(dec, output, inc);
      const add = make('button', 'btn btn-solid quick-add', quickAddLabel(product));
      add.type = 'button';
      add.dataset.quickAdd = product.id;
      actions.append(qty, add);
    }

    const details = make('a', 'link-arrow quick-link', 'Открыть карточку');
    details.href = `#/p/${encodeURIComponent(product.id)}`;
    details.dataset.quickLink = '';

    info.append(meta, desc, price, actions, details);
    el.quickBody.append(media, info);
  };

  const openQuick = (id, opener = null) => {
    const product = byId.get(id);
    if (!product || !el.quickDialog) return;
    closeMini();
    if (el.cart.open) closeCart();
    setMenu(false);
    if (typeof el.quickDialog.showModal !== 'function') {
      location.hash = `#/p/${encodeURIComponent(id)}`;
      return;
    }
    quickProductId = id;
    quickQty = 1;
    quickOpener = opener || document.activeElement;
    renderQuick();
    el.quickDialog.showModal();
    lockScroll(true);
    requestAnimationFrame(() => el.quickTitle?.focus({ preventScroll: true }));
  };

  const closeQuick = () => {
    if (el.quickDialog?.open) el.quickDialog.close();
  };

  const syncQuickQty = () => {
    const product = byId.get(quickProductId);
    const output = el.quickBody.querySelector('[data-quick-qty]');
    if (output) {
      output.textContent = String(quickQty);
      output.setAttribute('aria-label', `Количество: ${quickQty}`);
    }
    const add = el.quickBody.querySelector('[data-quick-add]');
    if (add && product) add.textContent = quickAddLabel(product);
  };

  /* ---------- События ---------- */

  el.menuBtn?.addEventListener('click', () => {
    setMenu(!state.menuOpen);
  });

  el.mobileNav?.addEventListener('click', (event) => {
    if (event.target.closest('a, button')) setMenu(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.menuOpen) {
      setMenu(false);
      el.menuBtn?.focus({ preventScroll: true });
    }
    if (event.key === 'Escape' && state.miniOpen) {
      closeMini(true);
    }
  });

  document.addEventListener('click', (event) => {
    if (!state.menuOpen) return;
    if (event.target.closest('[data-mobile-nav], [data-menu-btn]')) return;
    setMenu(false);
  });

  desktopQuery.addListener(() => updateBadge(false));
  window.addEventListener('resize', () => {
    if (window.innerWidth >= 880 && state.menuOpen) setMenu(false);
    if (!desktopQuery.matches && state.miniOpen) closeMini();
  });

  el.picker.addEventListener('change', () => setCatalogCat(el.picker.value));

  el.chips.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-cat]');
    if (chip) setCatalogCat(chip.dataset.cat);
  });

  const applySearch = () => {
    window.clearTimeout(searchTimer);
    if (routeName !== 'catalog') return;
    const filters = { cat: state.cat, kit: null, q: el.search.value };
    currentRouteKey = catalogHash(filters);
    history.replaceState(null, '', currentRouteKey);
    showCatalog(filters);
    scrollInstant(0);
  };

  el.search.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(applySearch, 110);
  });

  el.search.addEventListener('search', applySearch);

  el.catalogEmpty?.addEventListener('click', (event) => {
    if (!event.target.closest('[data-reset-filters]')) return;
    el.search.value = '';
    setCatalogCat('all');
    el.search.focus({ preventScroll: true });
  });

  el.groups.addEventListener('click', (event) => {
    if (event.target.closest('[data-more-categories]')) {
      const firstNew = visibleGroups;
      visibleGroups += GROUP_BATCH;
      renderCatalog();
      const heading = el.groups.querySelectorAll('h2')[firstNew];
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
      return;
    }
    const more = event.target.closest('[data-group-more]');
    if (!more) return;
    const cat = more.dataset.groupMore;
    const previousLimit = groupLimits.get(cat) ?? GROUP_PAGE;
    groupLimits.set(cat, previousLimit + GROUP_STEP);
    const category = data.categories.find((item) => item.cat === cat);
    if (!category) return;
    const products = data.products.filter((product) => product.cat === cat);
    const previousGroup = more.closest('.group');
    if (!previousGroup) return;
    const wasFocused = document.activeElement === more;
    const group = makeGroup(category, products);
    previousGroup.replaceWith(group);
    // Enter the newly disclosed products when the focused button is replaced.
    if (wasFocused) group.querySelectorAll('.card-media')[previousLimit]?.focus();
  });

  el.kitAdd.addEventListener('click', () => {
    const kit = data.kits.find((item) => item.id === state.kit);
    if (!kit || !ensureCartRevision() || !kit.items.every(item => canAdd(item.id))) return;
    // A kit is one cart edit, not a sequence of individually persisted items.
    const previous = cart.map(line => ({ ...line }));
    for (const item of kit.items) {
      if (!appendCartLine(item.id, {
        label: item.label,
        price: item.price,
        title: item.displayTitle ?? item.title,
      })) {
        cart = previous;
        return;
      }
    }
    if (!persist()) return;
    syncCart(true);
    openCart();
    showToast(`Набор «${kit.label}» в корзине`);
  });

  el.kitClear.addEventListener('click', () => {
    setCatalogCat('all');
    el.chips.querySelector('[data-cat="all"]')?.focus({ preventScroll: true });
  });

  document.addEventListener('click', (event) => {
    const cartButton = event.target.closest('[data-open-cart]');
    if (cartButton) {
      if (state.miniOpen) closeMini(true);
      else openMini();
      return;
    }

    if (event.target.closest('[data-close-cart], [data-close]')) {
      closeCart();
      return;
    }

    if (event.target.closest('[data-mini-close]')) {
      closeMini(true);
      return;
    }

    if (event.target.closest('[data-mini-open]')) {
      closeMini();
      openCart();
      return;
    }

    if (event.target.closest('[data-mini-checkout]')) {
      closeMini();
    }

    const quick = event.target.closest('[data-quick]');
    if (quick) {
      openQuick(quick.dataset.quick, quick);
      return;
    }

    if (event.target.closest('[data-quick-close], [data-quick-link]')) {
      closeQuick();
      if (event.target.closest('[data-quick-link]')) return;
      return;
    }

    if (event.target.closest('[data-quick-inc], [data-quick-dec]')) {
      if (event.target.closest('[data-quick-inc]')) quickQty = Math.min(20, quickQty + 1);
      else quickQty = Math.max(1, quickQty - 1);
      syncQuickQty();
      return;
    }

    const quickAdd = event.target.closest('[data-quick-add]');
    if (quickAdd) {
      const product = byId.get(quickAdd.dataset.quickAdd);
      if (!product || !addToCart(product.id, { qty: quickQty })) return;
      flyToCart(quickAdd, product, `+${quickQty}`);
      showToast(`${displayTitleOf(product)} × ${quickQty} — в корзине`);
      quickQty = 1;
      syncQuickQty();
      return;
    }

    const add = event.target.closest('[data-add]');
    if (add) {
      const product = byId.get(add.dataset.add);
      if (!product) return;
      if (!addToCart(product.id)) return;
      flyToCart(add.closest('.card')?.querySelector('.card-media') || add, product);
      showToast(`${displayTitleOf(product)} — в корзине`);
      if (product.kind === 'quote') {
        closeQuick();
        openCart();
        return;
      }
      add.classList.add('is-added');
      add.textContent = '✓';
      window.setTimeout(() => {
        add.classList.remove('is-added');
        add.textContent = 'В корзину';
      }, 1100);
      return;
    }

    const productAdd = event.target.closest('[data-product-add]');
    if (productAdd) {
      const product = byId.get(productAdd.dataset.productAdd);
      if (!product) return;
      if (!addToCart(product.id, { qty: productQty })) return;
      flyToCart(productAdd, product, `+${productQty}`);
      showToast(`${displayTitleOf(product)} × ${productQty} — в корзине`);
      productAdd.classList.add('is-added');
      productAdd.textContent = 'Добавлено';
      productQty = 1;
      const qtyOutput = el.product.querySelector('[data-product-qty]');
      if (qtyOutput) qtyOutput.textContent = '1';
      window.setTimeout(() => {
        productAdd.classList.remove('is-added');
        syncProductQty();
      }, 1100);
      return;
    }

    const step = event.target.closest('[data-product-inc], [data-product-dec]');
    if (step) {
      if (step.hasAttribute('data-product-inc')) productQty = Math.min(20, productQty + 1);
      else productQty = Math.max(1, productQty - 1);
      syncProductQty();
      const output = el.product.querySelector('[data-product-qty]');
      if (output) output.setAttribute('aria-label', `Количество: ${productQty}`);
      return;
    }

    if (routeName === 'catalog' && event.target.closest('a[href="#/catalog"]') && location.hash === '#/catalog') {
      scrollInstant(0);
    }

    if (state.miniOpen && !event.target.closest('[data-mini], [data-open-cart]')) {
      closeMini();
      return;
    }

    if (!state.menuOpen) return;
    if (event.target.closest('[data-mobile-nav], [data-menu-btn]')) return;
    setMenu(false);
  });

  const handleLineClick = (event) => {
    const line = event.target.closest('.cart-line');
    if (!line) return;
    const key = line.dataset.key;
    if (event.target.closest('[data-inc]')) changeQty(key, 1);
    else if (event.target.closest('[data-dec]')) changeQty(key, -1);
    else if (event.target.closest('[data-remove]')) removeLine(key);
  };

  el.cart.addEventListener('click', (event) => {
    if (event.target === el.cart) {
      closeCart();
      return;
    }
    if (event.target.closest('[data-close-cart]')) {
      closeCart();
      return;
    }
    handleLineClick(event);
  });

  el.checkoutLines.addEventListener('click', handleLineClick);

  const updateLineWeight = (event) => {
    const input = event.target.closest('[data-line-weight]');
    if (!input || !ensureCartRevision()) return;
    const key = input.closest('.cart-line').dataset.key;
    const line = cart.find(item => item.key === key);
    if (!line) return;
    line.weightG = validWeight(input.valueAsNumber) ? input.valueAsNumber : null;
    if (!persist()) return;
    for (const row of document.querySelectorAll('.cart-line--weight')) {
      if (row.dataset.key !== key) continue;
      const field = row.querySelector('[data-line-weight]');
      if (field !== input) field.value = input.value;
      if (line.weightG === null) field.setAttribute('aria-invalid', 'true');
      else field.removeAttribute('aria-invalid');
      row.querySelector('[data-line-sum]').textContent = lineSumText(line);
      row.querySelector('[data-line-measurement]').textContent = lineQuantityText(line);
    }
    el.total.textContent = totalText();
    if (state.miniOpen) renderMini();
    if (routeName === 'checkout') {
      clearCheckoutResult();
      updateCheckoutTotals();
    }
  };
  el.cartBody.addEventListener('input', updateLineWeight);
  el.checkoutLines.addEventListener('input', updateLineWeight);

  el.cart.addEventListener('close', () => {
    lockScroll(false);
    document.body.append(el.toast);
    hideToast();
    if (cartOpener && document.contains(cartOpener) && cartOpener.getClientRects().length) {
      cartOpener.focus({ preventScroll: true });
    } else {
      el.cartButton?.focus({ preventScroll: true });
    }
    cartOpener = null;
    updateBadge(false);
  });

  el.quickDialog?.addEventListener('click', (event) => {
    if (event.target === el.quickDialog) closeQuick();
  });

  el.quickDialog?.addEventListener('close', () => {
    if (el.cart.open) return;
    lockScroll(false);
    document.body.append(el.toast);
    if (quickOpener && document.contains(quickOpener)) {
      quickOpener.focus({ preventScroll: true });
    }
    quickOpener = null;
  });

  el.goCheckout.addEventListener('click', closeCart);

  el.orderForm.addEventListener('change', (event) => {
    if (['method', 'carrier'].includes(event.target.name)) syncMethod();
    if (event.target.name === 'payment' || event.target.name === 'bankMethod') syncPayment();
  });

  el.orderForm.addEventListener('input', (event) => {
    if (event.target.hasAttribute('data-line-weight')) return;
    if (event.target.name) {
      clearCheckoutResult();
      setFieldError(event.target.name, '');
    }
  });

  el.orderForm.addEventListener('submit', handleSubmit);

  document.querySelector('.brand')?.addEventListener('click', () => {
    if (routeName === 'home') {
      window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
  });

  const updateScrollEffects = () => {
    scrollTicking = false;
    const y = window.scrollY;
    el.head.classList.toggle('is-stuck', y > 8);
    el.head.classList.toggle('is-compact', y > 140);

    const goingDown = y > lastScrollY + 6;
    const goingUp = y < lastScrollY - 6;
    if (state.miniOpen && goingDown) closeMini();
    if (goingDown || goingUp || y < 80) lastScrollY = y;

  };

  const onScroll = () => {
    if (scrollTicking) return;
    scrollTicking = true;
    requestAnimationFrame(updateScrollEffects);
  };


  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('popstate', () => {
    backNavigation = true;
  });

  /* ---------- Старт ---------- */

  const entryPrice = Math.min(...data.products.filter(p => isWeight(p) && isJamon(p)).map(p => p.perKg));
  if (Number.isFinite(entryPrice)) {
    document.querySelector('[data-portion-price]').textContent = '50 г — от ' + priceText(Math.round(entryPrice * 50 / 1000));
  }
  for (const link of document.querySelectorAll('.occasions a')) {
    const kit = data.kits.find(k => k.id === catalogState(link.hash, data).kit);
    if (kit) {
      const photo = make('img');
      photo.src = kit.image;
      photo.alt = '';
      photo.decoding = 'async';
      link.prepend(photo);
      link.append(make('strong', null, priceText(kit.total)));
    }
  }


  window.addEventListener('hashchange', route);
  route();

  const afterFirstPaint = (task) => {
    const run = () => window.setTimeout(task, 0);
    requestAnimationFrame(() => requestAnimationFrame(run));
  };

  const deferredTasks = [
    () => {
      scanReveals(document);
      renderChips();
      syncChips();
      const active = el.chips.querySelector('[aria-pressed=true]');
      if (active) el.chips.scrollLeft = active.offsetLeft - el.chips.offsetLeft;
      syncMethod();
      syncPayment();
      updateBadge(false);
      renderCart();
      updateScrollEffects();
    },
  ];

  const runDeferred = () => {
    const task = deferredTasks.shift();
    if (!task) return;
    task();
    requestAnimationFrame(() => window.setTimeout(runDeferred, 40));
  };

  afterFirstPaint(runDeferred);
})();
