const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const a = require('../lib/ytdlp-args');

describe('ytdlp-args', () => {
  it('resilienceArgs adiciona pausas só em playlists grandes', () => {
    assert.ok(a.resilienceArgs().includes('--retries'));
    assert.ok(!a.resilienceArgs({ playlistSize: 10 }).includes('--sleep-requests'));
    assert.ok(a.resilienceArgs({ playlistSize: 31 }).includes('--sleep-requests'));
  });

  it('liveArgs mapeia os modos', () => {
    assert.deepEqual(a.liveArgs('start'), ['--live-from-start']);
    assert.deepEqual(a.liveArgs('wait'), ['--wait-for-video', '15-120']);
    assert.deepEqual(a.liveArgs('now'), []);
  });

  it('sectionArgs valida e monta o trecho', () => {
    assert.deepEqual(a.sectionArgs({}), []);
    assert.deepEqual(a.sectionArgs({ start: '1:30', end: '2:45' }).slice(0, 2), ['--download-sections', '*1:30-2:45']);
    assert.equal(a.sectionArgs({ start: '1:30' })[1], '*1:30-inf');
    assert.equal(a.sectionArgs({ end: '30' })[1], '*0-30');
    assert.equal(a.sectionArgs({ start: '2:00', end: '1:00' }), null);
    assert.equal(a.sectionArgs({ start: 'abc' }), null);
    assert.equal(a.sectionArgs({ start: '1;rm' }), null);
  });

  it('chapterArgs e squareCoverArgs só ligam quando configurados', () => {
    assert.deepEqual(a.chapterArgs({}), []);
    assert.ok(a.chapterArgs({ splitChapters: true }).includes('--split-chapters'));
    assert.deepEqual(a.squareCoverArgs({}), []);
    assert.ok(a.squareCoverArgs({ squareCover: true }).includes('--convert-thumbnails'));
  });

  it('classifyError reconhece erros comuns e sugere ação', () => {
    assert.equal(a.classifyError('HTTP Error 429: Too Many Requests').code, 'http_429');
    assert.equal(a.classifyError("Sign in to confirm you're not a bot").action, 'login');
    assert.equal(a.classifyError('ERROR: Unable to extract nsig').action, 'update_ytdlp');
    assert.equal(a.classifyError('OSError: [Errno 28] No space left on device').action, 'change_destination');
    assert.equal(a.classifyError('algo desconhecido'), null);
  });
});
