const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { BandwidthLimiter, parseRateToBytes } = require('../lib/limiter');
const gm = require('../lib/gamemode');

function startTarget(size) {
  return new Promise(resolve => {
    const s = http.createServer((req, res) => { res.writeHead(200, { 'Content-Length': size }); res.end(Buffer.alloc(size, 1)); });
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
}

function getViaProxy(limiter, targetPort, auth = true) {
  return new Promise((resolve, reject) => {
    const headers = auth ? { 'Proxy-Authorization': 'Basic ' + Buffer.from(`${limiter.user}:${limiter.pass}`).toString('base64') } : {};
    const t0 = Date.now();
    const req = http.request({ host: '127.0.0.1', port: limiter.port, method: 'GET', path: `http://127.0.0.1:${targetPort}/x`, headers }, res => {
      let n = 0;
      res.on('data', d => { n += d.length; });
      res.on('end', () => resolve({ status: res.statusCode, bytes: n, ms: Date.now() - t0 }));
    });
    req.on('error', reject);
    req.end();
  });
}

describe('BandwidthLimiter', () => {
  it('parseRateToBytes entende M e K', () => {
    assert.equal(parseRateToBytes('2M'), 2 * 1024 * 1024);
    assert.equal(parseRateToBytes('500K'), 500 * 1024);
    assert.equal(parseRateToBytes(''), 0);
    assert.equal(parseRateToBytes('abc'), 0);
  });

  it('exige autenticação do proxy', async () => {
    const lim = new BandwidthLimiter(); await lim.start();
    const target = await startTarget(1000);
    try { assert.equal((await getViaProxy(lim, target.address().port, false)).status, 407); }
    finally { lim.stop(); target.close(); }
  });

  it('limita a taxa e permite liberar na hora', async () => {
    const lim = new BandwidthLimiter(); await lim.start();
    const size = 400 * 1024;
    const target = await startTarget(size);
    try {
      lim.setRate(200 * 1024); // 200 KB/s -> ~2 s para 400 KB
      const slow = await getViaProxy(lim, target.address().port);
      assert.equal(slow.bytes, size);
      assert.ok(slow.ms >= 1200, `esperava >= 1200ms, levou ${slow.ms}ms`);
      lim.setRate(0);
      const fast = await getViaProxy(lim, target.address().port);
      assert.equal(fast.bytes, size);
      assert.ok(fast.ms < 800, `sem limite deveria ser rápido, levou ${fast.ms}ms`);
    } finally { lim.stop(); target.close(); }
  });
});

describe('BandwidthLimiter CONNECT', () => {
  it('encaminha túnel CONNECT respeitando o limite', async () => {
    const net = require('node:net');
    const lim = new BandwidthLimiter(); await lim.start();
    const size = 300 * 1024;
    const target = await startTarget(size);
    const tport = target.address().port;
    const CRLF2 = Buffer.from([13, 10, 13, 10]);
    try {
      lim.setRate(200 * 1024);
      const result = await new Promise((resolve, reject) => {
        const sock = net.connect(lim.port, '127.0.0.1');
        const auth = Buffer.from(`${lim.user}:${lim.pass}`).toString('base64');
        let buf = Buffer.alloc(0); let t0 = 0; let tunneled = false;
        sock.on('connect', () => sock.write(`CONNECT 127.0.0.1:${tport} HTTP/1.1\r\nHost: 127.0.0.1:${tport}\r\nProxy-Authorization: Basic ${auth}\r\n\r\n`));
        sock.on('data', d => {
          buf = Buffer.concat([buf, d]);
          if (!tunneled && buf.includes(CRLF2)) {
            tunneled = true; buf = Buffer.alloc(0); t0 = Date.now();
            sock.write('GET / HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
          }
        });
        sock.on('close', () => resolve({ bytes: buf.length, ms: Date.now() - t0, tunneled }));
        sock.on('error', reject);
      });
      assert.ok(result.tunneled);
      assert.ok(result.bytes >= size, `recebeu só ${result.bytes}`);
      assert.ok(result.ms >= 700, `deveria ser limitado, levou ${result.ms}ms`);
    } finally { lim.stop(); target.close(); }
  });
});

describe('gamemode', () => {
  it('parseExeList normaliza nomes', () => {
    assert.deepEqual(gm.parseExeList('Valorant, cs2.EXE;  '), ['valorant.exe', 'cs2.exe']);
    assert.deepEqual(gm.parseExeList('a/b'), []);
  });
  it('findRunningGame acha jogo na saída do tasklist', () => {
    const out = '"System","4","Services","0","1 K"\r\n"cs2.exe","1234","Console","1","900 K"\r\n';
    assert.equal(gm.findRunningGame(out, ['cs2.exe']), 'cs2.exe');
    assert.equal(gm.findRunningGame(out, ['valorant.exe']), null);
  });
  it('histerese mantém o modo por um tempo após o jogo fechar', () => {
    const h = gm.makeHysteresis(10000);
    assert.equal(h(true, 1000), true);
    assert.equal(h(false, 5000), true);
    assert.equal(h(false, 12000), false);
  });
});
