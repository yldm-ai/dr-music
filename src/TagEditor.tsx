import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Music2, Trash2, Undo2 } from 'lucide-react';
import type { CoverChange, TagFields, Track } from './types';
import { changedFields, EMPTY_TAGS, mergeTags, tagError, type MergedTags, type TagKey } from './lib/tags';

// 编辑标签: one song, or several at once (fields that differ show 「多个值」 and are written only when typed
// into). The host writes a copy of each file and swaps it in, so a playing song keeps playing.
const LABELS: Record<TagKey, string> = {
  title: '标题', artist: '歌手', album: '专辑', albumArtist: '专辑歌手', composer: '作曲',
  genre: '流派', year: '年份', trackNumber: '音轨', discNumber: '碟号', comment: '备注',
};
const message = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/^Error:\s*/, '');
const fileName = (path: string) => path.split(/[\\/]/).pop() || path;

export function TagEditor({ tracks, coverUrl, onClose, onSaved, notify }: {
  tracks: Track[]; coverUrl?: string;
  onClose: () => void; onSaved: (tracks: Track[]) => void; notify: (message: string) => void;
}) {
  // Read once per selection: the parent passes a fresh array on every render.
  const key = tracks.map(track => track.id).join('\n');
  const ids = useMemo(() => key.split('\n'), [key]);
  const single = tracks.length === 1 ? tracks[0] : undefined;
  const [merged, setMerged] = useState<MergedTags>();
  const [draft, setDraft] = useState<TagFields>(EMPTY_TAGS);
  const [cover, setCover] = useState<{ change: CoverChange; preview?: string }>({ change: 'keep' });
  const [saving, setSaving] = useState(false);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    window.music.readTags(ids).then(list => {
      if (!alive) return;
      const result = mergeTags(list); setMerged(result); setDraft(result.values);
      requestAnimationFrame(() => first.current?.focus());
    }).catch(error => { if (alive) { notify(`无法读取标签：${message(error)}`); onClose(); } });
    return () => { alive = false; };
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps

  const errors = useMemo(() => Object.fromEntries((Object.keys(LABELS) as TagKey[]).map(key => [key, tagError(key, draft[key])]).filter(([, error]) => error)) as Partial<Record<TagKey, string>>, [draft]);
  const changes = merged ? changedFields(merged, draft) : {};
  const dirty = Object.keys(changes).length > 0 || cover.change !== 'keep';
  const hasCover = cover.change === 'remove' ? false : cover.change !== 'keep' || (merged ? merged.cover !== 'none' : !!coverUrl);
  const shownCover = cover.preview ?? (cover.change === 'remove' ? undefined : coverUrl);

  const pick = () => void window.music.pickCover().then(picked => { if (picked) setCover({ change: { token: picked.token }, preview: picked.preview }); }).catch(error => notify(message(error)));
  const save = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!merged || saving || Object.keys(errors).length) return;
    if (!dirty) { onClose(); return; }
    setSaving(true);
    try {
      const result = await window.music.writeTags(ids, changes, cover.change);
      if (result.tracks.length) onSaved(result.tracks);
      if (result.failed.length) {
        const names = new Map(tracks.map(track => [track.id, track.title]));
        notify(`${result.tracks.length ? `已保存 ${result.tracks.length} 首，` : ''}${result.failed.length} 首未能保存：${names.get(result.failed[0].id) || ''} · ${result.failed[0].error}`);
        if (!result.tracks.length) { setSaving(false); return; }
      } else notify(single ? '已保存标签' : `已保存 ${result.tracks.length} 首歌曲的标签`);
      onClose();
    } catch (error) { notify(`保存失败：${message(error)}`); setSaving(false); }
  };

  const field = (key: TagKey, className = '') => {
    const mixed = merged?.mixed.has(key) && draft[key] === '';
    const error = errors[key];
    const props = {
      id: `tag-${key}`, value: draft[key], disabled: !merged || saving, spellCheck: false, 'aria-invalid': error ? true : undefined,
      placeholder: !merged ? '' : mixed ? '多个值' : '',
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(old => ({ ...old, [key]: event.target.value })),
    };
    return <label className={`tag-field ${className}`} htmlFor={props.id}>
      <span>{LABELS[key]}{error && <em>{error}</em>}</span>
      {key === 'comment'
        ? <textarea rows={2} maxLength={8192} {...props} onKeyDown={event => { if (event.key === 'Enter' && event.ctrlKey) void save(); }}/>
        : <input ref={key === 'title' ? first : undefined} maxLength={key === 'year' ? 32 : 1024} inputMode={key === 'trackNumber' || key === 'discNumber' ? 'numeric' : undefined} {...props}/>}
    </label>;
  };

  return <div className="modal-backdrop">
    <form noValidate className="modal small-modal tag-editor" role="dialog" aria-modal="true" aria-label="编辑标签" aria-busy={!merged || saving} onSubmit={save}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
      <div className="modal-header">
        <h2>编辑标签{!single && <small>{tracks.length} 首歌曲</small>}</h2>
        <button type="button" className="caption-close" aria-label="关闭" data-tooltip="关闭" onClick={onClose}>{'\uE8BB'}</button>
      </div>
      <div className="tag-editor-top">
        <div className="tag-cover" data-empty={shownCover ? undefined : 'true'}>
          {shownCover ? <img src={shownCover} alt="封面"/> : <Music2 size={28} aria-hidden="true"/>}
          {!single && merged?.cover === 'some' && cover.change === 'keep' && <span className="tag-cover-note">部分有封面</span>}
          {/* A cover image next to the file, not in it: shown, but not removable here; a new cover is embedded and takes its place. */}
          {single && merged?.cover === 'none' && cover.change === 'keep' && shownCover && <span className="tag-cover-note" data-tooltip="来自歌曲所在文件夹的图片，不在音频文件中">文件夹封面</span>}
          <div className="tag-cover-actions">
            <button type="button" aria-label="更换封面" data-tooltip="更换封面" disabled={!merged || saving} onClick={pick}><ImagePlus size={15}/></button>
            {cover.change !== 'keep'
              ? <button type="button" aria-label="撤销封面修改" data-tooltip="撤销" disabled={saving} onClick={() => setCover({ change: 'keep' })}><Undo2 size={15}/></button>
              : hasCover && <button type="button" aria-label="移除封面" data-tooltip="移除封面" disabled={!merged || saving} onClick={() => setCover({ change: 'remove' })}><Trash2 size={15}/></button>}
          </div>
        </div>
        <div className="tag-editor-main">{field('title')}{field('artist')}{field('album')}</div>
      </div>
      <div className="tag-editor-grid">
        {field('albumArtist', 'half')}{field('composer', 'half')}
        {field('genre', 'wide')}{field('year')}{field('trackNumber')}{field('discNumber')}
        {field('comment', 'full')}
      </div>
      <div className="tag-editor-footer">
        <span className="tag-editor-file" data-tooltip={single?.path}>{single ? `${fileName(single.path)}` : '只写入修改过的项'}</span>
        <button type="button" className="secondary-button" onClick={onClose}>取消</button>
        <button type="submit" className="primary-button" disabled={!merged || saving || !!Object.keys(errors).length}>{saving ? '保存中…' : '保存'}</button>
      </div>
    </form>
  </div>;
}
