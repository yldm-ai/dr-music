import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_TAGS, fieldState, initialValues, mapValues, parseName, renderName, savedValues, setField, tagError, tagWrites, unknownTokens } from '../src/lib/tags';
import type { TrackTags } from '../src/types';

const tags = (id: string, fields: Partial<TrackTags['fields']>, cover = false): TrackTags => ({ id, fields: { ...EMPTY_TAGS, ...fields }, cover });

test('one song: only edited fields are written, trimmed, and clearing a field removes it', () => {
  const list = [tags('a', { title: '晴天', artist: '周杰伦', album: '叶惠美' })];
  let values = initialValues(list);
  assert.deepEqual(tagWrites(list, values), []);
  values = setField(list, values, 'title', ' 晴天 (Live) ');
  values = setField(list, values, 'album', '');
  assert.deepEqual(tagWrites(list, values), [{ id: 'a', fields: { title: '晴天 (Live)', album: '' } }]);
  assert.equal(fieldState(list, values, 'title').changed, true);
  assert.equal(fieldState(list, values, 'artist').changed, false);
});

test('several songs: differing fields show as mixed and stay untouched unless typed into', () => {
  const list = [tags('a', { title: '一', album: '专辑', trackNumber: '1' }, true), tags('b', { title: '二', album: '专辑', trackNumber: '2' })];
  let values = initialValues(list);
  assert.deepEqual(fieldState(list, values, 'title'), { text: '', mixed: true, changed: false });
  assert.equal(fieldState(list, values, 'album').text, '专辑');
  values = setField(list, values, 'genre', '流行');
  assert.deepEqual(tagWrites(list, values), [{ id: 'a', fields: { genre: '流行' } }, { id: 'b', fields: { genre: '流行' } }]);
  // Typing into a mixed field and emptying it again brings the songs' own values back.
  values = setField(list, values, 'title', '同');
  assert.equal(fieldState(list, values, 'title').text, '同');
  values = setField(list, values, 'title', '');
  assert.deepEqual([values.a.title, values.b.title], ['一', '二']);
  // A field all songs share is cleared for all when emptied.
  values = setField(list, values, 'album', '');
  assert.deepEqual(tagWrites(list, values).map(w => w.fields.album), ['', '']);
});

test('tools change each song on its own: per-song values are written per song', () => {
  const list = [tags('a', { title: '後來', artist: 'feat.甲' }), tags('b', { title: '晴天', artist: 'feat.乙' })];
  const values = mapValues(list, initialValues(list), fields => ({ artist: fields.artist.replaceAll('feat.', '') }));
  assert.deepEqual(fieldState(list, values, 'artist'), { text: '', mixed: true, changed: true });
  assert.deepEqual(tagWrites(list, values), [{ id: 'a', fields: { artist: '甲' } }, { id: 'b', fields: { artist: '乙' } }]);
});

test('从文件名填写 reads fields from a file name by pattern', () => {
  assert.deepEqual(parseName('{音轨} - {歌手} - {标题}', '03 - 周杰伦 - 晴天'), { trackNumber: '3', artist: '周杰伦', title: '晴天' });
  assert.deepEqual(parseName('{歌手} - {标题}', '五月天-倔强'), { artist: '五月天', title: '倔强' });
  assert.deepEqual(parseName('{*} {标题}', '[2004] 七里香'), { title: '七里香' });
  assert.deepEqual(parseName('{音轨}. {标题} ({年份})', '7. Hello (2015)'), { trackNumber: '7', title: 'Hello', year: '2015' });
  assert.equal(parseName('{音轨} - {标题}', '没有分隔'), undefined);
  assert.equal(parseName('{未知} - {标题}', 'a - b'), undefined);
  assert.equal(parseName('只有文字', '只有文字'), undefined);
  assert.deepEqual(unknownTokens('{音轨} {名字} {*}'), ['名字']);
});

test('按标签重命名 builds a valid Windows file name from the tags', () => {
  const fields = { ...EMPTY_TAGS, title: 'Live: 现场?', artist: 'AC / DC', trackNumber: '3/12', year: '2024-05-01' };
  assert.equal(renderName('{音轨} - {歌手} - {标题}', fields), '03 - AC, DC - Live： 现场？');
  assert.equal(renderName('{年份} {标题}', fields), '2024 Live： 现场？');
  // Empty fields leave no dangling separators.
  assert.equal(renderName('{音轨} - {标题}', { ...EMPTY_TAGS, title: '晴天' }), '晴天');
  assert.equal(renderName('{歌手} - {专辑} - {标题}', { ...EMPTY_TAGS, artist: '甲', title: '乙' }), '甲 - 乙');
  assert.equal(renderName('{标题}', EMPTY_TAGS), '');
  assert.equal(renderName('{标题}.', { ...EMPTY_TAGS, title: 'a/b\\c' }), 'a／b＼c');
  const list = [tags('a', { title: ' 空格 ' })];
  assert.equal(savedValues(list, initialValues(list)).a.title, '空格');
});

test('number and year fields are checked like the host does', () => {
  for (const ok of ['3', '3/12', '']) assert.equal(tagError('trackNumber', ok), undefined);
  for (const bad of ['三', '1/', '/2', '12345']) assert.ok(tagError('discNumber', bad));
  assert.equal(tagError('year', '2024-05-01'), undefined);
  assert.ok(tagError('year', 'May 2024'));
  assert.equal(tagError('title', 'anything'), undefined);
});
