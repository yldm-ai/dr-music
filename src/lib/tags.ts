import type { TagFields, TrackTags } from '../types';

export const TAG_KEYS = ['title', 'artist', 'album', 'albumArtist', 'composer', 'genre', 'year', 'trackNumber', 'discNumber', 'comment'] as const satisfies readonly (keyof TagFields)[];
export type TagKey = typeof TAG_KEYS[number];
export const EMPTY_TAGS: TagFields = { title: '', artist: '', album: '', albumArtist: '', composer: '', genre: '', year: '', trackNumber: '', discNumber: '', comment: '' };

/** Several songs at once: the shared value of each field, which fields differ, and whether they have covers. */
export interface MergedTags { values: TagFields; mixed: Set<TagKey>; cover: 'none' | 'some' | 'all' }
export function mergeTags(list: TrackTags[]): MergedTags {
  const values = { ...EMPTY_TAGS }, mixed = new Set<TagKey>();
  for (const key of TAG_KEYS) {
    const distinct = new Set(list.map(tags => tags.fields[key] ?? ''));
    if (distinct.size > 1) mixed.add(key); else values[key] = [...distinct][0] ?? '';
  }
  const covers = list.filter(tags => tags.cover).length;
  return { values, mixed, cover: covers === 0 ? 'none' : covers === list.length ? 'all' : 'some' };
}

/**
 * What to write: fields whose text differs from what was read. A field that differs between the songs
 * (shown as 「多个值」 and empty) is written only once something is typed into it, so saving a batch never
 * overwrites values the user did not touch.
 */
export function changedFields(merged: MergedTags, draft: TagFields): Partial<TagFields> {
  const changes: Partial<TagFields> = {};
  for (const key of TAG_KEYS) {
    const value = key === 'comment' ? draft[key] : draft[key].trim();
    if (merged.mixed.has(key) ? value !== '' : value !== merged.values[key]) changes[key] = value;
  }
  return changes;
}

/** The same checks the host makes, shown next to the field before saving. */
export function tagError(key: TagKey, value: string): string | undefined {
  const text = value.trim();
  if (!text) return undefined;
  if ((key === 'trackNumber' || key === 'discNumber') && !/^\d{1,4}(\/\d{1,4})?$/.test(text)) return key === 'trackNumber' ? '如 3 或 3/12' : '如 1 或 1/2';
  if (key === 'year' && (!/^\d{4}/.test(text) || text.length > 32)) return '如 2024';
  return undefined;
}
