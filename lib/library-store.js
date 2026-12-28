// Biblioteca: catálogo dos arquivos baixados (caminho, tipo, análise de áudio).
// Persistido em JSON; sem dependências do Electron para poder ser testado.
'use strict';
const fs = require('fs');
const path = require('path');

const MAX_ENTRIES = 500;
const VIDEO_EXT = new Set(['.mp4', '.mkv', '.webm', '.mov', '.avi', '.m4v', '.flv']);
const AUDIO_EXT = new Set(['.mp3', '.m4a', '.aac', '.opus', '.ogg', '.flac', '.wav', '.aiff', '.alac', '.wma']);

function modeFromPath(p) {
  const e = path.extname(String(p || '')).toLowerCase();
  if (AUDIO_EXT.has(e)) return 'audio';
  if (VIDEO_EXT.has(e)) return 'video';
  return 'other';
}

// Descobre o arquivo final a partir das linhas de saída do yt-dlp. Prioridade:
// Merger > ExtractAudio > último "Destination" (ignorando partes .fNNN).
function createOutputTracker() {
  let merger = null; let extract = null; let dest = null;
  const downloaded = new Set(); // arquivos que este download criou de fato
  let partial = ''; // a saída chega em pedaços: guarda a linha ainda incompleta
  const readLine = (raw) => {
    const line = raw.trim();
    let m;
    if ((m = /^\[Merger\] Merging formats into "(.+)"$/.exec(line))) merger = m[1];
    else if ((m = /^\[ExtractAudio\] Destination: (.+)$/.exec(line))) extract = m[1];
    else if ((m = /^\[download\] Destination: (.+)$/.exec(line))) { downloaded.add(m[1]); if (!/\.f\d+\.[A-Za-z0-9]+$/.test(m[1])) dest = m[1]; }
    else if ((m = /^\[(?:VideoConvertor|VideoRemuxer)\] .*?(?:Destination|to): ?"?(.+?)"?$/.exec(line))) extract = m[1];
  };
  return {
    downloaded() { return [...downloaded]; },
    feed(text) {
      const lines = (partial + String(text || '')).split(/\r?\n/);
      partial = lines.pop();
      lines.forEach(readLine);
    },
    result() { if (partial) { readLine(partial); partial = ''; } return merger || extract || dest || null; },
  };
}

function createStore(file) {
  let cache = null;
  const load = () => {
    if (cache) return cache;
    try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); cache = Array.isArray(j) ? j : []; }
    catch { cache = []; }
    return cache;
  };
  const save = () => {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify(cache));
      fs.renameSync(file + '.tmp', file);
    } catch (e) { console.warn('[biblioteca] não consegui salvar:', e.message); }
  };
  return {
    list() { return load().slice(); },
    get(id) { return load().find(e => e.id === id) || null; },
    // Mesmo caminho = mesmo item (rebaixar o arquivo atualiza em vez de duplicar).
    add({ filePath, title, url, source }) {
      const items = load();
      const norm = path.resolve(filePath).toLowerCase();
      let size = 0; try { size = fs.statSync(filePath).size; } catch {}
      const existing = items.find(e => path.resolve(e.path).toLowerCase() === norm);
      const base = {
        path: filePath, title: title || path.basename(filePath, path.extname(filePath)), url: url || '',
        source: source || '', mode: modeFromPath(filePath), size, createdAt: new Date().toISOString(),
      };
      if (existing) { Object.assign(existing, base, { id: existing.id, analysis: null }); save(); return existing; }
      const entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, analysis: null, ...base };
      items.unshift(entry);
      if (items.length > MAX_ENTRIES) items.length = MAX_ENTRIES;
      save();
      return entry;
    },
    update(id, patch) {
      const e = load().find(x => x.id === id);
      if (!e) return null;
      Object.assign(e, patch); save(); return e;
    },
    remove(id) {
      const items = load(); const i = items.findIndex(e => e.id === id);
      if (i < 0) return null;
      const [gone] = items.splice(i, 1); save(); return gone;
    },
    // Filtra por texto (título, caminho, link) e por tipo; marca se o arquivo ainda existe.
    query({ text = '', mode = '' } = {}) {
      const q = String(text).trim().toLowerCase();
      return load()
        .filter(e => (!mode || e.mode === mode) && (!q || `${e.title} ${e.path} ${e.url}`.toLowerCase().includes(q)))
        .map(e => ({ ...e, exists: fs.existsSync(e.path) }));
    },
  };
}

module.exports = { createStore, createOutputTracker, modeFromPath, MAX_ENTRIES };
