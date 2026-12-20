'use strict';
/**
 * Il ponte della pagina: quello che sul telefono dà Capacitor, qui lo dà il guscio del PC.
 * Niente node nella pagina: solo window.Capacitor, con i plugin che www/ usa davvero.
 *  - Box: stato, consegna, leggi, scrivi, elenco, dimentica → processo principale (main.js), lo stesso
 *    contratto di BoxPlugin.java. La pagina non sceglie percorsi né host: la lista dei nomi è là.
 *  - Zepp: NON c'è, apposta (un token per account: un login dal PC chiude quello del telefono).
 *    La pagina lo vede assente e dice che l'estrazione vive sul telefono.
 *  - LocalNotifications: non c'è; l'avviso delle 21:30 resta del telefono (sostanze.js non fa niente).
 */
const { contextBridge, ipcRenderer } = require('electron');

const chiama = (op) => (o) => ipcRenderer.invoke('health:box', op, o == null ? null : o).then((r) => {
  if (r && r.ok) return r.v;
  const e = new Error((r && r.messaggio) || 'The Box is not answering.');
  e.code = (r && r.code) || 'RETE';
  throw e;
});

contextBridge.exposeInMainWorld('Capacitor', {
  isNativePlatform: () => true,
  getPlatform: () => 'electron',
  Plugins: {
    Box: {
      stato: chiama('stato'), consegna: chiama('consegna'), leggi: chiama('leggi'),
      scrivi: chiama('scrivi'), elenco: chiama('elenco'), dimentica: chiama('dimentica'),
    },
  },
});
