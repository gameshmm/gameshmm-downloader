const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const w = require('../lib/whisper');

describe('whisper', () => {
  it('detecta o filtro na listagem do ffmpeg', () => {
    assert.equal(w.hasWhisperFilter(' ... whisper           A->A       Transcribe audio using whisper.cpp.\n'), true);
    assert.equal(w.hasWhisperFilter(' T. volume            A->A       Change input volume.\n'), false);
    assert.equal(w.hasWhisperFilter(''), false);
  });
  it('monta o filtro escapando caminhos do Windows', () => {
    const r = w.buildWhisperFilter({ modelPath: 'C:\\m\\ggml-base.bin', language: 'pt', destination: 'D:\\v\\a.srt' });
    assert.equal(r.filter, "whisper=model='C\\:/m/ggml-base.bin':language=pt:queue=3:destination='D\\:/v/a.srt':format=srt");
  });
  it('rejeita idioma, formato e entradas inválidos', () => {
    assert.ok(w.buildWhisperFilter({ modelPath: 'a', destination: 'b', language: 'xx' }).error);
    assert.ok(w.buildWhisperFilter({ modelPath: 'a', destination: 'b', format: 'exe' }).error);
    assert.ok(w.buildWhisperFilter({}).error);
  });
  it('url do modelo aponta para o Hugging Face', () => {
    assert.equal(w.modelUrl('base'), 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin');
  });
});
