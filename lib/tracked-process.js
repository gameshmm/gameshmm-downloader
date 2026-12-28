// Roda um processo registrado em `procs` enquanto estiver vivo: é assim que o app
// sabe que há trabalho em andamento (e adia atualizações) e consegue cancelá-lo.
'use strict';
const { spawn } = require('child_process');

function runTracked({ bin, args, id, procs, onStderr }) {
  return new Promise(resolve => {
    const proc = spawn(bin, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    procs.set(id, proc);
    let tail = '';
    const settle = (payload) => { if (procs.get(id) === proc) procs.delete(id); resolve(payload); };
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', d => { tail = (tail + d).slice(-4000); onStderr?.(d); });
    proc.on('error', e => settle({ code: -1, tail: e.message }));
    proc.on('close', code => settle({ code, tail }));
  });
}

module.exports = { runTracked };
