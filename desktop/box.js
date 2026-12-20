'use strict';
/**
 * box.js — un file sulla Box (un server SFTP qualunque, es. una storage box) con la chiave del PC (06/12/2026).
 *
 * Il gemello Node di android/.../box/BoxFile.java: stesso contratto, stesse guardie.
 *  - Solo la Box consegnata: l'impronta del server deve essere fra quelle arrivate con la chiave.
 *  - Porta 23 e, se non risponde, la riserva 22; quella buona si ricorda.
 *  - Ogni percorso resta DENTRO [base]: niente «..», niente «/» in testa, niente caratteri di controllo.
 *  - putAtomic: file temporaneo accanto, poi rinomina (posix-rename se la Box lo dà, se no togli e rinomina).
 * Node puro (niente electron): la prova lo può accendere anche da sola.
 */
const zlib = require('zlib');
const { Client } = require('ssh2');

const NO_SUCH_FILE = 2;

/** Vero se rel è un percorso ammesso dentro la base. */
function sicuro(rel) {
  if (typeof rel !== 'string' || !rel || rel.startsWith('/')) return false;
  for (let i = 0; i < rel.length; i++) if (rel.charCodeAt(i) < 0x20) return false;
  return rel.split('/').every((s) => s !== '' && s !== '.' && s !== '..');
}

/** Le chiavi pubbliche (base64 del blob) dalle righe known_hosts consegnate. */
function impronte(noti) {
  const out = new Set();
  String(noti || '').split('\n').forEach((r) => {
    const p = r.trim().split(/\s+/);
    if (p.length >= 3 && !r.trim().startsWith('#')) out.add(p[2]);
  });
  return out;
}

class BoxFile {
  /**
   * o = { host, porta, riserva (0 = nessuna), user, chiave (PEM), noti (righe known_hosts), base, mappa }
   * mappa: solo per le prove, { 23: n, 22: m } sposta le porte di 127.0.0.1 (mai la Box vera).
   */
  constructor(o) {
    this.o = o;
    this.base = String(o.base || '').replace(/\/+$/, '');
    this.buona = 0;
    this.conn = null;
    this.sftp = null;
    this.chiavi = impronte(o.noti);
  }

  abs(rel) {
    if (!sicuro(rel)) throw new Error('path not allowed');
    return this.base ? this.base + '/' + rel : rel;
  }

  collega(p) {
    const o = this.o;
    const vera = o.host === '127.0.0.1' && o.mappa && o.mappa[p] ? o.mappa[p] : p;
    return new Promise((res, rej) => {
      const c = new Client();
      let fatto = false;
      const fine = (e, v) => { if (fatto) return; fatto = true; if (e) { try { c.end(); } catch (x) {} rej(e); } else res(v); };
      c.on('ready', () => {
        c.sftp((e, s) => { if (e) fine(e); else fine(null, { c, s }); });
      });
      c.on('error', (e) => fine(e));
      c.on('close', () => { fine(new Error('closed')); if (this.conn === c) { this.conn = null; this.sftp = null; } });
      c.connect({
        host: o.host, port: vera, username: o.user, privateKey: o.chiave,
        readyTimeout: p === o.riserva ? 20000 : 12000, keepaliveInterval: 20000,
        hostVerifier: (k) => this.chiavi.has(Buffer.isBuffer(k) ? k.toString('base64') : String(k)),
        algorithms: {
          serverHostKey: ['ecdsa-sha2-nistp521', 'rsa-sha2-512', 'rsa-sha2-256'],
          kex: ['diffie-hellman-group-exchange-sha256', 'diffie-hellman-group16-sha512', 'diffie-hellman-group18-sha512'],
        },
      });
    });
  }

  async canale() {
    if (this.sftp && this.conn) return this.sftp;
    this.close();
    const o = this.o, prima = this.buona || o.porta;
    let x;
    try { x = await this.collega(prima); this.buona = prima; } catch (e) {
      const altra = prima === o.porta ? o.riserva : o.porta;
      if (!altra || altra === prima) throw new Error('Box not reachable: ' + e.message);
      try { x = await this.collega(altra); this.buona = altra; } catch (e2) { throw new Error('Box not reachable: ' + e2.message); }
    }
    this.conn = x.c; this.sftp = x.s;
    return this.sftp;
  }

  /** I byte del file, o null se non c'è. */
  async get(rel) {
    const a = this.abs(rel), s = await this.canale();
    return new Promise((res, rej) => s.readFile(a, (e, b) => {
      if (e && e.code === NO_SUCH_FILE) res(null); else if (e) rej(e); else res(b);
    }));
  }

  /** Scrive tutto il file in un colpo: temporaneo accanto, poi rinomina sopra quello vecchio. */
  async putAtomic(rel, dati) {
    const a = this.abs(rel), s = await this.canale();
    const sl = a.lastIndexOf('/');
    if (sl > 0) await this.cartelle(s, a.slice(0, sl));
    const tmp = a + '.tmp-' + process.pid + '-' + Date.now().toString(16);
    const p = (fn) => new Promise((res, rej) => fn((e) => (e ? rej(e) : res())));
    try {
      await p((cb) => s.writeFile(tmp, dati, cb));
      try { await p((cb) => s.ext_openssh_rename(tmp, a, cb)); }
      catch (e) {
        try { await p((cb) => s.rename(tmp, a, cb)); }
        catch (e2) {   // SFTP v3 senza posix-rename: il bersaglio va tolto prima
          await p((cb) => s.unlink(a, cb)).catch(() => {});
          await p((cb) => s.rename(tmp, a, cb));
        }
      }
    } catch (e) {
      await p((cb) => s.unlink(tmp, cb)).catch(() => {});
      throw e;
    }
  }

  async cartelle(s, dir) {
    let acc = dir.startsWith('/') ? '/' : '';
    for (const pz of dir.split('/')) {
      if (!pz) continue;
      acc += (acc === '' || acc.endsWith('/') ? '' : '/') + pz;
      const c = acc;
      const c_ = await new Promise((res) => s.stat(c, (e) => res(!e)));
      if (!c_) await new Promise((res) => s.mkdir(c, () => res()));
    }
  }

  /** I file (non le cartelle) di una cartella; vuoto se la cartella non c'è. */
  async list(relDir) {
    const a = this.abs(relDir), s = await this.canale();
    return new Promise((res, rej) => s.readdir(a, (e, l) => {
      if (e && e.code === NO_SUCH_FILE) return res([]);
      if (e) return rej(e);
      res(l.filter((v) => !v.filename.startsWith('.') && !v.attrs.isDirectory())
        .map((v) => ({ nome: v.filename, peso: v.attrs.size, quando: v.attrs.mtime })));
    }));
  }

  portaBuona() { return this.buona; }

  close() {
    if (this.conn) try { this.conn.end(); } catch (e) {}
    this.conn = null; this.sftp = null;
  }
}

const gz = (b) => zlib.gzipSync(b);
const ungz = (b) => zlib.gunzipSync(b);

module.exports = { BoxFile, sicuro, impronte, gz, ungz };
