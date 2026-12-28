// Decide se a atualização automática deve baixar o FFmpeg completo.
'use strict';
const fs = require('fs');
const path = require('path');

function shouldAutoInstallFfmpeg({ removedByUser = false, installed = false, version = '', target } = {}) {
  if (removedByUser) return false; // quem clicou em "Remover" quer o embutido
  return !installed || !String(version || '').startsWith(target);
}

// O ffmpeg.exe sai primeiro: se estiver em uso, lança erro antes de tocar nas DLLs
// e a instalação continua inteira.
function removeFfmpegFiles(dir) {
  const names = fs.readdirSync(dir).filter(f => /^(ffmpeg|ffprobe|ffplay)\.exe$/i.test(f) || /\.dll$/i.test(f));
  names.sort((a, b) => Number(/^ffmpeg\.exe$/i.test(b)) - Number(/^ffmpeg\.exe$/i.test(a)));
  for (const f of names) fs.rmSync(path.join(dir, f), { force: true });
}

module.exports = { removeFfmpegFiles, shouldAutoInstallFfmpeg };
