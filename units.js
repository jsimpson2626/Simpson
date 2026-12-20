/* Simpson recipes: weight/volume toggle, non-linear scaling, live step amounts and scaling notes.
   Each page sets window.SU_PAGE = {db, rate, notes} before loading this file.
   db:   "unit|name" -> [kind, grams-or-ml per unit]
         kinds: w weight, l liquid (ml), c count + grams, can can/package + grams,
                canl can + ml, gv native grams (2nd value = grams per cup, for volume mode), k keep as written
   rate: "ulid|name" or "name" -> 0 (fixed) or 0.5 (half rate); "*" applies to every item
   notes: [[min servings, html], ...] shown above Method once servings reach min */
(function () {
  var P = window.SU_PAGE || {};
  var DB = P.db || {}, RATE = P.rate || {}, NOTES = P.notes || [];
  var KEY = 'simpson-units';
  var mode = 'g';
  try { mode = localStorage.getItem(KEY) || 'g'; } catch (e) {}

  function frac(x) {
    if (typeof window.fmt === 'function') return window.fmt(x);
    if (x >= 10) return (Math.round(x * 10) / 10).toString();
    var map = [[0, ''], [0.125, '\u215B'], [0.25, '\u00BC'], [0.333, '\u2153'], [0.375, '\u215C'], [0.5, '\u00BD'],
      [0.625, '\u215D'], [0.667, '\u2154'], [0.75, '\u00BE'], [0.875, '\u215E'], [1, '']];
    var w = Math.floor(x + 1e-9), fr = x - w, best = map[0], d = 1;
    for (var i = 0; i < map.length; i++) { var dd = Math.abs(fr - map[i][0]); if (dd < d) { d = dd; best = map[i]; } }
    if (d > 0.06) return (Math.round(x * 100) / 100).toString();
    if (best[0] === 1) return (w + 1).toString();
    if (w === 0 && best[1]) return best[1];
    return best[1] ? w + best[1] : w.toString();
  }
  function num(x) {
    if (x < 10) return (Math.round(x * 10) / 10).toString();
    return Math.round(x).toString();
  }
  function rateFor(name, listId) {
    if (listId && RATE[listId + '|' + name] !== undefined) return RATE[listId + '|' + name];
    if (RATE[name] !== undefined) return RATE[name];
    if (listId && RATE[listId + '|*'] !== undefined) return RATE[listId + '|*'];
    if (RATE['*'] !== undefined) return RATE['*'];
    return 1;
  }
  function q(qty, factor, name, listId) {
    var r = rateFor(name, listId);
    return qty * (1 + (factor - 1) * r);
  }
  var COUNTABLE = { cup: 'cups', can: 'cans', bag: 'bags', package: 'packages', container: 'containers', clove: 'cloves',
    slice: 'slices', stalk: 'stalks', rib: 'ribs', scoop: 'scoops', stick: 'sticks', packet: 'packets', jar: 'jars',
    block: 'blocks', bunch: 'bunches', head: 'heads', sprig: 'sprigs', pint: 'pints' };
  var SINGULAR = {}; for (var su in COUNTABLE) SINGULAR[COUNTABLE[su]] = su;
  function plural(u, x) {
    if (!u) return u;
    if (x > 1.01 && COUNTABLE[u]) return COUNTABLE[u];
    if (x <= 1.01 && SINGULAR[u]) return SINGULAR[u];
    return u;
  }
  // volume text for a quantity of grams using grams-per-cup density
  function gToVol(g, d) {
    var cups = g / d;
    if (cups >= 0.25) return frac(cups) + ' ' + plural('cup', cups);
    var tbsp = cups * 16;
    if (tbsp >= 1) return frac(tbsp) + ' tbsp';
    return frac(tbsp * 3) + ' tsp';
  }
  function weightText(qty, unit, spec, vol) {
    if (!spec) return null;
    var k = spec[0], g = spec[1];
    if (k === 'k') return null;
    if (k === 'gv') return num(unit === 'kg' ? qty * 1000 : qty) + ' g';
    if (k === 'w') return num(qty * g) + ' g';
    if (k === 'l') return num(qty * g) + ' ml';
    if (k === 'c') return (frac(qty) + (unit ? ' ' + plural(unit, qty) : '')) + ' (' + num(qty * g) + ' g)';
    if (k === 'can') return num(qty * g) + ' g (' + frac(qty) + ' ' + plural(unit, qty) + ')';
    if (k === 'canl') return num(qty * g) + ' ml (' + frac(qty) + ' ' + plural(unit, qty) + ')';
    return null;
  }
  function volumeText(qty, unit, spec, orig) {
    // pages that already show "X g (Y)" keep their US half; drop any "(N g)" add-on
    var m = /^[\d.,]+\s*k?g\s*\((.+)\)$/.exec(orig || '');
    if (m) return m[1];
    var stripped = (orig || '').replace(/\s*\([\d.,]+\s*g\)$/, '');
    if (spec && spec[0] === 'gv' && spec[1] && (unit === 'g' || unit === 'kg')) return gToVol(unit === 'kg' ? qty * 1000 : qty, spec[1]);
    if (spec && unit === 'ml' && spec[0] === 'l') return gToVol(qty, 236.6);
    if (unit && (COUNTABLE[unit] || SINGULAR[unit])) {
      var pm = /^(\S+) (\S+)$/.exec(stripped);
      if (pm && pm[2] === unit) return pm[1] + ' ' + plural(unit, qty);
    }
    return stripped;
  }
  function apply(a) {
    if (a.dataset.q === undefined) return;
    var qty = +a.dataset.q, unit = a.dataset.u, spec = DB[unit + '|' + a.dataset.n];
    var t = mode === 'g' ? weightText(qty, unit, spec) : null;
    a.textContent = t !== null ? t : volumeText(qty, unit, spec, a.dataset.vol);
  }
  function set(a, scaled, unit, name) {
    a.dataset.vol = a.textContent;
    a.dataset.q = scaled;
    a.dataset.u = unit || '';
    a.dataset.n = name;
    apply(a);
  }

  // fallback for lists built without SU.set (e.g. Pizza Dough): parse "123 g"
  function scanLists() {
    var amts = document.querySelectorAll('ul.ing .amt');
    for (var i = 0; i < amts.length; i++) {
      var a = amts[i];
      if (a.dataset.q !== undefined && a.dataset.auto !== '1') continue;
      var n = a.parentNode.querySelector('.nm');
      var txt = a.dataset.auto === '1' ? a.dataset.vol : a.textContent;
      var m = /^([\d.]+)\s*(g|ml)$/.exec(txt.trim());
      if (!m || !n) continue;
      var name = (n.firstChild && n.firstChild.nodeType === 3) ? n.firstChild.nodeValue : n.textContent;
      a.dataset.auto = '1';
      set(a, +m[1], m[2], name.trim());
      a.dataset.vol = txt;
    }
  }

  function factor() {
    var c = document.getElementById('count');
    var base = (typeof BASE !== 'undefined') ? BASE : null;
    if (!c || !base) return 1;
    var v = parseFloat(c.textContent);
    return isNaN(v) ? 1 : v / base;
  }
  function servings() {
    var c = document.getElementById('count');
    return c ? parseFloat(c.textContent) : NaN;
  }

  function updateSteps() {
    var f = factor();
    var spans = document.querySelectorAll('.steps .su');
    for (var i = 0; i < spans.length; i++) {
      var s = spans[i], r = +(s.dataset.r || 1), fr = 1 + (f - 1) * r;
      var unit = s.dataset.u, spec = s.dataset.k ? [s.dataset.k, +s.dataset.g] : null;
      var q1 = +s.dataset.q * fr, q2 = s.dataset.q2 ? +s.dataset.q2 * fr : null;
      var t = null;
      if (mode === 'g' && spec && spec[0] !== 'k') {
        var unitW = spec[0] === 'l' ? ' ml' : ' g';
        t = num(q1 * spec[1]) + (q2 !== null ? '&ndash;' + num(q2 * spec[1]) : '') + unitW;
      }
      if (t === null) {
        var u = plural(unit, q2 !== null ? q2 : q1);
        t = frac(q1) + (q2 !== null ? '&ndash;' + frac(q2) : '') + ' ' + u;
      }
      s.innerHTML = t;
    }
  }

  function updateNotes() {
    var box = document.getElementById('su-notes');
    if (!box) return;
    var s = servings(), html = '';
    for (var i = 0; i < NOTES.length; i++) if (s >= NOTES[i][0]) html += '<p>' + NOTES[i][1] + '</p>';
    box.innerHTML = html ? '<b>Scaling up</b>' + html : '';
    box.style.display = html ? '' : 'none';
  }

  function applyAll() {
    var amts = document.querySelectorAll('ul.ing .amt');
    for (var i = 0; i < amts.length; i++) apply(amts[i]);
    updateSteps();
    var tg = document.querySelectorAll('.su-toggle button');
    for (var j = 0; j < tg.length; j++) tg[j].classList.toggle('on', tg[j].dataset.m === mode);
    // keep the cook-mode ingredient drawer in step if it is open
    var cook = document.getElementById('cook-ing');
    if (cook && cook.children.length) {
      var src = document.querySelectorAll('ul.ing li'), k = 0;
      for (var x = 0; x < src.length; x++) {
        var a = src[x].querySelector('.amt'); if (!src[x].querySelector('.nm')) continue;
        var row = cook.children[k++]; if (row && row.firstChild) row.firstChild.textContent = a ? a.textContent : '';
      }
    }
  }

  function readSteps() {
    return [].slice.call(document.querySelectorAll('.steps li')).map(function (li) {
      var st = li.querySelector('.st'); var title = st ? st.textContent.trim() : '';
      var body = li.textContent.trim(); if (title && body.indexOf(title) === 0) body = body.slice(title.length).trim();
      return { title: title, body: body };
    });
  }

  function css() {
    var s = document.createElement('style');
    s.textContent =
      '.su-toggle{display:inline-flex;background:var(--soft,#e8eef4);border-radius:999px;padding:4px;gap:2px}' +
      '.su-toggle button{border:none;background:transparent;border-radius:999px;padding:0 14px;height:42px;font:600 .85rem "Spline Sans",sans-serif;color:var(--navy,#1f3a5f);cursor:pointer;letter-spacing:.02em}' +
      '.su-toggle button.on{background:var(--navy,#1f3a5f);color:#fff}' +
      '#su-notes{background:#fbf1ea;border-left:4px solid var(--accent,#c2603a);border-radius:0 12px 12px 0;padding:14px 18px;margin:0 0 18px;font-size:.92rem}' +
      '#su-notes b{display:block;color:var(--accent,#c2603a);font-family:Fraunces,serif;font-size:1rem;margin-bottom:4px}' +
      '#su-notes p{margin:4px 0 0}' +
      '.steps .su{font-weight:600;color:var(--accent,#c2603a);white-space:nowrap}';
    document.head.appendChild(s);
  }

  function setup() {
    css();
    var host = document.querySelector('.scaler-right') || document.querySelector('.cfoot') || document.querySelector('.scaler');
    if (host) {
      var t = document.createElement('div');
      t.className = 'su-toggle'; t.setAttribute('role', 'group'); t.setAttribute('aria-label', 'Measurement units');
      t.innerHTML = '<button type="button" data-m="g">Grams</button><button type="button" data-m="v">Cups</button>';
      var cookBtn = host.querySelector('.cook-go');
      host.insertBefore(t, cookBtn || null);
      t.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        mode = b.dataset.m; try { localStorage.setItem(KEY, mode); } catch (er) {}
        applyAll();
      });
    }
    var steps = document.querySelector('ol.steps');
    if (steps && NOTES.length) {
      var box = document.createElement('div'); box.id = 'su-notes'; box.style.display = 'none';
      steps.parentNode.insertBefore(box, steps);
    }
    var count = document.getElementById('count');
    if (count && window.MutationObserver) {
      new MutationObserver(function () { updateSteps(); updateNotes(); }).observe(count, { childList: true, characterData: true, subtree: true });
    }
    var lists = document.querySelectorAll('ul.ing');
    for (var i = 0; i < lists.length && window.MutationObserver; i++) {
      new MutationObserver(scanLists).observe(lists[i], { childList: true });
    }
    scanLists();
    applyAll();
    updateNotes();
  }

  window.SU = { q: q, set: set, readSteps: readSteps, apply: applyAll };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup);
  else setup();
})();
