import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, FileInput, ImageDown, FilePen, Globe, ImagePlus, Languages, LoaderCircle, Music2, Replace, Search, Trash2, Undo2, Wand2, X } from 'lucide-react';
import type { CoverChange, OnlineTag, Track, TrackTags } from './types';
import { ContextMenu, type MenuItem } from './ContextMenu';
import {
  fieldState, fileExtension, fileStem, initialValues, mapValues, NAME_TOKENS, parseName, renderName, savedValues, setField,
  TAG_KEYS, TAG_LABELS, tagError, tagWrites, TEXT_KEYS, unknownTokens, type TagKey, type TagValues,
} from './lib/tags';

// 编辑标签: one song, or several at once. Fields that differ show 「多个值」 and are written only when typed into;
// the 工具 menu changes every song on its own (从文件名填写, 简繁转换, 查找替换) or renames the files from the
// tags on save. Nothing touches the disk before 保存. The host writes a copy of each file and swaps it in, so a
// playing song keeps playing.
const message = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/^Error:\s*/, '');
type Online = { kind: 'online'; loading: boolean; results?: OnlineTag[]; failed: string[]; error?: string; applied?: string; withCover: boolean };
type Tool = { kind: 'parse'; pattern: string } | { kind: 'rename'; pattern: string } | { kind: 'replace'; find: string; replace: string } | Online;
const TOOL_NAMES = { parse: '从文件名填写', rename: '按标签重命名文件', replace: '查找替换', online: '在线查找' } as const;
const PROVIDER_NAMES: Record<OnlineTag['provider'], string> = { netease: '网易云', qq: 'QQ 音乐', kugou: '酷狗' };
const ONLINE_FIELDS = ['title', 'artist', 'album', 'year', 'trackNumber', 'discNumber'] as const;
const TRADITIONAL = [['t', '繁体（OpenCC 标准）'], ['tw', '台湾正体'], ['hk', '香港繁体']] as const;

export function TagEditor({ tracks, coverUrl, online, onClose, onSaved, notify }: {
  tracks: Track[]; coverUrl?: string; /** 在线查找 allowed (设置 → 音乐库). */ online: boolean;
  onClose: () => void; onSaved: (tracks: Track[]) => void; notify: (message: string) => void;
}) {
  // Read once per selection: the parent passes a fresh array on every render.
  const key = tracks.map(track => track.id).join('\n');
  const ids = useMemo(() => key.split('\n'), [key]);
  const single = tracks.length === 1 ? tracks[0] : undefined;
  const paths = useMemo(() => new Map(tracks.map(track => [track.id, track.path])), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [list, setList] = useState<TrackTags[]>();
  const [values, setValues] = useState<TagValues>({});
  const [cover, setCover] = useState<{ change: CoverChange; preview?: string }>({ change: 'keep' });
  const [tool, setTool] = useState<Tool>();
  const [toolMenu, setToolMenu] = useState<{ x: number; y: number }>();
  const [chinese, setChinese] = useState(false);
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({});
  const lookup = useRef(0);
  const [saving, setSaving] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const toolInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    window.music.readTags(ids).then(read => {
      if (!alive) return;
      setList(read); setValues(initialValues(read));
      requestAnimationFrame(() => first.current?.focus());
    }).catch(error => { if (alive) { notify(`无法读取标签：${message(error)}`); onClose(); } });
    window.music.chineseStatus().then(status => { if (alive) setChinese(status.available); }).catch(() => {});
    return () => { alive = false; };
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tool) requestAnimationFrame(() => toolInput.current?.focus()); }, [tool?.kind]);

  const ready = !!list && !saving;
  const errors = useMemo(() => {
    const found: Partial<Record<TagKey, string>> = {};
    if (list) for (const key of TAG_KEYS) for (const tags of list) { const error = tagError(key, values[tags.id]?.[key] ?? ''); if (error) { found[key] = error; break; } }
    return found;
  }, [list, values]);
  const writes = list ? tagWrites(list, values) : [];
  const renames = useMemo(() => {
    if (!list || tool?.kind !== 'rename' || !tool.pattern.trim()) return [];
    const saved = savedValues(list, values);
    return list.flatMap(tags => { const name = renderName(tool.pattern, saved[tags.id]), path = paths.get(tags.id) || ''; return name && name !== fileStem(path) ? [{ id: tags.id, name, from: path }] : []; });
  }, [list, values, tool, paths]);
  const dirty = writes.length > 0 || cover.change !== 'keep' || renames.length > 0;
  const covered = list ? list.filter(tags => tags.cover).length : 0;
  const hasCover = cover.change === 'remove' ? false : cover.change !== 'keep' || covered > 0;
  const shownCover = cover.preview ?? (cover.change === 'remove' ? undefined : coverUrl);

  const pick = () => void window.music.pickCover().then(picked => { if (picked) setCover({ change: { token: picked.token }, preview: picked.preview }); }).catch(error => notify(message(error)));

  // Tools: each changes the form only; the songs' own values are kept per song.
  const fillFromNames = (pattern: string) => {
    if (!list) return;
    let matched = 0;
    const next = mapValues(list, values, (_, tags) => { const fields = parseName(pattern, fileStem(paths.get(tags.id) || '')); if (fields) matched++; return fields; });
    if (matched) setValues(next);
    if (!matched) { notify('文件名与规则不符，没有填入内容'); return; }
    if (matched < list.length) notify(`${matched} 首已填入，${list.length - matched} 首的文件名与规则不符`);
    setTool(undefined);
  };
  const replaceText = (find: string, replace: string) => {
    if (!list || !find) return;
    let count = 0;
    const next = mapValues(list, values, fields => Object.fromEntries(TEXT_KEYS.flatMap(key => { const parts = fields[key].split(find); count += parts.length - 1; return parts.length > 1 ? [[key, parts.join(replace)]] : []; })));
    if (count) setValues(next);
    if (!count) { notify(`没有找到「${find}」`); return; }
    setTool(undefined);
  };
  const convert = async (script: 's' | 't', variant = 't') => {
    if (!list) return;
    const texts = [...new Set(list.flatMap(tags => TEXT_KEYS.map(key => values[tags.id][key])).filter(Boolean))];
    try {
      const converted = await window.music.chineseConvertTexts(texts, script, variant);
      const map = new Map(texts.map((text, index) => [text, converted[index]]));
      const change = (fields: TagValues[string]) => Object.fromEntries(TEXT_KEYS.flatMap(key => { const next = map.get(fields[key]); return next === undefined || next === fields[key] ? [] : [[key, next]]; }));
      // Applied to the values as they are now (typing may have continued while the host converted).
      setValues(old => mapValues(list, old, change));
      if (!texts.some((text, index) => converted[index] !== text)) notify(script === 's' ? '已经是简体，没有需要转换的文字' : '没有需要转换的文字');
    } catch (error) { notify(`简繁转换失败：${message(error)}`); }
  };
  // 在线查找 (one song): searched with what the form says now; a click fills the form, optionally with the cover.
  const searchOnline = async (withCover = true) => {
    if (!list || !single) return;
    const shown = (key: 'title' | 'artist' | 'album') => fieldState(list, values, key).text.trim();
    const query = { title: shown('title') || fileStem(single.path), artist: shown('artist'), album: shown('album') };
    const serial = ++lookup.current;
    setTool({ kind: 'online', loading: true, failed: [], withCover }); setThumbs({});
    try {
      const { results, failed } = await window.music.onlineTags(single.id, query);
      if (serial !== lookup.current) return;
      setTool(old => old?.kind === 'online' ? { ...old, loading: false, results, failed } : old);
      // Thumbnails one after another (the host fetches them on its network thread anyway).
      for (const result of results) {
        if (!result.cover) continue;
        const preview = await window.music.onlineCover(result.key, 'thumb').then(r => r.preview, () => null);
        if (serial !== lookup.current) return;
        setThumbs(old => ({ ...old, [result.key]: preview }));
      }
    } catch (error) {
      if (serial === lookup.current) setTool(old => old?.kind === 'online' ? { ...old, loading: false, error: message(error) } : old);
    }
  };
  const applyOnline = async (result: OnlineTag, withCover: boolean) => {
    if (!list) return;
    let next = values;
    for (const key of ONLINE_FIELDS) if (result[key]) next = setField(list, next, key, result[key]);
    setValues(next);
    setTool(old => old?.kind === 'online' ? { ...old, applied: result.key } : old);
    if (withCover && result.cover) await applyCover(result);
  };
  /** The found song's cover becomes the cover to save (the tags are left alone). */
  const applyCover = async (result: OnlineTag) => {
    try { const picked = await window.music.onlineCover(result.key, 'full'); if (picked.token) setCover({ change: { token: picked.token }, preview: picked.preview }); }
    catch (error) { notify(`封面下载失败：${message(error)}`); }
  };
  const toolItems: MenuItem[] = [
    { label: '从文件名填写…', icon: FileInput, onSelect: () => setTool({ kind: 'parse', pattern: '{歌手} - {标题}' }) },
    { label: '按标签重命名文件…', icon: FilePen, onSelect: () => setTool({ kind: 'rename', pattern: '{歌手} - {标题}' }) },
    { kind: 'separator' },
    { label: '转为简体', icon: Languages, disabled: !chinese, onSelect: () => void convert('s') },
    { label: '转为繁体', disabled: !chinese, submenu: TRADITIONAL.map(([variant, label]): MenuItem => ({ label, onSelect: () => void convert('t', variant) })) },
    { kind: 'separator' },
    { label: '查找替换…', icon: Replace, onSelect: () => setTool({ kind: 'replace', find: '', replace: '' }) },
  ];

  const save = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!list || saving || Object.keys(errors).length) return;
    if (!dirty) { onClose(); return; }
    setSaving(true);
    const names = new Map(tracks.map(track => [track.id, track.title]));
    const problems: string[] = [];
    let saved = 0, renamed = 0;
    try {
      // A new or removed cover goes to every song, also those without field changes.
      const items = cover.change === 'keep' ? writes : list.map(tags => writes.find(w => w.id === tags.id) ?? { id: tags.id, fields: {} });
      const failedWrite = new Set<string>();
      if (items.length) {
        const result = await window.music.writeTags(items, cover.change);
        if (result.tracks.length) onSaved(result.tracks);
        saved = result.tracks.length;
        for (const failure of result.failed) { failedWrite.add(failure.id); problems.push(`${names.get(failure.id) || ''} · ${failure.error}`); }
      }
      // Files are renamed after their tags are saved (and not when saving them failed).
      const pending = renames.filter(item => !failedWrite.has(item.id));
      if (pending.length) {
        const result = await window.music.renameTracks(pending.map(({ id, name }) => ({ id, name })));
        if (result.tracks.length) onSaved(result.tracks);
        renamed = result.tracks.length;
        for (const failure of result.failed) problems.push(`${names.get(failure.id) || ''} · ${failure.error}`);
      }
      const done = [saved && (single ? '已保存标签' : `已保存 ${saved} 首歌曲的标签`), renamed && (single ? '已重命名文件' : `已重命名 ${renamed} 个文件`)].filter(Boolean).join('，');
      if (problems.length) {
        notify(`${done ? `${done}；` : ''}${problems.length} 项未完成：${problems[0]}`);
        if (!saved && !renamed) { setSaving(false); return; }
      } else notify(done);
      onClose();
    } catch (error) { notify(`保存失败：${message(error)}`); setSaving(false); }
  };

  const field = (key: TagKey, className = '') => {
    const state = list ? fieldState(list, values, key) : { text: '', mixed: false, changed: false };
    const error = errors[key];
    const props = {
      id: `tag-${key}`, value: state.text, disabled: !ready, spellCheck: false, 'aria-invalid': error ? true : undefined,
      placeholder: list && state.mixed ? (state.changed ? '各首不同（已修改）' : '多个值') : '',
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { const text = event.target.value; if (list) setValues(old => setField(list, old, key, text)); },
    };
    return <label className={`tag-field ${className}`} htmlFor={props.id} data-changed={state.changed ? 'true' : undefined}>
      <span>{TAG_LABELS[key]}{error && <em>{error}</em>}</span>
      {key === 'comment'
        ? <textarea rows={2} maxLength={8192} {...props} onKeyDown={event => { if (event.key === 'Enter' && event.ctrlKey) void save(); }}/>
        : <input ref={key === 'title' ? first : undefined} maxLength={key === 'year' ? 32 : 1024} inputMode={key === 'trackNumber' || key === 'discNumber' ? 'numeric' : undefined} {...props}/>}
    </label>;
  };

  const toolPanel = () => {
    if (!tool || !list) return null;
    if (tool.kind === 'online') {
      const results = tool.results ?? [];
      return <div className="tag-tool tag-online" role="group" aria-label="在线查找">
        <div className="tag-tool-row">
          <span className="tag-tool-name">在线查找</span>
          <span className="tag-online-status">
            {tool.loading ? <><LoaderCircle size={13} className="tag-spin"/>正在查找…</>
              : tool.error ? <span className="tag-tool-error">{tool.error}</span>
              : `${results.length ? `找到 ${results.length} 首` : '没有找到'}${tool.failed.length ? `（${tool.failed.map(p => PROVIDER_NAMES[p as OnlineTag['provider']] ?? p).join('、')}没有响应）` : ''}`}
          </span>
          <label className="tag-online-cover"><input type="checkbox" checked={tool.withCover} onChange={e => setTool({ ...tool, withCover: e.target.checked })}/>同时使用封面</label>
          <button type="button" className="tag-tool-close" aria-label="重新查找" data-tooltip="用表单中的标题、歌手、专辑重新查找" disabled={tool.loading} onClick={() => void searchOnline(tool.withCover)}><Search size={14}/></button>
          <button type="button" className="tag-tool-close" aria-label="关闭在线查找" data-tooltip="关闭" onClick={() => { lookup.current++; setTool(undefined); }}><X size={14}/></button>
        </div>
        {results.length > 0 && <div className="tag-online-list" role="listbox" aria-label="查找结果">
          {results.map(result => <div key={result.key} role="option" tabIndex={0} aria-selected={tool.applied === result.key} className="tag-online-row"
            onClick={() => void applyOnline(result, tool.withCover)} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); void applyOnline(result, tool.withCover); } }}>
            <span className="tag-online-thumb">{thumbs[result.key] ? <img src={thumbs[result.key]!} alt=""/> : <Music2 size={14}/>}</span>
            <span className="tag-online-text">
              <b>{result.title}</b><span>{[result.artist, result.album].filter(Boolean).join(' · ')}</span>
            </span>
            <span className="tag-online-meta">
              <span>{[result.year, result.trackNumber && `#${result.trackNumber}`].filter(Boolean).join(' · ')}</span>
              <small>{PROVIDER_NAMES[result.provider]}{result.score > 0 ? ` · ${result.score}%` : ''}</small>
            </span>
            {/* Only the cover, the tags stay as they are. */}
            {result.cover && <button type="button" className="tag-online-cover-only" aria-label={`仅用 ${result.title} 的封面`} data-tooltip="仅用封面" onClick={event => { event.stopPropagation(); void applyCover(result); }}><ImageDown size={14}/></button>}
            {tool.applied === result.key && <Check size={14} className="tag-online-check"/>}
          </div>)}
        </div>}
      </div>;
    }
    const pattern = tool.kind === 'replace' ? '' : tool.pattern;
    const unknown = tool.kind === 'replace' ? [] : unknownTokens(pattern);
    const sample = list[0], samplePath = paths.get(sample.id) || '';
    let hint: React.ReactNode = null;
    if (unknown.length) hint = <span className="tag-tool-error">不认识的字段：{unknown.map(t => `{${t}}`).join(' ')}</span>;
    else if (tool.kind === 'parse') {
      const fields = parseName(pattern, fileStem(samplePath));
      hint = fields ? <>{fileStem(samplePath)} → {Object.entries(fields).map(([k, v]) => `${TAG_LABELS[k as TagKey]}「${v}」`).join(' ')}</> : <span className="tag-tool-error">「{fileStem(samplePath)}」与规则不符</span>;
    } else if (tool.kind === 'rename') {
      const example = renames[0];
      hint = example ? <>保存时改名{renames.length > 1 ? `（${renames.length} 个文件）` : ''}：{fileStem(example.from)} → <b>{example.name}</b>{fileExtension(example.from)}</> : '文件名不会改变';
    }
    const chips = tool.kind !== 'replace' && <span className="tag-tool-tokens">{[...NAME_TOKENS.map(k => TAG_LABELS[k]), ...(tool.kind === 'parse' ? ['*'] : [])].map(label =>
      <button key={label} type="button" data-tooltip={label === '*' ? '跳过这段文字' : undefined} onClick={() => { setTool({ ...tool, pattern: `${tool.pattern}{${label}}` }); toolInput.current?.focus(); }}>{`{${label}}`}</button>)}</span>;
    return <div className="tag-tool" role="group" aria-label={TOOL_NAMES[tool.kind]}>
      <div className="tag-tool-row">
        <span className="tag-tool-name">{TOOL_NAMES[tool.kind]}</span>
        {tool.kind === 'replace' ? <>
          <input ref={toolInput} aria-label="查找" placeholder="查找" value={tool.find} spellCheck={false} onChange={e => setTool({ ...tool, find: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); replaceText(tool.find, tool.replace); } }}/>
          <input aria-label="替换为" placeholder="替换为" value={tool.replace} spellCheck={false} onChange={e => setTool({ ...tool, replace: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); replaceText(tool.find, tool.replace); } }}/>
          <button type="button" className="secondary-button" disabled={!tool.find} onClick={() => replaceText(tool.find, tool.replace)}>替换</button>
        </> : <>
          <input ref={toolInput} aria-label={tool.kind === 'parse' ? '文件名规则' : '新文件名规则'} value={tool.pattern} spellCheck={false} onChange={e => setTool({ ...tool, pattern: e.target.value })}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (tool.kind === 'parse') fillFromNames(tool.pattern); else void save(); } }}/>
          {tool.kind === 'parse' && <button type="button" className="secondary-button" disabled={!!unknown.length} onClick={() => fillFromNames(tool.pattern)}>填入</button>}
        </>}
        <button type="button" className="tag-tool-close" aria-label={`关闭${TOOL_NAMES[tool.kind]}`} data-tooltip={tool.kind === 'rename' ? '不重命名' : '关闭'} onClick={() => setTool(undefined)}><X size={14}/></button>
      </div>
      {(hint || chips) && <div className="tag-tool-hint">{chips}{hint && <span className="tag-tool-preview">{hint}</span>}</div>}
      {tool.kind === 'replace' && <div className="tag-tool-hint"><span className="tag-tool-preview">在标题、歌手、专辑、专辑歌手、作曲、流派和备注中替换，区分大小写</span></div>}
    </div>;
  };

  return <div className="modal-backdrop">
    <form noValidate className="modal small-modal tag-editor" role="dialog" aria-modal="true" aria-label="编辑标签" aria-busy={!list || saving} onSubmit={save}
      onKeyDown={event => { if (event.key === 'Escape' && !toolMenu) { event.stopPropagation(); if (tool) setTool(undefined); else onClose(); } }}>
      <div className="modal-header">
        <h2>编辑标签{!single && <small>{tracks.length} 首歌曲</small>}</h2>
        {single && online && <button type="button" className="text-button tag-online-button" disabled={!ready} aria-pressed={tool?.kind === 'online'}
          data-tooltip="用标题、歌手、专辑在网易云、QQ 音乐、酷狗查找" onClick={() => void searchOnline()}><Globe size={14}/>在线查找</button>}
        <button type="button" className="caption-close" aria-label="关闭" data-tooltip="关闭" onClick={onClose}>{'\uE8BB'}</button>
      </div>
      <div className="tag-editor-body">
      <div className="tag-editor-top">
        <div className="tag-cover" data-empty={shownCover ? undefined : 'true'}>
          {shownCover ? <img src={shownCover} alt="封面"/> : <Music2 size={28} aria-hidden="true"/>}
          {!single && list && covered > 0 && covered < list.length && cover.change === 'keep' && <span className="tag-cover-note">部分有封面</span>}
          {/* A cover image next to the file, not in it: shown, but not removable here; a new cover is embedded and takes its place. */}
          {single && list && !covered && cover.change === 'keep' && shownCover && <span className="tag-cover-note" data-tooltip="来自歌曲所在文件夹的图片，不在音频文件中">文件夹封面</span>}
          <div className="tag-cover-actions">
            <button type="button" aria-label="更换封面" data-tooltip="更换封面" disabled={!ready} onClick={pick}><ImagePlus size={15}/></button>
            {cover.change !== 'keep'
              ? <button type="button" aria-label="撤销封面修改" data-tooltip="撤销" disabled={saving} onClick={() => setCover({ change: 'keep' })}><Undo2 size={15}/></button>
              : hasCover && <button type="button" aria-label="移除封面" data-tooltip="移除封面" disabled={!ready} onClick={() => setCover({ change: 'remove' })}><Trash2 size={15}/></button>}
          </div>
        </div>
        <div className="tag-editor-main">{field('title')}{field('artist')}{field('album')}</div>
      </div>
      <div className="tag-editor-grid">
        {field('albumArtist', 'half')}{field('composer', 'half')}
        {field('genre', 'wide')}{field('year')}{field('trackNumber')}{field('discNumber')}
        {field('comment', 'full')}
      </div>
      {toolPanel()}
      </div>
      <div className="tag-editor-footer">
        <button type="button" className="text-button tag-tools-button" aria-haspopup="menu" aria-expanded={!!toolMenu} disabled={!ready}
          onClick={event => { const box = event.currentTarget.getBoundingClientRect(); setToolMenu({ x: box.left, y: box.bottom + 4 }); }}><Wand2 size={14}/>工具</button>
        <span className="tag-editor-file" data-tooltip={single?.path}>{single ? (single.path.split(/[\\/]/).pop() || single.path) : '只写入修改过的项'}</span>
        <button type="button" className="secondary-button" onClick={onClose}>取消</button>
        <button type="submit" className="primary-button" disabled={!list || saving || !!Object.keys(errors).length}>{saving ? '保存中…' : '保存'}</button>
      </div>
    </form>
    {toolMenu && <ContextMenu label="标签工具" point={toolMenu} items={toolItems} onClose={() => setToolMenu(undefined)}/>}
  </div>;
}
