/* ===========================================================================
 * sera.js — la sera guidata: il promemoria della sera apre un percorso solo, che si scorre,
 * con tutto il giorno: 1 come stai (energia, umore, mente a icone), 2 sostanze, 3 pasti, poi «Done».
 *
 * Rotta `#/sera/<AAAA-MM-GG>` (di base oggi). La notifica delle 21:30 porta qui (sostanze.js); anche il
 * richiamo «Yesterday not logged» del calendario. Ogni tocco salva subito: niente «Conferma» da dimenticare.
 * Le sostanze stanno nel loro deposito (`health.v1`, lo stesso formato: una lista vuota = «niente»), il come
 * stai in `health.feel.v1`, i pasti in `health.cibo.v1`: questa pagina non ha dati suoi.
 *
 * «Segnato» (il richiamo di ieri): sostanze segnate (anche «niente») E le tre righe di come stai.
 * Cosa NON fa: niente obbligo sui pasti, niente punteggi.
 * ========================================================================= */
(function () {
'use strict';
var H = window.Health, esc = H.esc;

function oggi() { return H.ymd(new Date()); }
function ieri() { var d = new Date(); d.setDate(d.getDate() - 1); return H.ymd(d); }
/** Cosa manca quel giorno, in parole: [] = segnato. */
function manca(k) {
  var m = [];
  if (H.feel && H.feel.quante(k) < 3) m.push('how you feel');
  if (H.sostanze && !H.sostanze.segnato(k)) m.push('substances');
  return m;
}

H.page('sera', function (app, go, parts) {
  var k = /^\d{4}-\d{2}-\d{2}$/.test(parts[1] || '') && parts[1] <= oggi() ? parts[1] : oggi();
  function draw() {
    var y = window.scrollY, t = k === oggi() ? 'Tonight' : k === ieri() ? 'Yesterday' : H.dataLunga(k);
    var mi = k === oggi() ? manca(ieri()) : [];
    var html = '<div class="kick">Evening check · ' + esc(H.dataLunga(k)) + '</div><h1>' + esc(t) + '</h1>' +
      (mi.length ? '<button class="ieri" data-ieri>Yesterday is not logged: ' + esc(mi.join(', ')) + ' <span>›</span></button>' : '') +
      passo(1, 'How you feel', H.feel && H.feel.quante(k) === 3) + (H.feel ? H.feel.block(k, false) : '') +
      passo(2, 'Substances', H.sostanze && H.sostanze.segnato(k)) + (H.sostanze ? H.sostanze.lista(k) : '') +
      passo(3, 'Meals', H.cibo && H.cibo.pasti(k).length > 0) + (H.cibo ? H.cibo.sera(k) : '') +
      '<button class="btn sera-done" data-done>Done</button>';
    app.innerHTML = html;
    if (H.feel) H.feel.wire(app);
    if (H.sostanze) H.sostanze.listaWire(app, draw);
    if (H.cibo) H.cibo.seraWire(app, draw);
    var b = app.querySelector('[data-ieri]');
    if (b) b.onclick = function () { go('#/sera/' + ieri()); };
    app.querySelector('[data-done]').onclick = function () { H.pick(k); go('#/giorni'); };
    window.scrollTo(0, y);
  }
  // come stai ridisegna solo la sua striscia: il segno ✓ del passo 1 si aggiorna qui
  H.feelCambia = function (kk) {
    var s = app.querySelector('[data-passo="1"]');
    if (s && kk === k) s.classList.toggle('ok', H.feel.quante(k) === 3);
  };
  draw();
}, 'giorni');
H.pages.sera.back = function () { return '#/giorni'; };

function passo(n, nome, ok) {
  return '<h2 class="passo' + (ok ? ' ok' : '') + '" data-passo="' + n + '"><span class="pn">' + n + '</span>' + esc(nome) + '</h2>';
}

H.sera = { manca: manca };
})();
