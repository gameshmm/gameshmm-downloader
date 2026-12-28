// Transcrição local com o filtro `whisper` do FFmpeg (>= 8, compilado com
// whisper.cpp). Parte pura: detecção do filtro, modelos e montagem do filtro.
'use strict';
const { escapeFilterValue } = require('./ffmpeg-escape');

const MODELS = {
  base:  { file: 'ggml-base.bin',  label: 'Base (~148 MB, rápido)',  approxMB: 148 },
  small: { file: 'ggml-small.bin', label: 'Pequeno (~488 MB, melhor)', approxMB: 488 },
};
const HF_REPO = 'ggerganov/whisper.cpp';
const modelUrl = (key) => `https://huggingface.co/${HF_REPO}/resolve/main/${MODELS[key].file}`;

// Saída de `ffmpeg -hide_banner -filters` -> tem o filtro whisper?
function hasWhisperFilter(filtersOutput) {
  return /^\s*\S+\s+whisper\s/m.test(String(filtersOutput || ''));
}

const LANGS = new Set(['auto', 'pt', 'en', 'es', 'fr', 'de', 'it', 'ja', 'ko', 'ru', 'zh']);

// Retorna { filter } ou { error }.
function buildWhisperFilter({ modelPath, language = 'auto', destination, format = 'srt', queue = 3 } = {}) {
  if (!modelPath || !destination) return { error: 'Modelo ou destino ausente.' };
  if (!LANGS.has(language)) return { error: 'Idioma não suportado.' };
  if (!['srt', 'text', 'json'].includes(format)) return { error: 'Formato inválido.' };
  const q = Math.min(30, Math.max(1, Math.floor(Number(queue)) || 3));
  const filter = `whisper=model='${escapeFilterValue(modelPath)}':language=${language}:queue=${q}:destination='${escapeFilterValue(destination)}':format=${format}`;
  return { filter };
}

module.exports = { MODELS, HF_REPO, modelUrl, hasWhisperFilter, buildWhisperFilter, escapeFilterValue, LANGS };
