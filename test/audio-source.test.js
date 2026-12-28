'use strict';
// Baixar em MP3 não pode apagar um vídeo que já estava na pasta, nem deixar sobras.
const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const ffmpegPath = require('ffmpeg-static');
const ytDlpPath = process.env.GDL_TEST_YTDLP || require('youtube-dl-exec/src/constants').YOUTUBE_DL_PATH;
const { createOutputTracker } = require('../lib/library-store');
let lib = {};
try { lib = require('../lib/audio-source'); } catch {}

describe('MP3 preserva arquivos do usuário', { skip: !fs.existsSync(ytDlpPath) && 'yt-dlp ausente', concurrency: false }, () => {
  let root; let dir; let srv; let base;
  before(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'gdl-src-'));
    const mp4 = path.join(root, 'src.mp4'); const jpg = path.join(root, 'capa.jpg');
    execFileSync(ffmpegPath, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=d=1:s=160x120', '-f', 'lavfi', '-i', 'sine=d=1', '-shortest', mp4]);
    execFileSync(ffmpegPath, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=d=1:s=160x120', '-frames:v', '1', jpg]);
    srv = http.createServer((req, res) => {
      const send = (type, body) => { res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length }); res.end(req.method === 'HEAD' ? undefined : body); };
      if (req.url.endsWith('.mp4')) return send('video/mp4', fs.readFileSync(mp4));
      if (req.url.endsWith('.jpg')) return send('image/jpeg', fs.readFileSync(jpg));
      send('text/html', Buffer.from(`<html><head><title>Clipe</title><script type="application/ld+json">${JSON.stringify({
        '@context': 'https://schema.org', '@type': 'VideoObject', name: 'Clipe', contentUrl: `${base}/v.mp4`, thumbnailUrl: `${base}/capa.jpg`,
      })}</script></head></html>`));
    });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${srv.address().port}`;
  });
  after(() => { srv.close(); fs.rmSync(root, { recursive: true, force: true }); });
  beforeEach(() => { dir = fs.mkdtempSync(path.join(root, 'out-')); });

  async function baixarMp3() {
    const guard = lib.guardAudioSource?.() || { args: [], finish() {} };
    const tracker = createOutputTracker();
    let log = '';
    const code = await new Promise((resolve, reject) => {
      const p = spawn(ytDlpPath, ['--encoding', 'utf-8', '--ignore-config', '--newline', '--ffmpeg-location', ffmpegPath, '--paths', dir,
        '-x', '--audio-format', 'mp3', '--embed-thumbnail', '--embed-metadata', '--output', 'Clipe.%(ext)s', ...guard.args, '--', `${base}/pagina`], { windowsHide: true });
      p.stdout.setEncoding('utf8');
      p.stdout.on('data', d => { log += d; tracker.feed(d); });
      p.stderr.on('data', d => { log += d; });
      p.on('error', reject); p.on('close', resolve);
    });
    guard.finish(code === 0 ? tracker : null);
    assert.equal(code, 0, log);
    assert.match(log, /thumbnail/i, 'o teste precisa exercitar a capa');
    return { log, guard };
  }

  it('mantém o vídeo que já existia com o mesmo nome', async () => {
    const video = path.join(dir, 'Clipe.mp4');
    fs.copyFileSync(path.join(root, 'src.mp4'), video);
    const antes = fs.readFileSync(video);
    const { guard } = await baixarMp3();
    assert.deepEqual(fs.readdirSync(dir).sort(), ['Clipe.mp3', 'Clipe.mp4']);
    assert.ok(fs.readFileSync(video).equals(antes));
    assert.equal(fs.existsSync(guard.tmpDir), false);
  });

  it('não deixa o arquivo intermediário nem a capa quando não havia vídeo', async () => {
    await baixarMp3();
    assert.deepEqual(fs.readdirSync(dir), ['Clipe.mp3']);
  });
});

describe('limpeza do intermediário', () => {
  let dir; const file = (n) => path.join(dir, n);
  const run = (names, lines, ok = true) => {
    const guard = lib.guardAudioSource({ thumbnail: false });
    for (const n of names) fs.writeFileSync(file(n), 'x');
    const t = createOutputTracker();
    t.feed(lines.join('\n') + '\n');
    guard.finish(ok ? t : null);
    return fs.readdirSync(dir).sort();
  };
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gdl-limpa-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('apaga a cópia sem cortes do SponsorBlock criada agora, mas não uma antiga', () => {
    const lines = [`[download] Destination: ${file('a.webm')}`, `[ExtractAudio] Destination: ${file('a.mp3')}`];
    assert.deepEqual(run(['a.webm', 'a.mp3', 'a.uncut.mp3'], lines), ['a.mp3']);
    fs.writeFileSync(file('a.orig.mp3'), 'x');
    fs.utimesSync(file('a.orig.mp3'), 1000, 1000);
    assert.deepEqual(run(['a.webm'], lines), ['a.mp3', 'a.orig.mp3']);
  });

  it('download que falhou mantém o que já baixou', () => {
    assert.deepEqual(run(['a.webm'], [`[download] Destination: ${file('a.webm')}`], false), ['a.webm']);
  });

  it('não apaga o resultado quando a origem já era o formato final (Spotify em M4A)', () => {
    assert.deepEqual(run(['a.m4a'], [`[download] Destination: ${file('a.m4a')}`]), ['a.m4a']);
  });
});
