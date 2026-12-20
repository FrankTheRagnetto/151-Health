/* ===========================================================================
 * bici-lettore.js — legge lo schermo finale della cyclette (Domyos X7) da una
 * foto, nel telefono, senza nessun servizio esterno.
 *
 * Tesseract qui non serve: le cifre sono a sette segmenti, staccati e in
 * corsivo, e lui le sbaglia quasi tutte (provato sulla foto vera, 07/12).
 * Questo lettore fa da sé, con le regole fisse dello schermo:
 *   1. «acceso» = azzurro e chiaro (2·B − R): sopra la soglia di Otsu (lo
 *      schermo dal buio) e più chiaro dei vicini (il segmento dal suo alone);
 *   2. il corsivo: l'inclinazione che stringe di più le colonne dentro le cifre;
 *   3. i pezzi uno sopra l'altro diventano cifre; le cifre sono i pezzi alti tutti
 *      uguali (le scritte «Kcal», le icone tonde e il punto restano fuori);
 *   4. righe e lati: a sinistra kcal, km, resistenza; a destra battito,
 *      km/h, pedalate al minuto; quello che sta in mezzo («0H») non si legge;
 *   5. ogni campo è una fila di caselle uguali allineate a destra (un «1» sta
 *      a destra della sua); ogni casella: sette zone accese/spente. Una cifra che non somiglia a nessuna dà null: l'utente la scrive.
 * km e km/h hanno sempre un decimale: il punto non serve leggerlo.
 * l'utente controlla i numeri prima di salvare (come per il peso): il lettore
 * aiuta, non decide.
 *
 * Puro: riceve { width, height, data } (RGBA, come getImageData) e dà
 * { kcal, km, resist, bpm, kmh, rpm } (numero o null). Gira anche in Node
 * per le prove (module.exports).
 * ========================================================================= */
(function (root) {
'use strict';

var CAMPI_SX = ['kcal', 'km', 'resist'], CAMPI_DX = ['bpm', 'kmh', 'rpm'];
var DECIMALI = { km: 1, kmh: 1 };
// lo schermo della X7: una casella è larga 0,6 della sua altezza, e la prossima parte 0,73 più in là
var CELLA = 0.57, PASSO = 0.72;
//            a b c d e f g
var CIFRE = { '1111110': 0, '0110000': 1, '1101101': 2, '1111001': 3, '0110011': 4,
              '1011011': 5, '1011111': 6, '1110000': 7, '1111111': 8, '1111011': 9,
              '0011111': 6, '1110011': 9 };   // 6 e 9 senza la sbarretta

function otsu(hist, n) {
  var sum = 0, i;
  for (i = 0; i < hist.length; i++) sum += i * hist[i];
  var sB = 0, wB = 0, best = 0, t = 0;
  for (i = 0; i < hist.length; i++) {
    wB += hist[i]; if (!wB) continue;
    var wF = n - wB; if (!wF) break;
    sB += i * hist[i];
    var mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; t = i; }
  }
  return t;
}

/** La maschera dell'acceso: 1 = segmento. Prima lo schermo dal buio (Otsu), poi ogni pixel contro
 *  i suoi vicini nel raggio r: l'alone azzurro riempie i vuoti fra i segmenti e fra le cifre, il confronto
 *  locale li riapre. r va col la grandezza delle cifre (un quarto dell'altezza): più piccolo svuota i segmenti. */
function maschera(img, r) {
  var W = img.width, H = img.height, d = img.data, n = W * H;
  var s = new Uint16Array(n), hist = new Uint32Array(511), i, x, y;
  for (i = 0; i < n; i++) {
    var v = Math.max(0, Math.min(510, 2 * d[i * 4 + 2] - d[i * 4]));
    s[i] = v; hist[v]++;
  }
  var t = otsu(hist, n);
  // la media dei vicini con l'immagine integrale (raggio ~1/100 del lato lungo)
  var I = new Float64Array((W + 1) * (H + 1));
  for (y = 0; y < H; y++) {
    var acc = 0;
    for (x = 0; x < W; x++) { acc += s[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + acc; }
  }
  var m = new Uint8Array(n);
  for (y = 0; y < H; y++) {
    var y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
    for (x = 0; x < W; x++) {
      i = y * W + x;
      if (s[i] <= t) continue;
      var x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
      var sum = I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0];
      if (s[i] > sum / ((x1 - x0) * (y1 - y0)) + LOCALE) m[i] = 1;
    }
  }
  // via la polvere dell'alone attaccata ai bordi (apertura: stringi e riallarga), o i bordi si spostano
  var q = Math.max(1, Math.round(Math.max(W, H) / 800));
  return allarga(allarga(m, W, H, q, 0), W, H, q, 1);
}
/** Allarga (acceso=1) o stringe (acceso=0) di q pixel: per righe e poi per colonne. */
function allarga(m, W, H, q, acceso) {
  var t = new Uint8Array(W * H), o = new Uint8Array(W * H), x, y, j, v, hit;
  for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
    hit = !acceso;
    for (j = -q; j <= q; j++) { v = x + j; v = v < 0 || v >= W ? !acceso : m[y * W + v]; if (acceso ? v : !v) { hit = acceso; break; } }
    t[y * W + x] = acceso ? (hit ? 1 : 0) : (hit ? 1 : 0);
  }
  for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
    hit = !acceso;
    for (j = -q; j <= q; j++) { v = y + j; v = v < 0 || v >= H ? !acceso : t[v * W + x]; if (acceso ? v : !v) { hit = acceso; break; } }
    o[y * W + x] = hit ? 1 : 0;
  }
  return o;
}
var LOCALE = 8;

/** Il corsivo: una cifra pende a destra di k pixel per pixel d'altezza. La k che stringe di più
 *  le colonne DENTRO ogni cifra (sull'immagine intera le righe incolonnate ingannano). */
function inclinazione(R, bs) {
  var best = 0, bestS = -1;
  for (var k = -0.36; k <= 0.36; k += 0.02) {
    var sc = 0;
    bs.forEach(function (b) {
      var cy = (b.y0 + b.y1) / 2, off = Math.ceil(Math.abs(k) * b.h), col = new Float64Array(b.w + 2 * off + 2);
      for (var y = b.y0; y <= b.y1; y++) {
        var dx = Math.round(k * (y - cy)) + off;
        for (var x = b.x0; x <= b.x1; x++) if (R.m[y * R.W + x]) col[x - b.x0 + dx]++;
      }
      for (var i = 0; i < col.length; i++) sc += col[i] * col[i];
    });
    if (sc > bestS) { bestS = sc; best = k; }
  }
  return best;
}

/** I pezzi (8 vicini): [{x0,y0,x1,y1,a}]. */
function pezzi(m, W, H) {
  var lab = new Int32Array(W * H), out = [], st = [];
  for (var p = 0; p < W * H; p++) {
    if (!m[p] || lab[p]) continue;
    var c = { x0: W, y0: H, x1: 0, y1: 0, a: 0 };
    lab[p] = 1; st.push(p);
    while (st.length) {
      var q = st.pop(), x = q % W, y = (q - x) / W;
      c.a++;
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x;
      if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        var xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        var r = yy * W + xx;
        if (m[r] && !lab[r]) { lab[r] = 1; st.push(r); }
      }
    }
    out.push(c);
  }
  return out;
}

/** Unisce i segmenti di una cifra: pezzi uno sopra l'altro, a meno di g pixel, mai oltre maxH × maxW. */
function unisci(ps, g, maxH, maxW) {
  maxH = maxH || Infinity; maxW = maxW || Infinity;
  var bs = ps.map(function (p) { return { x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1, a: p.a }; });
  var cambiato = true;
  while (cambiato) {
    cambiato = false;
    for (var i = 0; i < bs.length; i++) for (var j = i + 1; j < bs.length; j++) {
      var A = bs[i], B = bs[j];
      // stessa colonna (si sovrappongono in larghezza) e vicini in altezza: fra due cifre accanto
      // il vuoto è stretto quanto fra due segmenti, quindi di lato non si unisce mai
      var ovx = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0);
      var uw = Math.max(A.x1, B.x1) - Math.min(A.x0, B.x0) + 1, uh = Math.max(A.y1, B.y1) - Math.min(A.y0, B.y0) + 1;
      // mai più grande di una cifra: la scritta sotto («Kcal») non fa da ponte fra due cifre
      if (ovx >= 2 && A.y0 - g <= B.y1 && B.y0 - g <= A.y1 && uh <= maxH && uw <= maxW) {
        A.x0 = Math.min(A.x0, B.x0); A.y0 = Math.min(A.y0, B.y0);
        A.x1 = Math.max(A.x1, B.x1); A.y1 = Math.max(A.y1, B.y1); A.a += B.a;
        bs.splice(j, 1); j = i; cambiato = true;
      }
    }
  }
  bs.forEach(function (b) { b.w = b.x1 - b.x0 + 1; b.h = b.y1 - b.y0 + 1; });
  return bs;
}

function mediana(v) { if (!v.length) return 0; v = v.slice().sort(function (a, b) { return a - b; }); return v[v.length >> 1]; }

/** Quanta parte della zona (frazioni del riquadro) è accesa. */
function zona(R, b, u0, u1, v0, v1) {
  // la cifra dritta è larga w − k·h; ogni riga si sposta col corsivo
  var k = R.k, wd = Math.max(1, b.w - k * b.h), cy = (b.y0 + b.y1) / 2, on = 0, n = 0;
  var y0 = Math.round(b.y0 + v0 * b.h), y1 = Math.round(b.y0 + v1 * b.h);
  for (var y = y0; y < y1; y++) {
    var base = b.x0 + k * b.h / 2 - k * (y - cy);
    var x0 = Math.round(base + u0 * wd), x1 = Math.round(base + u1 * wd);
    for (var x = x0; x < x1; x++) { if (x < 0 || x >= R.W) continue; n++; on += R.m[y * R.W + x]; }
  }
  return n ? on / n : 0;
}
var ZONE = [   // a b c d e f g
  [0.3, 0.7, 0, 0.16], [0.72, 1, 0.14, 0.42], [0.72, 1, 0.58, 0.86], [0.3, 0.7, 0.84, 1],
  [0, 0.28, 0.58, 0.86], [0, 0.28, 0.14, 0.42], [0.3, 0.7, 0.42, 0.58]
];
/** Una casella: la cifra, '' se è vuota, null se non somiglia a nessuna. */
function cifra(R, b, info) {
  (info.box = info.box || []).push([b.x0, b.y0, b.w, b.h]);
  var f = ZONE.map(function (z) { return zona(R, b, z[0], z[1], z[2], z[3]); });
  var mx = Math.max.apply(null, f);
  if (mx < 0.15) return '';
  var bits = f.map(function (x) { return x > Math.max(0.12, 0.4 * mx) ? '1' : '0'; }).join('');
  (info.bits = info.bits || []).push(bits + ':' + f.map(function (x) { return x.toFixed(2); }).join(','));
  if (bits in CIFRE) return CIFRE[bits];
  // non combacia: la cifra più vicina contando QUANTO è acceso ogni segmento, non sì/no. Un segmento a
  // metà (il tetto sinistro del «4» in una foto storta, 0,3-0,4) non deve far perdere la cifra.
  // Vale solo con un distacco chiaro dalla seconda; se no null, e l'utente la scrive.
  var p = f.map(function (x) { return Math.min(1, x / mx); }), best = null, bd = 99, sd = 99;
  Object.keys(CIFRE).forEach(function (k) {
    var dd = 0; for (var i = 0; i < 7; i++) dd += k[i] === '1' ? 1 - p[i] : p[i];
    if (dd < bd) { if (CIFRE[k] !== best) sd = bd; bd = dd; best = CIFRE[k]; }
    else if (dd < sd && CIFRE[k] !== best) sd = dd;
  });
  return bd <= 1 && sd - bd >= 0.5 ? best : null;
}

/** L'altezza delle cifre: tante e alte uguali, quindi l'altezza col gruppo più folto (±15%); a pari, la più alta. */
function altezza(ps, g) {
  var alti = unisci(ps, g).filter(function (b) { return b.h >= 12 && b.h / b.w >= 1.2 && b.h / b.w <= 7; });
  var Hd = 0, nMax = 0;
  alti.forEach(function (a) {
    var gr = alti.filter(function (b) { return b.h >= 0.85 * a.h && b.h <= 1.15 * a.h; });
    if (gr.length > nMax || (gr.length === nMax && a.h > Hd)) { nMax = gr.length; Hd = mediana(gr.map(function (b) { return b.h; })); }
  });
  return Hd;
}

/** `info` (facoltativo) riceve come ha letto: inclinazione, altezza delle cifre, i campi coi segmenti. */
function leggi(img, info) {
  info = info || {};
  var vuoto = { kcal: null, km: null, resist: null, bpm: null, kmh: null, rpm: null };
  // due giri se serve: il raggio del confronto locale va con l'altezza delle cifre, che si sa solo dopo
  var r = Math.max(3, Math.round(Math.max(img.width, img.height) / 100)), R, ps, Hd = 0;
  for (var giro = 0; giro < 2; giro++) {
    R = { m: maschera(img, r), W: img.width, H: img.height, k: 0 };
    ps = pezzi(R.m, R.W, R.H).filter(function (p) { return p.a >= 4; });
    Hd = altezza(ps, Math.max(2, Math.round(Math.min(R.W, R.H) * 0.008)));
    var giusto = Math.max(3, Math.round(Hd / 4));
    if (!Hd || Math.abs(giusto - r) <= 0.3 * r) break;
    r = giusto;
  }
  if (!Hd) return vuoto;
  // poi: senza i puntini (il punto decimale, la polvere) e con lo spazio giusto fra i segmenti
  ps = ps.filter(function (p) { return Math.max(p.x1 - p.x0, p.y1 - p.y0) + 1 >= 0.3 * Hd; });
  var bs = unisci(ps, Math.max(2, Math.round(Hd * 0.09)), 1.15 * Hd, 0.85 * Hd);
  var dig = bs.filter(function (b) { return b.h >= 0.6 * Hd && b.h <= 1.25 * Hd && b.h / b.w >= 1.25; });   // le icone tonde sono larghe quanto alte
  R.k = inclinazione(R, dig);
  dig.forEach(function (b) { b.wd = b.w - R.k * b.h; });
  var Wd = CELLA * Hd;
  if (!dig.length) return vuoto;
  // le righe
  dig.forEach(function (b) { b.cy = (b.y0 + b.y1) / 2; b.cx = (b.x0 + b.x1) / 2; });
  dig.sort(function (a, b) { return a.cy - b.cy; });
  var righe = [];
  dig.forEach(function (b) {
    var r = righe.length ? righe[righe.length - 1] : null;
    if (r && Math.abs(b.cy - r.cy) < 0.5 * Hd) { r.c.push(b); r.cy = (r.cy * (r.c.length - 1) + b.cy) / r.c.length; }
    else righe.push({ cy: b.cy, c: [b] });
  });
  // i campi: dentro una riga, un vuoto più largo di 1,6 cifre separa
  var campi = [];
  righe.forEach(function (r) {
    r.c.sort(function (a, b) { return a.x0 - b.x0; });
    var cur = [r.c[0]];
    for (var i = 1; i < r.c.length; i++) {
      if (r.c[i].x0 - r.c[i - 1].x1 > 1.6 * Wd) { campi.push(cur); cur = []; }
      cur.push(r.c[i]);
    }
    campi.push(cur);
  });
  info.R = R; info.k = R.k; info.Hd = Hd;
  var x0 = Math.min.apply(null, dig.map(function (b) { return b.x0; })), x1 = Math.max.apply(null, dig.map(function (b) { return b.x1; }));
  var span = x1 - x0, sx = [], dx = [];
  campi.forEach(function (c) {
    var cx = (c[0].x0 + c[c.length - 1].x1) / 2, cy = mediana(c.map(function (b) { return b.cy; }));
    var o = { cy: cy, c: c };
    if (cx < x0 + 0.38 * span) sx.push(o); else if (cx > x0 + 0.62 * span) dx.push(o);
  });
  // i sei campi della X7 hanno cifre alte uguali: la più alta di tutte è la cifra intera, anche per un campo
  // di sole cifre corte («111»)
  var Hpiena = Math.max(Hd, Math.max.apply(null, dig.map(function (b) { return b.h; })));
  var out = vuoto;
  function metti(lato, nomi) {
    info.lati = (info.lati || '') + ' ' + lato.length;
    if (lato.length !== 3) return;   // non tre righe: meglio niente che un numero al posto sbagliato
    lato.sort(function (a, b) { return a.cy - b.cy; });
    lato.forEach(function (o, i) {
      // le caselle: uguali, allineate a destra; ogni pezzo va nella sua contando da destra (un «1» sta
      // a destra della sua casella), e la casella prende il bordo destro e l'altezza dai suoi pezzi
      // l'altezza di OGNI casella è quella del campo: dalle cifre intere se ce n'è una, se no centrata sui pezzi
      // e alta Hpiena (un «4» o un «1» da soli sono più bassi e le zone dei segmenti uscivano storte)
      var pieni = o.c.filter(function (b) { return b.h >= 0.9 * Hpiena; }), y0, y1;
      if (pieni.length) {
        y0 = Math.min.apply(null, pieni.map(function (b) { return b.y0; })); y1 = Math.max.apply(null, pieni.map(function (b) { return b.y1; }));
      } else {
        var mezzo = (Math.min.apply(null, o.c.map(function (b) { return b.y0; })) + Math.max.apply(null, o.c.map(function (b) { return b.y1; }))) / 2;
        y0 = Math.round(mezzo - Hpiena / 2); y1 = y0 + Math.round(Hpiena) - 1;
      }
      // l'altezza della cifra intera (Hpiena): «1», «4» e «7» non hanno la base o il tetto, e con la mediana
      // del campo un «194» si misurava basso e le caselle uscivano strette (foto vera)
      var hs = Hpiena, P = PASSO * hs;
      var xr = Math.max.apply(null, o.c.map(function (b) { return b.x1; })), caselle = [], cc = [];
      o.c.forEach(function (b) {
        var j = Math.max(0, Math.round((xr - b.x1) / P)), c = caselle[j];
        if (!c) caselle[j] = { x1: b.x1, y0: b.y0, y1: b.y1 };
        else { c.x1 = Math.max(c.x1, b.x1); c.y0 = Math.min(c.y0, b.y0); c.y1 = Math.max(c.y1, b.y1); }
      });
      for (var j = caselle.length - 1; j >= 0; j--) {
        var c = caselle[j];
        if (!c) { cc.push(''); continue; }
        c.y0 = y0; c.y1 = y1;
        var h = c.y1 - c.y0 + 1;
        cc.push(cifra(R, { x0: Math.round(c.x1 - CELLA * h + 1 - R.k * h), y0: c.y0, y1: c.y1, w: Math.round(CELLA * h + R.k * h), h: h }, info));
      }
      while (cc.length > 1 && cc[0] === '') cc.shift();   // caselle vuote davanti
      (info.campi = info.campi || []).push(nomi[i] + '=' + cc.join(',') + ' @' + xr + ',' + y0 + ' h' + hs);
      if (cc.some(function (x) { return x === null || x === ''; })) return;
      var v = +cc.join('');
      if (DECIMALI[nomi[i]]) v = v / 10;
      out[nomi[i]] = v;
    });
  }
  metti(sx, CAMPI_SX); metti(dx, CAMPI_DX);
  return out;
}

/** Più letture della stessa foto (grandezze diverse): per ogni numero vince quello che esce più volte;
 *  a pari, il primo. Un numero letto una volta sola su tre resta, l'utente controlla comunque. */
function vota(letture) {
  var out = {};
  CAMPI_SX.concat(CAMPI_DX).forEach(function (k) {
    var c = {}, best = null, bn = 0;
    letture.forEach(function (l) { var v = l[k]; if (v === null || v === undefined) return; c[v] = (c[v] || 0) + 1; if (c[v] > bn) { bn = c[v]; best = v; } });
    out[k] = best;
  });
  return out;
}
/** I lati lunghi a cui si legge (il telefono rimpicciolisce la foto a ognuno). Sotto i 1200 le cifre sono
 *  troppo piccole e le letture sbagliano (un «1» letto «3», foto vera 07/12): si parte da 1600. */
var LATI = [1600, 2000, 2400];

var API = { leggi: leggi, vota: vota, LATI: LATI, PROGRAMMI: ['Perf', 'Puls', 'HCAL 01', 'HCAL 02', 'Fit 01', 'Fit 02', 'Soft'] };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
else root.BiciLettore = API;
})(this);
