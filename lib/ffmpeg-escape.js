// Escapa um caminho/valor para uso entre aspas simples dentro de um filtro do
// ffmpeg. Dentro das aspas nada é escapável, então o apóstrofo precisa fechar as
// aspas, entrar como \\\' (um nível para o grafo, outro para a opção) e reabrir.
'use strict';

function escapeFilterValue(v) {
  return String(v).replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, () => "'\\\\\\''");
}

module.exports = { escapeFilterValue };
