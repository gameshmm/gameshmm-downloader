const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore, createOutputTracker, modeFromPath } = require('../lib/library-store');

describe('library-store', () => {
  let dir; let store; let media;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gdl-lib-'));
    store = createStore(path.join(dir, 'library.json'));
    media = path.join(dir, 'musica.mp3'); fs.writeFileSync(media, 'x');
  });
  afterEach(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });

  it('modeFromPath separa áudio, vídeo e outros', () => {
    assert.equal(modeFromPath('a.MP3'), 'audio');
    assert.equal(modeFromPath('a.mkv'), 'video');
    assert.equal(modeFromPath('a.srt'), 'other');
  });

  it('add guarda, persiste e não duplica o mesmo caminho', () => {
    const a = store.add({ filePath: media, title: 'Musica', url: 'https://x/1' });
    assert.equal(a.mode, 'audio');
    assert.equal(a.size, 1);
    const b = store.add({ filePath: media, title: 'Musica 2' });
    assert.equal(b.id, a.id);
    assert.equal(store.list().length, 1);
    const reopened = createStore(path.join(dir, 'library.json'));
    assert.equal(reopened.list()[0].title, 'Musica 2');
  });

  it('update, query e remove', () => {
    const a = store.add({ filePath: media, title: 'Minha Faixa', url: 'https://x/1' });
    store.update(a.id, { analysis: { loudness: { integrated: -14 } } });
    assert.equal(store.get(a.id).analysis.loudness.integrated, -14);
    assert.equal(store.query({ text: 'faixa' }).length, 1);
    assert.equal(store.query({ text: 'zzz' }).length, 0);
    assert.equal(store.query({ mode: 'video' }).length, 0);
    assert.equal(store.query({})[0].exists, true);
    fs.unlinkSync(media);
    assert.equal(store.query({})[0].exists, false);
    assert.ok(store.remove(a.id));
    assert.equal(store.list().length, 0);
  });

  it('outputTracker acha o arquivo final do yt-dlp', () => {
    const t = createOutputTracker();
    t.feed('[download] Destination: C:\\v\\Video.f137.mp4\n[download] Destination: C:\\v\\Video.f140.m4a\n');
    assert.equal(t.result(), null);
    t.feed('[Merger] Merging formats into "C:\\v\\Video.mp4"\n');
    assert.equal(t.result(), 'C:\\v\\Video.mp4');
    const a = createOutputTracker();
    a.feed('[download] Destination: C:\\a\\Song.webm\n[ExtractAudio] Destination: C:\\a\\Song.mp3\n');
    assert.equal(a.result(), 'C:\\a\\Song.mp3');
  });
});
