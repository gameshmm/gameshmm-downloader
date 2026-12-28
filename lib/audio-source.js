// Extrair áudio (-x) faz o yt-dlp apagar o arquivo de origem no fim. Se já havia
// na pasta um vídeo com o mesmo nome, ele é reaproveitado como origem — e apagado.
// Aqui o yt-dlp é instruído a não apagar nada (--keep-video) e o app remove só o
// que ESTE download criou.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

// thumbnail: o download embute a capa? Com --keep-video ela também ficaria na
// pasta, então vai para uma pasta temporária.
function guardAudioSource({ thumbnail = true } = {}) {
  const startedAt = Date.now();
  const tmpDir = thumbnail ? fs.mkdtempSync(path.join(os.tmpdir(), 'gdl-capa-')) : null;
  const args = ['--keep-video'];
  if (tmpDir) args.push('--write-thumbnail', '--paths', `thumbnail:${tmpDir}`);
  const remove = (p) => { try { fs.rmSync(p, { force: true }); } catch (e) { console.warn('[áudio] sobrou um arquivo intermediário:', e.message); } };

  return {
    args, tmpDir,
    // `tracker` = createOutputTracker do download; null se ele falhou (aí o que foi
    // baixado fica, para a próxima tentativa continuar de onde parou).
    finish(tracker) {
      if (tmpDir) { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {} }
      const final = tracker?.result();
      if (!final || !fs.existsSync(final)) return;
      for (const p of tracker.downloaded()) if (!samePath(p, final)) remove(p);
      // Cópias que o próprio yt-dlp cria ao cortar (SponsorBlock) ou reconverter.
      const { dir, name, ext } = path.parse(final);
      for (const tag of ['uncut', 'orig']) {
        const p = path.join(dir, `${name}.${tag}${ext}`);
        try { if (fs.statSync(p).mtimeMs >= startedAt - 2000) remove(p); } catch {}
      }
    },
  };
}

// Insere os argumentos antes do "--" que separa as opções do endereço.
function withGuardArgs(args, guard) {
  if (!guard) return args;
  const i = args.lastIndexOf('--');
  return [...args.slice(0, i), ...guard.args, ...args.slice(i)];
}

module.exports = { guardAudioSource, withGuardArgs };
