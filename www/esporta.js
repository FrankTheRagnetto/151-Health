/* ===========================================================================
 * esporta.js — «I tuoi dati» nelle Impostazioni: tutto fuori dal telefono,
 * senza cloud («così se pubblicherò al mondo questa app, non
 * dipenderà da cloud o robe strane»).
 *
 *   Esporta tutto       → un file in Download che l'app sa ricaricare:
 *                         { app: '151-health', v: 1, fatto, scheda, sostanze, peso,
 *                           orologio }
 *                         = i tre depositi così come sono (scheda.v1, health.v1,
 *                         health.peso.v1) + dal 16/10/2026 il grezzo dell'orologio
 *                         (orologio.js, tutto(): giorni, allenamenti, profilo) —
 *                         il cloud Zepp perde dati (il buco 2024-2026), il file no.
 *                         Chiave in più, stesso v:1: un file vecchio resta valido.
 *   Ricarica da un file → rimette i tre depositi (e l'orologio, se il file lo ha;
 *                         se non lo ha, l'orologio sul telefono resta com'è) e
 *                         riapre l'app.
 *   Tutto in PDF        → un foglio da leggere, giorno per giorno coi quattro
 *                         riquadri (Health.dayTiles), poi «Salva come PDF».
 *
 * Dal 12/11/2026 c'è anche «My workouts» (health.mine.v1, mine.js), chiave `mine`,
 * stesso v:1. Dal 06/12/2026 anche «How you feel» (health.feel.v1, feel.js), chiave `feel`, stessa regola.
 * Un file di prima non ha `mine`: allora quello sul telefono resta com'è
 * (come l'orologio). Le sue sedute stanno nei giorni, quindi anche nel PDF.
 *
 * Le figure degli esercizi (IndexedDB) restano fuori, come nel backup della
 * palestra: tornano ricaricando la scheda.
 * ========================================================================= */
(function () {
'use strict';
var H = window.Health;
var KEYS = H.DEPOSITI;                                  // la lista unica (giorni.js)
var DAL_PRIMO_GIORNO = { scheda: 1, sostanze: 1, peso: 1 };  // in ogni file; gli altri depositi solo nei file nati dopo di loro

function read(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function stamp(d) { return d.getFullYear() + H.d2(d.getMonth() + 1) + H.d2(d.getDate()); }
var toast = H.toast;    // il bigliettino, uno per tutta l'app (giorni.js)

/** Quante cose ci sono in un pacco: lo dice la conferma prima di ricaricare. */
function counts(p) {
  var s = p.sostanze && p.sostanze.subs ? Object.keys(p.sostanze.subs).length : 0;
  var w = p.peso && p.peso.pesate ? Object.keys(p.peso.pesate).length : 0;
  var g = p.scheda && Array.isArray(p.scheda.history) ? p.scheda.history.length : 0;
  var o = p.orologio && p.orologio.giorni ? Object.keys(p.orologio.giorni).length : 0;
  var m = 'mine' in p ? (p.mine ? ', ' + H.mine.counts(p.mine) : ', no own workouts') : ' (no own workouts in the file: the phone\'s stay as they are)';
  var f = 'feel' in p ? ', ' + (H.feel ? H.feel.count(p.feel) : 0) + ' days of how you feel' : '';
  if ('cibo' in p) f += ', ' + (H.cibo ? H.cibo.count(p.cibo) : 0) + ' days of meals';
  var b = 'bici' in p ? ', ' + (H.bici ? H.bici.count(p.bici) : 0) + ' bike rides' : '';
  return g + ' gym workouts, ' + s + ' days of substances, ' + w + ' weigh-ins' + m + f + b +
    (p.orologio ? ', ' + o + ' days of watch data' : ' (no watch data: the phone\'s stays as it is)');
}

function pack() {
  var p = { app: '151-health', v: 1, fatto: new Date().toISOString() };
  Object.keys(KEYS).forEach(function (k) { p[k] = read(KEYS[k]); });
  return p;
}
/** Il pacco intero, orologio compreso (se c'è qualcosa da portare). */
function packTutto() {
  var p = pack(), O = H.orologio;
  if (!O || !window.indexedDB) return Promise.resolve(p);
  return O.tutto().then(function (o) {
    if (Object.keys(o.giorni).length || o.cose.allenamenti) p.orologio = o;
    return p;
  }, function () { return p; });
}

function exportAll() {
  packTutto().then(salva, function () { toast('Export FAILED'); });
}
function salva(p) {
  var name = '151-health-' + stamp(new Date()) + '.json';
  toast(H.scarica(name, JSON.stringify(p)) ? 'Saved in Download: ' + name : 'Export FAILED');
}

function importAll(file) {
  if (!file) return;
  var fr = new FileReader();
  fr.onload = function () {
    var p;
    try { p = JSON.parse(fr.result); } catch (e) { H.say('This file cannot be read.'); return; }
    if (!p || p.app !== '151-health' || p.v !== 1) {
      H.say('This is not an "Export everything" file from 151 Health.'); return;
    }
    H.ask('Reload this file?\n' + counts(p) + '.\n\nWhat is on the phone now gets replaced.', 'Reload', function () { rimetti(p); });
  };
  fr.readAsText(file);
}
/** Dopo il sì: rimette il file sul telefono. */
function rimetti(p) {
    // l'orologio PRIMA: se non si scrive, niente è cambiato e lo si dice
    var O = H.orologio, prima = p.orologio && O ? O.rimetti(p.orologio) : Promise.resolve();
    prima.then(function () {
      Object.keys(KEYS).forEach(function (k) {
        // un file nato prima di quel deposito (My workouts, How you feel, le registrazioni tolte, la cyclette,
        // i nomi dati) non lo porta: il telefono tiene il suo
        if (!DAL_PRIMO_GIORNO[k] && !(k in p)) return;
        if (p[k] == null) localStorage.removeItem(KEYS[k]);
        else localStorage.setItem(KEYS[k], JSON.stringify(p[k]));
      });
      location.hash = '#/giorni';
      location.reload();
    }, function () { H.say('The watch data in this file cannot be put back: nothing was changed.'); });
}

/** Il foglio da leggere: un mese dopo l'altro, dal più recente; solo i giorni con qualcosa. */
function openPdf() {
  var all = H.collect(), days = Object.keys(all).filter(function (k) { return /^\d{4}-\d\d-\d\d$/.test(k); });
  days.sort().reverse();
  var esc = H.esc, doc = '<div class="sheet-doc"><h1>151 Health</h1>' +
    '<p class="meta">All data as of ' + H.dataLunga(new Date(), true) + ' · ' + days.length + ' days</p>';
  var month = '';
  days.forEach(function (k) {
    var tiles = H.dayTiles(k, all).filter(function (t) { return !t.empty; });
    if (!tiles.length) return;
    var d = new Date(k + 'T12:00:00'), m = H.MESI[d.getMonth()] + ' ' + d.getFullYear();
    if (m !== month) { if (month) doc += '</table>'; month = m; doc += '<h2>' + m + '</h2><table class="xp">'; }
    doc += '<tr><th>' + H.GIORNI[d.getDay()].slice(0, 3) + ' ' + d.getDate() + '</th><td>' +
      tiles.map(function (t) {
        return '<b>' + esc(t.label) + '</b> ' + esc(t.value) + (t.sub ? ' <span>' + esc(t.sub) + '</span>' : '');
      }).join('<br>') + '</td></tr>';
  });
  if (month) doc += '</table>';
  doc += '</div>';
  H.foglio(doc);
}

H.settings = H.settings || [];
H.settings.push(function (box) {
  box.innerHTML = '<h2>Your data</h2>' +
    '<p class="sub">Gym, your own workouts, substances, weigh-ins and watch data live on this device, and on your Box once it is connected below. A file of your own now and then does no harm.</p>' +
    '<button class="btn" data-xall>Export everything</button>' +
    '<button class="btn" data-xpdf>Everything as a PDF, to read</button>' +
    '<label class="filelabel" for="xfile">Reload from a file</label>' +
    '<input type="file" id="xfile" accept=".json,application/json">';
  box.querySelector('[data-xall]').onclick = exportAll;
  box.querySelector('[data-xpdf]').onclick = openPdf;
  box.querySelector('#xfile').onchange = function (ev) { importAll(ev.target.files[0]); };
});

H.esporta = { pack: pack };
})();
