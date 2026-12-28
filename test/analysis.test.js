const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const ffmpegPath = require('ffmpeg-static');
const a = require('../lib/analysis');

describe('analysis', () => {
  it('parseAstatsRms lê o bloco Overall', () => {
    const err = 'Channel: 1\n[Parsed_astats_0] RMS level dB: -20.5\n[Parsed_astats_0] Overall\n[Parsed_astats_0] RMS level dB: -31.25\n';
    assert.equal(a.parseAstatsRms(err), -31.25);
    assert.equal(a.parseAstatsRms('nada'), null);
  });

  it('cutoffVerdict classifica', () => {
    assert.equal(a.cutoffVerdict(-30, -90).lossy, true);
    assert.equal(a.cutoffVerdict(-30, -40).lossy, false);
    assert.equal(a.cutoffVerdict(-60, -90).lossy, false);
    assert.equal(a.cutoffVerdict(NaN, -90).known, false);
  });

  it('o FFmpeg embutido mede de verdade: seno de 1 kHz não tem agudos', () => {
    const rms = (band) => {
      const r = spawnSync(ffmpegPath, ['-hide_banner', '-f', 'lavfi', '-i', 'sine=frequency=1000:sample_rate=44100:duration=2', '-af', `${band},astats=metadata=0`, '-f', 'null', '-'], { encoding: 'utf8' });
      return a.parseAstatsRms(r.stderr);
    };
    const mid = rms('highpass=f=800,lowpass=f=1200');
    const high = rms('highpass=f=16800');
    assert.ok(Number.isFinite(mid) && mid > -30, `mid=${mid}`);
    assert.ok(high < -60, `high=${high}`);
    assert.equal(a.cutoffVerdict(mid, high).lossy, true);
  });
});
