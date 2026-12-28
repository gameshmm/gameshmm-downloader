'use strict';
// Confere que o FFmpeg embutido realmente aceita os filtros que a Oficina monta.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ffmpegPath = require('ffmpeg-static');
const w = require('../lib/workshop');

describe('Oficina com FFmpeg real', () => {
  let dir; let src;
  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gdl-ws-'));
    src = path.join(dir, 'in.mkv');
    execFileSync(ffmpegPath, ['-y', '-v', 'error',
      '-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=15:duration=3',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=3',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', src]);
  });
  after(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });

  const run = (args) => spawnSync(ffmpegPath, ['-y', '-hide_banner', ...args], { encoding: 'utf8' });

  it('loudnorm em dois passes mede e aplica', () => {
    const m1 = run(['-i', src, '-vn', '-af', w.loudnormMeasureFilter(-16), '-f', 'null', '-']);
    assert.equal(m1.status, 0, m1.stderr.slice(-400));
    const measured = w.parseLoudnormJson(m1.stderr);
    assert.ok(measured, 'não achou o JSON do loudnorm');
    const out = path.join(dir, 'loud.wav');
    const r = run(['-i', src, '-vn', '-af', w.loudnormApplyFilter(-16, measured), out]);
    assert.equal(r.status, 0, r.stderr.slice(-400));
    assert.ok(fs.statSync(out).size > 1000);
  });

  it('silêncio + velocidade + tom funcionam juntos', () => {
    const eff = w.buildEffects({ trimSilence: true, speed: 1.5, pitch: 3 });
    assert.equal(eff.error, null);
    const out = path.join(dir, 'fx.wav');
    const r = run(['-i', src, '-vn', '-af', eff.af.join(','), out]);
    assert.equal(r.status, 0, r.stderr.slice(-400));
    assert.ok(fs.statSync(out).size > 1000);
  });

  it('velocidade no vídeo (setpts) e GIF', () => {
    const eff = w.buildEffects({ speed: 2 });
    const out = path.join(dir, 'fast.mp4');
    let r = run(['-i', src, '-vf', eff.vf.join(','), '-af', eff.af.join(','), '-c:v', 'libx264', '-preset', 'ultrafast', out]);
    assert.equal(r.status, 0, r.stderr.slice(-400));
    const gif = path.join(dir, 'a.gif');
    r = run(['-i', src, '-an', '-vf', w.gifFilter(), gif]);
    assert.equal(r.status, 0, r.stderr.slice(-400));
    assert.ok(fs.statSync(gif).size > 1000);
  });

  it('extrai um quadro PNG', () => {
    const out = path.join(dir, 'f.png');
    const r = run(['-ss', '1', '-i', src, '-frames:v', '1', out]);
    assert.equal(r.status, 0, r.stderr.slice(-400));
    assert.ok(fs.statSync(out).size > 100);
  });

  it('queima legenda .srt (libass)', () => {
    const srt = path.join(dir, 's.srt');
    fs.writeFileSync(srt, '1\n00:00:00,000 --> 00:00:02,000\nOla\n');
    const out = path.join(dir, 'sub.mp4');
    const r = run(['-i', src, '-vf', w.subtitlesFilter(srt), '-c:v', 'libx264', '-preset', 'ultrafast', '-an', out]);
    assert.equal(r.status, 0, r.stderr.slice(-500));
  });
});
