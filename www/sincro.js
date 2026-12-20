/* ===========================================================================
 * sincro.js — gli stessi dati su ogni apparecchio dell'utente, passando dalla Box (01/12/2026).
 *
 * La pagina non ha rete: legge e scrive sulla Box con Capacitor.Plugins.Box (BoxPlugin.java), che
 * parla solo dopo la consegna dal PC e solo con l'host consegnato. Senza consegna qui non parte niente.
 *
 * I DEPOSITI (CHIAVI) restano come sono, byte per byte. Accanto, `health.sync.v1`:
 *   { v: 1, dev, dir, k: { chiave: { t, d, h } }, sinc, sporco, ultima, visti, oro }
 *   t = quando è cambiata l'ultima volta (ms), d = l'apparecchio che l'ha cambiata, h = impronta.
 * Ogni save() dei depositi chiama segna(KEY) (una riga): l'impronta si calcola 10 s dopo, fuori dal pollice.
 * All'apertura un giro di controllo prende anche i cambi fatti senza save() («Ricarica da un file»).
 *
 * SULLA BOX, sotto <base>/health/<prova|dati>/:
 *   diario/<dev>.json.gz   scritto SOLO dal suo apparecchio: { v: 1, dev, fatto, store: { chiave: { t, d, v } } }
 *                          v = il deposito com'è (testo), null = cancellato. L'allenamento in corso (active) mai.
 *   orologio/AAAA-MM.json.gz, orologio/cose.json.gz, orologio/indice.json { v: 1, da: dev, mesi: { m: h }, cose: h }
 *                          scritti SOLO da chi estrae da Zepp (indice.da); gli altri prendono i mesi cambiati.
 *
 * L'UNIONE, per chiave: vince la t più recente (anche una cancellazione più recente batte una modifica più
 * vecchia); a pari t vince il dev più grande nell'ordine dei nomi. La PRIMA volta che un apparecchio si
 * unisce, quello che c'è già sulla Box vince sul suo,
 * e il suo vecchio deposito resta da parte in `health.sync.prima.<chiave>`; senza posto per il testimone
 * non si tocca niente.
 *
 * QUANDO: tira all'apertura e al ritorno in primo piano, con un tetto di 5 s, sempre DOPO Health.pronto
 * (mai un ritardo per l'apertura); spinge 10 s dopo un salvataggio, dopo un'estrazione, andando in
 * secondo piano. Senza rete resta `sporco` e si riprova all'apertura dopo. Niente lavoro in sottofondo.
 * ========================================================================= */
(function () {
'use strict';
var H = window.Health;
var LATO = 'health.sync.v1', PRIMA = 'health.sync.prima.';
var CHIAVI = Object.keys(H.DEPOSITI).map(function (k) { return H.DEPOSITI[k]; });   // la lista unica (giorni.js)
var S = { tetto: 5000, dopo: 10000 };

/* --- attrezzi puri ------------------------------------------------------ */
/** Impronta di un testo (cyrb53, 53 bit in esadecimale). */
function hash(s) {
  var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}
function impronta(v) { return v == null ? '-' : hash(v); }

/** b batte a? t più recente; a pari t il dev più grande. */
function batte(b, a) {
  if (!b) return false;
  if (!a) return true;
  if (b.t !== a.t) return b.t > a.t;
  return String(b.d || '') > String(a.d || '');
}

/**
 * Chi deve prendere cosa. locali = { chiave: { t, d, h } }, diari = [{ dev, store }], primaVolta.
 * → { chiave: { t, d, v, h } } solo per le chiavi dove vince un diario degli altri.
 */
function unisci(locali, diari, primaVolta) {
  var meglio = {}, out = {};
  (diari || []).forEach(function (f) {
    var st = (f && f.store) || {};
    CHIAVI.forEach(function (k) {
      var r = st[k];
      if (!r || typeof r.t !== 'number' || (r.v !== null && typeof r.v !== 'string')) return;
      var c = { t: r.t, d: String(r.d || f.dev || ''), v: r.v };
      if (batte(c, meglio[k])) meglio[k] = c;
    });
  });
  Object.keys(meglio).forEach(function (k) {
    var r = meglio[k];
    if (primaVolta || batte(r, locali[k])) { r.h = impronta(r.v); out[k] = r; }
  });
  return out;
}

/* --- il lato ------------------------------------------------------------ */
function leggiLato() {
  var L = null;
  try { L = JSON.parse(localStorage.getItem(LATO)); } catch (e) {}
  if (!L || L.v !== 1 || !L.k || typeof L.k !== 'object') L = { v: 1, k: {} };
  if (!L.visti || typeof L.visti !== 'object') L.visti = {};
  if (!L.oro || typeof L.oro !== 'object') L.oro = {};
  if (!L.oro.mesi || typeof L.oro.mesi !== 'object') L.oro.mesi = {};
  return L;
}
function scriviLato(L) { try { localStorage.setItem(LATO, JSON.stringify(L)); } catch (e) {} }

/** Il deposito come viaggia: com'è, ma con l'allenamento in corso tolto (active: null, al suo posto). */
function valore(k) {
  var s = null;
  try { s = localStorage.getItem(k); } catch (e) {}
  if (s == null) return null;
  try {
    var o = JSON.parse(s);
    if (o && typeof o === 'object' && o.active != null) { o.active = null; return JSON.stringify(o); }
  } catch (e) {}
  return s;
}

var segnati = {}, timer = null;
/** La riga in ogni save(): «questa chiave forse è cambiata adesso». */
function segna(k) {
  segnati[k] = Date.now();
  clearTimeout(timer);
  timer = setTimeout(function () { timer = null; inCoda(spingi); }, S.dopo);
}
/** Le impronte di adesso contro quelle tenute: chi è cambiato prende t = quando è stato segnato. */
function controlla(L) {
  var adesso = Date.now(), cambiato = false;
  CHIAVI.forEach(function (k) {
    var v = valore(k), h = impronta(v), e = L.k[k];
    if (e ? e.h === h : v == null) return;
    var t = segnati[k] || adesso;
    if (e && t <= e.t) t = e.t + 1;
    L.k[k] = { t: t, d: L.dev || '', h: h };
    cambiato = true;
  });
  segnati = {};
  if (cambiato) L.sporco = true;
  return cambiato;
}

/** Mette sul telefono il valore vinto, tenendo l'allenamento in corso. Falso = non toccato. */
function metti(k, v, L) {
  var ora = null, attivo = null;
  try { ora = localStorage.getItem(k); } catch (e) {}
  try { var o = JSON.parse(ora); if (o && typeof o === 'object' && o.active != null) attivo = o.active; } catch (e) {}
  try {
    if (!L.sinc && ora != null) localStorage.setItem(PRIMA + k, ora);   // il testimone, la prima volta
    if (v == null) {
      if (attivo) return false;          // un allenamento a metà non si cancella da lontano
      localStorage.removeItem(k);
      return true;
    }
    if (attivo) { var n = JSON.parse(v); n.active = attivo; v = JSON.stringify(n); }
    localStorage.setItem(k, v);
    return true;
  } catch (e) { return false; }
}

function ridisegna(cambiati) {
  var R = H.ricarica || {};
  (cambiati || []).forEach(function (k) { try { if (R[k]) R[k](); } catch (e) {} });
  try { window.dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) {}
}

/* --- il ponte ----------------------------------------------------------- */
var dev = null, coda = Promise.resolve();
function box() { var C = window.Capacitor; return (C && C.Plugins && C.Plugins.Box) || null; }
function inCoda(fn) { var p = coda.then(fn, fn); coda = p.then(null, function () {}); return p; }
function dopoPronto(fn) { if (H.pronto) fn(); else setTimeout(function () { dopoPronto(fn); }, 50); }
function tetto(p, ms) {
  return Promise.race([p, new Promise(function (res) { setTimeout(function () { res(TARDI); }, ms); })]);
}
var TARDI = {};

/** Prende i diari degli altri (entro il tetto), unisce, mette, e spinge il suo se serve. */
function tira() {
  var B = box();
  if (!B || !dev) return Promise.resolve(false);
  var L0 = leggiLato(), firme = {}, mioC = false;
  var prendiTutti = B.elenco({ cartella: 'diario' }).then(function (r) {
    var voci = (r && r.voci) || [], mio = dev + '.json.gz';
    mioC = voci.some(function (v) { return v.nome === mio; });
    var nuovi = voci.filter(function (v) {
      return v.nome !== mio && /^[a-z0-9-]{1,32}\.json\.gz$/.test(v.nome) && L0.visti[v.nome] !== v.peso + ':' + v.quando;
    });
    return Promise.all(nuovi.map(function (v) {
      return B.leggi({ nome: 'diario/' + v.nome }).then(function (x) {
        var f = x && x.testo ? JSON.parse(x.testo) : null;
        firme[v.nome] = v.peso + ':' + v.quando;
        return f && f.v === 1 ? f : null;
      }).then(null, function () { return null; });     // un diario rotto si salta, gli altri valgono
    }));
  });
  return tetto(prendiTutti, S.tetto).then(function (diari) {
    if (diari === TARDI) return false;                // troppo lento: niente a metà, si riprova alla prossima apertura
    var L = leggiLato();
    controlla(L);
    var vinti = unisci(L.k, diari.filter(Boolean), !L.sinc), cambiati = [];
    Object.keys(vinti).forEach(function (k) {
      var r = vinti[k];
      if (impronta(valore(k)) !== r.h) { if (!metti(k, r.v, L)) return; cambiati.push(k); }
      L.k[k] = { t: r.t, d: r.d, h: r.h };
    });
    Object.keys(firme).forEach(function (n) { L.visti[n] = firme[n]; });
    if (!L.sinc || !mioC || Object.keys(vinti).length) L.sporco = true;
    L.sinc = true;
    L.ultima = Date.now();
    scriviLato(L);
    if (cambiati.length) ridisegna(cambiati);
    return L.sporco ? spingi() : true;
  }, function () { return false; });
}

/** Scrive il suo diario, se qualcosa è cambiato. Mai prima della prima unione. */
function spingi() {
  var B = box(), L = leggiLato();
  controlla(L);
  scriviLato(L);
  if (!B || !dev || !L.sporco) return Promise.resolve(false);
  if (!L.sinc) return tira();
  var store = {};
  CHIAVI.forEach(function (k) {
    var e = L.k[k];
    if (!e) return;
    if (!e.d) e.d = dev;
    store[k] = { t: e.t, d: e.d, v: valore(k) };
  });
  scriviLato(L);
  var testo = JSON.stringify({ v: 1, dev: dev, fatto: new Date().toISOString(), store: store });
  return B.scrivi({ nome: 'diario/' + dev + '.json.gz', testo: testo }).then(function () {
    var L2 = leggiLato();
    if (CHIAVI.every(function (k) { return (L2.k[k] || {}).h === (L.k[k] || {}).h; })) L2.sporco = false;
    L2.ultima = Date.now();
    scriviLato(L2);
    return true;
  }, function () { return false; });
}

/* --- l'orologio --------------------------------------------------------- */
function leggiJson(nome) {
  return box().leggi({ nome: nome }).then(function (x) { return x && x.testo ? JSON.parse(x.testo) : null; });
}
function inFila(lista, fn) {
  return lista.reduce(function (p, x) { return p.then(function () { return fn(x); }); }, Promise.resolve());
}

/** Gli altri: prendono i mesi cambiati dall'indice e li caricano come un'estrazione. */
function tiraOrologio() {
  var O = H.orologio;
  if (!O || !O.aggiungi || !box() || !dev) return Promise.resolve();
  return leggiJson('orologio/indice.json').then(function (ind) {
    // Box ancora senza orologio: chi ha già i dati li semina (prima consegna di un telefono)
    if (!ind) return O.perMese ? O.perMese().then(function (p) { return p && p.mesi && Object.keys(p.mesi).length ? spingiOrologio() : null; }) : null;
    if (ind.v !== 1) return null;
    var L = leggiLato();
    L.oro.da = ind.da || null;
    scriviLato(L);
    if (!ind.da || ind.da === dev) return null;
    var mesi = Object.keys(ind.mesi || {}).filter(function (m) { return /^\d{4}-\d\d$/.test(m) && ind.mesi[m] !== L.oro.mesi[m]; }).sort();
    var cose = ind.cose && ind.cose !== L.oro.cose;
    if (!mesi.length && !cose) return null;
    return inFila(mesi, function (m) {
      return leggiJson('orologio/' + m + '.json.gz').then(function (o) {
        if (!o || !o.giorni) return null;
        return O.aggiungi(o.giorni, null).then(function () { var L2 = leggiLato(); L2.oro.mesi[m] = ind.mesi[m]; scriviLato(L2); });
      });
    }).then(function () {
      if (!cose) return null;
      return leggiJson('orologio/cose.json.gz').then(function (c) {
        if (!c) return null;
        return O.aggiungi({}, c).then(function () { var L2 = leggiLato(); L2.oro.cose = ind.cose; scriviLato(L2); });
      });
    }).then(function () { return O.compatta(); }).then(function () { return O.unisci(H.storia); })
      .then(function () { ridisegna([]); });
  }).then(null, function () {});
}

/** Chi ha estratto: mette sulla Box i mesi cambiati, le cose, poi l'indice (per ultimo: chi legge vede tutto o niente di nuovo). */
function spingiOrologio() {
  var O = H.orologio, B = box();
  if (!O || !O.perMese || !B || !dev) return Promise.resolve(false);
  var L = leggiLato();
  L.oro.sporco = true;
  scriviLato(L);
  var mesi = {}, hc = null;
  return Promise.all([O.perMese(), leggiJson('orologio/indice.json').then(null, function () { return null; })]).then(function (x) {
    var p = x[0], ind = x[1];
    if (ind && ind.v === 1 && ind.mesi) Object.keys(ind.mesi).forEach(function (m) { mesi[m] = ind.mesi[m]; });
    var da = Object.keys(p.mesi).sort();
    return inFila(da, function (m) {
      var t = JSON.stringify({ v: 1, giorni: p.mesi[m] }), h = hash(t);
      mesi[m] = h;
      if (L.oro.mesi[m] === h && ind && ind.mesi && ind.mesi[m] === h) return null;
      return B.scrivi({ nome: 'orologio/' + m + '.json.gz', testo: t });
    }).then(function () {
      var t = JSON.stringify(p.cose);
      hc = hash(t);
      return B.scrivi({ nome: 'orologio/cose.json.gz', testo: t });
    }).then(function () {
      return B.scrivi({ nome: 'orologio/indice.json',
        testo: JSON.stringify({ v: 1, da: dev, fatto: new Date().toISOString(), mesi: mesi, cose: hc }) });
    });
  }).then(function () {
    var L2 = leggiLato();
    L2.oro = { da: dev, mesi: mesi, cose: hc, sporco: false };
    scriviLato(L2);
    return true;
  }, function () { return false; });
}

/* --- il giro ------------------------------------------------------------ */
function giro() {
  if (!dev) return Promise.resolve(false);
  var p = inCoda(tira);
  p.then(function () {
    return inCoda(function () { return leggiLato().oro.sporco ? spingiOrologio() : tiraOrologio(); });
  });
  return p;
}

/** Collegato alla Box? Allora si ricorda chi siamo; una consegna diversa (altro nome o cartella) riparte da zero. */
function aggancia(s) {
  if (!s || !s.consegnato) { dev = null; return false; }
  dev = s.dev;
  var L = leggiLato();
  if (L.dev !== s.dev || L.dir !== s.dir) {
    L.dev = s.dev; L.dir = s.dir; L.sinc = false; L.visti = {}; L.oro = { mesi: {} }; L.sporco = true;
    Object.keys(L.k).forEach(function (k) { L.k[k].d = s.dev; });
    scriviLato(L);
  }
  return true;
}

function avvia() {
  dopoPronto(function () {
    setTimeout(function () {
      var L = leggiLato();
      controlla(L);
      scriviLato(L);
      var B = box();
      if (!B) return;
      B.stato().then(function (s) { if (aggancia(s)) giro(); }, function () {});
    }, 0);
  });
  document.addEventListener('visibilitychange', function () {
    if (!dev) return;
    if (document.hidden) inCoda(spingi);
    else giro();
  });
}

/* --- la sezione nelle Impostazioni -------------------------------------- */
function quando(ms) { return H.quando(ms); }
H.settings = H.settings || [];
H.settings.push(function (box_) {
  box_.className = 'boxsync';
  var B = box();
  if (!B) {
    box_.innerHTML = '<h2>Box</h2><p class="sub">Keeping the same data on all your devices only works in the app.</p>';
    return;
  }
  function disegna(msg, cattivo) {
    B.stato().then(function (s) {
      aggancia(s);
      var h = '<h2>Box</h2>', L = leggiLato();
      if (!s.consegnato) {
        h += '<p class="sub" data-locale>' + (H.sulPC() ? 'Your data is saved only on this computer.' : 'Your data is saved only on this phone.') + '</p>' +
          '<p class="sub">Optional: Health can keep the same data on all your devices through your own SFTP storage (the «Box»). ' +
          (H.sulPC() ? 'Start the delivery on this computer (tools/box-consegna.py), then click the button.' : 'Start the delivery on the PC with the cable in, then tap the button.') +
          ' Until then nothing leaves this device.</p>' +
          '<button class="btn primary" data-collega>Connect to the Box</button>';
      } else {
        h += '<p class="sub">Connected to the Box as <b>' + H.esc(s.dev) + '</b>' + (s.dir === 'prova' ? ' (test folder)' : '') + '.</p>' +
          '<p class="sub small" data-ultima>' + (L.ultima ? 'Last sync ' + quando(L.ultima) + '.' : 'Not synced yet.') +
          (L.sporco ? ' Changes wait for the next time you are online.' : '') + '</p>' +
          '<button class="btn" data-ora>Sync now</button>' +
          '<button class="btn small ghost" data-scollega>Disconnect the Box</button>';
      }
      if (msg) h += '<p class="oro-msg' + (cattivo ? ' bad' : ' good') + '" data-msg>' + H.esc(msg) + '</p>';
      box_.innerHTML = h;
      var c = box_.querySelector('[data-collega]');
      if (c) c.onclick = function () {
        c.disabled = true;
        B.consegna().then(function () {
          return B.stato().then(function (s2) { aggancia(s2); return giro(); });
        }).then(function () { disegna('Connected.'); }, function (e) { disegna((e && e.message) || 'The Box did not answer.', true); });
      };
      var o = box_.querySelector('[data-ora]');
      if (o) o.onclick = function () {
        o.disabled = true;
        giro().then(function (ok) { disegna(ok ? 'Synced.' : 'The Box did not answer: try again when you are online.', !ok); });
      };
      var x = box_.querySelector('[data-scollega]');
      if (x) x.onclick = function () {
        H.ask('Disconnect the Box? The data stays on this device and on the Box.', 'Disconnect', function () {
          B.dimentica().then(function () { dev = null; disegna('Box disconnected. The data stays.'); });
        }, true);
      };
    }, function () { box_.innerHTML = '<h2>Box</h2><p class="oro-msg bad">The phone\'s keystore is not answering.</p>'; });
  }
  disegna();
});

H.sincro = {
  S: S, unisci: unisci, segna: segna,
  lato: leggiLato, giro: giro, tira: function () { return inCoda(tira); }, spingi: function () { return inCoda(spingi); },
  tiraOrologio: function () { return inCoda(tiraOrologio); },
  /** Un altro apparecchio estrae da Zepp (indice.da): estrarre qui chiude il suo accesso (Zepp tiene un token per account). */
  altroEstrae: function () { var d = leggiLato().oro.da; return !!(dev && d && d !== dev); },
  dopoEstrazione: function () { return dev ? inCoda(spingiOrologio) : Promise.resolve(false); }
};
avvia();
})();
