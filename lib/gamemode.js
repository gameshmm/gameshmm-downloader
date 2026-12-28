// Modo Jogo: detecta se algum jogo/app da lista do usuário está aberto.
// A checagem usa `tasklist` (sem módulos nativos); a lógica de decisão é pura
// para poder ser testada.
'use strict';
const { parseRateToBytes } = require('./limiter');

// "valorant.exe, cs2.exe" -> ['valorant.exe', 'cs2.exe'] (minúsculo, com .exe)
function parseExeList(raw) {
  return String(raw || '')
    .split(/[,;\n]/)
    .map(s => s.trim().toLowerCase())
    .filter(Boolean)
    .map(s => (s.endsWith('.exe') ? s : s + '.exe'))
    .filter(s => /^[\w .()\-]+\.exe$/.test(s));
}

// Saída de `tasklist /FO CSV /NH` -> nomes dos processos em minúsculo.
function parseTasklistCsv(out) {
  const names = new Set();
  for (const line of String(out || '').split(/\r?\n/)) {
    const m = /^"([^"]+)"/.exec(line.trim());
    if (m) names.add(m[1].toLowerCase());
  }
  return names;
}

function findRunningGame(tasklistOut, exes) {
  if (!exes.length) return null;
  const running = parseTasklistCsv(tasklistOut);
  return exes.find(e => running.has(e)) || null;
}

// Mantém o modo ligado por `holdMs` depois que o jogo fecha (evita liga/desliga
// quando o jogo reinicia ou troca de tela).
function makeHysteresis(holdMs = 10000) {
  let lastSeen = 0;
  return (gameRunning, now = Date.now()) => {
    if (gameRunning) lastSeen = now;
    return gameRunning || (lastSeen > 0 && now - lastSeen < holdMs);
  };
}

// Como limitar um download. Com o Modo Jogo vigiando, ele já nasce passando pelo
// proxy (sem limite), senão não daria para limitá-lo quando o jogo abrisse.
function downloadLimitPlan(s = {}, { gameActive = false, proxyReady = false } = {}) {
  const raw = String(s.limitRate || '').trim();
  const watching = s.gameMode === 'auto' && parseExeList(s.gameExes).length > 0;
  const useProxy = !!(proxyReady && (s.globalLimit || gameActive || watching));
  const mb = Number(s.gameLimitMb);
  const bytesPerSec = gameActive
    ? Math.floor((Number.isFinite(mb) && mb > 0 ? mb : 2) * 1024 * 1024)
    : (s.globalLimit ? parseRateToBytes(raw) : 0);
  return { useProxy, limitRate: useProxy && s.globalLimit ? '' : raw, bytesPerSec };
}

module.exports = { downloadLimitPlan, parseExeList, parseTasklistCsv, findRunningGame, makeHysteresis };
