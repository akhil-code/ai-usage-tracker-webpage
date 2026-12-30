/*
 * The popup UI. Shared by the extension and the website demo: change it in both.
 * It only draws what it is given. Nothing here fetches anything.
 *
 * One tool's usage:
 *   { id: 'claude', status: 'ok' | 'loading' | 'signedOut' | 'error', plan: 'Max',
 *     limits: [{ label: 'Weekly', left: 46, resetsAt: Date | ISO string | ms }],
 *     credit: { label: 'Prepaid', value: '$14.20' } }          // plan, limits, credit optional
 * `left` is the percentage still available, 0 to 100.
 */
(function (global) {
  'use strict';

  // To add a tool: one entry here, and usage with the same id. `icon` is an image URL; without it the tile shows two letters.
  var PROVIDERS = {
    claude: { name: 'Claude', site: 'claude.ai', url: 'https://claude.ai/settings/usage', signIn: 'https://claude.ai/login', colors: ['#E9762F', '#FFDC52'], tone: '#FFDC52', icon: null },
    chatgpt: { name: 'ChatGPT', site: 'chatgpt.com', url: 'https://chatgpt.com', signIn: 'https://chatgpt.com', colors: ['#7FE0C6', '#D9F26B'], tone: '#D9F26B', icon: null },
    gemini: { name: 'Gemini', site: 'gemini.google.com', url: 'https://gemini.google.com', signIn: 'https://gemini.google.com', colors: ['#58D3EA', '#7D8DFF'], tone: '#7FDDF0', icon: null }
  };
  var LOW = 15; // below this percentage a tool counts as nearly out
  var DAY = 864e5;

  function calm() { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; }

  /* ---- small DOM helpers ---- */
  function h(tag, props) {
    var el = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'vars') Object.keys(v).forEach(function (n) { el.style.setProperty(n, v[n]); });
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) if (arguments[i]) el.append(arguments[i]);
    return el;
  }
  function svg(size, paths, width) {
    var ns = 'http://www.w3.org/2000/svg', el = document.createElementNS(ns, 'svg');
    var set = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': width || 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
    Object.keys(set).forEach(function (k) { el.setAttribute(k, set[k]); });
    paths.forEach(function (d) { var p = document.createElementNS(ns, 'path'); p.setAttribute('d', d.d || d); if (d.o) p.setAttribute('stroke-opacity', d.o); el.append(p); });
    return el;
  }
  var ICONS = {
    logo: function () { return svg(20, ['M3 5v14', 'M9 5v14', 'M15 5v14', { d: 'M21 5v14', o: 0.28 }], 3.6); },
    refresh: function () { return svg(18, ['M20 11a8 8 0 1 0-2.3 6.3', 'M20 4.5V11h-6.5']); },
    settings: function () { return svg(19, ['M4 7h9', 'M4 17h1', 'M11 17h9', 'M19 7h1', 'M13 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0', 'M5 17a3 3 0 1 0 6 0a3 3 0 1 0-6 0']); },
    back: function () { return svg(20, ['M19 12H5', 'M11 6l-6 6 6 6']); }
  };

  /* ---- words ---- */
  function time(d) { return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
  function midnight(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  function daysAway(d, now) { return Math.round((midnight(d) - midnight(now)) / DAY); }
  function shortWhen(at, now) {
    var d = new Date(at), n = daysAway(d, now);
    if (n <= 0) return time(d);
    if (n < 7) return d.toLocaleDateString('en-US', { weekday: 'short' });
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  function longWhen(at, now) { var d = new Date(at); return daysAway(d, now) <= 0 ? time(d) : shortWhen(at, now) + ' ' + time(d); }
  function span(at, now) {
    var min = Math.max(1, Math.round((new Date(at) - now) / 6e4)), days = Math.floor(min / 1440), hours = Math.floor(min % 1440 / 60), mins = min % 60;
    if (days) return days + (days === 1 ? ' day' : ' days') + (hours ? ', ' + hours + ' h' : '');
    if (hours) return hours + ' h' + (mins ? ' ' + mins + ' min' : '');
    return mins + ' min';
  }
  function tightest(limits) { return limits.reduce(function (a, b) { return b.left < a.left ? b : a; }); }

  /* ---- parts ---- */
  function rgb(hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.slice(i, i + 2), 16); }); }
  function bars(p, left, count, step, wait) {
    var a = rgb(p.colors[0]), b = rgb(p.colors[1]), lit = left > 0 ? Math.max(1, Math.round(count * left / 100)) : 0;
    var el = h('span', { class: 'mt-bars' + (lit ? left < LOW ? ' is-low' : '' : ' is-empty'), 'aria-hidden': 'true', vars: { '--step': step + 'ms', '--wait': (wait || 0) + 'ms' } });
    for (var i = 0; i < count; i++) {
      var c = a.map(function (v, k) { return Math.round(v + (b[k] - v) * i / (count - 1)); }).join(',');
      el.append(h('i', { class: i < lit ? 'lit' : null, vars: { '--i': i, '--c': c } }));
    }
    return el;
  }
  function loadingBars(count) {
    var el = h('span', { class: 'mt-bars mt-loading', 'aria-hidden': 'true' });
    for (var i = 0; i < count; i++) el.append(h('i', { vars: { '--i': i } }));
    return el;
  }
  function tile(p) {
    var el = h('span', { class: 'mt-tile', 'aria-hidden': 'true' });
    if (p.icon) el.append(h('img', { src: p.icon, alt: '' })); else el.textContent = p.name.slice(0, 2);
    return el;
  }
  function who(p, note, live) { return h('span', { class: 'mt-who' }, h('span', { class: 'mt-name', text: p.name }), h('span', { class: 'mt-note', text: note, 'aria-live': live ? 'polite' : null })); }
  function number(tag, cls, left) { return h(tag, { class: cls, 'data-left': left, text: left + '%' }); }

  // Numbers count up from 0. The timer lands them even if the browser pauses frames.
  function countUp(root) {
    if (calm()) return function () {};
    var all = Array.from(root.querySelectorAll('[data-left]')), start = performance.now(), raf, end;
    function put(k) { all.forEach(function (n) { n.textContent = Math.round(n.dataset.left * k) + '%'; }); }
    function stop() { cancelAnimationFrame(raf); clearTimeout(end); put(1); }
    function step(now) { var x = Math.min(1, Math.max(0, now - start) / 850); put(1 - Math.pow(1 - x, 3)); if (x < 1) raf = requestAnimationFrame(step); }
    put(0); raf = requestAnimationFrame(step); end = setTimeout(stop, 1200);
    return stop;
  }

  /*
   * All limits. options:
   *   name       text beside the logo
   *   usage      array of tool usage, in display order
   *   selected   id of the card to open first (default: the first readable tool)
   *   onRefresh  returns usage or a promise of it; runs when "Check again" is pressed
   *   onSettings opens settings; the button is left out without it
   *   headingTag tag for the name, default 'h1'
   * Returns { update(usage), refresh(), select(id), tour(ids), stopTour(), destroy() }.
   */
  function overview(root, options) {
    var o = options, usage = o.usage, open = null, cards = {}, stopCount = function () {}, guide = null, busy = false, gone = false, firstDraw = true;
    root.classList.add('mt-popup');
    var checked = h('span', { class: 'mt-checked', 'aria-live': 'polite', text: 'Checked ' + time(new Date()) });
    var list = h('div', { class: 'mt-list' });
    var refreshBtn = h('button', { type: 'button', class: 'mt-icon-btn mt-refresh', 'aria-label': 'Check again', title: 'Check again', onclick: refresh }, ICONS.refresh());
    root.replaceChildren(
      h('header', { class: 'mt-head' },
        h(o.headingTag || 'h1', { class: 'mt-brand' }, ICONS.logo(), h('span', { text: o.name })),
        h('div', { class: 'mt-tools' }, checked, refreshBtn,
          o.onSettings && h('button', { type: 'button', class: 'mt-icon-btn', 'aria-label': 'Settings', title: 'Settings', onclick: o.onSettings }, ICONS.settings()))),
      list);

    function readable(u) { return u.status === 'ok' && u.limits && u.limits.length; }
    function pickFirst() {
      var ok = usage.filter(readable), want = ok.filter(function (u) { return u.id === (open || o.selected); })[0];
      return want ? want.id : ok.length ? ok[0].id : null;
    }

    function compact(u, p, now, wait) {
      var m = tightest(u.limits);
      var note = m.left === 0 ? 'back ' + shortWhen(m.resetsAt, now) : m.left < LOW ? 'nearly out' : 'until ' + shortWhen(m.resetsAt, now);
      return h('button', { type: 'button', class: 'mt-row', 'aria-expanded': 'false', 'aria-label': p.name + ', ' + m.left + '% left, resets ' + longWhen(m.resetsAt, now), onclick: function () { stopTour(); select(u.id, true); } },
        tile(p), who(p, note), bars(p, m.left, 12, 32, wait), number('span', 'mt-pct', m.left));
    }
    function expanded(u, p, now, wait) {
      var m = tightest(u.limits), rest = h('div', { class: 'mt-rest' });
      u.limits.forEach(function (x) {
        if (x === m) return;
        var fill = h('i'); fill.style.width = x.left + '%';
        rest.append(h('div', { class: 'mt-limit' }, h('span', {}, h('span', { text: x.label }), number('b', null, x.left)), h('span', { class: 'mt-track', 'aria-hidden': 'true' }, fill)));
      });
      if (u.credit) rest.append(h('div', { class: 'mt-limit' }, h('span', {}, h('span', { text: u.credit.label }), h('b', { text: u.credit.value }))));
      return h('div', { class: 'mt-open' },
        h('div', { class: 'mt-open-head' }, tile(p), h('h2', { class: 'mt-title', tabindex: '-1' }, p.name + ' ', u.plan && h('span', { text: u.plan })), h('a', { class: 'mt-site', href: p.url, target: '_blank', rel: 'noopener noreferrer', text: p.site })),
        h('div', { class: 'mt-main' }, number('span', 'mt-big', m.left), h('span', { class: 'mt-when' }, h('span', { text: m.label + ' limit' }), h('span', { text: m.left ? 'until ' + longWhen(m.resetsAt, now) : 'back in ' + span(m.resetsAt, now) }))),
        bars(p, m.left, 42, 11, wait), rest);
    }
    function loading(p, big) {
      if (!big) return h('div', { class: 'mt-row' }, tile(p), who(p, 'checking'), loadingBars(12), h('span', { class: 'mt-pct' }));
      return h('div', { class: 'mt-open' },
        h('div', { class: 'mt-open-head' }, tile(p), h('h2', { class: 'mt-title', text: p.name })),
        h('div', { class: 'mt-main' }, h('span', { class: 'mt-reading', text: 'Reading your limits' })), loadingBars(42));
    }
    function trouble(u, p) {
      return u.status === 'signedOut'
        ? h('div', { class: 'mt-row mt-wide' }, tile(p), who(p, 'You\u2019re signed out'), h('a', { class: 'mt-btn', href: p.signIn, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Sign in to ' + p.name, text: 'Sign in' }))
        : h('div', { class: 'mt-row mt-wide' }, tile(p), who(p, 'Couldn\u2019t read your limits'), h('button', { type: 'button', class: 'mt-btn quiet', 'aria-label': 'Try ' + p.name + ' again', onclick: refresh, text: 'Try again' }));
    }
    function fill(u, wait) {
      var p = PROVIDERS[u.id], card = cards[u.id], isOpen = u.id === open;
      if (u.status === 'loading') { isOpen = !open && u === usage[0]; card.classList.toggle('is-open', isOpen); card.replaceChildren(loading(p, isOpen)); return; }
      card.classList.toggle('is-open', isOpen);
      card.replaceChildren(!readable(u) ? trouble(u, p) : isOpen ? expanded(u, p, new Date(), wait) : compact(u, p, new Date(), wait));
    }
    function draw() {
      usage = usage.filter(function (u) { return PROVIDERS[u.id]; });
      open = pickFirst(); stopCount();
      if (usage.some(function (u) { return u.status === 'loading'; })) checked.textContent = 'Checking';
      var keep = {};
      usage.forEach(function (u, at) {
        var p = PROVIDERS[u.id], card = cards[u.id];
        if (!card) card = h('div', { class: 'mt-card mt-enter', vars: { '--at': at, '--a': p.colors[0], '--b': p.colors[1], '--tone': p.tone } });
        cards[u.id] = keep[u.id] = card; list.append(card); fill(u, firstDraw ? 140 + at * 60 : 0);
      });
      Object.keys(cards).forEach(function (id) { if (!keep[id]) { cards[id].remove(); delete cards[id]; } });
      firstDraw = false; stopCount = countUp(list);
    }
    function select(id, focus) {
      if (id === open || !cards[id]) return;
      stopCount(); var before = open; open = id;
      usage.forEach(function (u) { if (u.id === before || u.id === id) fill(u, 0); });
      if (focus) { var t = cards[id].querySelector('.mt-title'); if (t) t.focus({ preventScroll: true }); }
    }
    function update(next) { usage = next; if (checked.textContent === 'Checking') checked.textContent = 'Checked ' + time(new Date()); draw(); }
    function refresh() {
      if (busy) return Promise.resolve();
      stopTour(); busy = true; root.classList.add('is-busy'); refreshBtn.setAttribute('aria-disabled', 'true'); checked.textContent = 'Checking';
      var least = new Promise(function (r) { setTimeout(r, 1100); }); // long enough to see that it checked
      return Promise.all([Promise.resolve().then(function () { return o.onRefresh ? o.onRefresh() : usage; }), least])
        .then(function (r) { if (!gone) { checked.textContent = 'Checked just now'; done(); update(r[0]); } }, function () { if (!gone) { checked.textContent = 'Couldn\u2019t check'; done(); } });
      function done() { busy = false; root.classList.remove('is-busy'); refreshBtn.removeAttribute('aria-disabled'); }
    }
    // Website demo only: open each tool once, then stop. Any hover, focus or click ends it.
    function tour(ids) {
      stopTour(); if (calm()) return;
      var left = ids.slice();
      (function next(wait) { guide = setTimeout(function () { if (!left.length || calm()) return; select(left.shift()); next(2300); }, wait); })(2600);
    }
    function stopTour() { clearTimeout(guide); }
    root.addEventListener('pointerenter', stopTour); root.addEventListener('focusin', stopTour);
    draw();
    return { update: update, refresh: refresh, select: select, tour: tour, stopTour: stopTour,
      destroy: function () { gone = true; stopTour(); stopCount(); root.removeEventListener('pointerenter', stopTour); root.removeEventListener('focusin', stopTour); root.replaceChildren(); root.classList.remove('is-busy'); } };
  }

  /*
   * Connect your tools. options:
   *   tools      [{ id, state: 'idle' | 'signedOut' | 'done', plan, left }]
   *   onConnect  (id) => { state, plan, left } or a promise of it
   *   onSignIn   (id) opens the site's login; without it "Sign in" just tries to connect again
   *   onDone     runs from "Show my limits"; the button waits until one tool is connected
   *   headingTag default 'h1'
   */
  function connect(root, options) {
    var o = options, tools = o.tools.map(function (t) { return Object.assign({}, t); }), rows = {};
    root.classList.add('mt-popup');
    var go = h('button', { type: 'button', class: 'mt-btn dark', onclick: function () { if (o.onDone) o.onDone(); }, text: 'Show my limits' });
    var list = h('div', { class: 'mt-list' });
    root.replaceChildren(
      h('div', { class: 'mt-hero mt-enter' }, h('div', {}, h(o.headingTag || 'h1', { text: 'Connect your tools' }), h('p', { text: 'Uses the logins already in Chrome. No new account.' })), go), list);
    function fill(t) {
      var p = PROVIDERS[t.id], row = rows[t.id];
      var note = { idle: 'Not connected', signedOut: 'You\u2019re signed out', busy: 'Reading your limits', done: (t.plan || 'Free') + ' plan' }[t.state];
      var live = row.querySelector('.mt-note'); if (live) live.textContent = note; else row.append(tile(p), who(p, note, true));
      while (row.children.length > 2) row.lastChild.remove();
      if (t.state === 'busy') { var l = loadingBars(9); l.style.marginRight = '58px'; row.append(l); }
      else if (t.state === 'done') row.append(bars(p, t.left, 9, 45, 120), h('span', { class: 'mt-pct', text: t.left + '%' }));
      else row.append(h('button', { type: 'button', class: 'mt-btn' + (t.state === 'idle' ? ' quiet' : ''), 'aria-label': (t.state === 'idle' ? 'Connect ' : 'Sign in to ') + p.name, onclick: function () { if (t.state === 'signedOut' && o.onSignIn) o.onSignIn(t.id); else run(t); }, text: t.state === 'idle' ? 'Connect' : 'Sign in' }));
      go.disabled = !tools.some(function (x) { return x.state === 'done'; });
    }
    function run(t) {
      var was = t.state; t.state = 'busy'; fill(t);
      Promise.all([Promise.resolve().then(function () { return o.onConnect(t.id); }), new Promise(function (r) { setTimeout(r, 1300); })])
        .then(function (r) { Object.assign(t, r[0]); fill(t); }, function () { t.state = was; fill(t); });
    }
    tools.forEach(function (t, at) { rows[t.id] = h('div', { class: 'mt-row9 mt-enter', vars: { '--at': at + 1 } }); list.append(rows[t.id]); fill(t); });
    return { destroy: function () { root.replaceChildren(); } };
  }

  /* Sample usage, with reset times that always look current. */
  function sample(now) {
    var t = (now || new Date()).getTime(), H = 36e5;
    function at(hours) { return new Date(Math.ceil((t + hours * H) / 6e5) * 6e5); }
    return [
      { id: 'claude', status: 'ok', plan: 'Max', limits: [{ label: '5-hour', left: 82, resetsAt: at(3.3) }, { label: 'Weekly', left: 46, resetsAt: at(43.8) }, { label: 'Fable', left: 64, resetsAt: at(43.8) }] },
      { id: 'chatgpt', status: 'ok', plan: 'Plus', limits: [{ label: '5-hour', left: 58, resetsAt: at(1.8) }, { label: 'Weekly', left: 71, resetsAt: at(66.8) }] },
      { id: 'gemini', status: 'ok', plan: 'AI Pro', limits: [{ label: '5-hour', left: 94, resetsAt: at(3.9) }, { label: 'Weekly', left: 88, resetsAt: at(137.8) }] }
    ];
  }

  global.Meters = { PROVIDERS: PROVIDERS, overview: overview, connect: connect, sample: sample, tightest: tightest, calm: calm, parts: { h: h, tile: tile, icons: ICONS, bars: bars } };
})(typeof window !== 'undefined' ? window : this);
