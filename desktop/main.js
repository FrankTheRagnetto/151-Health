'use strict';
/**
 * 151 Health sul PC (06/12/2026) — il guscio Electron attorno a ../www (sorgente, non copia).
 *
 * Come il guscio Capacitor sul telefono:
 *  - la pagina arriva da health://app/ (schema sicuro e standard, mai file://): localStorage e IndexedDB
 *    sono suoi, sotto ~/.config/151-health; data/storia.json (fuori da git) si carica come nell'APK;
 *  - la pagina NON ha rete: ogni richiesta che non sia health://, data: o blob: è cancellata qui;
 *    niente node nella pagina (contextIsolation, sandbox), solo il ponte di preload.js;
 *  - la Box (Capacitor.Plugins.Box) la tocca solo questo processo, via SFTP (box.js), con lo stesso
 *    contratto di BoxPlugin.java: stato, consegna, leggi, scrivi, elenco, dimentica;
 *  - Zepp sul PC NON c'è: un token per account, un login da qui chiuderebbe quello del telefono.
 *    L'orologio arriva dalla Box, messo lì da chi estrae (sincro.js).
 * La consegna arriva una volta da tools/box-consegna.py health pc (127.0.0.1:47151/health-setup, il PC
 * stesso, niente cavo) e resta in <userData>/box/consegna.json (0600, fuori da git, mai a schermo).
 *
 * Interruttori (le prove; nessuno tocca la Box vera):
 *   --casa=<dir>             userData (le prove: una cartella a caso in ~/.cache)
 *   --senza-schermo          finestra fuori schermo (prove senza display)
 *   --storia=<file>          un altro storia.json (le prove: mai i dati veri)
 *   --consegna-porta=<n>     la porta della consegna su 127.0.0.1 (di serie 47151)
 *   --box-porte=23:n,22:m    sposta le porte SOLO se l'host consegnato è 127.0.0.1 (sshd usa-e-getta)
 */
const { app, BrowserWindow, ipcMain, protocol, session } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { BoxFile, sicuro, gz, ungz } = require('./box');

const WWW = path.resolve(__dirname, '..', 'www');
const ORIGINE = 'health://app';
const arg = (n) => { const p = '--' + n + '='; const a = process.argv.find((x) => x.startsWith(p)); return a ? a.slice(p.length) : null; };
const SENZA_SCHERMO = process.argv.includes('--senza-schermo');

app.setName('151-health');
if (arg('casa')) app.setPath('userData', path.resolve(arg('casa')));
else app.setPath('userData', path.join(app.getPath('appData'), '151-health'));
if (SENZA_SCHERMO) app.disableHardwareAcceleration();

protocol.registerSchemesAsPrivileged([{
  scheme: 'health',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true },
}]);

/* --- i file della pagina ------------------------------------------------- */
const STORIA = arg('storia') ? path.resolve(arg('storia')) : path.join(WWW, 'data', 'storia.json');
const TIPI = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.traineddata': 'application/octet-stream' };

async function servi(req) {
  const u = new URL(req.url);
  if (u.host !== 'app') return new Response('', { status: 404 });
  let rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html';
  const file = rel === 'data/storia.json' ? STORIA : path.join(WWW, rel);
  if (rel !== 'data/storia.json' && (!sicuro(rel) || !file.startsWith(WWW + path.sep))) return new Response('', { status: 404 });
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return new Response('', { status: 404 });
  } catch (e) { return new Response('', { status: 404 }); }
  // letto qui (non net.fetch di file://: il muro della rete qui sotto lo fermerebbe, giustamente)
  const corpo = await fs.promises.readFile(file);
  return new Response(corpo, { status: 200, headers: {
    'Content-Type': TIPI[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' } });
}

/* --- scritture atomiche: temporaneo col PID accanto, poi rinomina ---------- */
function scriviAtomico(file, testo) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + '.tmp-' + process.pid;
  const fd = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeSync(fd, testo); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}

/* --- la Box: lo stesso contratto di BoxPlugin.java ------------------------- */
const NOMI = /^(ricette\.json\.gz|diario\/[a-z0-9-]{1,32}\.json\.gz|orologio\/(indice\.json|cose\.json\.gz|\d{4}-\d\d\.json\.gz))$/;
const DEV = /^[a-z0-9-]{1,32}$/;
const CONSEGNA = () => path.join(app.getPath('userData'), 'box', 'consegna.json');
const PORTA_CONSEGNA = Number(arg('consegna-porta')) || 47151;
const MAPPA = (() => {
  const m = {};
  String(arg('box-porte') || '').split(',').forEach((c) => { const x = c.split(':'); if (x.length === 2) m[+x[0]] = +x[1]; });
  return m;
})();

class Errore extends Error { constructor(msg, code) { super(msg); this.code = code; } }

/** La consegna è buona o eccezione (come BoxPlugin.valida). */
function valida(testo) {
  const c = JSON.parse(testo);
  const s = (k) => { if (typeof c[k] !== 'string') throw new Error(k); return c[k]; };
  if (c.app !== 'health') throw new Error('not for Health');
  if (!s('host') || (c.port !== 23 && c.port !== 22)) throw new Error('host');
  if (!s('user')) throw new Error('user');
  if (!s('key').includes('PRIVATE KEY')) throw new Error('key');
  if (!s('known').trim()) throw new Error('known');
  if (!DEV.test(s('dev'))) throw new Error('dev');
  if (s('dir') !== 'prova' && c.dir !== 'dati') throw new Error('dir');
  const base = typeof c.base === 'string' ? c.base : '';
  if (base && !sicuro(base.replace(/^\/+|\/+$/g, ''))) throw new Error('base');
  return c;
}

let cfg = null, box = null;
function usa(testo) {
  if (box) box.close();
  box = null; cfg = null;
  if (testo == null) return;
  try { cfg = valida(testo); } catch (e) { cfg = null; }
}
function carica() {
  try { usa(fs.readFileSync(CONSEGNA(), 'utf8')); } catch (e) { usa(null); }
}
function laBox() {
  if (!cfg) throw new Errore('Health is not connected to the Box.', 'SENZA_BOX');
  if (!box) {
    const base = String(cfg.base || '').replace(/^\/+|\/+$/g, '');
    box = new BoxFile({ host: cfg.host, porta: cfg.port, riserva: cfg.port === 23 ? 22 : 0, user: cfg.user,
      chiave: cfg.key, noti: cfg.known, base: (base ? base + '/' : '') + 'health/' + cfg.dir, mappa: MAPPA });
  }
  return box;
}
function nome(a) {
  const n = a && a.nome;
  if (typeof n !== 'string' || !NOMI.test(n)) throw new Errore('The Box is not answering.', 'RETE');
  return n;
}
/** La consegna: UNA richiesta, solo a 127.0.0.1:<porta>/health-setup, al massimo 64 KB. */
function prendiConsegna() {
  return new Promise((res, rej) => {
    const r = http.get({ host: '127.0.0.1', port: PORTA_CONSEGNA, path: '/health-setup', timeout: 6000 }, (x) => {
      if (x.statusCode !== 200) { x.resume(); return rej(new Error('status')); }
      const pezzi = []; let tot = 0;
      x.on('data', (b) => { tot += b.length; if (tot > 64 * 1024) { r.destroy(); rej(new Error('too big')); } else pezzi.push(b); });
      x.on('end', () => res(Buffer.concat(pezzi).toString('utf8')));
      x.on('error', rej);
    });
    r.on('timeout', () => r.destroy(new Error('timeout')));
    r.on('error', rej);
  });
}

const LAVORI = {
  async stato() { return cfg ? { consegnato: true, dev: cfg.dev, dir: cfg.dir } : { consegnato: false }; },
  async consegna() {
    let testo;
    try { testo = await prendiConsegna(); } catch (e) { throw new Errore('Start the delivery on the PC first: tools/box-consegna.py health pc.', 'CONSEGNA'); }
    let c;
    try { c = valida(testo); } catch (e) { throw new Errore('The delivery from the PC is not for Health.', 'CONSEGNA'); }
    scriviAtomico(CONSEGNA(), testo);
    usa(testo);
    console.log('151Box consegnato');
    return { dev: c.dev, dir: c.dir };
  },
  async leggi(a) {
    const n = nome(a), b = await laBox().get(n);
    if (b == null) return { testo: null };
    return { testo: (n.endsWith('.gz') ? ungz(b) : b).toString('utf8') };
  },
  async scrivi(a) {
    const n = nome(a);
    if (typeof a.testo !== 'string') throw new Errore('The Box is not answering.', 'RETE');
    const b = Buffer.from(a.testo, 'utf8');
    await laBox().putAtomic(n, n.endsWith('.gz') ? gz(b) : b);
    return {};
  },
  async elenco(a) {
    const c = a && a.cartella;
    if (c !== 'diario' && c !== 'orologio') throw new Errore('The Box is not answering.', 'RETE');
    return { voci: await laBox().list(c) };
  },
  async dimentica() {
    try { fs.unlinkSync(CONSEGNA()); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    usa(null);
    return {};
  },
};

// in fila, uno alla volta, come il filo unico di BoxPlugin
let fila = Promise.resolve();
ipcMain.handle('health:box', (ev, op, a) => {
  const f = ev.senderFrame;
  if (!f || !String(f.url).startsWith(ORIGINE + '/') || !Object.prototype.hasOwnProperty.call(LAVORI, op)) {
    return { ok: false, messaggio: 'No.', code: 'NO' };
  }
  const p = fila.then(() => LAVORI[op](a || {})).then((v) => ({ ok: true, v }), (e) => {
    if (e instanceof Errore) return { ok: false, messaggio: e.message, code: e.code };
    return { ok: false, messaggio: 'The Box is not answering.', code: 'RETE' };
  });
  fila = p.then(() => {}, () => {});
  return p;
});

/* --- la finestra ---------------------------------------------------------- */
let win = null, uscendo = false;
function finestra() {
  const { screen } = require('electron');
  const wa = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(1000, wa.width), height: Math.min(1000, wa.height), minWidth: 380, minHeight: 560,
    title: '151 Health', backgroundColor: '#0d1013', show: !SENZA_SCHERMO, autoHideMenuBar: true,
    icon: path.join(__dirname, 'icona.png'), // l'icona dell'app
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true,
      offscreen: SENZA_SCHERMO, spellcheck: false,
    },
  });
  if (SENZA_SCHERMO) win.setContentSize(1000, 900);
  else win.maximize();   // a tutto schermo
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, u) => { if (!String(u).startsWith(ORIGINE + '/')) e.preventDefault(); });
  // chiudendo: come «in secondo piano» sul telefono, il diario sale (tetto 4 s), poi i depositi su disco
  win.on('close', (e) => {
    if (uscendo) return;
    e.preventDefault();
    uscendo = true;
    const spingi = win.webContents.executeJavaScript(
      '(window.Health && Health.sincro ? Health.sincro.spingi() : Promise.resolve()).then(function(){return 1},function(){return 0})');
    Promise.race([spingi, new Promise((r) => setTimeout(r, 4000))]).catch(() => {})
      .then(() => session.defaultSession.flushStorageData())
      .then(() => { if (win && !win.isDestroyed()) win.destroy(); });
  });
  win.on('closed', () => { win = null; });
  win.loadURL(ORIGINE + '/index.html#/giorni');
}

const unica = SENZA_SCHERMO || app.requestSingleInstanceLock();
if (!unica) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  carica();
  const ses = session.defaultSession;
  protocol.handle('health', servi);
  // la pagina senza rete: passa solo quello che arriva da qui
  ses.webRequest.onBeforeRequest((d, cb) => {
    const u = String(d.url);
    cb({ cancel: !(u.startsWith(ORIGINE + '/') || u.startsWith('data:') || u.startsWith('blob:') || u.startsWith('devtools:')) });
  });
  ses.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  finestra();
});
app.on('web-contents-created', (_e, wc) => {
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
});
app.on('window-all-closed', () => { if (box) box.close(); app.quit(); });
