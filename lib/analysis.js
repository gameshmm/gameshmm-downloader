// Análise de qualidade de áudio: detecta fontes com perdas (agudos cortados em
// ~16 kHz, típico de MP3/YouTube re-encodado) a partir do nível RMS medido
// pelo FFmpeg (astats). Parte pura, testável.
'use strict';

// Pega o "RMS level dB" geral (último bloco "Overall") da saída do astats.
function parseAstatsRms(stderr) {
  const text = String(stderr || '');
  const overall = text.lastIndexOf('Overall');
  const scope = overall >= 0 ? text.slice(overall) : text;
  const m = /RMS level dB:\s*(-?(?:\d+(?:\.\d+)?|inf))/i.exec(scope);
  if (!m) return null;
  return /inf/i.test(m[1]) ? -Infinity : parseFloat(m[1]);
}

// mid: nível na faixa 2–10 kHz; high: nível acima de ~16,8 kHz (ambos em dBFS RMS).
function cutoffVerdict(midDb, highDb) {
  if (!Number.isFinite(midDb)) return { lossy: false, known: false, text: 'Não deu para medir (áudio muito baixo ou sem som).' };
  const high = Number.isFinite(highDb) ? highDb : -120;
  if (midDb > -45 && (midDb - high > 36 || high < -78)) {
    return { lossy: true, known: true, text: 'Os agudos cortam em ~16 kHz: a fonte provavelmente já tinha perdas (MP3/AAC de baixa taxa).' };
  }
  return { lossy: false, known: true, text: 'Há energia nos agudos acima de 16 kHz — a fonte parece ter boa qualidade.' };
}

module.exports = { parseAstatsRms, cutoffVerdict };
