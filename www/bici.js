/* ===========================================================================
 * bici.js — la cyclette (Domyos X7) nello Sport.
 *
 * l'utente: «Add workout → carico la foto dello schermo finale → scelgo il
 * programma → quando arriva l'allenamento dell'orologio si fondono».
 *   Sport › Train › Add workout (#/bici) → la foto → il lettore
 *   (bici-lettore.js, nel telefono) riempie i sei numeri → l'utente li controlla
 *   e sceglie il programma → Save → la pedalata (#/bici/<id>).
 *
 * Lo schermo finale non ha il tempo: il tempo è dell'orologio. La pedalata
 * sa solo quando è stata fatta la foto (EXIF, o l'ora del file; si corregge
 * nel modulo): la registrazione dell'orologio che finisce più vicino a
 * quell'ora (entro FINESTRA) è la sua, e da lì vengono inizio, fine e
 * battito minuto per minuto. Come per la palestra, quella registrazione vive
 * dentro la pedalata e non compare una seconda volta in History. L'unione
 * si calcola a ogni disegno: l'orologio letto dopo si unisce da solo.
 *
 * Il deposito `health.bici.v1` (localStorage), mai gli altri:
 *   { v: 1, giri: { 'AAAAMMGGhhmmss': { fine: 'AAAA-MM-GGThh:mm:ss', prog,
 *     kcal, km, resist, bpm, kmh, rpm, salvato } } }
 * La chiave è l'ora della foto: rileggere la stessa foto non raddoppia.
 * Va sulla Box (sincro.js) e in «Esporta tutto» (esporta.js).
 *
 * Cosa NON fa: la foto non si tiene (solo i numeri); il programma e la
 * resistenza non si leggono dalla foto: li sceglie l'utente, già messi come
 * l'ultima volta. `resist` = il livello scelto alla partenza.
 * ========================================================================= */
(function () {
'use strict';
var H = window.Health, esc = H.esc, d2 = H.d2;
var KEY = 'health.bici.v1';
var FINESTRA = 1800;      // secondi fra la fine dell'orologio e la foto
var CAMPI = [
  ['kcal', 'Calories', 'kcal'], ['km', 'Distance', 'km'], ['kmh', 'Speed', 'km/h'],
  ['rpm', 'Cadence', 'rpm'], ['bpm', 'Heart rate', 'bpm']
];
// La resistenza NON si prende dalla foto: lo schermo finale mostra quella del defaticamento (01), non quella
// scelta alla partenza. La sceglie l'utente coi «−/+», partendo dall'ultima.
var LIV = [1, 32];
var D = null;

function load() {
  var r = H.deposito(KEY, function (o) { return o.v === 1 && typeof o.giri === 'object' && !!o.giri; },
                     function () { return { v: 1, giri: {} }; });
  D = r.d;
  if (r.rotto != null) H.daParte(KEY, r.rotto);   // l'illeggibile va da parte, mai sovrascritto
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(D)); if (H.sincro) H.sincro.segna(KEY); return true; }
  catch (e) { return false; }
}
(H.ricarica = H.ricarica || {})[KEY] = function () { D = null; };   // dopo un arrivo dalla Box (sincro.js)
function giri() { if (!D) load(); return D.giri; }

/** L'ultima pedalata salvata (per partire dallo stesso programma e dalla stessa resistenza), o null. */
function ultima() {
  var G = giri(), k = Object.keys(G).sort();
  return k.length ? G[k[k.length - 1]] : null;
}
function ms(fine) { return +new Date(fine); }
var hhmm = H.ora;
function idDi(fine) { return fine.replace(/\D/g, '').slice(0, 14); }
function locale(d) {
  return H.ymd(d) + 'T' + H.ora(d) + ':' + d2(d.getSeconds());
}
function num(v, u) { return v === null || v === undefined ? '' : String(v) + (u ? ' ' + u : ''); }

/** La registrazione dell'orologio di questa pedalata: quella che finisce più vicino alla foto. */
function orologio(g) {
  if (!H.watchAll) return null;
  var t = ms(g.fine) / 1000, best = null, bd = FINESTRA + 1;
  H.watchAll().forEach(function (w) {
    var dd = Math.abs(w[1] - t);
    if (w[0] <= t + 600 && dd < bd) { bd = dd; best = w; }
  });
  return best;
}

/** Le pedalate per sport.js (stessa forma della palestra: `watch` = la registrazione che è sua). */
function sedute() {
  var G = giri();
  return Object.keys(G).map(function (id) {
    var g = G[id], w = orologio(g), t = ms(g.fine);
    return { start: w ? w[0] * 1000 : t, end: w ? w[1] * 1000 : t, watch: w, kind: 'indoorbike', title: 'Bike · ' + g.prog,
      sub: 'bike · ' + hhmm(w ? w[0] * 1000 : t) + [num(g.km, 'km'), num(g.kcal, 'kcal')].filter(Boolean).map(function (x) { return ' · ' + x; }).join('') +
        (w ? ' · ' + H.watchText(w) : ' · no watch yet'),
      value: w ? H.durata(Math.round((w[1] - w[0]) / 60)) : '', tone: '', go: '#/bici/' + id };
  });
}

/* --- la foto ------------------------------------------------------------- */
/** L'ora dello scatto dall'EXIF (DateTimeOriginal), o null. */
function oraExif(buf) {
  try {
    var v = new DataView(buf);
    if (v.getUint16(0) !== 0xFFD8) return null;
    var p = 2;
    while (p + 4 < v.byteLength) {
      var mk = v.getUint16(p), len = v.getUint16(p + 2);
      if (mk === 0xFFE1 && v.getUint32(p + 4) === 0x45786966) {
        var t0 = p + 10, le = v.getUint16(t0) === 0x4949;
        var u16 = function (o) { return v.getUint16(t0 + o, le); }, u32 = function (o) { return v.getUint32(t0 + o, le); };
        var cerca = function (ifd, tag) {
          var n = u16(ifd);
          for (var i = 0; i < n; i++) { var e = ifd + 2 + i * 12; if (u16(e) === tag) return e; }
          return -1;
        };
        var ifd0 = u32(4), ex = cerca(ifd0, 0x8769), e;
        if (ex >= 0 && (e = cerca(u32(ex + 8), 0x9003)) >= 0) {
          var s = '', o = u32(e + 8);
          for (var j = 0; j < 19; j++) s += String.fromCharCode(v.getUint8(t0 + o + j));
          var m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(s);
          return m ? m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + m[6] : null;
        }
        return null;
      }
      if ((mk & 0xFF00) !== 0xFF00 || mk === 0xFFDA) return null;
      p += 2 + len;
    }
  } catch (e) {}
  return null;
}

/** Legge la foto a più grandezze (lati lunghi di BiciLettore.LATI) e vota. → Promise({numeri}) */
function leggiFoto(file) {
  return new Promise(function (ok, ko) {
    if (!window.BiciLettore) { ko(new Error('reader missing (bici-lettore.js)')); return; }
    var url = URL.createObjectURL(file), img = new Image();
    img.onerror = function () { URL.revokeObjectURL(url); ko(new Error('this file is not a photo the phone can open')); };
    img.onload = function () {
      var letture = [], L = window.BiciLettore.LATI.slice();
      (function prossimo() {   // una grandezza per volta: lo schermo resta vivo fra l'una e l'altra
        if (!L.length) { URL.revokeObjectURL(url); ok(window.BiciLettore.vota(letture)); return; }
        try {
          var lato = L.shift(), f = Math.min(1, lato / Math.max(img.naturalWidth, img.naturalHeight));
          var c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
          var x = c.getContext('2d');
          x.drawImage(img, 0, 0, c.width, c.height);
          letture.push(window.BiciLettore.leggi(x.getImageData(0, 0, c.width, c.height)));
        } catch (e) { URL.revokeObjectURL(url); ko(e); return; }
        setTimeout(prossimo, 0);
      })();
    };
    img.src = url;
  });
}

/* --- il modulo: l'utente controlla i numeri, sceglie il programma ------------ */
function modulo(app, go, g, id, nota, foto) {
  var P = window.BiciLettore ? window.BiciLettore.PROGRAMMI : [];
  var liv = typeof g.resist === 'number' ? g.resist : null;
  app.innerHTML = '<h1>' + (id ? 'Fix the ride' : 'Add workout') + '</h1>' +
    '<p class="sub">' + esc(nota) + '</p>' +
    (foto ? '<img class="bk-foto" src="' + foto + '" alt="the photo">' : '') +   // la foto accanto ai numeri: si confrontano a colpo d'occhio
    '<div class="card bk">' +
      '<span class="kick">Program' + (g.ultimo ? ' · ' + esc(g.ultimo) : '') + '</span><div class="bk-prog">' +
      P.map(function (p) { return '<button class="feel-b bk-p' + (g.prog === p ? ' on' : '') + '" data-p="' + esc(p) + '" aria-pressed="' + (g.prog === p) + '">' + esc(p) + '</button>'; }).join('') +
      '</div>' +
      '<div class="bk-r bk-liv"><span>Resistance you set <small>level</small></span>' +
        '<div class="stp"><button data-liv="-1" aria-label="one level less">−</button><b class="val" data-liv-v>' + (liv === null ? '–' : liv) + '</b>' +
        '<button data-liv="1" aria-label="one level more">+</button></div></div>' +
      '<span class="kick">The end screen</span>' +
      CAMPI.map(function (c) {
        var v = g[c[0]];
        return '<label class="bk-r' + (v === null || v === undefined ? ' bk-vuoto' : '') + '"><span>' + c[1] + ' <small>' + c[2] + '</small></span>' +
          '<input class="pop-num" type="text" inputmode="decimal" data-c="' + c[0] + '" value="' + esc(num(v)) + '"></label>';
      }).join('') +
      '<label class="bk-r bk-rt"><span>Ended at</span><input class="pop-num bk-t" type="datetime-local" step="60" data-fine value="' + esc(g.fine.slice(0, 16)) + '"></label>' +
    '</div>' +
    '<div class="row"><button class="btn ghost" data-annulla>Cancel</button><button class="btn primary" data-salva>Save</button></div>';
  var prog = g.prog || '';
  app.querySelectorAll('.bk-p').forEach(function (b) {
    b.onclick = function () {
      prog = b.dataset.p;
      app.querySelectorAll('.bk-p').forEach(function (x) { var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    };
  });
  app.querySelectorAll('[data-liv]').forEach(function (b) {
    b.onclick = function () {
      liv = Math.max(LIV[0], Math.min(LIV[1], (liv === null ? 1 - +b.dataset.liv : liv) + +b.dataset.liv));
      app.querySelector('[data-liv-v]').textContent = liv;
    };
  });
  app.querySelector('[data-annulla]').onclick = function () { go(id ? '#/bici/' + id : '#/home'); };
  app.querySelector('[data-salva]').onclick = function () {
    var n = { prog: prog, resist: liv }, quanti = 0, male = '';
    CAMPI.forEach(function (c) {
      var s = String(app.querySelector('[data-c="' + c[0] + '"]').value).trim().replace(',', '.');
      if (s === '') { n[c[0]] = null; return; }
      var v = Number(s);
      if (!isFinite(v) || v < 0) { male = c[1]; return; }
      n[c[0]] = v; quanti++;
    });
    var f = app.querySelector('[data-fine]').value;
    if (!prog) { H.say('Pick the program you rode.'); return; }
    if (liv === null) { H.say('Set the resistance you picked at the start (− / +).'); return; }
    if (male) { H.say(male + ' is not a number.'); return; }
    if (!quanti) { H.say('Write at least one number from the screen.'); return; }
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(f)) { H.say('When did the ride end?'); return; }
    n.fine = f.length === 16 ? f + ':00' : f.slice(0, 19);
    n.salvato = new Date().toISOString();
    var nuovo = idDi(n.fine), G = giri();
    function scrivi() {
      if (id && id !== nuovo) delete G[id];
      G[nuovo] = n;
      if (!save()) { H.say('The phone memory is full: the ride was NOT saved.'); load(); return; }
      go('#/bici/' + nuovo);
    }
    if (G[nuovo] && nuovo !== id) H.ask('A ride that ended at ' + hhmm(ms(n.fine)) + ' that day is already saved. Replace it?', 'Replace', scrivi);
    else scrivi();
  };
}

/** Programma e resistenza come l'ultima volta: l'utente non deve ricordarli, li cambia solo se diversi. */
function parti(r) {
  var u = ultima();
  r.prog = u && u.prog || '';
  r.resist = u && typeof u.resist === 'number' ? u.resist : null;
  if (u) r.ultimo = 'as last time (' + H.dataCorta(u.fine.slice(0, 10)) + ')';
}

/** Il primo passo: la foto. */
function viewAdd(app, go) {
  app.innerHTML = '<h1>Add workout</h1>' +
    '<p class="sub">Exercise bike: a photo of its end screen. The numbers are read here on the phone; you check them and pick the program.</p>' +
    '<button class="btn primary big" data-foto>Photo of the end screen</button>' +
    '<input type="file" id="bicifile" accept="image/*">';
  var inp = app.querySelector('#bicifile');
  app.querySelector('[data-foto]').onclick = function () { inp.click(); };
  inp.onchange = function () {
    var file = inp.files && inp.files[0];
    if (!file) return;
    app.querySelector('[data-foto]').disabled = true;
    app.querySelector('.sub').textContent = 'Reading the screen…';
    var fine = locale(new Date(file.lastModified || Date.now()));
    var ora = file.arrayBuffer ? file.slice(0, 131072).arrayBuffer().then(oraExif, function () { return null; }) : Promise.resolve(null);
    ora.then(function (ex) {
      if (ex) fine = ex;
      return leggiFoto(file);
    }).then(function (r) {
      var foto = URL.createObjectURL(file);
      var letti = CAMPI.filter(function (c) { return r[c[0]] !== null; }).length;
      // meno di quattro numeri: non è lo schermo finale (o non si vede); meglio vuoto che numeri a caso
      if (letti < 4) CAMPI.forEach(function (c) { r[c[0]] = null; });
      r.fine = fine; parti(r);
      modulo(app, go, r, null, letti >= 4
        ? 'Read from the photo: check every number against the screen before saving.'
        : 'The screen could not be read from this photo: write the numbers you see.', foto);
    }, function (e) {
      var r = { fine: fine };
      CAMPI.forEach(function (c) { r[c[0]] = null; });
      parti(r);
      modulo(app, go, r, null, 'The photo could not be read (' + e.message + '): write the numbers you see.', URL.createObjectURL(file));
    });
  };
}

/** Una pedalata: i numeri della cyclette, l'orologio, la linea del tempo. */
function viewRide(app, go, id) {
  var g = giri()[id];
  if (!g) { go('#/allenamenti'); return; }
  var w = orologio(g), t = ms(g.fine);
  var f = [['program', g.prog]].concat(typeof g.resist === 'number' ? [['resistance', 'level ' + g.resist]] : [],
    CAMPI.filter(function (c) { return g[c[0]] !== null && g[c[0]] !== undefined; })
    .map(function (c) { return [c[1].toLowerCase(), num(g[c[0]], c[2])]; }));
  app.innerHTML = H.sessionNav('#/bici/' + id) +
    '<h1>Bike · ' + esc(g.prog) + '</h1>' +
    '<p class="sub">' + H.dataLunga(new Date(w ? w[0] * 1000 : t)) + ' · ' + (w ? hhmm(w[0] * 1000) + ' → ' + hhmm(w[1] * 1000) : 'ended ' + hhmm(t)) + '</p>' +
    '<div class="card"><div class="kick">From the bike screen</div><div class="facts">' + f.map(function (x) {
      return '<div><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b></div>';
    }).join('') + '</div></div>' +
    (w ? H.watchCard(w) + '<div class="card tlcard" data-tl></div>'
       : '<div class="card flat"><p class="sub" data-perche>No watch workout ended near ' + hhmm(t) + ' yet. When the watch is read, it joins this ride by itself.</p></div>') +
    '<button class="btn ghost" data-fix>Fix the numbers</button>' +
    '<button class="btn danger" data-via>Remove this ride</button>';
  H.wireNav(app, go);
  app.querySelector('[data-fix]').onclick = function () {
    modulo(app, go, JSON.parse(JSON.stringify(g)), id, 'Change what is wrong, then save.');
  };
  app.querySelector('[data-via]').onclick = function () {
    H.ask('Remove the bike ride of ' + H.dataLunga(new Date(t)) + '?\nThe watch workout stays.', 'Remove', function () {
      delete giri()[id];
      if (!save()) { H.say('The phone memory is full: nothing was removed.'); load(); return; }
      go(H.ret || '#/allenamenti');
    }, true);
  };
  if (!w) perche(app.querySelector('[data-perche]'), t);
  if (w) H.timeline(app.querySelector('[data-tl]'), { from: w[0] * 1000 - 300000, to: w[1] * 1000 + 300000,
    session: [w[0] * 1000, w[1] * 1000], watch: null });
}

/**
 * Perché l'orologio non c'è (07/12: la pedalata non si univa e non si capiva perché). Dai minuti
 * del battito sul telefono: se finiscono prima della pedalata, l'orologio non aveva ancora passato i dati
 * all'app Zepp; se ci sono ma nessun allenamento, sull'orologio non ne era partito uno.
 */
function perche(el, t) {
  if (!el || !H.orologio || !H.orologio.battito) return;
  var g0 = new Date(t); g0.setHours(0, 0, 0, 0);
  H.orologio.battito(g0.getTime(), t + 600000).then(function (b) {
    if (!el.isConnected) return;
    var p = b.punti, durante = p.filter(function (x) { return x[0] >= t - 1800000; }).length;
    if (durante >= 5) {
      el.textContent = 'The watch measured your heart rate during the ride, but no workout was running on it. ' +
        'Next time start «Indoor cycling» on the watch: it joins this ride by itself.';
    } else {
      el.textContent = (p.length ? 'The watch data on this phone stops at ' + hhmm(p[p.length - 1][0]) + ' that day'
                                 : 'There is no watch data on this phone for that day') +
        ': the watch had not passed it to Zepp yet. Open Zepp so the watch syncs, then Settings › «Extract watch data»: the ride joins by itself.';
    }
  }, function () {});
}

H.page('bici', function (app, go, parts) {
  if (parts[1]) viewRide(app, go, parts[1]); else viewAdd(app, go);
}, 'sport');
/** «Indietro» del telefono: dalla foto a Train; da una pedalata da dove sei venuto. */
H.pages.bici.back = function (parts) { return parts[1] ? (H.ret || '#/allenamenti') : '#/home'; };
H.pages.bici.keepRet = function (parts) { return !!parts[1]; };

H.bici = {
  sedute: sedute,
  oraExif: oraExif,
  /** Per «Ricarica da un file» (esporta.js): quante pedalate. */
  count: function (o) { return o && o.giri ? Object.keys(o.giri).length : 0; }
};
})();
