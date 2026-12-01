import type { TagFields, TrackTags } from '../types';

export const TAG_KEYS = ['title', 'artist', 'album', 'albumArtist', 'composer', 'genre', 'year', 'trackNumber', 'discNumber', 'comment'] as const satisfies readonly (keyof TagFields)[];
export type TagKey = typeof TAG_KEYS[number];
/** Free-text fields: the ones 简繁转换 and 查找替换 change. */
export const TEXT_KEYS: readonly TagKey[] = ['title', 'artist', 'album', 'albumArtist', 'composer', 'genre', 'comment'];
export const TAG_LABELS: Record<TagKey, string> = {
  title: '标题', artist: '歌手', album: '专辑', albumArtist: '专辑歌手', composer: '作曲',
  genre: '流派', year: '年份', trackNumber: '音轨', discNumber: '碟号', comment: '备注',
};
export const EMPTY_TAGS: TagFields = { title: '', artist: '', album: '', albumArtist: '', composer: '', genre: '', year: '', trackNumber: '', discNumber: '', comment: '' };

/** The editor's state: every song's values as edited so far, by id. */
export type TagValues = Record<string, TagFields>;
const clean = (key: TagKey, value: string) => key === 'comment' ? value : value.trim();

export function initialValues(list: TrackTags[]): TagValues {
  return Object.fromEntries(list.map(tags => [tags.id, { ...EMPTY_TAGS, ...tags.fields }]));
}

/** What a field shows: the shared text, or 「多个值」 (empty) when the songs differ; changed = something will be written. */
export function fieldState(list: TrackTags[], values: TagValues, key: TagKey) {
  const texts = list.map(tags => values[tags.id][key]);
  const mixed = new Set(texts).size > 1;
  return { text: mixed ? '' : texts[0] ?? '', mixed, changed: list.some(tags => clean(key, values[tags.id][key]) !== (tags.fields[key] ?? '')) };
}

/**
 * Typing into a field sets it for every song. Emptying a field whose songs had different values brings those
 * values back rather than clearing them all, so a batch never loses values the user did not mean to touch.
 */
export function setField(list: TrackTags[], values: TagValues, key: TagKey, text: string): TagValues {
  const differed = new Set(list.map(tags => tags.fields[key] ?? '')).size > 1;
  return Object.fromEntries(list.map(tags => [tags.id, { ...values[tags.id], [key]: text === '' && differed ? tags.fields[key] ?? '' : text }]));
}

/** Changes `keys` of every song with `change` (a tool: 简繁转换, 查找替换, 从文件名填写). */
export function mapValues(list: TrackTags[], values: TagValues, change: (fields: TagFields, tags: TrackTags) => Partial<TagFields> | undefined): TagValues {
  return Object.fromEntries(list.map(tags => [tags.id, { ...values[tags.id], ...change(values[tags.id], tags) }]));
}

/** Per song, the fields whose text differs from what was read (songs with nothing to write are left out). */
export function tagWrites(list: TrackTags[], values: TagValues): { id: string; fields: Partial<TagFields> }[] {
  return list.flatMap(tags => {
    const fields: Partial<TagFields> = {};
    for (const key of TAG_KEYS) { const value = clean(key, values[tags.id][key]); if (value !== (tags.fields[key] ?? '')) fields[key] = value; }
    return Object.keys(fields).length ? [{ id: tags.id, fields }] : [];
  });
}

/** The songs' values as they will be saved (trimmed): what 按标签重命名 names files from. */
export function savedValues(list: TrackTags[], values: TagValues): TagValues {
  return Object.fromEntries(list.map(tags => [tags.id, Object.fromEntries(TAG_KEYS.map(key => [key, clean(key, values[tags.id][key])])) as unknown as TagFields]));
}

/** The same checks the host makes, shown next to the field before saving. */
export function tagError(key: TagKey, value: string): string | undefined {
  const text = value.trim();
  if (!text) return undefined;
  if ((key === 'trackNumber' || key === 'discNumber') && !/^\d{1,4}(\/\d{1,4})?$/.test(text)) return key === 'trackNumber' ? '如 3 或 3/12' : '如 1 或 1/2';
  if (key === 'year' && (!/^\d{4}/.test(text) || text.length > 32)) return '如 2024';
  return undefined;
}

// File-name patterns use the field names in braces: 「{音轨} - {标题}」; {*} stands for text to skip.
export const NAME_TOKENS: readonly TagKey[] = ['title', 'artist', 'album', 'albumArtist', 'composer', 'genre', 'year', 'trackNumber', 'discNumber'];
const TOKEN = /\{([^{}]+)\}/g;
const keyOf = (label: string) => NAME_TOKENS.find(key => TAG_LABELS[key] === label.trim());
export const fileStem = (path: string) => { const name = path.split(/[\\/]/).pop() || path; const dot = name.lastIndexOf('.'); return dot > 0 ? name.slice(0, dot) : name; };
export const fileExtension = (path: string) => { const name = path.split(/[\\/]/).pop() || path; const dot = name.lastIndexOf('.'); return dot > 0 ? name.slice(dot) : ''; };
/** Field names in the pattern that are not known (shown as a hint). */
export function unknownTokens(pattern: string): string[] {
  return [...pattern.matchAll(TOKEN)].map(match => match[1]).filter(label => label !== '*' && !keyOf(label));
}

/** Pattern text between fields: spaces around other characters are optional (「 - 」 also matches 「-」); a bare space is required. */
const literal = (text: string) => text !== '' && text.trim() === '' ? '\\s+' : text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
/** 从文件名填写: the fields a file name gives under the pattern, or undefined when it does not fit. */
export function parseName(pattern: string, stem: string): Partial<TagFields> | undefined {
  const keys: (TagKey | undefined)[] = [];
  let source = '^', last = 0;
  for (const match of pattern.matchAll(TOKEN)) {
    source += literal(pattern.slice(last, match.index));
    const key = keyOf(match[1]);
    if (match[1] !== '*' && !key) return undefined;
    keys.push(key);
    source += key === 'trackNumber' || key === 'discNumber' || key === 'year' ? '(\\d+)' : '(.+?)';
    last = match.index + match[0].length;
  }
  if (!keys.length) return undefined;
  source += literal(pattern.slice(last)) + '$';
  const found = new RegExp(source).exec(stem.trim());
  if (!found) return undefined;
  const fields: Partial<TagFields> = {};
  keys.forEach((key, index) => { const value = found[index + 1].trim(); if (key && value) fields[key] = key === 'trackNumber' || key === 'discNumber' ? String(Number(value)) : value; });
  return fields;
}

// Characters Windows does not allow in file names become their full-width forms, so 「AC/DC: Live?」 stays readable.
const FULL_WIDTH: Record<string, string> = { ':': '：', '*': '＊', '?': '？', '"': '＂', '<': '＜', '>': '＞', '|': '｜', '/': '／', '\\': '＼' };
/** 按标签重命名: the file name (no extension) for the song's values, or '' when the pattern gives nothing. */
export function renderName(pattern: string, fields: TagFields): string {
  const number = (text: string, width: number) => { const n = text.split('/')[0].trim(); return /^\d+$/.test(n) ? n.padStart(width, '0') : ''; };
  let name = pattern.replace(TOKEN, (_, label: string) => {
    const key = keyOf(label);
    if (!key) return '';
    if (key === 'trackNumber') return number(fields.trackNumber, 2);
    if (key === 'discNumber') return number(fields.discNumber, 1);
    if (key === 'year') return fields.year.slice(0, 4);
    return fields[key].replace(/\s+\/\s+/g, ', ');
  });
  name = name.replace(/[\x00-\x1f]/g, ' ').replace(/[:*?"<>|/\\]/g, c => FULL_WIDTH[c]).replace(/\s+/g, ' ');
  // Separators left over from empty fields: 「 - 标题」 → 「标题」.
  name = name.replace(/^[\s\-_.·,]+|[\s\-_·,.]+$/g, '').replace(/(\s*[-_·]\s*){2,}/g, ' - ');
  return name.slice(0, 200).replace(/[\s.]+$/, '');
}
