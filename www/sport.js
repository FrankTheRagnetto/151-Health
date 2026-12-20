/* ===========================================================================
 * sport.js — lo SPORT di The 151 Health: la palestra e ogni allenamento
 * dell'orologio, in una sezione sola.
 *
 * La palestra non è una sezione a parte, è uno sport. Quindi
 * c'è UNA lista di sedute (`sessions`), e tutto il resto la legge:
 *   - il calendario (una zona sola, «Sport»);
 *   - la pagina Allenamenti (#/allenamenti), dalla più nuova;
 *   - lo scorrere fra le sedute («‹ prima» / «dopo ›»), da qualunque seduta,
 *     palestra o orologio, come si scorre fra le notti del sonno.
 *
 * Due fonti:
 *   la palestra   app.js → `Health.palestra()` (la Scheda: esercizi, record)
 *   l'orologio    storia.sport = [[inizio_s, fine_s, tipo, "nome", metri,
 *                 kcal, battito_medio, battito_max], …] (Zepp, dal 2022)
 *
 * L'orologio NON sa gli esercizi (in palestra registra «Esercizi a corpo
 * libero»), la Scheda non sa il battito: si UNISCONO PER GIORNO E ORA, mai
 * per esercizio. `watchFor(inizio, fine)` dà la registrazione dell'orologio
 * che si sovrappone di più a quell'allenamento della Scheda (10 minuti di
 * tolleranza per lato); quella registrazione vive dentro la seduta di
 * palestra e NON compare una seconda volta.
 *
 * Una seduta dell'orologio si apre su #/sport/<inizio_s> (l'inizio in secondi
 * è unico: due allenamenti non partono nello stesso secondo); una di
 * palestra sulla pagina della Scheda (#/storico/<id>), che riceve da qui
 * l'orologio (`watchCard`) e lo scorrere (`sessionNav`).
 * ========================================================================= */
(function () {
'use strict';
var H = window.Health, d2 = H.d2, esc = H.esc;
var TOL = 600;                       // secondi di tolleranza per lato

function clock(ts) { return H.ora(ts * 1000); }
function mins(a, b) { return Math.max(0, Math.round((b - a) / 60)); }
function durTxt(m) { return H.durata(m); }   // una durata, un modo (giorni.js)
/** Il nome dello sport: dal codice (sport-tipi.js, inglese dal 20/10), così anche i nomi
 *  italiani già salvati nel passato si leggono in inglese; il nome salvato è il ripiego. */
function sname(w) { var n = nomeSuo(w[0]); if (n) return n; var t = window.SPORT_TIPI; return (t && t[String(w[2])]) || w[3]; }

/* --- il nome che l'utente dà a una registrazione dell'orologio ---
 * Deposito `health.sport.nomi.v1` { v: 1, nomi: { '<inizio_s>': 'Nome' } }, scritto da un altro programma
 * collegato alla stessa Box (diario/machine): arriva con sincro.js come da un altro telefono. Vince sul nome
 * del codice ovunque Health lo mostra (sname). Va sulla Box e in «Esporta tutto». */
var NAMEKEY = 'health.sport.nomi.v1', NOMI = null;
function nomeSuo(t) {
  if (!NOMI) {
    try { NOMI = JSON.parse(localStorage.getItem(NAMEKEY)); } catch (e) { NOMI = null; }
    if (!NOMI || NOMI.v !== 1 || !NOMI.nomi || typeof NOMI.nomi !== 'object') NOMI = { v: 1, nomi: {} };
  }
  var n = NOMI.nomi[String(t)];
  return typeof n === 'string' && n.trim() ? n.trim() : '';
}
(H.ricarica = H.ricarica || {})[NAMEKEY] = function () { NOMI = null; };   // dopo un arrivo dalla Box (sincro.js)
function km(m) { return (m / 1000).toFixed(1) + ' km'; }
function day(ts) { return H.dataLunga(new Date(ts * 1000)); }

/* --- le registrazioni dell'orologio che l'utente ha tolto perché false ---------------------------------------------
 * Deposito `health.sport.no.v1` { v: 1, no: { '<inizio_s>': 'AAAA-MM-GGTHH:MM…' } }: la data in cui l'hai tolta.
 * La registrazione resta nel grezzo dell'orologio (un'estrazione nuova la riporta), qui si salta per sempre:
 * calendario, History, unione con la palestra. Va sulla Box e in «Esporta tutto» come gli altri depositi. */
var NOKEY = 'health.sport.no.v1', NO = null;
function noLoad() {
  try { NO = JSON.parse(localStorage.getItem(NOKEY)); } catch (e) { NO = null; }
  if (!NO || NO.v !== 1 || !NO.no || typeof NO.no !== 'object') NO = { v: 1, no: {} };
}
function noSave() {
  try { localStorage.setItem(NOKEY, JSON.stringify(NO)); if (H.sincro) H.sincro.segna(NOKEY); return true; } catch (e) { return false; }
}
(H.ricarica = H.ricarica || {})[NOKEY] = function () { NO = null; };   // dopo un arrivo dalla Box (sincro.js)
/** Le registrazioni dell'orologio, senza quelle tolte. L'UNICA porta per leggerle. */
function watch() {
  if (!NO) noLoad();
  return H.storia.sport.filter(function (w) { return !NO.no[w[0]]; });
}
H.watchAll = watch;

/** La registrazione dell'orologio che appartiene a un allenamento della Scheda (ms → riga o null). */
H.watchFor = function (startMs, endMs) {
  var a = Math.floor(startMs / 1000) - TOL, b = Math.floor((endMs || startMs) / 1000) + TOL, best = null, ov = 0;
  watch().forEach(function (w) {
    var o = Math.min(b, w[1]) - Math.max(a, w[0]);
    if (o > ov) { ov = o; best = w; }
  });
  return best;
};
/** Il pezzetto di testo dell'orologio per la voce di palestra: «orologio 71 min · battito 105». */
H.watchText = function (w) {
  return 'watch ' + durTxt(mins(w[0], w[1])) + (w[6] ? ' · heart rate ' + w[6] : '');
};

/** I numeri dell'orologio in una scheda: li usa la seduta dell'orologio e quella di palestra. */
function facts(w) {
  var m = mins(w[0], w[1]), f = [['duration', durTxt(m)]];
  if (w[4] >= 100) f.push(['distance', km(w[4])]);
  if (w[4] >= 500 && m > 0) {
    var p = (w[1] - w[0]) / (w[4] / 1000);
    f.push(['pace', Math.floor(p / 60) + ':' + d2(Math.round(p % 60)) + ' /km']);
  }
  if (w[6]) f.push(['avg heart rate', String(w[6])]);
  if (w[7]) f.push(['max heart rate', String(w[7])]);
  if (w[5]) f.push(['calories', w[5] + ' kcal']);
  return '<div class="facts">' + f.map(function (x) {
    return '<div><span>' + x[0] + '</span><b>' + esc(x[1]) + '</b></div>';
  }).join('') + '</div>';
}
H.watchCard = function (w) {
  return '<div class="card wcard"><div class="kick">From the watch · ' + esc(sname(w)) + ' · ' + clock(w[0]) + ' → ' + clock(w[1]) + '</div>' + facts(w) + '</div>';
};

/* --- la linea del tempo: l'orologio sopra la seduta ---------
 * Il battito minuto per minuto (`H.orologio.battito`, il grezzo dell'orologio)
 * disegnato sull'ora VERA della seduta, e sotto le serie (`t0`/`t1`, segnate
 * dall'app). L'allineamento non dipende da quando l'utente accende o spegne
 * l'allenamento sull'orologio: il battito di tutto il giorno c'è comunque, e
 * la registrazione dell'orologio è solo una striscia in alto, tagliata ai bordi.
 * Mai un dato inventato: due misure lontane più di GAP minuti non si uniscono,
 * e i minuti senza misura sono grigi.
 */
var GAP = 3;

/** Il disegno, puro: punti [[ms,bpm]], o = { from, to, session:[a,b]|null, watch:[a,b]|null, sets:[{t0,t1,ex}] }. */
function timelineSVG(pts, o) {
  var W = 340, PL = 30, PR = 6, TOP = 12, CH = 104, SY = TOP + CH + 6, SH = 12, HT = SY + SH + 16;
  var a = o.from, b = o.to, span = Math.max(60000, b - a);
  var X = function (t) { return +(PL + (W - PL - PR) * (Math.min(b, Math.max(a, t)) - a) / span).toFixed(1); };
  var vs = pts.map(function (p) { return p[1]; });
  var lo = vs.length ? Math.floor((Math.min.apply(null, vs) - 5) / 10) * 10 : 60;
  var hi = vs.length ? Math.ceil((Math.max.apply(null, vs) + 5) / 10) * 10 : 160;
  if (hi - lo < 30) hi = lo + 30;
  var Y = function (v) { return +(TOP + CH - CH * (v - lo) / (hi - lo)).toFixed(1); };
  var g = [];
  // le righe del battito
  var step = hi - lo > 80 ? 40 : 20;
  for (var v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    g.push('<line class="tl-grid" x1="' + PL + '" x2="' + (W - PR) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/>' +
           '<text class="tl-y" x="' + (PL - 4) + '" y="' + (Y(v) + 3) + '">' + v + '</text>');
  }
  // i minuti senza misura: grigi (anche ai bordi)
  var prev = a - 60000;
  pts.concat([[b + 60000, 0]]).forEach(function (p) {
    if (p[0] - prev > GAP * 60000) {
      var x1 = X(prev + 60000), x2 = X(p[0] - 60000);
      if (x2 - x1 > 0.5) g.push('<rect class="tl-none" x="' + x1 + '" y="' + TOP + '" width="' + (x2 - x1).toFixed(1) + '" height="' + CH + '"/>');
    }
    prev = p[0];
  });
  // la registrazione dell'orologio, in alto
  if (o.watch && o.watch[1] > a && o.watch[0] < b) {
    g.push('<rect class="tl-wrec" x="' + X(o.watch[0]) + '" y="2" width="' + Math.max(1, X(o.watch[1]) - X(o.watch[0])).toFixed(1) + '" height="5"/>');
  }
  // inizio e fine della seduta
  if (o.session) [o.session[0], o.session[1]].forEach(function (s) {
    if (s >= a && s <= b) g.push('<line class="tl-edge" x1="' + X(s) + '" x2="' + X(s) + '" y1="' + TOP + '" y2="' + (SY + SH) + '"/>');
  });
  // il battito: pezzi di linea, mai sopra un buco
  var seg = [], last = null;
  pts.forEach(function (p) {
    if (!last || p[0] - last[0] > GAP * 60000) { if (seg.length) g.push(piece(seg)); seg = []; }
    seg.push(X(p[0]) + ',' + Y(p[1])); last = p;
  });
  if (seg.length) g.push(piece(seg));
  function piece(sg) {
    return sg.length > 1 ? '<polyline class="tl-hr" points="' + sg.join(' ') + '"/>'
      : '<circle class="tl-dot" cx="' + sg[0].split(',')[0] + '" cy="' + sg[0].split(',')[1] + '" r="1.6"/>';
  }
  // le serie: un blocco se si sa l'inizio, una tacca se si sa solo la fine
  (o.sets || []).forEach(function (s) {
    if (!s.t1 || s.t1 < a || s.t1 > b) return;
    var c = 'tl-set e' + (s.ex % 2);
    if (s.t0 && s.t0 < s.t1) g.push('<rect class="' + c + '" x="' + X(s.t0) + '" y="' + SY + '" width="' + Math.max(2, X(s.t1) - X(s.t0)).toFixed(1) + '" height="' + SH + '"/>');
    else g.push('<rect class="' + c + '" x="' + (X(s.t1) - 1) + '" y="' + SY + '" width="2" height="' + SH + '"/>');
  });
  // le ore, sotto
  var every = span > 3 * 3600000 ? 3600000 : span > 80 * 60000 ? 30 * 60000 : 15 * 60000;
  for (var h0 = Math.ceil(a / every) * every; h0 <= b; h0 += every) {
    g.push('<text class="tl-x" x="' + X(h0) + '" y="' + (HT - 3) + '">' + H.ora(h0) + '</text>');
  }
  return '<svg class="tl" viewBox="0 0 ' + W + ' ' + HT + '" role="img" aria-label="heart rate minute by minute">' + g.join('') + '</svg>';
}

/** I numeri del battito dentro [a, b]: media, massimo, minimo, minuti coperti. */
function hrStats(pts, a, b) {
  var in_ = pts.filter(function (p) { return p[0] >= a && p[0] <= b; }).map(function (p) { return p[1]; });
  if (!in_.length) return null;
  var sum = in_.reduce(function (x, y) { return x + y; }, 0);
  return { avg: Math.round(sum / in_.length), max: Math.max.apply(null, in_), min: Math.min.apply(null, in_),
           n: in_.length, of: Math.max(1, Math.round((b - a) / 60000)) };
}
/** Il battito di UNA serie: il massimo fra inizio e fine (o il minuto della fine, se l'inizio non si sa). */
function setHr(pts, s) {
  var a = s.t0 && s.t0 < s.t1 ? s.t0 - 30000 : s.t1 - 90000, b = s.t1 + 30000, best = 0;
  pts.forEach(function (p) { if (p[0] >= a && p[0] <= b && p[1] > best) best = p[1]; });
  return best || null;
}

/**
 * Riempie `box` con la linea del tempo. Il battito si legge dal telefono
 * (asincrono): prima c'è il riquadro vuoto, poi il disegno. `onPts(pts)` serve
 * a chi vuole i battiti anche altrove (le serie della palestra).
 */
H.timeline = function (box, o, onPts) {
  var R = H.orologio && H.orologio.battito;
  if (!box) return;
  if (!R) { box.innerHTML = ''; return; }
  box.innerHTML = '<div class="kick">Heart rate, minute by minute</div><p class="sub small">reading the watch…</p>';
  R(o.from, o.to).then(function (r) {
    if (!r || !r.punti.length) {
      box.innerHTML = '<div class="kick">Heart rate, minute by minute</div><p class="sub small" data-tl-none>' +
        (r && r.giorni ? 'The watch did not measure your heart rate during this time.' :
         (H.sulPC() ? 'This computer has no minute-by-minute watch data for this day: it arrives from the phone through the Box.' :
         'This phone has no minute-by-minute watch data for this day: get it with "Extract watch data" in Settings.')) + '</p>';
      if (onPts) onPts([]);
      return;
    }
    var pts = r.punti, sa = o.session ? o.session[0] : o.from, sb = o.session ? o.session[1] : o.to;
    var st = hrStats(pts, sa, sb), f = [];
    if (st) f.push(['avg', st.avg], ['max', st.max], ['min', st.min], ['minutes with a reading', st.n + ' of ' + st.of]);
    var warn = '';
    // controllo dell'allineamento: i minuti contro il riassunto dell'orologio stesso
    if (o.watch && o.watchAvg) {
      var ws = hrStats(pts, o.watch[0], o.watch[1]);
      if (ws && ws.n >= 5 && Math.abs(ws.avg - o.watchAvg) > 15)
        warn = '<p class="oro-msg bad" data-tl-warn>The minute readings average ' + ws.avg + ' during the watch recording, the watch itself says ' +
          o.watchAvg + ': the times may not line up.</p>';
    }
    box.innerHTML = '<div class="kick">Heart rate, minute by minute</div>' + timelineSVG(pts, o) +
      '<div class="tl-key">' +
        '<span><i class="k-hr"></i>heart rate</span><span><i class="k-none"></i>no reading</span>' +
        (o.watch ? '<span><i class="k-wrec"></i>watch workout</span>' : '') +
        ((o.sets || []).length ? '<span><i class="k-set"></i>sets</span>' : '') + '</div>' +
      (f.length ? '<div class="facts">' + f.map(function (x) { return '<div><span>' + x[0] + '</span><b>' + esc(String(x[1])) + '</b></div>'; }).join('') + '</div>' : '') +
      warn;
    if (onPts) onPts(pts);
  }, function () {
    box.innerHTML = '<div class="kick">Heart rate, minute by minute</div><p class="sub small">The watch data cannot be read right now.</p>';
    if (onPts) onPts([]);
  });
};
H.setHr = setHr;

/**
 * Tutte le sedute, dalla più vecchia: { start (ms), title, sub, value, tone, go }.
 * Si rifà a ogni richiesta (sono pochi millesimi): niente copie da tenere in pari.
 */
/* Che sport è, per il disegnino nella casella: dal tipo dell'orologio (Zepp).
 * Il set (tipo → famiglia → disegno) sta in sport-icone.js. */
var KIND = H.SPORT_KIND, ICON = H.SPORT_ICON;
function icon(kind, pr) {
  return '<svg class="ic' + (pr ? ' rec' : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICON[kind] || ICON.other) + '</svg>';
}

function sessions() {
  var pal = (H.palestra ? H.palestra() : []).map(function (p) { p.kind = 'gym'; return p; });
  // «My workouts» (mine.js): le sedute dell'utente stanno con la palestra, e prendono l'orologio come lei
  if (H.mine) pal = pal.concat(H.mine.sedute());
  // la cyclette (bici.js): la foto dello schermo finale, unita all'orologio come la palestra
  if (H.bici) pal = pal.concat(H.bici.sedute());
  var used = pal.map(function (p) { return p.watch; }).filter(Boolean);
  var out = pal.slice();
  watch().forEach(function (w) {
    if (used.indexOf(w) !== -1) return;
    out.push({
      start: w[0] * 1000, end: w[1] * 1000, title: sname(w),
      sub: [clock(w[0]), w[4] >= 100 ? km(w[4]) : '', w[6] ? 'heart rate ' + w[6] : ''].filter(Boolean).join(' · '),
      value: durTxt(mins(w[0], w[1])), go: '#/sport/' + w[0], kind: KIND[w[2]] || 'other'
    });
  });
  return out.sort(function (a, b) { return a.start - b.start; });
}
H.sessions = sessions;

/** «‹ seduta prima · seduta dopo ›» attorno alla seduta che si apre con `go`. */
H.sessionNav = function (cur) {
  var all = sessions().filter(function (s) { return !s.live; });
  var i = -1;
  all.forEach(function (s, j) { if (s.go === cur) i = j; });
  var p = i > 0 ? all[i - 1] : null, n = i >= 0 && i < all.length - 1 ? all[i + 1] : null;
  return '<div class="row snav">' +
    '<button class="btn small ghost" data-sgo="' + (p ? p.go : '') + '"' + (p ? '' : ' disabled') + '>‹ previous</button>' +
    '<button class="btn small ghost" data-sgo="' + (n ? n.go : '') + '"' + (n ? '' : ' disabled') + '>next ›</button></div>';
};
/** Scorrere resta «dentro» la stessa strada: se eri venuto dal calendario, indietro ci riporta. */
H.wireNav = function (app, go) {
  app.querySelectorAll('[data-sgo]').forEach(function (b) {
    b.onclick = function () { if (b.dataset.sgo) { var r = H.ret; go(b.dataset.sgo); H.ret = r; } };
  });
};

H.area({
  id: 'sport', color: 'var(--sport)',
  // il quadratino: un disegnino per allenamento, al massimo due (le camminate
  // per ultime, prima i più lunghi); oro se quel giorno c'è un record
  cell: function (k, its) {
    if (!its.length) return null;
    var list = its.slice().sort(function (a, b) {
      return ((a.kind === 'walk') - (b.kind === 'walk')) || ((b.end - b.start) - (a.end - a.start));
    }).slice(0, 2);
    var pr = its.some(function (s) { return s.tone === 'pr'; });
    return { cls: 'a' + (pr ? ' rec' : '') + (list.length > 1 ? ' two' : ''),
             html: list.map(function (s) { return icon(s.kind, s.tone === 'pr'); }).join('') };
  },
  days: function () {
    var out = {};
    sessions().forEach(function (s) {
      var k = H.ymd(new Date(s.start));
      (out[k] = out[k] || []).push(s);
    });
    return out;
  }
});

/* --- una seduta dell'orologio -------------------------------------------- */
H.page('sport', function (app, go, parts) {
  var t = +parts[1], w = null;
  watch().forEach(function (x) { if (x[0] === t) w = x; });
  if (!w) { go('#/allenamenti'); return; }
  app.innerHTML = H.sessionNav('#/sport/' + w[0]) +
    '<h1>' + esc(sname(w)) + '</h1><p class="sub">' + day(w[0]) + ' · ' + clock(w[0]) + ' → ' + clock(w[1]) + '</p>' +
    '<div class="card">' + facts(w) + '</div>' +
    '<div class="card tlcard" data-tl></div>' +
    '<p class="sub">from the watch</p>' +
    '<button class="btn danger" data-no>Not a real workout · remove it</button>';
  H.wireNav(app, go);
  app.querySelector('[data-no]').onclick = function () {
    H.ask('Remove ' + sname(w) + ' of ' + day(w[0]) + '?\nIt goes away from your days and History, on every device, and stays away when the watch is read again.', 'Remove', function () {
      if (!NO) noLoad();
      NO.no[w[0]] = new Date().toISOString();
      if (!noSave()) { H.say('The phone memory is full: nothing was removed.'); noLoad(); return; }
      go(H.ret || '#/allenamenti');
    }, true);
  };
  H.timeline(app.querySelector('[data-tl]'), { from: w[0] * 1000 - 300000, to: w[1] * 1000 + 300000,
    session: [w[0] * 1000, w[1] * 1000], watch: null });
}, 'sport');

/* --- tutte le sedute, dalla più nuova ------------------------------------ */
var shown = 40;
H.page('allenamenti', function (app, go) {
  // History: i record in cima, poi ogni seduta dalla più nuova
  var all = sessions().slice().reverse(), last = '', out = '<h1>History</h1>' +
    '<button class="btn" data-go-rec>Personal records ›</button>';
  if (!all.length) {
    app.innerHTML = out + '<div class="empty">No workouts yet.</div>';
    app.querySelector('[data-go-rec]').onclick = function () { go('#/record'); };
    return;
  }
  out += '<p class="sub">' + all.length + (all.length === 1 ? ' session' : ' sessions') + ' · gym, your workouts, stretching and the watch</p>';
  all.slice(0, shown).forEach(function (s, i) {
    var d = new Date(s.start), m = H.MESI[d.getMonth()] + ' ' + d.getFullYear();
    if (m !== last) { out += (last ? '</div>' : '') + '<h2>' + m + '</h2><div class="card daylist">'; last = m; }
    out += '<button class="dline" data-i="' + i + '" style="--c:var(--sport)">' +
      '<span class="ic">' + d.getDate() + '</span>' +
      '<span class="tx"><b>' + esc(s.title) + '</b><small>' + esc(s.sub || '') + '</small></span>' +
      '<span class="vv' + (s.tone ? ' t-' + s.tone : '') + '">' + esc(s.value || '') + '</span></button>';
  });
  out += '</div>';
  if (all.length > shown) out += '<button class="btn ghost" data-more>Show more</button>';
  if (!NO) noLoad();
  var tolte = Object.keys(NO.no).length;
  if (tolte) out += '<button class="btn ghost" data-back-no>' + tolte + (tolte === 1 ? ' watch recording' : ' watch recordings') + ' removed as not real · bring back</button>';
  app.innerHTML = out;
  app.querySelectorAll('.dline').forEach(function (b) {
    b.onclick = function () { go(all[+b.dataset.i].go); };
  });
  app.querySelector('[data-go-rec]').onclick = function () { go('#/record'); };
  var nb = app.querySelector('[data-back-no]');
  if (nb) nb.onclick = function () {
    H.ask('Bring back the watch recordings you removed?', 'Bring back', function () { NO.no = {}; noSave(); H.pages.allenamenti(app, go); });
  };
  var more = app.querySelector('[data-more]');
  if (more) more.onclick = function () { var y = window.scrollY; shown += 80; H.pages.allenamenti(app, go); window.scrollTo(0, y); };
}, 'sport');

})();
