import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedFields, EMPTY_TAGS, mergeTags, tagError } from '../src/lib/tags';
import type { TrackTags } from '../src/types';

const tags = (id: string, fields: Partial<TrackTags['fields']>, cover = false): TrackTags => ({ id, fields: { ...EMPTY_TAGS, ...fields }, cover });

test('one song: only edited fields are written, trimmed, and clearing a field removes it', () => {
  const merged = mergeTags([tags('a', { title: '晴天', artist: '周杰伦', album: '叶惠美' })]);
  assert.equal(merged.mixed.size, 0); assert.equal(merged.cover, 'none');
  assert.deepEqual(changedFields(merged, merged.values), {});
  assert.deepEqual(changedFields(merged, { ...merged.values, title: ' 晴天 (Live) ', album: '' }), { title: '晴天 (Live)', album: '' });
});

test('several songs: differing fields stay untouched unless something is typed into them', () => {
  const merged = mergeTags([tags('a', { title: '一', album: '专辑', trackNumber: '1' }, true), tags('b', { title: '二', album: '专辑', trackNumber: '2' })]);
  assert.deepEqual([...merged.mixed].sort(), ['title', 'trackNumber']);
  assert.equal(merged.values.album, '专辑'); assert.equal(merged.values.title, ''); assert.equal(merged.cover, 'some');
  assert.deepEqual(changedFields(merged, merged.values), {});
  assert.deepEqual(changedFields(merged, { ...merged.values, genre: '流行', album: '新专辑' }), { genre: '流行', album: '新专辑' });
  assert.deepEqual(changedFields(merged, { ...merged.values, title: '同名' }), { title: '同名' });
});

test('number and year fields are checked like the host does', () => {
  for (const ok of ['3', '3/12', '']) assert.equal(tagError('trackNumber', ok), undefined);
  for (const bad of ['三', '1/', '/2', '12345']) assert.ok(tagError('discNumber', bad));
  assert.equal(tagError('year', '2024-05-01'), undefined);
  assert.ok(tagError('year', 'May 2024'));
  assert.equal(tagError('title', 'anything'), undefined);
});
