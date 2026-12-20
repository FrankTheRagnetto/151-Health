/* ===========================================================================
 * feel.js — come sta l'utente, ogni giorno, a un tocco.
 *
 * Non è un quinto riquadro:
 * è una striscia sotto di loro, nel giorno scelto del calendario. Tre righe,
 * tre scelte l'una; un tocco segna, lo stesso tocco di nuovo toglie. Niente
 * da scrivere, niente conferme. I giorni futuri non si segnano.
 *
 * Il deposito `health.feel.v1` (localStorage), mai gli altri:
 *   { v: 1, days: { 'AAAA-MM-GG': { energy: 1|2|3, mood: 1|2|3, mind: 1|2|3 } } }
 * 1 = il lato basso (slow, low, chaotic), 3 = quello alto (full, good, lucid).
 * Va sulla Box come gli altri depositi (sincro.js) e in «Esporta tutto» (esporta.js).
 * Un deposito illeggibile non si sovrascrive: la copia va da parte prima.
 *
 * Cosa NON fa: niente cibo (cibo.js), niente medie né incroci.
 * ========================================================================= */
(function () {
'use strict';
var H = window.Health, esc = H.esc;
var KEY = 'health.feel.v1';
/* Le icone: energia = batteria rossa/gialla/verde, umore = triste/neutro/felice,
 * mente = annebbiata/normale/lucida. Stessi valori di prima (1 = il lato basso, 3 = quello alto): il deposito non cambia,
 * la mente «caotica» di ieri è l'«annebbiata» di oggi. I nomi restano per chi non vede (aria-label). */
var SVG = function (b) { return '<svg class="fi" viewBox="0 0 24 24" aria-hidden="true">' + b + '</svg>'; };
var BATT = function (n) {
  var bars = '';
  for (var i = 0; i < n; i++) bars += '<rect class="f" x="' + (4.5 + i * 4.6) + '" y="9" width="3.4" height="6" rx=".6"/>';
  return SVG('<rect x="2.5" y="6.5" width="17" height="11" rx="2.2"/><path d="M21.5 10.5v3"/>' + bars);
};
var FACE = function (m) { return SVG('<circle cx="12" cy="12" r="9.5"/><circle class="f" cx="8.8" cy="9.8" r="1.3"/><circle class="f" cx="15.2" cy="9.8" r="1.3"/><path d="' + m + '"/>'); };
var ROWS = [
  { id: 'energy', label: 'Energy', opts: ['Low', 'Medium', 'Full'], icons: [BATT(1), BATT(2), BATT(3)] },
  { id: 'mood',   label: 'Mood',   opts: ['Sad', 'Neutral', 'Happy'],
    icons: [FACE('M8 16.6c2.2-2 5.8-2 8 0'), FACE('M8.3 15.4h7.4'), FACE('M8 14.4c2.2 2.4 5.8 2.4 8 0')] },
  { id: 'mind',   label: 'Mind',   opts: ['Foggy', 'Normal', 'Lucid'],
    icons: [SVG('<path d="M7 12.5a4 4 0 0 1 .6-7.9A5 5 0 0 1 17 6a3.3 3.3 0 0 1 .5 6.5z"/><path d="M4 16h16M6 19.5h12"/>'),
            SVG('<circle cx="9" cy="8" r="3"/><path d="M9 2.5v1M3.5 8h1M5.1 4.1l.7.7"/><path d="M9.5 19a4 4 0 0 1-.4-7.9 5 5 0 0 1 9.4 1.1A3.2 3.2 0 0 1 18 19z"/>'),
            SVG('<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>')] }
];
var D = null;

function load() {
  var r = H.deposito(KEY, function (o) { return o.v === 1 && typeof o.days === 'object' && !!o.days; },
                     function () { return { v: 1, days: {} }; });
  D = r.d;
  if (r.rotto != null) H.daParte(KEY, r.rotto);
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(D)); if (H.sincro) H.sincro.segna(KEY); return true; }
  catch (e) { return false; }
}

/** La striscia del giorno k (HTML). `fut` = giorno che non è ancora arrivato; `titolo` = con «How you feel» in cima. */
function block(k, fut, titolo) {
  if (!D) load();
  var day = D.days[k] || {};
  return '<div class="feel" data-feel="' + esc(k) + '"' + (titolo ? ' data-titolo' : '') + '>' +
    (titolo ? '<span class="tl">How you feel</span>' : '') +
    ROWS.map(function (r) {
      return '<div class="feel-r"><span class="feel-l">' + r.label + '</span>' +
        r.opts.map(function (o, i) {
          var on = day[r.id] === i + 1;
          return '<button class="feel-b' + (on ? ' on' : '') + ' f' + (i + 1) + '" data-f="' + r.id + '" data-v="' + (i + 1) + '"' +
            ' aria-label="' + r.label + ': ' + o + '" aria-pressed="' + on + '"' + (fut ? ' disabled' : '') + '>' + r.icons[i] + '</button>';
        }).join('') + '</div>';
    }).join('') + '</div>';
}
/** Quante delle tre righe sono segnate quel giorno (0-3): la sera guidata e «ieri non segnato» (sera.js). */
function quante(k) { if (!D) load(); var d = D.days[k] || {}; return ROWS.filter(function (r) { return !!d[r.id]; }).length; }
/** Un tocco: segna o toglie, e ridisegna solo la striscia (la pagina sotto il pollice non si muove). */
function wire(root) {
  var box = root.querySelector('[data-feel]');
  if (!box) return;
  box.addEventListener('click', function (e) {
    var b = e.target.closest('[data-f]');
    if (!b || b.disabled) return;
    var k = box.dataset.feel, f = b.dataset.f, v = +b.dataset.v;
    var day = D.days[k] || {};
    if (day[f] === v) delete day[f]; else day[f] = v;
    if (Object.keys(day).length) D.days[k] = day; else delete D.days[k];
    if (!save()) { H.say('The phone memory is full: this was not saved.'); load(); }
    box.outerHTML = block(k, false, box.hasAttribute('data-titolo'));
    if (H.feelCambia) H.feelCambia(k);
    wire(root);
    if (navigator.vibrate) navigator.vibrate(8);
  });
}

(H.ricarica = H.ricarica || {})[KEY] = function () { D = null; };   // dopo un arrivo dalla Box (sincro.js)

H.feel = {
  block: block,
  quante: quante,
  ROWS: ROWS,
  wire: wire,
  /** Per «Ricarica da un file» (esporta.js): quanti giorni segnati. */
  count: function (o) { return o && o.days ? Object.keys(o.days).length : 0; }
};
})();
