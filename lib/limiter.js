// Limitador de banda GLOBAL: um proxy HTTP/CONNECT em 127.0.0.1 com um único
// "balde" de bytes compartilhado por todos os downloads. O yt-dlp é apontado
// para ele com --proxy; assim "2 MB/s" vale para a SOMA de todos os downloads
// em paralelo (o --limit-rate do yt-dlp vale só por download).
'use strict';
const http = require('http');
const net = require('net');
const crypto = require('crypto');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

class BandwidthLimiter {
  constructor() {
    this.rate = 0;            // bytes/s; 0 = sem limite
    this.tokens = 0;
    this.last = Date.now();
    this.server = null;
    this.port = 0;
    this.user = 'b_' + crypto.randomBytes(8).toString('hex');
    this.pass = crypto.randomBytes(24).toString('hex');
    this.bytes = 0;
  }

  setRate(bytesPerSec) {
    this.rate = Math.max(0, Math.floor(Number(bytesPerSec) || 0));
    this.tokens = 0;
    this.last = Date.now();
  }

  get ready() { return !!this.server && this.port > 0; }
  proxyUrl() { return `http://${this.user}:${this.pass}@127.0.0.1:${this.port}`; }

  // Reserva n bytes. Quem pede acima do saldo "fica devendo" e dorme o tempo
  // correspondente — vários downloads dividem a taxa de forma justa.
  async take(n) {
    this.bytes += n;
    if (this.rate <= 0) return;
    const now = Date.now();
    this.tokens = Math.min(this.rate * 0.125, this.tokens + ((now - this.last) / 1000) * this.rate);
    this.last = now;
    this.tokens -= n;
    if (this.tokens < 0) await sleep((-this.tokens / this.rate) * 1000);
  }

  _authorized(req) {
    const h = req.headers['proxy-authorization'] || '';
    if (!h.startsWith('Basic ')) return false;
    return Buffer.from(h.slice(6), 'base64').toString() === `${this.user}:${this.pass}`;
  }

  // Copia src -> dst esperando o balde a cada pedaço. Os pedaços passam por uma
  // fila sequencial: o 'end' do src só fecha o dst depois de tudo ter sido escrito.
  _throttledPipe(src, dst) {
    let chain = Promise.resolve();
    let pending = 0;
    src.on('data', (chunk) => {
      pending++;
      if (pending > 4) src.pause();
      chain = chain.then(async () => {
        try { await this.take(chunk.length); } catch {}
        if (!dst.destroyed) await new Promise(r => dst.write(chunk, () => r()));
        pending--;
        if (pending <= 2) src.resume();
      });
    });
    src.on('end', () => { chain.then(() => { try { dst.end(); } catch {} }); });
    src.on('error', () => { try { dst.destroy(); } catch {} });
  }

  start() {
    return new Promise((resolve, reject) => {
      if (this.server) return resolve(this.port);
      const server = http.createServer((req, res) => {
        if (!req.socket.remoteAddress || !/^(::1|::ffff:127\.0\.0\.1|127\.0\.0\.1)$/.test(req.socket.remoteAddress)) { res.writeHead(403); return res.end(); }
        if (!this._authorized(req)) { res.writeHead(407, { 'Proxy-Authenticate': 'Basic realm="limiter"' }); return res.end(); }
        let u;
        try { u = new URL(req.url); } catch { res.writeHead(400); return res.end(); }
        if (u.protocol !== 'http:') { res.writeHead(400); return res.end(); }
        const headers = { ...req.headers };
        delete headers['proxy-authorization']; delete headers['proxy-connection'];
        const up = http.request({ host: u.hostname, port: u.port || 80, path: u.pathname + u.search, method: req.method, headers }, (ur) => {
          res.writeHead(ur.statusCode, ur.headers);
          this._throttledPipe(ur, res);
        });
        up.on('error', () => { try { res.writeHead(502); } catch {} res.end(); });
        req.pipe(up);
      });
      server.on('connect', (req, clientSocket, head) => {
        const peer = clientSocket.remoteAddress || '';
        if (!/^(::1|::ffff:127\.0\.0\.1|127\.0\.0\.1)$/.test(peer)) return clientSocket.destroy();
        if (!this._authorized(req)) {
          clientSocket.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="limiter"\r\n\r\n');
          return;
        }
        const m = /^(.+):(\d+)$/.exec(req.url || '');
        if (!m) return clientSocket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
        const upstream = net.connect({ host: m[1].replace(/^\[|\]$/g, ''), port: Number(m[2]) }, () => {
          clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
          if (head && head.length) upstream.write(head);
          clientSocket.pipe(upstream);
          this._throttledPipe(upstream, clientSocket);
        });
        const kill = () => { clientSocket.destroy(); upstream.destroy(); };
        upstream.on('error', kill); clientSocket.on('error', kill);
        clientSocket.on('close', () => upstream.destroy());
        // Não destrói o cliente quando o servidor fecha: o _throttledPipe ainda pode ter
        // bytes na fila e fecha o cliente sozinho (end) depois de escrevê-los.
      });
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        this.server = server;
        this.port = server.address().port;
        resolve(this.port);
      });
    });
  }

  stop() {
    if (this.server) { try { this.server.close(); } catch {} }
    this.server = null; this.port = 0;
  }
}

// "2M" / "500K" / "1.5M" -> bytes por segundo (0 se vazio ou inválido).
function parseRateToBytes(raw) {
  const m = /^\s*(\d+(?:\.\d+)?)\s*([KkMm])?\s*$/.exec(String(raw || ''));
  if (!m) return 0;
  const n = parseFloat(m[1]);
  const mult = (m[2] || 'K').toUpperCase() === 'M' ? 1024 * 1024 : 1024;
  return Math.floor(n * mult);
}

module.exports = { BandwidthLimiter, parseRateToBytes };
