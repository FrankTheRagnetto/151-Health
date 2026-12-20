/* ===========================================================================
 * cibo.js — Food: cosa mangi nel giorno e il ricettario.
 *
 * Decisioni di progetto: sezione Food come Sport, con ricette e ingredienti; pasti semplici, quando vuole,
 * senza ora né obbligo: colazione, pranzo, cena e gli spuntini (prima di colazione, fra i pasti, dopo cena),
 * con ingredienti e quantità; un bottone pasti nella pagina del giorno.
 *
 * IL DEPOSITO `health.cibo.v1` (localStorage), come gli altri sulla Box e in «Esporta tutto» (giorni.js DEPOSITI):
 *   { v: 1, days: { 'AAAA-MM-GG': [ { k: 'colazione', what: 'Morning Smoothie', ing: [ { n: 'Banana', q: '1' } ] } ] } }
 *   k = uno dei PASTI qui sotto (id per sempre); what = il NOME scritto (una ricetta rinominata nelle note non
 *   spezza i pasti di ieri); ing = ingredienti e quantità, testo libero. Niente ora: l'utente non la vuole.
 * Dato delicato come le sostanze: esce solo con «Esporta tutto» e sulla Box dell'utente, se collegata.
 *
 * LE RICETTE restano nelle note dell'utente (una cartella di markdown). Il PC ne fa una copia in sola
 * lettura (tools/ricette.py → health/<dir>/ricette.json.gz sulla Box, e data/ricette.json dentro l'APK):
 *   { v: 1, fatto: ISO, ricette: [ { id, nome, cat, info: { time, cost }, ing: [ { n, q } ], passi: [testo] } ] }
 * Qui si legge la più recente fra quella dell'APK, quella della Box e l'ultima tenuta (`health.ricette.copia`,
 * che NON è un deposito: è una copia, non va in «Esporta tutto»).
 *
 * Un pasto costa DUE tocchi (regge solo se ≤ 2): «+ Meal» e la cosa mangiata. Il pasto si indovina
 * dall'ora (oggi) o dal primo che manca (un giorno passato, la sera); si cambia con un tocco in cima.
 * ========================================================================= */
(function () {
'use strict';
var H = window.Health, esc = H.esc;
var KEY = 'health.cibo.v1', COPIA = 'health.ricette.copia';
var PASTI = [
  { id: 'prima',      label: 'Before breakfast' },
  { id: 'colazione',  label: 'Breakfast' },
  { id: 'mattina',    label: 'Morning snack' },
  { id: 'pranzo',     label: 'Lunch' },
  { id: 'pomeriggio', label: 'Afternoon snack' },
  { id: 'cena',       label: 'Dinner' },
  { id: 'dopo',       label: 'After dinner' }
];
var PASTO = {}; PASTI.forEach(function (p, i) { PASTO[p.id] = { label: p.label, n: i }; });
var D = null, R = { v: 1, fatto: '', ricette: [] };

function load() {
  var r = H.deposito(KEY, function (o) { return o.v === 1 && typeof o.days === 'object' && !!o.days; },
                     function () { return { v: 1, days: {} }; });
  D = r.d;
  if (r.rotto != null) H.daParte(KEY, r.rotto);
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(D)); if (H.sincro) H.sincro.segna(KEY); return true; }
  catch (e) { H.say('The phone memory is full: this was not saved.'); load(); return false; }
}
(H.ricarica = H.ricarica || {})[KEY] = function () { D = null; };   // dopo un arrivo dalla Box (sincro.js)
function pasti(k) { if (!D) load(); return (D.days[k] || []).slice().sort(function (a, b) { return (PASTO[a.k] || { n: 9 }).n - (PASTO[b.k] || { n: 9 }).n; }); }
function grezzi(k) { if (!D) load(); return D.days[k] || []; }
function oggi() { return H.ymd(new Date()); }

/* --- le ricette --------------------------------------------------------- */
function buone(o) { return !!(o && o.v === 1 && Array.isArray(o.ricette)); }
/** Tiene la copia più recente (per `fatto`). Vero se è cambiata. */
function prendi(o) {
  if (!buone(o) || String(o.fatto || '') <= String(R.fatto || '') && R.ricette.length) return false;
  R = { v: 1, fatto: String(o.fatto || ''), ricette: o.ricette.filter(function (r) { return r && r.id && r.nome; }) };
  return true;
}
try { prendi(JSON.parse(localStorage.getItem(COPIA))); } catch (e) {}
var ricetteAPK = fetch('data/ricette.json').then(function (r) { return r.ok ? r.json() : null; })
  .then(function (o) { prendi(o); }).catch(function () {});
/** Dalla Box, dopo il primo disegno (mai un ritardo per l'apertura): solo se Health è collegata. */
function dallaBox() {
  var C = window.Capacitor, B = C && C.Plugins && C.Plugins.Box;
  if (!B) return;
  B.stato().then(function (s) {
    if (!s || !s.consegnato) return null;
    return B.leggi({ nome: 'ricette.json.gz' }).then(function (x) {
      var o = x && x.testo ? JSON.parse(x.testo) : null;
      if (prendi(o)) { try { localStorage.setItem(COPIA, JSON.stringify(R)); } catch (e) {} }
    });
  }).catch(function () {});
}
(function attendi() { if (H.pronto) dallaBox(); else setTimeout(attendi, 200); })();
function ricetta(id) { for (var i = 0; i < R.ricette.length; i++) if (R.ricette[i].id === id) return R.ricette[i]; return null; }
function perNome(nome) { var n = String(nome).toLowerCase(); for (var i = 0; i < R.ricette.length; i++) if (R.ricette[i].nome.toLowerCase() === n) return R.ricette[i]; return null; }
function copiaIng(ing) { return (ing || []).map(function (x) { return { n: String(x.n || ''), q: String(x.q || '') }; }).filter(function (x) { return x.n; }); }

/** Il pasto indovinato: oggi dall'ora; un giorno passato (o la sera) il primo pasto vero che manca. */
function indovina(k) {
  var fatti = {}; grezzi(k).forEach(function (m) { fatti[m.k] = true; });
  var now = new Date(), h = now.getHours() + now.getMinutes() / 60;
  if (k === oggi() && h < 21) {
    if (h < 4) return 'dopo';                // dopo mezzanotte: lo spuntino della sera
    if (h < 10.5) return fatti.colazione ? 'mattina' : 'colazione';
    if (h < 12) return 'mattina';
    if (h < 15.5) return fatti.pranzo ? 'pomeriggio' : 'pranzo';
    if (h < 19) return 'pomeriggio';
    return fatti.cena ? 'dopo' : 'cena';
  }
  return ['colazione', 'pranzo', 'cena'].filter(function (p) { return !fatti[p]; })[0] || 'dopo';
}
/** Le cose mangiate di recente, una per nome, la più nuova prima (con i suoi ingredienti di quella volta). */
function recenti(max) {
  if (!D) load();
  var visti = {}, out = [];
  Object.keys(D.days).sort().reverse().forEach(function (k) {
    (D.days[k] || []).slice().reverse().forEach(function (m) {
      var n = String(m.what || '').toLowerCase();
      if (!n || visti[n] || out.length >= max) return;
      visti[n] = true; out.push(m);
    });
  });
  return out;
}

function aggiungi(k, p, what, ing) {
  if (!D) load();
  (D.days[k] = D.days[k] || []).push({ k: p, what: String(what).slice(0, 80), ing: copiaIng(ing) });
  if (save()) H.toast(PASTO[p].label + ': ' + what);
}

/* --- «+ Meal»: la finestrella dei due tocchi ------------------------------ */
function nuovo(k, fatto) {
  var p = indovina(k);
  function draw(box) {
    var rec = recenti(8), recN = {};
    rec.forEach(function (m) { recN[String(m.what).toLowerCase()] = true; });
    var rr = R.ricette.filter(function (r) { return !recN[r.nome.toLowerCase()]; });
    var html = '<div class="kick">' + esc(H.dataLunga(k)) + '</div>' +
      '<div class="mchips" role="radiogroup" aria-label="meal">' + PASTI.map(function (x) {
        return '<button class="mchip' + (x.id === p ? ' on' : '') + '" data-p="' + x.id + '" role="radio" aria-checked="' + (x.id === p) + '">' + x.label + '</button>';
      }).join('') + '</div>' +
      '<div class="mnew"><input class="find" type="text" maxlength="80" placeholder="Something else: one word" aria-label="what you ate">' +
      '<button class="btn primary" data-add-w>Add</button></div>';
    if (rec.length) html += '<h2>Eaten lately</h2><div class="mpick">' + rec.map(function (m, i) {
      return '<button class="mp" data-rec="' + i + '"><b>' + esc(m.what) + '</b>' +
        (m.ing && m.ing.length ? '<small>' + esc(m.ing.map(function (x) { return x.n; }).join(', ')) + '</small>' : '') + '</button>';
    }).join('') + '</div>';
    if (rr.length) html += '<h2>Recipes</h2><div class="mpick">' + rr.map(function (r) {
      return '<button class="mp" data-ric="' + esc(r.id) + '"><b>' + esc(r.nome) + '</b><small>' + esc(r.cat || '') + '</small></button>';
    }).join('') + '</div>';
    if (!rec.length && !rr.length) html += '<p class="sub">Write what you ate above.</p>';
    box.innerHTML = '<div class="grip"></div>' + html;
    box.querySelectorAll('[data-p]').forEach(function (b) {
      b.onclick = function () {
        p = b.dataset.p;
        box.querySelectorAll('[data-p]').forEach(function (c) { var on = c.dataset.p === p; c.classList.toggle('on', on); c.setAttribute('aria-checked', on); });
      };
    });
    var inp = box.querySelector('.find');
    function scritto() {
      var w = inp.value.trim();
      if (!w) { inp.focus(); return; }
      var r = perNome(w), prima = recenti(50).filter(function (m) { return String(m.what).toLowerCase() === w.toLowerCase(); })[0];
      H.popClose(); aggiungi(k, p, r ? r.nome : w, r ? r.ing : prima ? prima.ing : []); fatto();
    }
    box.querySelector('[data-add-w]').onclick = scritto;
    inp.onkeydown = function (e) { if (e.key === 'Enter') scritto(); };
    box.querySelectorAll('[data-rec]').forEach(function (b) {
      b.onclick = function () { var m = rec[+b.dataset.rec]; H.popClose(); aggiungi(k, p, m.what, m.ing); fatto(); };
    });
    box.querySelectorAll('[data-ric]').forEach(function (b) {
      b.onclick = function () { var r = ricetta(b.dataset.ric); H.popClose(); aggiungi(k, p, r.nome, r.ing); fatto(); };
    });
  }
  ricetteAPK.then(function () { H.pop('', draw); });
}

/* --- un pasto segnato: cosa, pasto, ingredienti e quantità ------------------ */
function modifica(k, m, fatto) {
  var cur = { k: m.k, what: m.what, ing: copiaIng(m.ing) };
  function draw(box) {
    var html = '<div class="kick">' + esc(H.dataLunga(k)) + '</div>' +
      '<div class="mchips">' + PASTI.map(function (x) {
        return '<button class="mchip' + (x.id === cur.k ? ' on' : '') + '" data-p="' + x.id + '">' + x.label + '</button>';
      }).join('') + '</div>' +
      '<input class="find mwhat" type="text" maxlength="80" value="' + esc(cur.what) + '" aria-label="what you ate">' +
      '<h2>Ingredients</h2><div class="ming">' + cur.ing.map(function (x, i) {
        return '<div class="mi"><input class="mq" data-q="' + i + '" value="' + esc(x.q) + '" placeholder="how much" aria-label="quantity">' +
          '<input class="mn" data-n="' + i + '" value="' + esc(x.n) + '" aria-label="ingredient">' +
          '<button class="lnk" data-x="' + i + '" aria-label="remove">✕</button></div>';
      }).join('') + '</div><button class="btn ghost plus" data-ing>+ Ingredient</button>' +
      '<div class="row pop-act"><button class="btn danger" data-del>Remove meal</button><button class="btn primary" data-ok>Save</button></div>';
    box.innerHTML = '<div class="grip"></div>' + html;
    function leggi() {
      cur.what = box.querySelector('.mwhat').value.trim() || cur.what;
      cur.ing.forEach(function (x, i) { x.q = box.querySelector('[data-q="' + i + '"]').value.trim(); x.n = box.querySelector('[data-n="' + i + '"]').value.trim(); });
    }
    box.querySelectorAll('[data-p]').forEach(function (b) { b.onclick = function () { leggi(); cur.k = b.dataset.p; draw(box); }; });
    box.querySelectorAll('[data-x]').forEach(function (b) { b.onclick = function () { leggi(); cur.ing.splice(+b.dataset.x, 1); draw(box); }; });
    box.querySelector('[data-ing]').onclick = function () {
      leggi(); cur.ing.push({ n: '', q: '' }); draw(box);
      var ns = box.querySelectorAll('.mn'); ns[ns.length - 1].focus();
    };
    box.querySelector('[data-del]').onclick = function () {
      var l = grezzi(k), i = l.indexOf(m);
      if (i !== -1) l.splice(i, 1);
      if (!l.length) delete D.days[k];
      save(); H.popClose(); fatto();
    };
    box.querySelector('[data-ok]').onclick = function () {
      leggi();
      m.k = cur.k; m.what = cur.what.slice(0, 80); m.ing = copiaIng(cur.ing);
      save(); H.popClose(); fatto();
    };
  }
  H.pop('', draw);
}

/* --- la striscia del giorno (giorni.js) e la parte della sera (sera.js) ---- */
/** Una riga sotto «How you feel»: i pasti di quel giorno e «+ Meal». */
function block(k, fut) {
  var l = pasti(k);
  return '<div class="meals" data-meals="' + esc(k) + '"><span class="tl">Meals</span>' +
    '<button class="meals-s" data-meals-open' + (l.length ? '' : ' disabled') + '>' +
      (l.length ? esc(l.map(function (m) { return m.what; }).join(' · ')) : fut ? '' : 'nothing logged') + '</button>' +
    '<button class="meals-add" data-meal-add' + (fut ? ' disabled' : '') + ' aria-label="add a meal">+ Meal</button></div>';
}
function wire(root, redraw) {
  var box = root.querySelector('[data-meals]');
  if (!box) return;
  var k = box.dataset.meals;
  box.querySelector('[data-meal-add]').onclick = function () { nuovo(k, redraw); };
  box.querySelector('[data-meals-open]').onclick = function () { elenco(k, redraw); };
}
/** I pasti di un giorno, in una finestrella: un tocco su uno lo apre. */
function elenco(k, redraw) {
  var l = pasti(k);
  if (!l.length) return;
  H.pop('<div class="kick">Meals</div><h2 class="pop-t">' + esc(H.dataLunga(k)) + '</h2>' + lista(l), function (box) {
    box.querySelectorAll('[data-m]').forEach(function (b) {
      b.onclick = function () { H.popClose(); modifica(k, l[+b.dataset.m], redraw); };
    });
  });
}
function lista(l) {
  return '<div class="daylist">' + l.map(function (m, i) {
    return '<button class="dline" data-m="' + i + '"><span class="tx"><b>' + esc(m.what) + '</b><small>' +
      esc((m.ing || []).map(function (x) { return (x.q ? x.q + ' ' : '') + x.n; }).join(' · ')) + '</small></span>' +
      '<span class="vv">' + esc((PASTO[m.k] || { label: '' }).label) + '</span></button>';
  }).join('') + '</div>';
}
/** La parte «Meals» della sera guidata: l'elenco aperto e un «+ Meal» grande. */
function sera(k) {
  var l = pasti(k);
  return '<div class="sera-meals" data-sera-meals="' + esc(k) + '">' + (l.length ? lista(l) : '<p class="sub">No meals logged yet.</p>') +
    '<button class="btn primary" data-meal-add>+ Meal</button></div>';
}
function seraWire(root, redraw) {
  var box = root.querySelector('[data-sera-meals]');
  if (!box) return;
  var k = box.dataset.seraMeals, l = pasti(k);
  box.querySelector('[data-meal-add]').onclick = function () { nuovo(k, redraw); };
  box.querySelectorAll('[data-m]').forEach(function (b) { b.onclick = function () { modifica(k, l[+b.dataset.m], redraw); }; });
}

/* --- la zona Food: #/cibo, #/cibo/r/<id> ----------------------------------- */
var CAT_ORDINE = ['Savory', 'Sweet', 'Beverage', 'Condiment', 'Special'];
H.page('cibo', function (app, go, parts) {
  if (parts[1] === 'r' && parts[2]) return paginaRicetta(app, go, decodeURIComponent(parts[2]));
  function draw() {
    var k = oggi(), cats = {}, ingr = {};
    R.ricette.forEach(function (r) {
      (cats[r.cat || 'Other'] = cats[r.cat || 'Other'] || []).push(r);
      (r.ing || []).forEach(function (x) { var n = nomeIng(x.n); if (n && ingr[n.toLowerCase()] && ingr[n.toLowerCase()].r.indexOf(r) !== -1) return;
        if (n) (ingr[n.toLowerCase()] = ingr[n.toLowerCase()] || { n: n, r: [] }).r.push(r); });
    });
    var nomi = Object.keys(cats).sort(function (a, b) {
      var x = CAT_ORDINE.indexOf(a), y = CAT_ORDINE.indexOf(b);
      return (x === -1 ? 99 : x) - (y === -1 ? 99 : y) || (a < b ? -1 : 1);
    });
    var html = '<h1>Food</h1><h2>Today</h2><div class="card food-today">' + sera(k) + '</div>';
    html += '<h2>Recipes</h2>';
    if (!R.ricette.length) html += '<p class="sub">No recipes yet: they come from a folder of your recipe notes (tools/ricette.py), in the app or through the Box.</p>';
    nomi.forEach(function (c) {
      html += '<div class="kick catk">' + esc(c) + '</div><div class="mpick">' + cats[c].map(function (r) {
        return '<button class="mp" data-go-r="' + esc(r.id) + '"><b>' + esc(r.nome) + '</b><small>' +
          esc([r.info && r.info.time, (r.ing || []).length + ' ingredients'].filter(Boolean).join(' · ')) + '</small></button>';
      }).join('') + '</div>';
    });
    var il = Object.keys(ingr).sort();
    if (il.length) html += '<button class="btn ghost ingr-t" data-ingr-t aria-expanded="' + apriIng + '">Ingredients · ' + il.length + '</button>' +
      '<div class="ingr"' + (apriIng ? '' : ' hidden') + '>' + il.map(function (n) {
      return '<button class="ichip" data-ingr="' + esc(n) + '">' + esc(ingr[n].n) + (ingr[n].r.length > 1 ? ' <small>' + ingr[n].r.length + '</small>' : '') + '</button>';
    }).join('') + '</div>';
    if (R.fatto) html += '<p class="sub food-da">Recipes copied from your notes ' + esc(H.quando(R.fatto)) + '.</p>';
    app.innerHTML = html;
    seraWire(app, draw);
    var it = app.querySelector('[data-ingr-t]');
    if (it) it.onclick = function () { apriIng = !apriIng; it.setAttribute('aria-expanded', apriIng); app.querySelector('.ingr').hidden = !apriIng; };
    app.querySelectorAll('[data-go-r]').forEach(function (b) { b.onclick = function () { go('#/cibo/r/' + encodeURIComponent(b.dataset.goR)); }; });
    app.querySelectorAll('[data-ingr]').forEach(function (b) {
      b.onclick = function () {
        var it = ingr[b.dataset.ingr];
        H.pop('<div class="kick">Ingredient</div><h2 class="pop-t">' + esc(it.n) + '</h2><div class="daylist">' + it.r.map(function (r) {
          return '<button class="dline" data-go-r="' + esc(r.id) + '"><span class="tx"><b>' + esc(r.nome) + '</b><small>' +
            esc((r.ing || []).filter(function (x) { return String(x.n).toLowerCase().indexOf(it.n.toLowerCase()) === 0; }).map(function (x) { return x.q; }).join(' · ')) +
            '</small></span></button>';
        }).join('') + '</div>', function (pb) {
          pb.querySelectorAll('[data-go-r]').forEach(function (x) { x.onclick = function () { H.popClose(); go('#/cibo/r/' + encodeURIComponent(x.dataset.goR)); }; });
        });
      };
    });
  }
  draw();
  ricetteAPK.then(function () { if (/^#\/cibo\/?$/.test(location.hash) && !app.querySelector('[data-go-r]') && R.ricette.length) draw(); });
}, 'cibo');
H.pages.cibo.back = function (parts) { return parts[1] === 'r' ? '#/cibo' : '#/giorni'; };

var apriIng = false;
/** Il nome di un ingrediente, per l'elenco: senza parentesi, «a pinch of», virgole e misure rimaste. «Pinch of Salt» → «Salt». */
function nomeIng(t) {
  var n = String(t || '').replace(/\([^)]*\)/g, '').replace(/,.*$/, '')
    .replace(/^\s*\+?\s*[\d½⅓¼¾\/.]+\s*\w*\s+/, '')
    .replace(/^(?:a |an |some )?(?:small amount|pinch|splash|dash|handful|bit|drizzle)(?:es)? of /i, '')
    .replace(/^(?:a |an |of )/i, '').replace(/\s+/g, ' ').trim();
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : '';
}

function paginaRicetta(app, go, id) {
  var r = ricetta(id);
  if (!r) { app.innerHTML = '<h1>Food</h1><p class="sub">This recipe is not here (yet).</p>'; return; }
  var info = r.info || {};
  app.innerHTML = '<div class="kick">' + esc(r.cat || 'Recipe') + '</div><h1>' + esc(r.nome) + '</h1>' +
    (info.time || info.cost ? '<p class="sub">' + esc([info.time, info.cost].filter(Boolean).join(' · ')) + '</p>' : '') +
    '<button class="btn primary" data-ate>I ate this today</button>' +
    '<h2>Ingredients</h2><div class="card rcp-ing">' + (r.ing || []).map(function (x) {
      return '<div class="arow"><b>' + esc(x.n) + '</b><span class="q">' + esc(x.q) + '</span></div>';
    }).join('') + '</div>' +
    ((r.passi || []).length ? '<h2>Preparation</h2><ol class="rcp-steps">' + r.passi.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ol>' : '');
  app.querySelector('[data-ate]').onclick = function () { var k = oggi(); aggiungi(k, indovina(k), r.nome, r.ing); };
}

H.cibo = {
  KEY: KEY, PASTI: PASTI, block: block, wire: wire, sera: sera, seraWire: seraWire, pasti: pasti, nuovo: nuovo,
  ricette: function () { return R; },
  /** Per «Ricarica da un file» (esporta.js): quanti giorni con pasti. */
  count: function (o) { return o && o.days ? Object.keys(o.days).length : 0; }
};
})();
