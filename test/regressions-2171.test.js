'use strict';
// Regressões corrigidas na 2.17.1.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const ffmpegPath = require('ffmpeg-static');
const ytDlpPath = require('youtube-dl-exec/src/constants').YOUTUBE_DL_PATH;

const ytArgs = require('../lib/ytdlp-args');
const workshop = require('../lib/workshop');
const whisper = require('../lib/whisper');
const gameMode = require('../lib/gamemode');
const { createOutputTracker } = require('../lib/library-store');
const load = (name) => { try { return require(name); } catch { return {}; } };
const { shouldAutoInstallFfmpeg, removeFfmpegFiles } = load('../lib/tool-updates');
const { runTracked } = load('../lib/tracked-process');

describe('regressões da 2.17.1', () => {
  let dir;
  before(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gdl-2171-')); });
  after(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });

  it('acha o arquivo baixado quando o nome tem acento', { skip: !fs.existsSync(ytDlpPath) && 'yt-dlp ausente' }, async () => {
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': 1000 });
      res.end(req.method === 'HEAD' ? undefined : Buffer.alloc(1000, 1));
    });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    try {
      const tracker = createOutputTracker();
      const args = [...ytArgs.encodingArgs(), '--ignore-config', '--newline', '--fixup', 'never', '--paths', dir,
        '--output', 'Canção 日本.%(ext)s', '--', `http://127.0.0.1:${srv.address().port}/v.mp4`];
      const code = await new Promise((resolve, reject) => {
        const p = spawn(ytDlpPath, args, { windowsHide: true });
        p.stdout.setEncoding('utf8');
        p.stdout.on('data', d => tracker.feed(d));
        p.on('error', reject); p.on('close', resolve);
      });
      assert.equal(code, 0);
      assert.equal(path.basename(tracker.result()), 'Canção 日本.mp4');
      assert.ok(fs.existsSync(tracker.result()));
    } finally { srv.close(); }
  });

  it('outputTracker junta linhas cortadas entre dois pedaços', () => {
    const t = createOutputTracker();
    t.feed('[download] Destination: C:\\v\\Mú');
    t.feed('sica.mp4\r\n[download]  10%');
    assert.equal(t.result(), 'C:\\v\\Música.mp4');
  });

  it('queima legenda cujo caminho tem apóstrofo', () => {
    const srt = path.join(dir, "Don't Stop.srt");
    fs.writeFileSync(srt, '1\n00:00:00,000 --> 00:00:01,000\noi\n');
    const r = spawnSync(ffmpegPath, ['-hide_banner', '-f', 'lavfi', '-i', 'testsrc=d=1:s=160x120', '-vf', workshop.subtitlesFilter(srt), '-f', 'null', '-'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr.slice(-400));
  });

  it('o filtro do Whisper escapa apóstrofo do mesmo jeito', () => {
    const { filter } = whisper.buildWhisperFilter({ modelPath: 'C:\\m.bin', destination: "C:\\Don't.srt" });
    assert.ok(filter.includes("destination='C\\:/Don'\\\\\\''t.srt'"), filter);
  });

  it('não reinstala o FFmpeg que o usuário removeu', () => {
    const target = '9.1';
    assert.equal(shouldAutoInstallFfmpeg({ removedByUser: true, installed: false, version: '6.1.1', target }), false);
    assert.equal(shouldAutoInstallFfmpeg({ installed: false, version: '6.1.1', target }), true);
    assert.equal(shouldAutoInstallFfmpeg({ installed: true, version: '9.0-full', target }), true);
    assert.equal(shouldAutoInstallFfmpeg({ installed: true, version: '9.1-full', target }), false);
  });

  it('remover o FFmpeg em uso falha sem deixar a instalação pela metade', { skip: process.platform !== 'win32' }, async () => {
    const bin = fs.mkdtempSync(path.join(dir, 'bin-'));
    fs.copyFileSync(ffmpegPath, path.join(bin, 'ffmpeg.exe'));
    for (const f of ['avcodec-63.dll', 'yt-dlp.exe']) fs.writeFileSync(path.join(bin, f), 'x');
    const p = spawn(path.join(bin, 'ffmpeg.exe'), ['-v', 'error', '-re', '-f', 'lavfi', '-i', 'sine=d=60', '-f', 'null', '-'], { windowsHide: true });
    const closed = new Promise(r => p.on('close', r));
    await new Promise(r => p.on('spawn', r));
    try {
      assert.throws(() => removeFfmpegFiles(bin));
      assert.deepEqual(fs.readdirSync(bin).sort(), ['avcodec-63.dll', 'ffmpeg.exe', 'yt-dlp.exe']);
    } finally { p.kill(); await closed; }
    removeFfmpegFiles(bin);
    assert.deepEqual(fs.readdirSync(bin), ['yt-dlp.exe']);
  });

  it('processo rastreado conta como tarefa ativa até terminar e pode ser encerrado', async () => {
    const procs = new Map();
    const done = runTracked({ bin: process.execPath, args: ['-e', 'console.error("oi"); setInterval(()=>{},1000)'], id: 'w1', procs });
    assert.equal(procs.size, 1);
    procs.get('w1').kill();
    assert.notEqual((await done).code, 0);
    assert.equal(procs.size, 0);
    const missing = await runTracked({ bin: path.join(dir, 'nao-existe.exe'), args: [], id: 'w2', procs });
    assert.equal(missing.code, -1);
    assert.equal(procs.size, 0);
  });

  it('com Modo Jogo vigiando, o download já nasce no proxy sem ser limitado', () => {
    const s = { gameMode: 'auto', gameExes: 'cs2.exe', limitRate: '', gameLimitMb: 2 };
    assert.deepEqual(gameMode.downloadLimitPlan(s, { gameActive: false, proxyReady: true }), { useProxy: true, limitRate: '', bytesPerSec: 0 });
    assert.equal(gameMode.downloadLimitPlan(s, { gameActive: true, proxyReady: true }).bytesPerSec, 2 * 1024 * 1024);
  });

  it('limite por download continua individual quando o global está desligado', () => {
    const base = { limitRate: '3M', globalLimit: false };
    assert.deepEqual(gameMode.downloadLimitPlan(base, { proxyReady: true }), { useProxy: false, limitRate: '3M', bytesPerSec: 0 });
    assert.deepEqual(gameMode.downloadLimitPlan({ ...base, gameMode: 'auto', gameExes: 'cs2' }, { proxyReady: true }), { useProxy: true, limitRate: '3M', bytesPerSec: 0 });
    assert.deepEqual(gameMode.downloadLimitPlan({ ...base, globalLimit: true }, { proxyReady: true }), { useProxy: true, limitRate: '', bytesPerSec: 3 * 1024 * 1024 });
    assert.deepEqual(gameMode.downloadLimitPlan({ ...base, globalLimit: true }, { proxyReady: false }), { useProxy: false, limitRate: '3M', bytesPerSec: 3 * 1024 * 1024 });
  });

  it('isLoginError não confunde falha de rede com falta de login', () => {
    for (const m of ['ERROR: [generic] Unable to download webpage: timed out', 'HTTP Error 500 on both', 'Unable to parse message', 'robots.txt']) {
      assert.equal(ytArgs.isLoginError(m), false, m);
    }
    for (const m of ["Sign in to confirm you're not a bot", 'Sign in to confirm your age', 'This video is age-restricted', 'Private video',
      "available to this channel's members on level", 'Join this channel to get access', 'members-only content', 'Login required',
      'Use --cookies-from-browser or --cookies for the authentication']) {
      assert.equal(ytArgs.isLoginError(m), true, m);
    }
  });

  it('MP3 bloqueado tenta com login, mas não cai para 1080p', () => {
    assert.deepEqual(ytArgs.blockedRetryPlan({ format: 'audio' }), { login: true, lowerQuality: false });
    assert.deepEqual(ytArgs.blockedRetryPlan({ format: 'video' }), { login: true, lowerQuality: true });
    assert.deepEqual(ytArgs.blockedRetryPlan({ format: 'video', formatId: '137' }), { login: false, lowerQuality: false });
  });
});
