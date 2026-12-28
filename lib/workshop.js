// Oficina de mídia: monta os filtros do FFmpeg para os efeitos opcionais do
// Conversor. Tudo puro (sem I/O) para poder ser testado.
'use strict';
const { escapeFilterValue } = require('./ffmpeg-escape');

const LOUDNORM_TARGETS = new Set([-14, -16, -23]);

// atempo só aceita 0.5–2 por vez; encadeia quando precisar (ex.: 4x = 2x,2x).
function atempoChain(speed) {
  let s = Number(speed);
  if (!Number.isFinite(s) || s <= 0 || s === 1) return [];
  const out = [];
  while (s > 2) { out.push('atempo=2'); s /= 2; }
  while (s < 0.5) { out.push('atempo=0.5'); s /= 0.5; }
  out.push(`atempo=${+s.toFixed(4)}`);
  return out;
}

// Muda o tom (em semitons) sem mexer na duração: acelera/atrasa a amostragem e
// compensa com atempo. Não depende do filtro rubberband.
function pitchFilters(semitones) {
  const st = Number(semitones);
  if (!Number.isFinite(st) || st === 0) return [];
  const f = Math.pow(2, st / 12);
  return ['aresample=48000', `asetrate=${Math.round(48000 * f)}`, 'aresample=48000', `atempo=${+(1 / f).toFixed(5)}`];
}

// Remove silêncio do começo e do fim.
function silenceFilters() {
  const one = 'silenceremove=start_periods=1:start_silence=0.1:start_threshold=-50dB';
  return [one, 'areverse', one, 'areverse'];
}

function loudnormMeasureFilter(target) {
  return `loudnorm=I=${target}:TP=-1:LRA=11:print_format=json`;
}

// Extrai o JSON que o loudnorm imprime no stderr do passe de medição.
function parseLoudnormJson(stderr) {
  const text = String(stderr || '');
  const end = text.lastIndexOf('}');
  const start = text.lastIndexOf('{', end);
  if (start < 0 || end < 0) return null;
  try {
    const j = JSON.parse(text.slice(start, end + 1));
    const need = ['input_i', 'input_tp', 'input_lra', 'input_thresh', 'target_offset'];
    if (!need.every(k => Number.isFinite(parseFloat(j[k])))) return null;
    return j;
  } catch { return null; }
}

// Segundo passe: aplica o ganho medido de forma linear (sem "bombear" o volume).
function loudnormApplyFilter(target, m) {
  if (!m) return `loudnorm=I=${target}:TP=-1:LRA=11`;
  return `loudnorm=I=${target}:TP=-1:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
}

// Caminho de legenda dentro de um filtro do ffmpeg (escapa \, : e ').
function subtitlesFilter(file) {
  return `subtitles='${escapeFilterValue(file)}'`;
}

// GIF em um passe só: paleta própria gerada do próprio vídeo.
function gifFilter({ fps = 15, width = 480 } = {}) {
  return `fps=${fps},scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`;
}

// Opções vindas da tela -> filtros. Retorna { af: [...], vf: [...], error }.
function buildEffects(fx = {}, { loudnormMeasured = null } = {}) {
  const af = []; const vf = [];
  const speed = Number(fx.speed);
  if (fx.burnSubs) vf.push(subtitlesFilter(fx.burnSubs));
  if (Number.isFinite(speed) && speed > 0 && speed !== 1) {
    if (speed < 0.25 || speed > 4) return { af, vf, error: 'A velocidade deve ficar entre 0,25x e 4x.' };
    vf.push(`setpts=PTS/${+speed.toFixed(4)}`);
  }
  if (fx.trimSilence) af.push(...silenceFilters());
  af.push(...atempoChain(speed));
  const pitch = Number(fx.pitch);
  if (Number.isFinite(pitch) && pitch !== 0) {
    if (Math.abs(pitch) > 12) return { af, vf, error: 'O tom deve ficar entre -12 e +12 semitons.' };
    af.push(...pitchFilters(pitch));
  }
  const target = Number(fx.loudnorm);
  if (target) {
    if (!LOUDNORM_TARGETS.has(target)) return { af, vf, error: 'Volume alvo inválido (use -14, -16 ou -23 LUFS).' };
    af.push(loudnormApplyFilter(target, loudnormMeasured));
  }
  return { af, vf, error: null };
}

module.exports = {
  atempoChain, pitchFilters, silenceFilters, loudnormMeasureFilter, parseLoudnormJson,
  loudnormApplyFilter, subtitlesFilter, gifFilter, buildEffects, LOUDNORM_TARGETS,
};
