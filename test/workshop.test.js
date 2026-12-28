const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const w = require('../lib/workshop');

describe('workshop', () => {
  it('atempoChain encadeia fora de 0.5–2', () => {
    assert.deepEqual(w.atempoChain(1), []);
    assert.deepEqual(w.atempoChain(1.5), ['atempo=1.5']);
    assert.deepEqual(w.atempoChain(4), ['atempo=2', 'atempo=2']);
    assert.deepEqual(w.atempoChain(0.25), ['atempo=0.5', 'atempo=0.5']);
  });

  it('pitchFilters mantém a duração (compensa com atempo)', () => {
    assert.deepEqual(w.pitchFilters(0), []);
    const f = w.pitchFilters(12);
    assert.ok(f.includes('asetrate=96000'));
    assert.ok(f.includes('atempo=0.5'));
  });

  it('parseLoudnormJson lê o bloco do stderr', () => {
    const err = 'ruído\n[Parsed_loudnorm_0 @ 0x1] \n{\n "input_i" : "-20.1",\n "input_tp" : "-3.0",\n "input_lra" : "6.2",\n "input_thresh" : "-30.5",\n "output_i" : "-14.0",\n "target_offset" : "0.4"\n}\n';
    const j = w.parseLoudnormJson(err);
    assert.equal(j.input_i, '-20.1');
    assert.equal(w.parseLoudnormJson('sem json'), null);
    assert.ok(w.loudnormApplyFilter(-14, j).includes('measured_I=-20.1'));
    assert.ok(w.loudnormApplyFilter(-14, j).includes('linear=true'));
  });

  it('subtitlesFilter escapa caminho do Windows', () => {
    assert.equal(w.subtitlesFilter('C:\\Users\\a b\\x.srt'), "subtitles='C\\:/Users/a b/x.srt'");
  });

  it('buildEffects valida e ordena os filtros', () => {
    const ok = w.buildEffects({ trimSilence: true, speed: 1.5, pitch: 2, loudnorm: -14 }, { loudnormMeasured: null });
    assert.equal(ok.error, null);
    assert.ok(ok.af[0].startsWith('silenceremove'));
    assert.ok(ok.af[ok.af.length - 1].startsWith('loudnorm'));
    assert.deepEqual(ok.vf, ['setpts=PTS/1.5']);
    assert.ok(w.buildEffects({ speed: 9 }).error);
    assert.ok(w.buildEffects({ pitch: 20 }).error);
    assert.ok(w.buildEffects({ loudnorm: -10 }).error);
    assert.deepEqual(w.buildEffects({}).af, []);
  });
});
