import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { once } from 'node:events';
import path from 'node:path';
import assert from 'node:assert/strict';
const executable = path.resolve(process.env.DR_MUSIC_SMOKE_EXE || 'build/bin/Release/dr-music.exe');
const root = path.resolve('.test-data/native-smoke');
await rm(root, { recursive: true, force: true });
await mkdir(path.join(root, 'songs', 'nested'), { recursive: true });
// The flows below start from these settings (a new user's defaults differ: see Library::defaults and its native test).
await mkdir(path.join(root, 'data'), { recursive: true });
await writeFile(path.join(root, 'data', 'library.json'), JSON.stringify({ version: 1, tracks: [], folders: [], favorites: [], playlists: [], settings: {
  volume: 0.7, repeat: 'off', titleBar: 'direct2d', lyricFont: '', lyricWeight: 0, chineseSearch: false, lyricScript: 'o', lyricSource: 'local', startupTrack: 'first',
} }));
const rate = 22050, bytes = rate * 16 * 2;
const wav = Buffer.alloc(44 + bytes);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + bytes, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(bytes, 40);
for (let i = 0; i < bytes / 2; i++) wav.writeInt16LE(Math.round(Math.sin(i * 2 * Math.PI * 220 / rate) * 100), 44 + i * 2);
for (const name of ['午后散步', '夜色温柔', '写给明天']) await writeFile(path.join(root, 'songs', `${name}.wav`), wav);
function coverBitmap(rgb) {
  const image = Buffer.alloc(70);
  image.write('BM'); image.writeUInt32LE(image.length, 2); image.writeUInt32LE(54, 10);
  image.writeUInt32LE(40, 14); image.writeInt32LE(2, 18); image.writeInt32LE(2, 22);
  image.writeUInt16LE(1, 26); image.writeUInt16LE(24, 28); image.writeUInt32LE(16, 34);
  for (const offset of [54, 57, 62, 65]) image.writeUIntLE(rgb, offset, 3);
  return image;
}
// Deliberately mismatched extension: native decoding must inspect the content.
await writeFile(path.join(root, 'songs', 'folder.jpg'), coverBitmap(0x123456));
// Online lyric providers served from local files through --online-lyrics-root (<host>/<path>):
// the app never goes online in tests. Providers without a fixture answer 404 ("not found").
const lyricsRoot = path.join(root, 'lyrics-fixture');
const amll = path.join(lyricsRoot, 'raw.githubusercontent.com', 'amll-dev', 'amll-ttml-db', 'main');
await mkdir(path.join(amll, 'metadata'), { recursive: true }); await mkdir(path.join(amll, 'raw-lyrics'), { recursive: true });
const amllEntry = (title, file) => JSON.stringify({ metadata: [['album', ['在线专辑']], ['artists', ['在线歌手']], ['musicName', [title]], ['ncmMusicId', ['1']]], rawLyricFile: file });
await writeFile(path.join(amll, 'metadata', 'raw-lyrics-index.jsonl'), [amllEntry('写给明天', '1700000000000-1-aaaa.ttml'), amllEntry('午后散步', '1700000000000-1-bbbb.ttml')].join('\n') + '\n');
const ttml = text => `<tt xmlns="http://www.w3.org/ns/ttml"><body><div><p begin="00:00.500" end="00:06.000"><span begin="00:00.500" end="00:06.000">${text}</span></p><p begin="00:06.000" end="00:12.000"><span begin="00:06.000" end="00:12.000">${text}第二句</span></p></div></body></tt>`;
await writeFile(path.join(amll, 'raw-lyrics', '1700000000000-1-aaaa.ttml'), ttml('在线歌词第一句'));
const cantoneseTtml = ttml('午后在线歌词')
  .replace('<body>', '<head><metadata><sourceMetadata xmlns="http://lrc.red/lyric-ttml-internal"><transliterations><transliteration xml:lang="zh-Latn"><text for="L1"><span xmlns="http://www.w3.org/ns/ttml" begin="0.5" end="6">ngo5 heoi3 zoi6 mun4 hau6</span></text></transliteration></transliterations></sourceMetadata></metadata></head><body>')
  .replace('<p begin=', '<p xmlns:itunes="http://music.apple.com/lyric-ttml-internal" itunes:key="L1" begin=');
await writeFile(path.join(amll, 'raw-lyrics', '1700000000000-1-bbbb.ttml'), cantoneseTtml);
await mkdir(path.join(lyricsRoot, 'lrclib.net', 'api'), { recursive: true });
await writeFile(path.join(lyricsRoot, 'lrclib.net', 'api', 'search'), JSON.stringify([{ id: 9, trackName: '午后散步', artistName: '在线歌手', albumName: '', duration: 16, instrumental: false, syncedLyrics: '[00:00.50]LRCLIB 午后\n[00:06.00]LRCLIB 第二句', plainLyrics: '' }]));
// lrc.red answers in its own TTML dialect: lrc: attributes and transliterations inside <head>.
await mkdir(path.join(lyricsRoot, 'lrc.red', 's'), { recursive: true });
await writeFile(path.join(lyricsRoot, 'lrc.red', 'search.json'), JSON.stringify({ hits: [{ isrc: 'CNA000000001', title: '午后散步', artist: '在线歌手', album: '', duration: 16 }], next: null }));
await writeFile(path.join(lyricsRoot, 'lrc.red', 's', 'CNA000000001.ttml'), '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:lrc="http://lrc.red/lyric-ttml-internal" xmlns:ttm="http://www.w3.org/ns/ttml#metadata" lrc:timing="Word" xml:lang="zh-Hans"><head><metadata><ttm:agent type="person" xml:id="v1"/><sourceMetadata xmlns="http://lrc.red/lyric-ttml-internal"><translations><translation xml:lang="zh-Hans"><text for="L3">呼唤你的名字</text></translation></translations><transliterations><transliteration xml:lang="ja-Latn"><text for="L1"><span xmlns="http://www.w3.org/ns/ttml" begin="0.5" end="6">wu hou</span></text></transliteration></transliterations></sourceMetadata></metadata></head><body dur="0:16.000"><div begin="0.5" end="12" lrc:songPart="Verse"><p begin="0.5" end="6" lrc:key="L1" ttm:agent="v1"><span begin="0.5" end="3">lrc.red </span><span begin="3" end="6">午后</span></p><p begin="6" end="12" lrc:key="L2" ttm:agent="v1"><span begin="6" end="12">lrc.red 第二句</span></p><p begin="12" end="16" lrc:key="L3" ttm:agent="v1"><span begin="12" end="16">君の名前を呼ぶ</span></p></div></body></tt>');
// 编辑标签 → 在线查找: a NetEase search answer and its cover, a real PNG (the host checks the image).
const { deflateSync, crc32 } = await import('node:zlib');
function png(rgb) {
  const chunk = (type, data) => { const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length, 0); out.write(type, 4); data.copy(out, 8); out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type), data])), 8 + data.length); return out; };
  const header = Buffer.alloc(13); header.writeUInt32BE(4, 0); header.writeUInt32BE(4, 4); header[8] = 8; header[9] = 2;
  const rows = Buffer.alloc(4 * 13); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) rows.writeUIntBE(rgb, y * 13 + 1 + x * 3, 3);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
await mkdir(path.join(lyricsRoot, 'interface.music.163.com', 'eapi', 'cloudsearch'), { recursive: true });
await writeFile(path.join(lyricsRoot, 'interface.music.163.com', 'eapi', 'cloudsearch', 'pc'), JSON.stringify({ result: { songs: [
  { id: 77, name: '夜色温柔', ar: [{ name: '测试歌手' }, { name: '伴唱' }], al: { name: '在线专辑', picUrl: 'http://p1.music.126.net/cover/online.jpg' }, dt: 16000, no: 5, cd: '1', publishTime: 1577836800000 },
] } }));
await mkdir(path.join(lyricsRoot, 'p1.music.126.net', 'cover'), { recursive: true });
await writeFile(path.join(lyricsRoot, 'p1.music.126.net', 'cover', 'online.jpg'), png(0x3366cc));
await writeFile(path.join(root, 'songs', '午后散步.lrc'), '[00:00.00]测试歌词第一句\n[00:04.00]测试歌词第二句\n[00:08.00]测试歌词第三句\n[00:12.00]最后一句');
await writeFile(path.join(root, 'songs', '夜色温柔.ttml'), '<tt xmlns="http://www.w3.org/ns/ttml"><body><div><p begin="00:01.000" end="00:03.000"><span begin="00:01.000" end="00:02.000">你好</span><span begin="00:02.000" end="00:03.000">世界</span></p></div></body></tt>');
const server = createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening'); const port = server.address().port; await new Promise(resolve => server.close(resolve));
// Stand-in 哔哩哔哩 Index-Translate (OpenAI-style chat/completions) on loopback, passed with --translate-api.
const indexApi = { port: 0, requests: [] };
const indexServer = createHttpServer((request, response) => {
  let body = ''; request.on('data', chunk => body += chunk);
  request.on('end', () => {
    if (request.method !== 'POST' || request.url !== '/v1/chat/completions') { response.statusCode = 404; return response.end('{}'); }
    const json = JSON.parse(body); indexApi.requests.push(json);
    const prompt = json.messages[0].content, text = prompt.slice(prompt.indexOf('\n\n') + 2);
    response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: text.split('\n').map(line => `EN ${line}`).join('\n') } }] }));
  });
});
indexServer.listen(0, '127.0.0.1'); await once(indexServer, 'listening'); indexApi.port = indexServer.address().port;
let child, browser, page;
const errors = [];
try {
  child = spawn(executable, ['--data-dir', path.join(root, 'data'), '--import', path.join(root, 'songs'), '--import', path.join(root, 'songs', 'nested'), '--online-lyrics-root', lyricsRoot, '--translate-api', `http://127.0.0.1:${indexApi.port}/v1`, '--debug-port', String(port)], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: false });
  child.on('error', error => errors.push(error.message));
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    try { if ((await fetch(`http://127.0.0.1:${port}/json/version`)).ok) break; } catch { /* host initializing */ }
    if (child.exitCode !== null) throw new Error(`Native host exited with code ${child.exitCode}`);
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = browser.contexts()[0]; page = context.pages()[0] || await context.waitForEvent('page');
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(error.message));
  await page.waitForURL('https://app.dr-music.local/index.html');
  await page.getByRole('button', { name: '播放 午后散步', exact: true }).waitFor();
  await page.waitForFunction(async () => (await window.music.getLibrary()).tracks.every(track => !track.metadataPending));
  const initialArtwork = (await page.evaluate(() => window.music.getLibrary())).tracks;
  assert.equal(initialArtwork.every(track => track.cover === 'image/png' && track.coverSource === 'folder.jpg'), true);
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.track-row img')).filter(img => img.complete && img.naturalWidth === 2).length >= 3);
  assert.equal(await page.title(), 'DR Music');
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()), '#ec4141');
  assert.equal((await page.evaluate(() => window.music.getLibrary())).tracks.length, 3);
  // The page is as wide with a scrollbar as without (a long list switching to a short one must not widen it).
  assert.equal(await page.evaluate(() => { const scroll = document.querySelector('.page-scroll'), width = scroll.clientWidth, spacer = document.createElement('div'); spacer.style.height = '5000px'; scroll.append(spacer); const scrolled = scroll.clientWidth; spacer.remove(); return scrolled - width; }), 0);
  // At startup the bar has the library's first song (as listed, 最近添加 first) ready, without playing it.
  const firstListed = (await page.evaluate(() => window.music.getLibrary())).tracks.sort((a, b) => b.addedAt - a.addedAt)[0].title;
  await page.locator('.player-title strong', { hasText: firstListed }).waitFor();
  assert.equal(await page.locator('.player-bar .play-button').getAttribute('aria-label'), '播放', 'startup song started playing');
  // The play button grows under the pointer and comes back to exactly where it was (no pixel jump after the spring).
  const playClip = await page.locator('.player-bar .play-button').boundingBox();
  const clip = { x: Math.floor(playClip.x) - 4, y: Math.floor(playClip.y) - 4, width: Math.ceil(playClip.width) + 8, height: Math.ceil(playClip.height) + 8 };
  const playBefore = await page.screenshot({ clip });
  await page.locator('.player-bar .play-button').hover(); await page.waitForTimeout(500);
  await page.mouse.move(5, 300);
  const settlesAt = async (clip, before, name) => { let shot; for (const end = Date.now() + 2000; Date.now() < end; await page.waitForTimeout(100)) { shot = await page.screenshot({ clip }); if (before.equals(shot)) return true; } await writeFile(path.join(root, `-before.png`), before); await writeFile(path.join(root, `-after.png`), shot); return false; };
  assert.ok(await settlesAt(clip, playBefore, 'play-button'), 'play button moved after the hover');
  // A narrow window squeezes the transport row, never the play button: it stays round.
  const squeezed = await page.evaluate(() => { const center = document.querySelector('.player-bar .player-center'); center.style.width = '200px'; const box = document.querySelector('.player-bar .play-button').getBoundingClientRect(); center.style.width = ''; return [box.width, box.height]; });
  assert.equal(squeezed[0], squeezed[1], `play button squeezed to ${squeezed[0]}×${squeezed[1]}`);
  const searchField = page.locator('.search');
  const searchBefore = await searchField.evaluate(element => ({ border: getComputedStyle(element).borderColor, height: element.getBoundingClientRect().height }));
  await page.getByRole('textbox', { name: '搜索音乐' }).focus();
  await page.waitForTimeout(420);
  const searchFocused = await searchField.evaluate(element => ({ border: getComputedStyle(element).borderColor, shadow: getComputedStyle(element).boxShadow, height: element.getBoundingClientRect().height }));
  assert.notEqual(searchFocused.border, searchBefore.border);
  assert.notEqual(searchFocused.shadow, 'none');
  assert.equal(searchFocused.height, searchBefore.height);
  await page.getByRole('textbox', { name: '搜索音乐' }).blur();
  await page.screenshot({ path: path.join(root, 'library.png') });
  // The hero's cover stack fans and its record slides out under the pointer.
  const recordX = () => page.locator('.feature-record-slot').evaluate(element => element.getBoundingClientRect().x);
  const restingRecord = await recordX();
  await page.locator('.feature-hero').hover();
  await page.waitForFunction(resting => document.querySelector('.feature-record-slot').getBoundingClientRect().x > resting + 20, restingRecord); // the record slid out
  await page.waitForTimeout(400);
  // The sheen across the card is off unless switched on in 设置 → 外观.
  assert.equal(await page.locator('.feature-sheen').evaluate(element => getComputedStyle(element).animationName), 'none');
  await page.screenshot({ path: path.join(root, 'hero-hover.png') });
  await page.mouse.move(700, 700);
  // 简繁通搜: traditional input finds simplified titles only while the OpenCC-backed setting is on.
  assert.equal((await page.evaluate(() => window.music.chineseStatus())).available, true);
  assert.deepEqual(await page.evaluate(() => window.music.simplify(['寫給明天', 'Hello'])), ['写给明天', 'Hello']);
  assert.ok((await page.evaluate(() => window.music.chineseQuery('後來'))).includes('后来'));
  const search = page.getByRole('textbox', { name: '搜索音乐' });
  const visibleRows = () => page.locator('.track-table .track-row:not(.table-head)').count();
  await search.fill('寫給');
  await page.getByRole('heading', { name: '还没有找到这首音乐' }).waitFor();
  await search.fill('');
  await page.getByRole('button', { name: /设置与关于/ }).click();
  await page.getByRole('tab', { name: '音乐库', exact: true }).click();
  const chineseSwitch = page.getByRole('switch', { name: '简繁通搜', exact: true });
  assert.equal(await chineseSwitch.getAttribute('aria-checked'), 'false');
  await chineseSwitch.click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.chineseSearch === true);
  assert.equal(await chineseSwitch.getAttribute('aria-checked'), 'true');
  // The selected tab opens into the panel: nothing of the panel's top border shows beneath it.
  const tabSeam = await page.evaluate(() => {
    const tab = document.querySelector('.settings-tabs [aria-selected=true]').getBoundingClientRect();
    const body = document.querySelector('.settings-body').getBoundingClientRect();
    const hit = document.elementFromPoint(tab.left + tab.width / 2, body.top + .5);
    return { coveredByTab: !!hit?.closest('[role=tab]') };
  });
  assert.deepEqual(tabSeam, { coveredByTab: true });
  await page.screenshot({ path: path.join(root, 'settings-chinese-search.png') });
  await page.getByRole('button', { name: '关闭设置', exact: true }).click();
  await search.fill('寫給');
  await page.waitForFunction(() => [...document.querySelectorAll('.track-table .track-row:not(.table-head) strong')].map(e => e.textContent).join() === '写给明天');
  await search.fill('午後');
  await page.waitForFunction(() => document.querySelector('.track-table .track-row:not(.table-head) strong')?.textContent === '午后散步');
  assert.equal(await visibleRows(), 1);
  await search.fill('');
  await search.blur();
  // The actual popover must show on hover and dismiss on keyboard input.
  await page.getByRole('button', { name: '新建歌单', exact: true }).hover();
  await page.getByRole('tooltip').filter({ hasText: '新建歌单' }).waitFor();
  await page.waitForFunction(() => getComputedStyle(document.getElementById('dr-hover-tip')).opacity === '1');
  await page.screenshot({ path: path.join(root, 'tooltip.png') });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('dr-hover-tip').matches(':popover-open'));
  await page.mouse.move(4, 4);
  // Third-party/dynamic title attributes use the same drawn tip, including
  // changes while hovered and removal of a hovered element.
  await page.evaluate(() => {
    const button = document.createElement('button'); button.id = 'tooltip-probe'; button.title = '动态提示'; button.textContent = '提示检查';
    button.style.cssText = 'position:fixed;right:8px;bottom:140px;z-index:80;padding:8px;background:#333'; document.body.append(button);
  });
  await page.locator('#tooltip-probe').hover();
  await page.getByRole('tooltip').filter({ hasText: '动态提示' }).waitFor();
  await page.locator('#tooltip-probe').evaluate(button => { button.title = '更新后的提示'; });
  await page.getByRole('tooltip').filter({ hasText: '更新后的提示' }).waitFor();
  assert.equal(await page.locator('#tooltip-probe').getAttribute('title'), null);
  await page.locator('#tooltip-probe').evaluate(button => button.remove());
  await page.waitForFunction(() => !document.getElementById('dr-hover-tip').matches(':popover-open'));
  await page.getByRole('button', { name: '喜欢 午后散步', exact: true }).click();
  await page.getByRole('button', { name: /我喜欢的/ }).click();
  await page.waitForFunction(() => document.querySelectorAll('.track-table .track-row:not(.table-head)').length === 1);
  await page.getByRole('button', { name: '新建歌单', exact: true }).click();
  assert.equal(await page.locator('form.small-modal').evaluate(form => form.noValidate), true);
  const playlistName = page.getByRole('textbox', { name: '歌单名称' });
  await playlistName.press('Enter');
  assert.equal(await page.getByRole('dialog', { name: '新建歌单' }).isVisible(), true);
  await playlistName.fill('原生测试歌单');
  await playlistName.focus();
  const nameFocus = await playlistName.evaluate(input => ({ outline: getComputedStyle(input).outlineStyle, ring: getComputedStyle(input).boxShadow }));
  assert.equal(nameFocus.outline, 'none', 'the playlist name field must not draw the global focus outline');
  assert.notEqual(nameFocus.ring, 'none');
  await page.waitForTimeout(200); await page.locator('form.small-modal').screenshot({ path: path.join(root, 'playlist-dialog-focus.png') });
  assert.equal(await playlistName.evaluate(input => getComputedStyle(input).fontFamily.includes('Noto Sans SC')), true);
  await page.getByRole('button', { name: '保存歌单', exact: true }).click();
  // Song menu: compact top-layer menu, playlists live in a submenu.
  await page.getByRole('button', { name: '午后散步 更多操作', exact: true }).click();
  const songMenu = page.getByRole('menu', { name: '午后散步 歌曲菜单', exact: true });
  await songMenu.getByRole('menuitem', { name: '添加到歌单', exact: true }).hover();
  await page.getByRole('menu', { name: '添加到歌单', exact: true }).getByRole('menuitem', { name: '原生测试歌单', exact: true }).click();
  await page.getByRole('menu').first().waitFor({ state: 'detached' });
  await page.getByRole('button', { name: /原生测试歌单 1/ }).click();
  await page.locator('.playlist-hero .playlist-cover').waitFor();
  const playlistRow = page.locator('.track-row:not(.table-head)').first();
  await playlistRow.hover();
  await page.waitForTimeout(260);
  // The song in the player bar (the startup one, if it is this) shows its paused bars in place of the number.
  if (firstListed === '午后散步') assert.equal(await playlistRow.locator('.row-wave[data-playing="false"]').isVisible(), true);
  else assert.equal(await playlistRow.locator('.row-number-content>span').isVisible(), true);
  assert.equal(await playlistRow.locator('.track-cover-overlay').evaluate(element => getComputedStyle(element).opacity), '1');
  await page.screenshot({ path: path.join(root, 'playlist.png') });
  await playlistRow.click({ button: 'right' });
  const rowMenu = page.getByRole('menu', { name: '午后散步 歌曲菜单', exact: true });
  await rowMenu.getByRole('menuitem', { name: '复制歌名', exact: true }).waitFor();
  await rowMenu.getByRole('menuitem', { name: '复制歌名和歌手', exact: true }).waitFor();
  // Keyboard: arrows move, ArrowRight opens the playlist submenu, ArrowLeft returns, Escape closes.
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.getByRole('menu', { name: '添加到歌单', exact: true }).waitFor();
  await page.waitForTimeout(160); await page.screenshot({ path: path.join(root, 'context-menu.png') });
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('menu', { name: '添加到歌单', exact: true }).waitFor({ state: 'detached' });
  await page.keyboard.press('Escape');
  await rowMenu.waitFor({ state: 'detached' });
  assert.equal(await page.locator('.now-playing[data-open="true"]').count(), 0, 'Escape in the menu must not leak to global shortcuts');

  // Folders: directories holding music inside the added folders appear in the sidebar as playlist-like pages.
  // The folder section starts collapsed and toggles from its heading.
  const folderToggle = page.locator('.folder-label .section-toggle');
  assert.equal(await folderToggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.locator('nav[aria-label="文件夹"]').count(), 0);
  await folderToggle.click();
  await page.locator('nav[aria-label="文件夹"]').waitFor();
  assert.equal(await folderToggle.getAttribute('aria-expanded'), 'true');
  await folderToggle.click();
  await page.locator('nav[aria-label="文件夹"]').waitFor({ state: 'detached' });
  await folderToggle.click();
  const folderLinks = page.locator('nav[aria-label="文件夹"] .nav-item');
  const expectedFolders = await page.evaluate(async () => {
    const library = await window.music.getLibrary();
    const counts = new Map();
    for (const track of library.tracks) { const dir = track.path.slice(0, track.path.lastIndexOf('\\')); counts.set(dir, (counts.get(dir) || 0) + 1); }
    return [...counts].map(([dir, count]) => ({ name: dir.split('\\').pop(), count }));
  });
  assert.equal(await folderLinks.count(), expectedFolders.length);
  const songsFolderInfo = expectedFolders.find(folder => folder.name === 'songs');
  await folderLinks.filter({ hasText: 'songs' }).click();
  await page.locator('.playlist-hero .eyebrow', { hasText: '文件夹' }).waitFor();
  await page.waitForFunction(count => document.querySelectorAll('.track-table .track-row:not(.table-head)').length === count, songsFolderInfo.count);
  assert.equal(await page.locator('.playlist-hero h1').innerText(), 'songs');
  assert.match(await page.locator('.hero-path').innerText(), /songs$/);
  assert.equal(await folderLinks.filter({ hasText: 'songs' }).getAttribute('class').then(c => c.includes('selected')), true);
  await page.screenshot({ path: path.join(root, 'folder-page.png') });

  // Search also matches folder names and offers them as shortcuts to the folder page.
  await page.getByRole('button', { name: '音乐库 3', exact: true }).click();
  await page.getByRole('textbox', { name: '搜索音乐' }).fill('song');
  const folderResults = page.getByRole('group', { name: '匹配的文件夹' });
  await folderResults.waitFor();
  assert.equal(await folderResults.getByRole('button').count(), 1);
  await page.waitForTimeout(700);
  const folderOverlap = await page.evaluate(() => { const card = document.querySelector('.folder-results').getBoundingClientRect(); const head = document.querySelector('.track-table .table-head').getBoundingClientRect(); return head.top < card.bottom; });
  assert.equal(folderOverlap, false, 'folder results must not overlap the song table');
  await page.screenshot({ path: path.join(root, 'folder-search.png') });
  await folderResults.getByRole('button', { name: '打开文件夹 songs', exact: true }).click();
  await page.locator('.playlist-hero .eyebrow', { hasText: '文件夹' }).waitFor();
  assert.equal(await page.getByRole('textbox', { name: '搜索音乐' }).inputValue(), '');
  await page.getByRole('textbox', { name: '搜索音乐' }).fill('不存在的目录名');
  await page.getByRole('group', { name: '匹配的文件夹' }).waitFor({ state: 'detached' });
  await page.getByRole('textbox', { name: '搜索音乐' }).fill('');
  // Multi-select: click, Ctrl+click and Shift+click, then batch-add through the selection bar.
  await page.getByRole('button', { name: '音乐库 3', exact: true }).click();
  const libraryRows = page.locator('.track-table .track-row:not(.table-head)');
  await libraryRows.nth(0).locator('.album-cell').click();
  assert.equal(await page.locator('.selection-bar').count(), 0, 'a single selected row should not show the batch bar');
  await libraryRows.nth(2).locator('.album-cell').click({ modifiers: ['Control'] });
  await page.locator('.selection-bar', { hasText: '2 首已选' }).waitFor();
  await libraryRows.nth(1).locator('.album-cell').click({ modifiers: ['Shift'] });
  await page.locator('.selection-bar', { hasText: '2 首已选' }).waitFor();
  // The anchor stays on the Ctrl+clicked row, so Shift+click on the first row spans all three.
  await libraryRows.nth(0).locator('.album-cell').click({ modifiers: ['Shift'] });
  await page.locator('.selection-bar', { hasText: '3 首已选' }).waitFor();
  assert.equal(await page.locator('.track-row.selected').count(), 3);
  await libraryRows.nth(1).click({ button: 'right', position: { x: 600, y: 20 } });
  const batchMenu = page.getByRole('menu', { name: '已选 3 首歌曲菜单', exact: true });
  await batchMenu.waitFor();
  const menuOnTop = await batchMenu.evaluate(menu => { const box = menu.getBoundingClientRect(); const hit = document.elementFromPoint(box.x + box.width / 2, box.y + 12); return menu.contains(hit); });
  assert.equal(menuOnTop, true, 'context menu must sit on the top layer');
  await page.keyboard.press('Escape');
  await batchMenu.waitFor({ state: 'detached' });
  // Menus close on scroll, so settle the sticky bar in view before opening one from it.
  const barAdd = page.locator('.selection-bar').getByRole('button', { name: '添加到歌单', exact: true });
  await barAdd.scrollIntoViewIfNeeded(); await page.waitForTimeout(80);
  await barAdd.click();
  await page.getByRole('menu', { name: '添加到歌单', exact: true }).getByRole('menuitem', { name: '原生测试歌单', exact: true }).click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).playlists[0].trackIds.length === 3);
  await page.screenshot({ path: path.join(root, 'multi-select.png') });
  await page.keyboard.press('Escape');
  await page.locator('.selection-bar').waitFor({ state: 'detached' });

  // Batch removal from the playlist restores the single-song playlist used below.
  await page.getByRole('button', { name: /原生测试歌单 3/ }).click();
  await page.locator('.playlist-hero .playlist-cover').waitFor();
  await page.keyboard.press('Control+A');
  await page.locator('.selection-bar', { hasText: '3 首已选' }).waitFor();
  const keep = page.locator('.track-table .track-row:not(.table-head)').filter({ hasText: '午后散步' });
  await keep.locator('.album-cell').click({ modifiers: ['Control'] });
  await page.locator('.selection-bar', { hasText: '2 首已选' }).waitFor();
  await page.locator('.selection-bar').getByRole('button', { name: '移出歌单', exact: true }).click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).playlists[0].trackIds.length === 1);
  await page.locator('.track-row.selected').first().waitFor({ state: 'detached' }).catch(() => {});
  assert.equal(await page.locator('.track-row.selected').count(), 0);
  assert.equal(await playlistRow.locator('.row-wave').count(), firstListed === '午后散步' ? 1 : 0); // bars only on the startup song
  await page.getByRole('button', { name: '播放 午后散步', exact: true }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).waitFor();
  await playlistRow.locator('.row-wave[data-playing="true"]').waitFor();
  await playlistRow.locator('.row-number-content').waitFor({ state: 'detached' });
  await playlistRow.hover();
  await page.getByRole('button', { name: '暂停 午后散步', exact: true }).waitFor();
  await page.waitForFunction(() => Number(document.querySelector('input[aria-label="播放进度"]').value) > .1);
  const nativePlaying = await page.evaluate(() => window.music.playback({ action: 'state', request: 0 }));
  assert.equal(nativePlaying.playing, true); assert.ok(nativePlaying.position > 0); assert.ok(nativePlaying.duration >= 15.9);
  assert.ok(['WASAPI', 'DirectSound', 'WinMM'].includes(nativePlaying.backend));
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  const nativePaused = await page.evaluate(() => window.music.playback({ action: 'state', request: 0 }));
  assert.equal(nativePaused.playing, false);
  await page.waitForTimeout(130);
  assert.equal((await page.evaluate(() => window.music.playback({ action: 'state', request: 0 }))).position, nativePaused.position);
  assert.equal(await page.evaluate(async () => {
    try { await window.music.playback({ action: 'play', id: 'not-a-library-track', request: 1 }); return false; } catch { return true; }
  }), true);
  await page.getByRole('button', { name: '播放', exact: true }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).waitFor();
  const check = await page.evaluate(async () => {
    const library = await window.music.getLibrary(); const id = library.tracks.find(t => t.title === '午后散步').id;
    const reply = await fetch(`https://media.dr-music.local/audio/${id}`, { headers: { Range: 'bytes=44-99' } });
    return { status: reply.status, size: (await reply.arrayBuffer()).byteLength, range: reply.headers.get('content-range') };
  });
  assert.equal(check.status, 206); assert.equal(check.size, 56); assert.match(check.range, /^bytes 44-99\//);
  const volumeButton = page.getByRole('button', { name: '音量静音 / 恢复', exact: true });
  const volumeSlider = page.getByRole('slider', { name: '音量', exact: true });
  const volumeNow = slider => slider.evaluate(element => Number(element.getAttribute('aria-valuenow')));
  assert.equal(await volumeSlider.count(), 0, 'volume slider should stay folded until hover');
  await volumeButton.hover();
  await volumeSlider.waitFor();
  const barGeometry = await page.evaluate(() => {
    const button = document.querySelector('.player-tools .volume-toggle').getBoundingClientRect();
    const track = document.querySelector('.player-tools .volume-track').getBoundingClientRect();
    return { buttonTop: button.top, trackBottom: track.bottom, trackWidth: track.width, trackHeight: track.height };
  });
  assert.ok(barGeometry.trackBottom <= barGeometry.buttonTop, 'player bar volume should unfold upward');
  assert.ok(barGeometry.trackHeight > barGeometry.trackWidth * 3, 'player bar volume should be vertical');
  const initialVolume = await volumeNow(volumeSlider);
  await volumeSlider.hover();
  await page.mouse.wheel(0, -100);
  const increasedVolume = Math.min(100, initialVolume + 1);
  await page.waitForFunction(value => Number(document.querySelector('.player-tools .volume-track').getAttribute('aria-valuenow')) === value, increasedVolume);
  assert.equal(await page.locator('.player-tools .volume-value').innerText(), `${increasedVolume}`);
  await page.mouse.wheel(0, 100);
  await page.waitForFunction(value => Number(document.querySelector('.player-tools .volume-track').getAttribute('aria-valuenow')) === value, initialVolume);
  const trackBox = await volumeSlider.boundingBox();
  await page.mouse.click(trackBox.x + trackBox.width / 2, trackBox.y + trackBox.height / 2);
  assert.ok(Math.abs(await volumeNow(volumeSlider) - 50) <= 2, 'clicking the middle of the vertical track should set ~50%');
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(root, 'volume-vertical.png') });
  await volumeSlider.focus(); await page.keyboard.press('ArrowUp');
  assert.ok(Math.abs(await volumeNow(volumeSlider) - 51) <= 2);
  // Icon follows the level: muted → crossed speaker, any audible level keeps at least one wave.
  const volumeIcon = () => page.locator('.player-tools .volume-toggle svg').getAttribute('class');
  await page.keyboard.press('Home'); assert.match(await volumeIcon(), /lucide-volume-x/);
  await page.keyboard.press('ArrowUp'); assert.match(await volumeIcon(), /lucide-volume1\b/);
  await page.keyboard.press('End'); assert.match(await volumeIcon(), /lucide-volume2\b/);
  await page.keyboard.press('Home'); for (let i = 0; i < 5; i++) await page.keyboard.press('PageUp'); await page.keyboard.press('ArrowUp');
  assert.equal(await volumeNow(volumeSlider), 51);
  assert.equal(await page.locator('.volume-meter').count(), 0);
  await volumeSlider.blur();
  await page.mouse.move(1, 1);
  await volumeSlider.waitFor({ state: 'hidden' });
  await page.mouse.move(1, 1);
  const playerEntry = await page.evaluate(() => new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('player entry animation timed out')), 2000);
    const player = document.querySelector('.now-playing');
    if (!player) { reject(new Error('pre-mounted player is missing')); return; }
    const visibilityBefore = getComputedStyle(player).visibility;
    const observer = new MutationObserver(() => {
      if (player.dataset.open !== 'true') return;
      requestAnimationFrame(() => {
        clearTimeout(timeout);
        observer.disconnect();
        const transform = getComputedStyle(player).transform;
        const startedAt = performance.now();
        let previous = startedAt;
        let maxFrameGap = 0;
        const sample = (now) => {
          maxFrameGap = Math.max(maxFrameGap, now - previous);
          previous = now;
          if (now - startedAt < 520) requestAnimationFrame(sample);
          else resolve({ visibilityBefore, transform, translateY: new DOMMatrixReadOnly(transform).m42, maxFrameGap });
        };
        requestAnimationFrame(sample);
      });
    });
    observer.observe(player, { attributes: true, attributeFilter: ['data-open'] });
    document.querySelector('button[aria-label="打开歌词播放页"]').click();
  }));
  assert.equal(playerEntry.visibilityBefore, 'hidden');
  assert.notEqual(playerEntry.transform, 'none');
  assert.ok(playerEntry.translateY > 0, 'player did not enter from below');
  assert.ok(playerEntry.maxFrameGap < 80, `player entry frame gap was ${playerEntry.maxFrameGap.toFixed(1)}ms`);
  await page.waitForFunction(() => {
    const transform = getComputedStyle(document.querySelector('.now-playing')).transform;
    return transform === 'none' || Math.abs(new DOMMatrixReadOnly(transform).m42) < .5;
  });
  await page.waitForTimeout(120);
  const immersiveButton = page.getByRole('button', { name: '播放页音量静音 / 恢复', exact: true });
  const immersiveVolume = page.getByRole('slider', { name: '播放页音量', exact: true });
  const transportEdge = await page.evaluate(() => {
    const transport = document.querySelector('.now-left .transport').getBoundingClientRect();
    const button = document.querySelector('.now-left .transport .volume-toggle').getBoundingClientRect();
    const play = document.querySelector('.now-left .play-button').getBoundingClientRect();
    return { right: transport.right - button.right, centered: Math.abs((play.left + play.right) / 2 - (transport.left + transport.right) / 2) };
  });
  assert.ok(transportEdge.right < 1, 'now playing volume should sit at the right edge of the transport row');
  assert.ok(transportEdge.centered < 1, 'play button should stay centered');
  assert.equal(await page.locator('.now-header-tools .volume-popover').count(), 0);
  // A transient toast from the playlist step can cover the transport row; let it expire first.
  await page.locator('.toast').waitFor({ state: 'detached', timeout: 8000 });
  await immersiveButton.hover();
  await immersiveVolume.waitFor();
  const immersiveBox = await immersiveVolume.boundingBox();
  assert.ok(immersiveBox.width > immersiveBox.height * 3, 'now playing volume should be horizontal');
  const immersiveBefore = await volumeNow(immersiveVolume);
  await immersiveVolume.hover(); await page.mouse.wheel(0, -100);
  const immersiveAfter = Math.min(100, immersiveBefore + 1);
  await page.waitForFunction(value => Number(document.querySelector('.now-left .volume-track').getAttribute('aria-valuenow')) === value, immersiveAfter);
  assert.equal(Number(await page.locator('.player-tools .volume-track').getAttribute('aria-valuenow')), immersiveAfter);
  assert.equal(await page.locator('.now-left .volume-value').innerText(), `${immersiveAfter}`);
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(root, 'volume-horizontal.png') });
  // Each wheel step leaves the thumb on whole device pixels the same way (it no longer looks thicker every other step).
  const thumbPhases = new Set();
  for (let step = 0; step < 4; ++step) {
    await page.mouse.wheel(0, step % 2 ? 100 : -100); await page.waitForTimeout(260); // past the thumb's size transition
    thumbPhases.add(await page.locator('.now-left .volume-thumb').evaluate(element => { const box = element.getBoundingClientRect(); return (Math.round((box.left + box.width / 2) * devicePixelRatio * 100) / 100 % 1).toFixed(2); }));
  }
  assert.equal(thumbPhases.size, 1, `volume thumb lands on different sub-pixel phases: ${[...thumbPhases]}`);
  await immersiveVolume.focus();
  await page.keyboard.press('End'); await page.mouse.wheel(0, -100);
  assert.equal(await volumeNow(immersiveVolume), 100);
  await page.keyboard.press('Home'); await page.mouse.wheel(0, 100);
  assert.equal(await volumeNow(immersiveVolume), 0);
  await immersiveButton.click();
  await page.waitForFunction(() => Number(document.querySelector('.now-left .volume-track').getAttribute('aria-valuenow')) > 0);
  await immersiveVolume.focus(); await page.keyboard.press('Escape');
  assert.equal(await immersiveVolume.evaluate(element => element === document.activeElement), false);
  assert.equal(await page.locator('.now-playing').getAttribute('data-open'), 'true', 'Escape on the volume slider should not close the player');
  await page.mouse.move(1, 1);
  await immersiveVolume.waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.lyric-info').count(), 0);
  const positionClock = page.locator('.now-playing .progress-control>span').first();
  const clockBefore = await positionClock.evaluate(element => {
    element.dataset.stableClock = 'true';
    return { text: element.textContent, opacity: getComputedStyle(element).opacity, transform: getComputedStyle(element).transform };
  });
  await page.waitForTimeout(1100);
  const clockAfter = await positionClock.evaluate(element => ({
    text: element.textContent,
    stable: element.dataset.stableClock,
    opacity: getComputedStyle(element).opacity,
    transform: getComputedStyle(element).transform,
  }));
  assert.notEqual(clockAfter.text, clockBefore.text);
  assert.equal(clockAfter.stable, 'true');
  assert.equal(clockAfter.opacity, clockBefore.opacity);
  assert.equal(clockAfter.transform, clockBefore.transform);
  const progressSlider = page.locator('.now-playing input[aria-label="播放进度"]');
  const progressBefore = await progressSlider.evaluate(element => ({
    box: element.getBoundingClientRect().toJSON(),
    transform: getComputedStyle(element).transform,
  }));
  await progressSlider.hover();
  await page.waitForTimeout(240);
  const progressHover = await progressSlider.evaluate(element => {
    return {
      box: element.getBoundingClientRect().toJSON(),
      transform: getComputedStyle(element).transform,
    };
  });
  for (const key of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(progressHover.box[key] - progressBefore.box[key]) < .5, `progress slider ${key} moved`);
  assert.equal(progressHover.transform, progressBefore.transform);
  // While hovered during playback the thumb keeps one crisp bar shape and steps every 200 ms,
  // always on whole device pixels (sub-pixel drift made the bar look like it kept swelling).
  // Sample only once the hover transition into the bar shape has finished (slow frames can stretch it).
  await page.waitForFunction(() => { const s = getComputedStyle(document.querySelector('.now-playing .progress-thumb').firstElementChild); return s.width === '4px' && s.height === '16px'; });
  const thumbSamples = await page.evaluate(() => new Promise(resolve => {
    const thumb = document.querySelector('.now-playing .progress-thumb'), bar = thumb.firstElementChild;
    const shapes = new Set(), positions = []; const start = performance.now();
    const sample = now => {
      const style = getComputedStyle(bar); shapes.add(style.width + 'x' + style.height);
      const x = thumb.getBoundingClientRect().x; if (positions[positions.length - 1] !== x) positions.push(x);
      if (now - start < 1500) requestAnimationFrame(sample);
      else resolve({ shapes: [...shapes], steps: positions.length, snapped: positions.every(value => Math.abs(value * devicePixelRatio - Math.round(value * devicePixelRatio)) < .01) });
    };
    requestAnimationFrame(sample);
  }));
  assert.deepEqual(thumbSamples.shapes, ['4pxx16px']);
  assert.ok(thumbSamples.steps >= 2 && thumbSamples.steps <= 9, `thumb should step at most every 200 ms, saw ${thumbSamples.steps} positions`);
  assert.equal(thumbSamples.snapped, true);
  await page.screenshot({ path: path.join(root, 'progress-slider-hover.png') });
  await page.mouse.move(1, 1);
  await page.getByRole('button', { name: '收起播放页', exact: true }).hover();
  await page.getByRole('tooltip').filter({ hasText: '收起播放页' }).waitFor();
  assert.equal(await page.getByRole('tooltip').getAttribute('data-theme'), 'dark');
  await page.mouse.move(1, 1);
  await page.locator('.amll-lyric-player').waitFor();
  await page.waitForFunction(() => {
    const player = document.querySelector('.amll-lyric-player');
    return player && player.querySelectorAll('.FmKaba_lyricLine').length > 0
      && !!document.querySelector('.FmKaba_lyricLine.FmKaba_active .FmKaba_lyricMainLine');
  });
  await page.locator('.now-playing .icon-button').first().hover();
  for (const delay of [40, 100, 220]) {
    await page.waitForTimeout(delay);
    assert.equal(await page.evaluate(() => {
      const unscaled = element => {
        const transform = getComputedStyle(element).transform;
        if (transform === 'none') return true;
        const matrix = new DOMMatrixReadOnly(transform);
        return Math.abs(Math.hypot(matrix.a, matrix.b) - 1) < .002
          && Math.abs(Math.hypot(matrix.c, matrix.d) - 1) < .002;
      };
      return [...document.querySelectorAll('button:not(.play-button),.FmKaba_lyricLine,.icon-button-glyph,.empty-icon,.brand-icon')].every(unscaled);
    }), true);
  }
  await page.mouse.move(1, 1);
  const textButton = page.locator('.now-playing .lyric-toolbar .text-button').first();
  const textButtonBefore = await textButton.evaluate(element => ({
    box: element.getBoundingClientRect().toJSON(),
    color: getComputedStyle(element).color,
    opacity: getComputedStyle(element).opacity,
    transform: getComputedStyle(element).transform,
  }));
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.lyric-toolbar')).opacity === '0');
  await textButton.hover();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.lyric-toolbar')).opacity === '1');
  await page.waitForTimeout(280);
  const textButtonAfter = await textButton.evaluate(element => ({
    box: element.getBoundingClientRect().toJSON(),
    color: getComputedStyle(element).color,
    opacity: getComputedStyle(element).opacity,
    transform: getComputedStyle(element).transform,
  }));
  for (const key of ['x', 'y', 'width', 'height']) {
    assert.ok(Math.abs(textButtonAfter.box[key] - textButtonBefore.box[key]) < .5, `text button ${key} moved`);
  }
  assert.equal(textButtonAfter.transform, 'none');
  assert.equal(textButtonAfter.opacity, textButtonBefore.opacity);
  assert.notEqual(textButtonAfter.color, textButtonBefore.color);

  await page.mouse.move(1, 1);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.lyric-toolbar')).opacity === '0');
  await textButton.focus();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.lyric-toolbar')).opacity === '1');
  await textButton.blur();
  const playButton = page.locator('.now-playing .play-button');
  await playButton.hover();
  await page.waitForTimeout(180);
  assert.equal(await playButton.evaluate(element => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform);
    return matrix.a > 1.02 && matrix.d > 1.02;
  }), true);
  await page.mouse.move(1, 1);
  await page.waitForTimeout(480);
  assert.equal(await playButton.evaluate(element => {
    const transform = getComputedStyle(element).transform;
    if (transform === 'none') return true;
    const matrix = new DOMMatrixReadOnly(transform);
    return Math.abs(matrix.a - 1) < .002 && Math.abs(matrix.d - 1) < .002;
  }), true);
  await page.locator('.amll-lyric-player').getByText('测试歌词第二句', { exact: false }).first().click({ force: true });
  await page.waitForFunction(() => Number(document.querySelector('.now-left input[aria-label="播放进度"]').value) >= 4);
  const toast = page.getByRole('button', { name: '关闭提示', exact: true }); if (await toast.count()) await toast.click();
  await page.screenshot({ path: path.join(root, 'lyrics.png') });
  // The player page's play button also comes back to exactly where it was after growing under the pointer.
  const nowPlayBox = await page.locator('.now-left .play-button').boundingBox();
  const nowPlayClip = { x: Math.floor(nowPlayBox.x) - 4, y: Math.floor(nowPlayBox.y) - 4, width: Math.ceil(nowPlayBox.width) + 8, height: Math.ceil(nowPlayBox.height) + 8 };
  const nowPlayBefore = await page.screenshot({ clip: nowPlayClip });
  await page.locator('.now-left .play-button').hover(); await page.waitForTimeout(500);
  await page.mouse.move(nowPlayBox.x + 200, nowPlayBox.y + nowPlayBox.height + 60);
  assert.ok(await settlesAt(nowPlayClip, nowPlayBefore, 'now-play-button'), 'player page play button moved after the hover');
  await page.getByRole('button', { name: '暂停', exact: true }).last().click();
  await page.keyboard.press('Space'); await page.getByRole('button', { name: '暂停', exact: true }).last().waitFor();
  await page.getByRole('button', { name: '收起播放页', exact: true }).click();
  await page.waitForFunction(() => {
    const player = document.querySelector('.now-playing');
    if (!player) return false;
    const style = getComputedStyle(player);
    return player.dataset.open === 'false' && style.transform !== 'none';
  });
  await page.waitForFunction(() => {
    const player = document.querySelector('.now-playing');
    if (!player) return false;
    const style = getComputedStyle(player);
    const translateY = style.transform === 'none' ? 0 : new DOMMatrixReadOnly(style.transform).m42;
    return style.visibility === 'hidden' && translateY >= innerHeight - 1;
  });
  assert.equal(await page.locator('.queue-drawer').count(), 0, 'queue drawer was already open');
  const queueShell = await page.evaluate(() => new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('queue drawer mount timed out')), 2000);
    const observer = new MutationObserver(() => {
      const drawer = document.querySelector('.queue-drawer');
      if (!drawer) return;
      clearTimeout(timeout);
      observer.disconnect();
      resolve({
        itemCount: drawer.querySelectorAll('.queue-item').length,
        transform: getComputedStyle(drawer).transform,
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
    document.querySelector('button[aria-label="播放队列"]').click();
  }));
  assert.equal(queueShell.itemCount, 0, 'queue content mounted with the drawer shell');
  assert.notEqual(queueShell.transform, 'none', 'queue drawer animation did not start');
  await page.locator('.queue-item').first().waitFor();
  const virtualQueue = await page.locator('.queue-list').evaluate(element => ({
    start: Number(element.dataset.virtualStart),
    end: Number(element.dataset.virtualEnd),
    rendered: element.querySelectorAll('.queue-item').length,
    height: element.querySelector('.queue-virtual-space')?.offsetHeight, // layout size: the drawer may still be scaling in
  }));
  assert.equal(virtualQueue.rendered, virtualQueue.end - virtualQueue.start);
  assert.equal(virtualQueue.height, 52);
  assert.equal(await page.locator('.queue-item').first().evaluate(element => getComputedStyle(element).transform), 'none');
  await page.waitForTimeout(400); await page.screenshot({ path: path.join(root, 'queue.png') });
  await page.getByRole('button', { name: '关闭播放队列', exact: true }).click();
  await page.waitForFunction(() => {
    const drawer = document.querySelector('.queue-drawer');
    if (!drawer) return false;
    const style = getComputedStyle(drawer);
    return style.opacity !== '1' || style.transform !== 'none';
  });
  await page.locator('.queue-drawer').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: '音乐库 3', exact: true }).click();
  await page.getByRole('button', { name: '播放 夜色温柔', exact: true }).click();
  await page.getByRole('button', { name: '打开歌词播放页', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.amll-lyric-player')?.textContent.includes('你好世界'));
  // Player page layout: the switch shows only while the pointer is in its zone (where it rests when shown), and its
  // highlight sits on the chosen button as it slides in; 仅歌词 / 仅封面 hide the other half and are saved.
  const layoutSwitch = page.getByRole('radiogroup', { name: '播放页布局' });
  const switchShown = () => page.evaluate(() => getComputedStyle(document.querySelector('.now-layout-switch')).transform === 'none');
  const zone = await page.locator('.now-layout-zone').boundingBox();
  await page.mouse.move(zone.x + zone.width / 2, zone.y + zone.height + 12); // just below the zone: still hidden
  await page.waitForTimeout(400);
  assert.equal(await switchShown(), false, 'layout switch showed outside its zone');
  const showSwitch = async () => { await page.locator('.now-layout-zone').hover(); await page.waitForFunction(() => getComputedStyle(document.querySelector('.now-layout-switch')).transform === 'none'); };
  await showSwitch();
  const pillOffset = await page.evaluate(() => { const pill = document.querySelector('.now-layout-pill').getBoundingClientRect(), chosen = document.querySelector('.now-layout-switch [aria-checked="true"]').getBoundingClientRect(); return Math.abs(pill.x - chosen.x) + Math.abs(pill.width - chosen.width); });
  assert.ok(pillOffset < 1, `layout switch highlight is ${pillOffset}px off the chosen button`);
  await layoutSwitch.getByRole('radio', { name: '仅歌词' }).click();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.now-left')).display === 'none');
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.nowLayout === 'lyrics');
  assert.equal(await page.locator('.now-playing [class*="_lyricLine"]').first().evaluate(element => getComputedStyle(element).textAlign), 'center');
  // Away from the top, a single-pane layout hides the collapse arrow with the switch.
  const collapse = page.getByRole('button', { name: '收起播放页', exact: true });
  await page.mouse.move(640, 500);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.now-playing>header>.icon-button')).opacity === '0');
  await page.mouse.move(640, 20);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.now-playing>header>.icon-button')).opacity === '1');
  await showSwitch();
  await layoutSwitch.getByRole('radio', { name: '仅封面' }).click();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.now-right')).display === 'none' && getComputedStyle(document.querySelector('.now-left')).display !== 'none');
  await page.waitForTimeout(400); await page.screenshot({ path: path.join(root, 'now-cover-only.png') });
  // Cover only fits the window: the transport stays fully visible under the cover.
  assert.ok(await page.locator('.now-left .transport').evaluate(element => element.getBoundingClientRect().bottom <= innerHeight), 'cover-only transport is cut off');
  assert.equal(await collapse.isVisible(), true);
  await layoutSwitch.getByRole('radio', { name: '默认' }).click();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.now-right')).display !== 'none' && getComputedStyle(document.querySelector('.now-left')).display !== 'none');
  // Left, the switch stays 3 s (coming back within that keeps it), then slides away.
  await page.mouse.move(640, 600);
  await page.waitForTimeout(1000);
  assert.equal(await switchShown(), true, 'layout switch hid at once after the pointer left');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.now-layout-switch')).transform !== 'none', null, { timeout: 4000 });
  // The cover column is as far from the window's top (cover) as from its foot (the play buttons).
  await page.waitForFunction(() => {
    const left = document.querySelector('.now-left'), cover = left.firstElementChild.getBoundingClientRect(), line = left.querySelector('.transport').getBoundingClientRect();
    const tilt = document.querySelector('.now-cover'), scaled = (cover.height - tilt.offsetHeight) / 2; // the paused cover is scaled about its middle
    return Math.abs((cover.top + scaled) - (innerHeight - line.bottom)) <= 2;
  });
  // The header's corner buttons sit 10 px from the page's top and the window's sides.
  assert.deepEqual(await page.evaluate(() => { const arrow = document.querySelector('.now-playing>header>.icon-button').getBoundingClientRect(), tools = document.querySelector('.now-header-tools > .icon-button').getBoundingClientRect(); return [Math.round(arrow.top), Math.round(arrow.left), Math.round(tools.top), Math.round(innerWidth - tools.right)]; }), [10, 10, 10, 10]);
  // The lyrics run from 10 px under the header's tools (音 / 译 / queue) to 10 px above the lyric tools.
  await page.waitForFunction(() => { const box = document.querySelector('.now-right .lyrics-shell').getBoundingClientRect(), tools = document.querySelector('.now-header-tools > .icon-button').getBoundingClientRect(), bar = document.querySelector('.now-right .lyric-toolbar').getBoundingClientRect(); return Math.abs(box.top - tools.bottom - 10) <= 1 && Math.abs(bar.top - box.bottom - 10) <= 1; });
  // ⋯ beside the heart opens the song's menu, with 添加到歌单.
  await page.locator('.now-title').getByRole('button', { name: '更多操作', exact: true }).click();
  const nowMenu = page.getByRole('menu', { name: /夜色温柔 歌曲菜单/ });
  await nowMenu.getByRole('menuitem', { name: '添加到歌单' }).waitFor();
  await page.keyboard.press('Escape');
  await nowMenu.waitFor({ state: 'detached' });
  // 歌词偏移 is for this song only: set here, it is back to 0 for the next song, and never saved.
  await page.locator('.lyric-toolbar').hover();
  await page.getByRole('button', { name: '+', exact: true }).click();
  await page.locator('.lyric-toolbar', { hasText: '偏移 0.5s' }).waitFor();
  await page.keyboard.press('Escape');
  // 随机播放 and 循环 are one play mode: turning either on turns the other off (shown and saved).
  {
    const bar = page.locator('.player-bar');
    const shuffle = bar.getByRole('button', { name: '随机播放', exact: true }), repeat = bar.getByRole('button', { name: /^循环模式/ });
    const saved = () => page.evaluate(async () => { const s = (await window.music.getLibrary()).settings; return [s.shuffle, s.repeat]; });
    await repeat.click();
    await page.waitForFunction(async () => (await window.music.getLibrary()).settings.repeat === 'all');
    assert.equal(await repeat.getAttribute('aria-label'), '循环模式：列表循环');
    await shuffle.click();
    await page.waitForFunction(async () => (await window.music.getLibrary()).settings.shuffle === true);
    assert.deepEqual(await saved(), [true, 'off']);
    assert.equal(await shuffle.getAttribute('aria-pressed'), 'true');
    assert.equal(await repeat.getAttribute('aria-pressed'), 'false');
    await repeat.click();
    await page.waitForFunction(async () => (await window.music.getLibrary()).settings.shuffle === false);
    assert.deepEqual(await saved(), [false, 'all']);
    assert.equal(await shuffle.getAttribute('aria-pressed'), 'false');
    await repeat.click(); await repeat.click();
    await page.waitForFunction(async () => (await window.music.getLibrary()).settings.repeat === 'off');
  }
  // A song row's ⋯ has no hover box.
  {
    const more = page.locator('.track-row .track-more').first();
    await more.hover();
    assert.equal(await more.evaluate(e => getComputedStyle(e).backgroundColor), 'rgba(0, 0, 0, 0)');
    await page.mouse.move(0, 0);
  }

  // Online lyrics: a song without its own lyric shows the AMLL TTML DB match automatically.
  const lyricText = text => page.waitForFunction(value => document.querySelector('.now-playing .amll-lyric-player')?.textContent.includes(value), text);
  await page.getByRole('button', { name: '播放 写给明天', exact: true }).click();
  await page.getByRole('button', { name: '打开歌词播放页', exact: true }).click();
  await lyricText('在线歌词第一句');
  assert.match(await page.locator('.lyric-toolbar').innerText(), /偏移 0\.0s/);
  assert.equal((await page.evaluate(() => window.music.getLibrary())).settings.lyricOffset || 0, 0);
  await page.locator('.lyric-toolbar').hover();
  await page.locator('.lyric-toolbar', { hasText: 'AMLL TTML DB' }).waitFor();
  await page.keyboard.press('Escape');
  // A song with its own lyric keeps it by default; the picker lists every source with its match score
  // and the choice is saved per song.
  await page.getByRole('button', { name: '播放 午后散步', exact: true }).click();
  await page.getByRole('button', { name: '打开歌词播放页', exact: true }).click();
  await lyricText('测试歌词第一句');
  // Keep the 16-second fixture from advancing while source/generation menus are exercised.
  if (await page.locator('.now-left .play-button[aria-label="暂停"]').count()) await page.locator('.now-left .play-button').click();
  const openSources = async () => { await page.locator('.lyric-toolbar').hover(); await page.getByRole('button', { name: '歌词来源', exact: true }).click(); return page.getByRole('menu', { name: '歌词来源', exact: true }); };
  await page.waitForFunction(() => document.querySelector('.lyric-source-button')?.textContent.includes('4 个来源'));
  let sources = await openSources();
  const sourceItems = await sources.getByRole('menuitem').evaluateAll(items => items.map(item => item.getAttribute('aria-label')));
  assert.equal(sourceItems[0], '本地歌词');
  assert.deepEqual(sourceItems.slice(1, 4).sort(), ['AMLL TTML DB', 'LRCLIB', 'lrc.red']); // ordered by match score
  assert.deepEqual(sourceItems.slice(4), ['重新搜索在线歌词', '关联本地歌词…']);
  await page.waitForTimeout(150); await page.screenshot({ path: path.join(root, 'lyric-sources.png') });
  // 默认歌词来源 (设置 → 音乐库 → 歌词): a song without its own pick shows the chosen provider instead of its
  // own lyric; 本地歌词优先 brings the song's lyric back.
  {
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    const pickSource = async option => {
      await page.getByRole('button', { name: /设置与关于/ }).click();
      await page.getByRole('tab', { name: '音乐库', exact: true }).click();
      const trigger = page.getByRole('combobox', { name: '默认歌词来源', exact: true });
      await trigger.scrollIntoViewIfNeeded(); await page.waitForTimeout(60); await trigger.click();
      await page.getByRole('option', { name: option, exact: true }).click();
      await page.getByRole('button', { name: '关闭设置', exact: true }).click();
      await page.getByRole('button', { name: '打开歌词播放页', exact: true }).click();
    };
    await pickSource('LRCLIB');
    await page.waitForFunction(async () => (await window.music.getLibrary()).settings.lyricSource === 'lrclib');
    await lyricText('LRCLIB 午后');
    assert.equal((await page.evaluate(() => window.music.getLibrary())).tracks.find(t => t.title === '午后散步').lyricPreference, undefined);
    await page.keyboard.press('Escape');
    await pickSource('本地歌词优先');
    await page.waitForFunction(async () => (await window.music.getLibrary()).settings.lyricSource === 'local');
    await lyricText('测试歌词第一句');
    sources = await openSources();
  }
  await sources.getByRole('menuitem', { name: 'LRCLIB', exact: true }).click();
  await lyricText('LRCLIB 午后');
  await page.waitForFunction(async () => (await window.music.getLibrary()).tracks.find(t => t.title === '午后散步').lyricPreference === 'lrclib');
  sources = await openSources();
  await sources.getByRole('menuitem', { name: 'lrc.red', exact: true }).click();
  await lyricText('lrc.red 第二句');
  await page.waitForFunction(async () => (await window.music.getLibrary()).tracks.find(t => t.title === '午后散步').lyricPreference === 'lrcred');
  // 音 on a Japanese lyric that brings its own romanization (lrc.red's transliteration, hidden until
  // chosen): no 粤语; 罗马音 opens 在线 / 本地 (kuromoji in a worker); 假名注音 puts hiragana over kanji.
  const playerText = () => page.evaluate(() => document.querySelector('.now-playing .amll-lyric-player')?.textContent ?? '');
  const rubyWords = () => page.evaluate(() => [...document.querySelectorAll('.now-playing .amll-lyric-player [class*="rubyWord"]')].map(e => e.textContent).join(' '));
  const openRuby = async () => { await page.getByRole('button', { name: '注音', exact: true }).click(); const menu = page.getByRole('menu', { name: '注音', exact: true }); await menu.waitFor(); return menu; };
  const menuLabels = menu => menu.getByRole('menuitem').evaluateAll(items => items.map(item => item.getAttribute('aria-label')));
  // An online lyric's own romanization and translation show by default (设置 → 音乐库 → 歌词).
  await lyricText('君の名前を呼ぶ');
  await page.waitForFunction(() => /wu[\s\S]*hou/.test(document.querySelector('.now-playing .amll-lyric-player')?.textContent ?? ''));
  await lyricText('呼唤你的名字');
  assert.equal(await page.getByRole('button', { name: '注音', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByRole('button', { name: '翻译', exact: true }).getAttribute('aria-pressed'), 'true');
  let rubyMenu = await openRuby();
  await rubyMenu.getByRole('menuitem', { name: '不显示', exact: true }).click();
  await page.waitForFunction(() => !/wu[\s\S]*hou/.test(document.querySelector('.now-playing .amll-lyric-player')?.textContent ?? ''));
  {
    await page.getByRole('button', { name: '翻译', exact: true }).click();
    const items = page.getByRole('menu', { name: '翻译', exact: true }); await items.waitFor();
    await items.getByRole('menuitem', { name: '不翻译', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.now-playing .amll-lyric-player')?.textContent.includes('呼唤你的名字'));
  }
  rubyMenu = await openRuby();
  assert.deepEqual(await menuLabels(rubyMenu), ['不显示', '粤语（粤拼）', '罗马音', '假名注音']);
  await rubyMenu.getByRole('menuitem', { name: '罗马音', exact: true }).click();
  let romajiMenu = page.getByRole('menu', { name: '罗马音', exact: true }); await romajiMenu.waitFor();
  assert.deepEqual(await menuLabels(romajiMenu), ['本地', '在线', '本地生成']);
  assert.equal(await romajiMenu.getByRole('menuitem', { name: '本地', exact: true }).getAttribute('aria-disabled'), 'true');
  await romajiMenu.getByRole('menuitem', { name: '在线', exact: true }).click();
  await page.waitForFunction(() => /wu[\s\S]*hou/.test(document.querySelector('.now-playing .amll-lyric-player')?.textContent ?? ''));
  assert.equal(await page.getByRole('button', { name: '注音', exact: true }).getAttribute('aria-pressed'), 'true');
  rubyMenu = await openRuby();
  await rubyMenu.getByRole('menuitem', { name: '罗马音', exact: true }).click();
  await page.getByRole('menu', { name: '罗马音', exact: true }).getByRole('menuitem', { name: '本地生成', exact: true }).click();
  await page.waitForFunction(() => /kimi.*no.*namae.*o.*yobu/.test([...document.querySelectorAll('.now-playing .amll-lyric-player [class*="rubyWord"]')].map(e => e.textContent).join(' ')), null, { timeout: 30000 });
  assert.equal(/wu\s*hou/.test(await playerText()), false);
  await page.waitForTimeout(250); await page.screenshot({ path: path.join(root, 'lyric-romaji.png') });
  rubyMenu = await openRuby();
  await rubyMenu.getByRole('menuitem', { name: '假名注音', exact: true }).click();
  await page.waitForFunction(() => { const text = [...document.querySelectorAll('.now-playing .amll-lyric-player [class*="rubyWord"]')].map(e => e.textContent); return text.includes('きみ') && text.includes('なまえ') && text.includes('よ'); });
  assert.equal(/kimi/.test(await rubyWords()), false);
  await page.waitForTimeout(250); await page.screenshot({ path: path.join(root, 'lyric-kana.png') });
  rubyMenu = await openRuby();
  await rubyMenu.getByRole('menuitem', { name: '不显示', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.now-playing .amll-lyric-player [class*="rubyWord"]'));
  // 译 → 在线译文: the lyric's own translation; turned off above for this song, so hidden until chosen again.
  assert.equal((await playerText()).includes('呼唤你的名字'), false);
  await page.getByRole('button', { name: '翻译', exact: true }).click();
  let translateItems = page.getByRole('menu', { name: '翻译', exact: true }); await translateItems.waitFor();
  assert.deepEqual((await menuLabels(translateItems)).slice(0, 2), ['不翻译', '在线译文']);
  await translateItems.getByRole('menuitem', { name: '在线译文', exact: true }).click();
  await lyricText('呼唤你的名字');
  assert.equal(await page.getByRole('button', { name: '翻译', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: '翻译', exact: true }).click();
  translateItems = page.getByRole('menu', { name: '翻译', exact: true }); await translateItems.waitFor();
  await translateItems.getByRole('menuitem', { name: '不翻译', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.now-playing .amll-lyric-player')?.textContent.includes('呼唤你的名字'));
  sources = await openSources();
  await sources.getByRole('menuitem', { name: 'AMLL TTML DB', exact: true }).click();
  await lyricText('午后在线歌词');
  // Unlabelled provider readings with clear Cantonese clues share the online/local submenu.
  if (await page.locator('.now-left .play-button[aria-label="暂停"]').count()) await page.locator('.now-left .play-button').click();
  await page.locator('.now-left input[aria-label="播放进度"]').fill('1');
  await page.locator('.now-left input[aria-label="播放进度"]').evaluate(element => element.blur());
  let cantoneseMenu = await openRuby();
  await cantoneseMenu.getByRole('menuitem', { name: '粤语（粤拼）', exact: true }).click();
  let cantoneseSources = page.getByRole('menu', { name: '粤语（粤拼）', exact: true });
  assert.deepEqual(await menuLabels(cantoneseSources), ['本地', '在线', '本地生成']);
  assert.equal(await cantoneseSources.getByRole('menuitem', { name: '本地', exact: true }).getAttribute('aria-disabled'), 'true');
  await cantoneseSources.getByRole('menuitem', { name: '在线', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: '注音', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.waitForFunction(async () => (await window.music.getLibrary()).tracks.find(t => t.title === '午后散步').lyricRuby === 'romaji-online');
  cantoneseMenu = await openRuby();
  await cantoneseMenu.getByRole('menuitem', { name: '粤语（粤拼）', exact: true }).click();
  cantoneseSources = page.getByRole('menu', { name: '粤语（粤拼）', exact: true });
  await cantoneseSources.getByRole('menuitem', { name: '本地生成', exact: true }).click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).tracks.find(t => t.title === '午后散步').lyricRuby === 'jyutping');
  cantoneseMenu = await openRuby();
  await cantoneseMenu.getByRole('menuitem', { name: '不显示', exact: true }).click();
  await page.waitForTimeout(250); await page.screenshot({ path: path.join(root, 'online-lyrics.png') });
  sources = await openSources();
  await sources.getByRole('menuitem', { name: '本地歌词', exact: true }).click();
  await lyricText('测试歌词第一句');
  // 原 / 简 / 繁: the lyric is rewritten by OpenCC, the choice and traditional standard persist.
  const scriptSwitch = page.getByRole('group', { name: '歌词写法', exact: true });
  await page.locator('.lyric-toolbar').hover();
  assert.equal(await scriptSwitch.getByRole('button', { name: '原', exact: true }).getAttribute('aria-pressed'), 'true');
  await scriptSwitch.getByRole('button', { name: '繁', exact: true }).click();
  await lyricText('測試歌詞第一句');
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.lyricScript === 't');
  await page.waitForTimeout(150); await page.screenshot({ path: path.join(root, 'lyric-script.png') });
  await page.locator('.lyric-toolbar').hover();
  await page.getByRole('button', { name: '选择繁体标准', exact: true }).click();
  await page.getByRole('menu', { name: '繁体标准', exact: true }).getByRole('menuitem', { name: '香港繁体', exact: true }).click();
  await page.waitForFunction(async () => { const s = (await window.music.getLibrary()).settings; return s.lyricScript === 't' && s.lyricVariant === 'hk'; });
  await lyricText('測試歌詞第一句');
  await page.locator('.lyric-toolbar').hover();
  await scriptSwitch.getByRole('button', { name: '原', exact: true }).click();
  await lyricText('测试歌词第一句');
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.lyricScript === 'o');
  // 译 / 音 only appear while the pointer is near the top-right corner.
  const toolsOpacity = () => page.locator('.lyric-ai-tools').evaluate(element => getComputedStyle(element).opacity);
  await page.mouse.move(300, 500); await page.waitForTimeout(300);
  assert.equal(await toolsOpacity(), '0');
  const near = await page.getByRole('button', { name: '播放队列', exact: true }).last().boundingBox();
  await page.mouse.move(near.x - 60, near.y + near.height / 2); await page.waitForTimeout(300);
  await page.locator('.lyric-ai-tools').evaluate(element => new Promise(resolve => { const check = () => getComputedStyle(element).opacity === '1' ? resolve() : requestAnimationFrame(check); check(); })); // fades in
  // ← / → move the current song by 5 seconds.
  await page.mouse.move(300, 500);
  const progressInput = page.locator('.now-left input[aria-label="播放进度"]');
  await progressInput.fill('3'); await progressInput.evaluate(element => element.blur());
  await page.waitForFunction(() => Number(document.querySelector('.now-left input[aria-label="播放进度"]').value) < 4.5);
  const at = await page.evaluate(() => Number(document.querySelector('.now-left input[aria-label="播放进度"]').value));
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(start => Number(document.querySelector('.now-left input[aria-label="播放进度"]').value) >= start + 4.5, at);
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(start => Number(document.querySelector('.now-left input[aria-label="播放进度"]').value) < start + 4, at);
  // 音: Cantonese Jyutping above each character, then on its own line (settings switch), then off.
  const rubyText = () => page.evaluate(() => [...document.querySelectorAll('.now-playing .amll-lyric-player [class*="rubyWord"]')].map(e => e.textContent).join(' '));
  await page.getByRole('button', { name: '注音', exact: true }).click();
  await page.getByRole('menu', { name: '注音', exact: true }).getByRole('menuitem', { name: '粤语（粤拼）', exact: true }).click();
  await page.getByRole('menu', { name: '粤语（粤拼）', exact: true }).getByRole('menuitem', { name: '本地生成', exact: true }).click();
  await page.waitForFunction(label => document.querySelector(`.now-playing button[aria-label="${label}"]`)?.getAttribute('aria-pressed') === 'true', '注音');
  await page.waitForFunction(() => /caak1.*si3.*go1.*ci4/.test([...document.querySelectorAll('.now-playing .amll-lyric-player [class*="rubyWord"]')].map(e => e.textContent).join(' ')));
  assert.equal(await page.getByRole('button', { name: '注音', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.waitForTimeout(250); await page.screenshot({ path: path.join(root, 'lyric-jyutping.png') });
  // Keep this song current through the settings detour (音 / 译 belong to the current song).
  if (await page.locator('.now-left .play-button[aria-label="暂停"]').count()) await page.locator('.now-left .play-button').click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /设置与关于/ }).click();
  // 音乐库: 歌曲名称 from file names, and 歌词源顺序 (arrows) are saved.
  await page.getByRole('tab', { name: '音乐库', exact: true }).click();
  await page.getByRole('combobox', { name: '歌曲名称', exact: true }).click();
  await page.getByRole('option', { name: '文件名', exact: true }).click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.titleSource === 'file');
  await page.getByRole('combobox', { name: '歌曲名称', exact: true }).click();
  await page.getByRole('option', { name: '标签中的标题', exact: true }).click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.titleSource === 'tag');
  await page.getByRole('button', { name: '下移 AMLL TTML DB', exact: true }).click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.lyricProviderOrder?.slice(0, 2).join() === 'lrcred,amll');
  assert.equal(await page.getByRole('button', { name: '上移 lrc.red', exact: true }).isDisabled(), true); // now first
  await page.getByRole('button', { name: '上移 AMLL TTML DB', exact: true }).click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.lyricProviderOrder?.[0] === 'amll');
  // 工具 → 歌词翻译 (second-to-last tab). 哔哩哔哩 Index-Translate is the default and needs no setup; its
  // model is picked from a list. A loopback stand-in (--translate-api) answers instead of the public API.
  const settingsTabs = await page.getByRole('tab').evaluateAll(tabs => tabs.map(tab => tab.textContent.trim()));
  assert.deepEqual(settingsTabs.slice(-2), ['工具', '关于']);
  await page.getByRole('tab', { name: '工具', exact: true }).click();
  const models = page.getByLabel('歌词翻译', { exact: true });
  const translateSettings = (await page.evaluate(() => window.music.getLibrary())).settings;
  assert.equal(translateSettings.translateProvider, 'bilibili');
  assert.equal(translateSettings.translateModel, 'Index-Translate-2B');
  assert.equal(await models.getByRole('combobox', { name: '翻译服务', exact: true }).textContent(), '哔哩哔哩 Index-Translate');
  await models.getByRole('combobox', { name: '翻译模型', exact: true }).click();
  assert.deepEqual(await page.getByRole('listbox', { name: '翻译模型' }).getByRole('option').evaluateAll(options => options.map(o => o.textContent.split(' ')[0])), ['2B', '9B', '35B-A3B']);
  await page.getByRole('option', { name: /^9B/ }).click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.translateModel === 'Index-Translate-9B');
  await models.getByText('可以使用 · Index-Translate-9B').waitFor();
  await models.getByRole('button', { name: '测试翻译', exact: true }).click();
  await page.getByText(/测试成功：EN 故事的小黄花/).waitFor();
  assert.ok(indexApi.requests.some(r => r.model === 'Index-Translate-9B' && r.temperature === 0 && r.chat_template_kwargs?.enable_thinking === false));
  await models.getByRole('combobox', { name: '翻译模型', exact: true }).click();
  await page.getByRole('option', { name: /^2B/ }).click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.translateModel === 'Index-Translate-2B');
  await models.scrollIntoViewIfNeeded(); await page.waitForTimeout(200); await page.screenshot({ path: path.join(root, 'translation-models.png') });
  // 小牛翻译 (the alternative): the key is saved (encrypted by the host) and never shown again; no request is made here.
  await models.getByRole('combobox', { name: '翻译服务', exact: true }).click();
  await page.getByRole('option', { name: '小牛翻译', exact: true }).click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.translateProvider === 'niutrans');
  await models.getByText('尚未填写 App ID 和 API Key').waitFor();
  await models.getByLabel('小牛翻译 App ID', { exact: true }).fill('smokeApp1');
  await models.getByLabel('小牛翻译 API Key', { exact: true }).fill('smokeKey2');
  await models.getByRole('button', { name: '保存', exact: true }).click();
  await models.getByText('已配置 · App ID smokeApp1').waitFor();
  assert.equal(await models.getByLabel('小牛翻译 API Key', { exact: true }).inputValue(), '');
  assert.equal(JSON.stringify(await page.evaluate(() => window.music.translateStatus())).includes('smokeKey2'), false);
  assert.equal((await readFile(path.join(root, 'data', 'niutrans-key.bin'))).includes('smokeKey2'), false);
  await page.waitForTimeout(200); await page.screenshot({ path: path.join(root, 'translation-niutrans.png') });
  await models.getByRole('combobox', { name: '翻译服务', exact: true }).click();
  await page.getByRole('option', { name: '哔哩哔哩 Index-Translate', exact: true }).click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.translateProvider === 'bilibili');
  await page.getByRole('tab', { name: '外观', exact: true }).click();
  const rubyBelow = page.getByRole('switch', { name: '注音另起一行', exact: true });
  assert.equal(await rubyBelow.getAttribute('aria-checked'), 'false');
  await rubyBelow.scrollIntoViewIfNeeded(); await rubyBelow.click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.lyricRubyBelow === true);
  await page.getByRole('button', { name: '关闭设置', exact: true }).click();
  await page.getByRole('button', { name: '打开歌词播放页', exact: true }).click();
  await lyricText('caak1 si3 go1 ci4 dai6 jat1 geoi3');
  assert.equal(await rubyText(), '');
  await page.getByRole('button', { name: '注音', exact: true }).click();
  await page.getByRole('menu', { name: '注音', exact: true }).getByRole('menuitem', { name: '不显示', exact: true }).click();
  await page.waitForFunction(label => document.querySelector(`.now-playing button[aria-label="${label}"]`)?.getAttribute('aria-pressed') !== 'true', '注音');
  await page.waitForFunction(() => !document.querySelector('.now-playing .amll-lyric-player [class*="rubyWord"]') && !document.querySelector('.now-playing .amll-lyric-player')?.textContent.includes('caak1'));
  // 译: 哔哩哔哩 Index-Translate (the chosen 2B model) translates every line.
  const translateMenu = async () => { await page.getByRole('button', { name: '翻译', exact: true }).click(); const menu = page.getByRole('menu', { name: '翻译', exact: true }); await menu.waitFor(); return menu; };
  let translation = await translateMenu();
  await page.waitForFunction(() => ![...document.querySelectorAll('[role=menu] [role=menuitem]')].some(item => item.textContent.includes('检查中')));
  // The menu grows once each target's state is known; it is kept inside the window.
  await page.waitForTimeout(100);
  assert.ok(await translation.evaluate(menu => { const box = menu.getBoundingClientRect(); return box.right <= innerWidth && box.left >= 0; }), '译 menu left the window');
  assert.equal(await translation.getByRole('menuitem', { name: '翻译成中文', exact: true }).getAttribute('aria-disabled'), 'true'); // the lyric is already Chinese
  await translation.getByRole('menuitem', { name: '翻译成英文', exact: true }).click();
  await page.waitForFunction(label => document.querySelector(`.now-playing button[aria-label="${label}"]`)?.getAttribute('aria-pressed') === 'true', '翻译');
  await lyricText('EN 测试歌词第一句');
  assert.ok(indexApi.requests.some(r => r.model === 'Index-Translate-2B' && r.messages[0].content.startsWith('请将以下中文文本翻译为英语') && r.messages[0].content.includes('测试歌词第二句')));
  assert.equal(await page.getByRole('button', { name: '翻译', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.waitForTimeout(250); await page.screenshot({ path: path.join(root, 'lyric-translate.png') });
  translation = await translateMenu();
  await translation.getByRole('menuitem', { name: '不翻译', exact: true }).click();
  await page.waitForFunction(label => document.querySelector(`.now-playing button[aria-label="${label}"]`)?.getAttribute('aria-pressed') !== 'true', '翻译');
  await page.waitForFunction(() => !document.querySelector('.now-playing .amll-lyric-player')?.textContent.includes('EN 测试'));
  // 音 / 译 belong to the current song: another song starts with both off.
  translation = await translateMenu();
  await translation.getByRole('menuitem', { name: '翻译成英文', exact: true }).click();
  await page.getByRole('button', { name: '注音', exact: true }).click();
  await page.getByRole('menu', { name: '注音', exact: true }).getByRole('menuitem', { name: '粤语（粤拼）', exact: true }).click();
  await page.getByRole('menu', { name: '粤语（粤拼）', exact: true }).getByRole('menuitem', { name: '本地生成', exact: true }).click();
  await page.waitForFunction(label => document.querySelector(`.now-playing button[aria-label="${label}"]`)?.getAttribute('aria-pressed') === 'true', '翻译');
  await page.waitForFunction(label => document.querySelector(`.now-playing button[aria-label="${label}"]`)?.getAttribute('aria-pressed') === 'true', '注音');
  // Hold the next song's lyric responses: the preceding song must disappear immediately,
  // including its locally generated ruby, without waiting for either request to finish.
  await page.evaluate(() => {
    const original = window.music, pending = [];
    const defer = run => new Promise((resolve, reject) => pending.push(() => run().then(resolve, reject)));
    window.music = { ...original,
      lyrics: id => defer(() => original.lyrics(id)),
      onlineLyrics: (id, refresh) => defer(() => original.onlineLyrics(id, refresh)),
    };
    window.__releaseSongLyrics = () => { window.music = original; pending.forEach(run => run()); };
  });
  await page.locator('.now-left').getByRole('button', { name: '下一首', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.now-title h2')?.textContent !== '午后散步');
  await page.waitForFunction(() => !document.querySelector('.now-playing .amll-lyric-player'));
  assert.equal(await page.locator('.now-playing button[aria-label="注音"][aria-pressed="true"]').count(), 0);
  await page.evaluate(() => window.__releaseSongLyrics());
  await page.waitForFunction(label => document.querySelector(`.now-playing button[aria-label="${label}"]`)?.getAttribute('aria-pressed') !== 'true', '翻译');
  await page.waitForFunction(label => document.querySelector(`.now-playing button[aria-label="${label}"]`)?.getAttribute('aria-pressed') !== 'true', '注音');
  assert.equal(await page.evaluate(() => document.querySelector('.now-playing .amll-lyric-player')?.textContent.includes('EN ') ?? false), false);
  // With no local or online source reading, selecting Cantonese generates it directly.
  await page.waitForFunction(() => !!document.querySelector('.now-playing .amll-lyric-player'));
  const generatedOnlyMenu = await openRuby();
  const generatedOnlyItem = generatedOnlyMenu.getByRole('menuitem', { name: '粤语（粤拼）', exact: true });
  assert.equal(await generatedOnlyItem.getAttribute('aria-haspopup'), null);
  await generatedOnlyItem.click();
  await page.waitForFunction(() => document.querySelector('.now-playing button[aria-label="注音"]')?.getAttribute('aria-pressed') === 'true');
  const resetGeneratedMenu = await openRuby();
  await resetGeneratedMenu.getByRole('menuitem', { name: '不显示', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '播放 午后散步', exact: true }).click();
  // Returning to the song and reloading the bundled page restore its saved ruby choice.
  await page.waitForFunction(async () => (await window.music.getLibrary()).tracks.find(t => t.title === '午后散步').lyricRuby === 'jyutping');
  await page.getByRole('button', { name: '打开歌词播放页', exact: true }).click();
  await lyricText('caak1 si3 go1 ci4 dai6 jat1 geoi3');
  await page.reload();
  await page.getByRole('button', { name: '播放 午后散步', exact: true }).click();
  await page.getByRole('button', { name: '打开歌词播放页', exact: true }).click();
  await lyricText('caak1 si3 go1 ci4 dai6 jat1 geoi3');
  assert.equal(await page.getByRole('button', { name: '注音', exact: true }).getAttribute('aria-pressed'), 'true');
  let restoredRuby = await openRuby();
  await restoredRuby.getByRole('menuitem', { name: '不显示', exact: true }).click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).tracks.find(t => t.title === '午后散步').lyricRuby === '');
  await page.reload();
  await page.getByRole('button', { name: '播放 午后散步', exact: true }).click();
  await page.getByRole('button', { name: '打开歌词播放页', exact: true }).click();
  await lyricText('测试歌词第一句');
  assert.equal(await page.getByRole('button', { name: '注音', exact: true }).getAttribute('aria-pressed'), 'false');
  await page.keyboard.press('Escape');
  // Disabling one provider drops it from the sources.
  await page.getByRole('button', { name: /设置与关于/ }).click();
  await page.getByRole('tab', { name: '音乐库', exact: true }).click();
  const lrclibSwitch = page.getByRole('switch', { name: 'LRCLIB', exact: true });
  assert.equal(await lrclibSwitch.getAttribute('aria-checked'), 'true');
  await lrclibSwitch.scrollIntoViewIfNeeded(); await lrclibSwitch.click();
  await page.waitForFunction(async () => !(await window.music.getLibrary()).settings.lyricProviders.includes('lrclib'));
  assert.deepEqual(await page.evaluate(async () => { const t = (await window.music.getLibrary()).tracks.find(x => x.title === '午后散步'); return (await window.music.onlineLyrics(t.id)).map(r => r.provider).sort(); }), ['amll', 'lrcred']);
  await lrclibSwitch.click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.lyricProviders.includes('lrclib'));
  // Online translation / 罗马音 / 粤拼 defaults: each on, switched and persisted on its own.
  for (const [label, key] of [['默认显示在线译文', 'onlineTranslation'], ['默认显示在线罗马音', 'onlineRomaji'], ['默认显示在线粤拼', 'onlineJyutping']]) {
    const toggle = page.getByRole('switch', { name: label, exact: true });
    assert.equal(await toggle.getAttribute('aria-checked'), 'true');
    await toggle.scrollIntoViewIfNeeded(); await toggle.click();
    await page.waitForFunction(k => window.music.getLibrary().then(l => l.settings[k] === false), key);
  }
  await page.getByRole('switch', { name: '默认显示在线罗马音', exact: true }).click();
  await page.waitForFunction(async () => { const s = (await window.music.getLibrary()).settings; return s.onlineRomaji === true && s.onlineTranslation === false && s.onlineJyutping === false; });
  // The saved 'off' choice overrides the online romanization default; translation follows its default.
  await page.getByRole('button', { name: '关闭设置', exact: true }).click();
  await page.getByRole('button', { name: '打开歌词播放页', exact: true }).click();
  await lyricText('测试歌词第一句');
  sources = await openSources();
  await sources.getByRole('menuitem', { name: 'lrc.red', exact: true }).click();
  await lyricText('君の名前を呼ぶ');
  assert.equal(await page.getByRole('button', { name: '注音', exact: true }).getAttribute('aria-pressed'), 'false');
  const savedOffMenu = await openRuby();
  await savedOffMenu.getByRole('menuitem', { name: '罗马音', exact: true }).click();
  await page.getByRole('menu', { name: '罗马音', exact: true }).getByRole('menuitem', { name: '在线', exact: true }).click();
  await page.waitForFunction(() => /wu[\s\S]*hou/.test(document.querySelector('.now-playing .amll-lyric-player')?.textContent ?? ''));
  assert.equal((await playerText()).includes('呼唤你的名字'), false);
  sources = await openSources();
  await sources.getByRole('menuitem', { name: '本地歌词', exact: true }).click();
  await lyricText('测试歌词第一句');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /设置与关于/ }).click();
  await page.getByRole('tab', { name: '音乐库', exact: true }).click();
  for (const label of ['默认显示在线译文', '默认显示在线粤拼']) await page.getByRole('switch', { name: label, exact: true }).click();
  await page.waitForFunction(async () => { const s = (await window.music.getLibrary()).settings; return s.onlineTranslation && s.onlineRomaji && s.onlineJyutping; });
  assert.equal((await page.evaluate(() => window.music.lyricsStatus())).appleToken, false);
  // The Apple Music token is stored DPAPI-encrypted and read back (binary file, not text).
  assert.equal((await page.evaluate(() => window.music.setAppleToken('smoke-token'))).appleToken, true);
  assert.equal((await page.evaluate(() => window.music.lyricsStatus())).appleToken, true);
  assert.equal((await page.evaluate(() => window.music.setAppleToken(''))).appleToken, false);
  await page.getByRole('button', { name: '关闭设置', exact: true }).click();  // Turning the setting off stops online lookups.
  await page.getByRole('button', { name: /设置与关于/ }).click();
  await page.getByRole('tab', { name: '音乐库', exact: true }).click();
  const onlineSwitch = page.getByRole('switch', { name: '在线歌词', exact: true });
  assert.equal(await onlineSwitch.getAttribute('aria-checked'), 'true');
  await onlineSwitch.click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.onlineLyrics === false);
  assert.deepEqual(await page.evaluate(async () => { const t = (await window.music.getLibrary()).tracks.find(x => x.title === '写给明天'); return window.music.onlineLyrics(t.id); }), []);
  await onlineSwitch.click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.onlineLyrics === true);
  await page.getByRole('button', { name: '关闭设置', exact: true }).click();
  await page.getByRole('button', { name: /设置与关于/ }).click();
  await page.getByRole('tab', { name: '外观', exact: true }).click();
  await page.getByRole('combobox', { name: '应用主题', exact: true }).focus();
  await page.keyboard.press('ArrowDown');
  await page.getByRole('listbox', { name: '应用主题', exact: true }).waitFor();
  await page.waitForTimeout(180);
  await page.screenshot({ path: path.join(root, 'drawn-select-dark.png') });
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog', { name: '设置与关于', exact: true }).isVisible(), true);
  await page.getByRole('combobox', { name: '应用主题', exact: true }).click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  // Lyric typography: system fonts come from the native host and restyle the mounted AMLL player.
  const lyricStyle = () => page.evaluate(() => {
    const player = getComputedStyle(document.querySelector('.amll-lyric-player'));
    return { family: player.fontFamily, weight: player.fontWeight, size: parseFloat(player.fontSize) };
  });
  const lyricBefore = await lyricStyle();
  const fontList = await page.evaluate(() => window.music.fonts());
  assert.ok(fontList.length > 0 && fontList.some(font => font.family === 'Segoe UI'));
  await page.waitForFunction(() => !document.querySelector('[aria-label="歌词字体"]')?.textContent.includes('正在读取'));
  // The drawn Select closes on outside scrolling, so bring each trigger into view before opening it.
  const pick = async (name, option) => {
    const trigger = page.getByRole('combobox', { name, exact: true });
    await trigger.scrollIntoViewIfNeeded(); await page.waitForTimeout(60);
    await trigger.click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  await pick('歌词字体', 'Segoe UI');
  await pick('歌词粗细', '粗 · 700');
  await pick('歌词大小', '120%');
  await page.waitForFunction(async () => {
    const { settings } = await window.music.getLibrary();
    return settings.lyricFont === 'Segoe UI' && settings.lyricWeight === 700 && settings.lyricScale === 1.2;
  });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.amll-lyric-player')).fontWeight === '700');
  const lyricAfter = await lyricStyle();
  assert.match(lyricAfter.family, /^"?Segoe UI"?,/);
  assert.equal(lyricAfter.weight, '700');
  assert.ok(Math.abs(lyricAfter.size / lyricBefore.size - 1.2) < .01, `lyric size ${lyricBefore.size} -> ${lyricAfter.size}`);
  const preview = await page.getByLabel('歌词字体预览').evaluate(element => getComputedStyle(element.querySelector('span')).fontWeight);
  assert.equal(preview, '700');
  await page.screenshot({ path: path.join(root, 'lyric-typography-settings.png') });
  for (const [name, option] of [['歌词字体', '默认 · 跟随应用'], ['歌词粗细', '默认'], ['歌词大小', '默认 · 100%']]) await pick(name, option);

  await page.waitForFunction(async () => {
    const { settings } = await window.music.getLibrary();
    return settings.lyricFont === '' && settings.lyricWeight === 0 && settings.lyricScale === 1;
  });
  await page.waitForFunction(before => { const style = getComputedStyle(document.querySelector('.amll-lyric-player')); return style.fontWeight === before.weight && style.fontFamily === before.family && parseFloat(style.fontSize) === before.size; }, lyricBefore);
  await page.getByRole('tab', { name: '音乐库', exact: true }).click();
  await page.waitForTimeout(100); // the tab opens scrolled to its top; that scroll would close a tip opened before it
  await page.locator('.folder-list span').first().hover();
  await page.getByRole('tooltip').filter({ hasText: 'songs' }).waitFor();
  assert.equal(await page.getByRole('tooltip').getAttribute('data-theme'), 'light');
  const nestedFolder = page.locator('.folder-list>div').filter({ hasText: 'nested' });
  await nestedFolder.getByRole('button', { name: /^移除文件夹 / }).click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).folders.length === 1);
  assert.equal((await page.evaluate(() => window.music.getLibrary())).tracks.length, 3);
  await page.getByRole('tab', { name: '外观', exact: true }).click();
  await page.getByRole('combobox', { name: '原生标题栏', exact: true }).click();
  await page.getByRole('option', { name: 'Windows 系统标题栏', exact: true }).click();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.titleBar === 'system');
  await page.screenshot({ path: path.join(root, 'system-caption-settings.png') });
  await page.getByRole('combobox', { name: '原生标题栏', exact: true }).click();
  await page.getByRole('option', { name: 'WebView2 沉浸式', exact: true }).click();
  await page.locator('.web-caption').waitFor();
  await page.waitForFunction(async () => (await window.music.getLibrary()).settings.titleBar === 'webview2');
  await page.evaluate(() => window.music.windowCommand('maximize'));
  await page.waitForFunction(() => document.querySelector('.web-caption button[aria-label="最大化或还原窗口"]')?.getAttribute('data-tooltip') === '向下还原');
  await page.evaluate(() => window.music.windowCommand('maximize'));
  await page.waitForFunction(() => document.querySelector('.web-caption button[aria-label="最大化或还原窗口"]')?.getAttribute('data-tooltip') === '最大化');
  assert.equal(await page.locator('select').count(), 0);
  await page.screenshot({ path: path.join(root, 'webview-caption-settings.png') });
  await page.getByRole('button', { name: '关闭设置', exact: true }).click();
  await page.locator('.settings-modal').waitFor({ state: 'detached' });
  await page.screenshot({ path: path.join(root, 'webview-caption.png') });
  // The immersive playback page paints behind the transparent WebView2 caption.
  await page.getByRole('button', { name: '打开歌词播放页', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.now-playing')?.getAttribute('data-open') === 'true');
  await page.waitForTimeout(650);
  assert.equal(await page.locator('.now-playing').evaluate(element => Math.round(element.getBoundingClientRect().top)), 0);
  assert.equal(await page.locator('.web-caption').evaluate(element => getComputedStyle(element).backgroundColor), 'rgba(0, 0, 0, 0)');
  await page.screenshot({ path: path.join(root, 'webview-caption-immersive.png') });
  // The real cursor may be outside the window, which hides the caption and the page's header; moving over the page brings them back.
  await page.mouse.move(400, 300);
  await page.waitForFunction(() => !document.querySelector('.now-playing[data-away]') && !document.querySelector('.web-caption.away'));
  await page.getByRole('button', { name: '收起播放页', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.now-playing')?.getAttribute('data-open') === 'false');
  await page.getByRole('button', { name: /设置与关于/ }).click();
  await page.getByRole('combobox', { name: '原生标题栏', exact: true }).click();
  await page.getByRole('option', { name: 'Direct2D 自绘', exact: true }).click();
  await page.getByRole('tab', { name: '音乐库', exact: true }).click();
  // A previous image error must not suppress a repaired cover with the same MIME.
  const failedArtworkSource = await page.locator('.track-row img').first().evaluate(img => {
    const source = img.src; img.dispatchEvent(new Event('error')); return source;
  });
  await page.waitForFunction(source => !Array.from(document.querySelectorAll('.track-row img')).some(img => img.src === source), failedArtworkSource);
  await writeFile(path.join(root, 'songs', 'folder.jpg'), coverBitmap(0xabcdef));
  await page.evaluate(() => {
    const original = window.music;
    window.__metadataEvents = [];
    original.onMetadata(tracks => window.__metadataEvents.push(...tracks));
    window.music = { ...original, rescan: async () => {
      const result = await original.rescan();
      window.__quickImport = result;
      return result;
    } };
  });
  await page.getByRole('button', { name: '重新扫描', exact: true }).click();
  await page.waitForFunction(() => window.__quickImport?.library.tracks.length === 3);
  assert.equal(await page.evaluate(() => window.__quickImport.library.tracks.every(track => track.metadataPending)), true);
  await page.waitForFunction(() => new Set(window.__metadataEvents.filter(track => !track.metadataPending).map(track => track.id)).size === 3);
  await page.waitForFunction(async () => (await window.music.getLibrary()).tracks.every(track => !track.metadataPending));
  const refreshedArtwork = (await page.evaluate(() => window.music.getLibrary())).tracks;
  assert.equal(refreshedArtwork.every(track => track.coverRevision !== initialArtwork.find(old => old.id === track.id).coverRevision), true);
  assert.equal((await page.evaluate(() => window.music.getLibrary())).folders.length, 1);
  await page.getByRole('button', { name: '关闭设置', exact: true }).click();
  await page.waitForFunction(tracks => tracks.every(track => Array.from(document.querySelectorAll('.track-row img')).some(img => img.src.endsWith(`${track.id}?v=${track.coverHash || track.coverRevision}`) && img.complete && img.naturalWidth === 2)), refreshedArtwork);
  // A warm scan keeps artwork URLs and cached bytes stable.
  const cachedCoverFiles = await Promise.all(refreshedArtwork.map(track => readFile(path.join(root, 'data', `${track.id}.cover`))));
  await page.locator('.track-row img').first().evaluate(img => img.dispatchEvent(new Event('error')));
  await page.waitForFunction(() => document.querySelectorAll('.track-row img').length === 2);
  await page.evaluate(() => { window.__metadataEvents = []; });
  await page.getByRole('button', { name: /设置与关于/ }).click();
  await page.getByRole('tab', { name: '音乐库', exact: true }).click();
  await page.getByRole('button', { name: '重新扫描', exact: true }).click();
  await page.waitForFunction(() => new Set(window.__metadataEvents.filter(track => !track.metadataPending).map(track => track.id)).size === 3);
  const warmArtwork = (await page.evaluate(() => window.music.getLibrary())).tracks;
  await page.getByRole('button', { name: '关闭设置', exact: true }).click();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.track-row img')).filter(img => img.complete && img.naturalWidth === 2).length === 3);
  assert.equal(warmArtwork.every(track => track.coverRevision === refreshedArtwork.find(previous => previous.id === track.id).coverRevision && track.coverHash === refreshedArtwork.find(previous => previous.id === track.id).coverHash), true);
  for (const [index, track] of refreshedArtwork.entries()) assert.deepEqual(await readFile(path.join(root, 'data', `${track.id}.cover`)), cachedCoverFiles[index]);
  const security = await page.evaluate(async () => {
    let blocked = false; try { await fetch('https://example.com'); } catch { blocked = true; }
    const id = 987654;
    const response = new Promise(resolve => {
      const handler = e => { if (e.data?.id === id) { window.chrome.webview.removeEventListener('message', handler); resolve(!!e.data.error); } };
      window.chrome.webview.addEventListener('message', handler);
    });
    window.chrome.webview.postMessage({ id, method: 'eval', params: { code: '1+1' } });
    return { blocked, rejected: await response, node: typeof window.require, host: typeof window.chrome.webview.postMessage };
  });
  assert.equal(security.blocked, true); assert.equal(security.rejected, true); assert.equal(security.node, 'undefined'); assert.equal(security.host, 'function');
  const library = await page.evaluate(() => window.music.getLibrary());
  assert.equal(library.tracks.length, 3); assert.equal(library.settings.titleBar, 'direct2d'); assert.equal(library.settings.theme, 'light');
  const saved = JSON.parse(await readFile(path.join(root, 'data', 'library.json'), 'utf8'));
  assert.equal(saved.favorites.length, 1); assert.equal(saved.playlists[0].trackIds.length, 1); assert.deepEqual(errors, []);
  assert.equal(await page.locator('[title]').count(), 0);
  // A local TTML's own reading is a third, distinct source alongside online and generated.
  await writeFile(path.join(root, 'songs', '午后散步.ttml'), cantoneseTtml.replaceAll('午后在线歌词', '测试歌词第一句').replace('<tt xmlns=', '<tt xmlns:itunes="http://music.apple.com/lyric-ttml-internal" xmlns='));
  await page.reload();
  await page.getByRole('button', { name: '播放 午后散步', exact: true }).click();
  await page.getByRole('button', { name: '打开歌词播放页', exact: true }).click();
  await page.locator('.now-left .play-button[aria-label="暂停"]').click();
  await page.waitForFunction(() => document.querySelector('.lyric-source-button')?.textContent.includes('4 个来源'));
  let localReadingMenu = await openRuby();
  await localReadingMenu.getByRole('menuitem', { name: '粤语（粤拼）', exact: true }).click();
  let allReadingSources = page.getByRole('menu', { name: '粤语（粤拼）', exact: true });
  assert.notEqual(await allReadingSources.getByRole('menuitem', { name: '本地', exact: true }).getAttribute('aria-disabled'), 'true');
  await allReadingSources.getByRole('menuitem', { name: '本地', exact: true }).click();
  await page.waitForFunction(async () => { const t = (await window.music.getLibrary()).tracks.find(t => t.title === '午后散步'); return t.lyricPreference === 'local' && t.lyricRuby === 'romaji-online'; });
  await lyricText('测试歌词第一句');
  localReadingMenu = await openRuby();
  await localReadingMenu.getByRole('menuitem', { name: '粤语（粤拼）', exact: true }).click();
  allReadingSources = page.getByRole('menu', { name: '粤语（粤拼）', exact: true });
  await allReadingSources.getByRole('menuitem', { name: '在线', exact: true }).click();
  await page.waitForFunction(async () => { const t = (await window.music.getLibrary()).tracks.find(t => t.title === '午后散步'); return t.lyricPreference === 'amll' && t.lyricRuby === 'romaji-online'; });
  await lyricText('午后在线歌词');
  await page.keyboard.press('Escape');
  // 编辑标签: the form writes the file's tags, the library reads them back, and invalid input is held in the form.
  await page.getByRole('button', { name: '音乐库 3', exact: true }).click();
  await page.locator('.track-row', { hasText: '夜色温柔' }).click({ button: 'right' });
  await page.getByRole('menu', { name: '夜色温柔 歌曲菜单', exact: true }).getByRole('menuitem', { name: '编辑标签…', exact: true }).click();
  const tagDialog = page.getByRole('dialog', { name: '编辑标签', exact: true });
  await tagDialog.and(page.locator('[aria-busy="false"]')).waitFor();
  await tagDialog.getByLabel('标题', { exact: true }).fill('夜色温柔');
  await tagDialog.getByLabel('歌手', { exact: true }).fill('测试歌手 / 合唱');
  await tagDialog.getByLabel(/^年份/).fill('明年');
  assert.equal(await tagDialog.getByRole('button', { name: '保存', exact: true }).isDisabled(), true);
  await tagDialog.getByLabel(/^年份/).fill('2024');
  await tagDialog.getByLabel('音轨', { exact: true }).fill('2/9');
  await page.waitForTimeout(120); await page.screenshot({ path: path.join(root, 'tag-editor.png') });
  await tagDialog.getByRole('button', { name: '保存', exact: true }).click();
  await tagDialog.waitFor({ state: 'detached' });
  await page.waitForFunction(async () => { const t = (await window.music.getLibrary()).tracks.find(t => t.title === '夜色温柔'); return t.artist === '测试歌手 / 合唱' && t.year === 2024 && t.trackNumber === 2 && !t.metadataPending; });
  await page.locator('.track-row', { hasText: '测试歌手 / 合唱' }).waitFor();
  const nightId = (await page.evaluate(() => window.music.getLibrary())).tracks.find(t => t.title === '夜色温柔').id;
  assert.deepEqual((await page.evaluate(id => window.music.readTags([id]), nightId))[0].fields.trackNumber, '2/9');
  // The song in the player (its file open in the decoder) can be edited too.
  const walkId = (await page.evaluate(() => window.music.getLibrary())).tracks.find(t => t.title === '午后散步').id;
  const walkEdit = await page.evaluate(id => window.music.writeTags([{ id, fields: { album: '播放中专辑' } }], 'keep'), walkId);
  assert.equal(walkEdit.failed.length, 0); assert.equal(walkEdit.tracks[0].album, '播放中专辑');
  for (const bad of [[[{ id: walkId, fields: { lyrics: 'x' } }], 'keep'], [[{ id: 'not-a-track', fields: { album: 'x' } }], 'keep'], [[{ id: walkId, fields: {} }], { token: 'stale' }], [[{ id: walkId, fields: { year: 'soon' } }], 'keep'], [[{ id: walkId, fields: {} }, { id: walkId, fields: {} }], 'keep']])
    assert.equal(await page.evaluate(args => window.music.writeTags(...args).then(() => 'resolved', error => error.message), bad) === 'resolved', false);
  // Several songs: only typed fields are written; fields that differ stay as they were.
  await page.locator('.track-row', { hasText: '夜色温柔' }).click();
  await page.keyboard.press('Control+A');
  await page.locator('.track-row', { hasText: '夜色温柔' }).click({ button: 'right' });
  await page.getByRole('menu', { name: '已选 3 首歌曲菜单', exact: true }).getByRole('menuitem', { name: '编辑 3 首的标签…', exact: true }).click();
  await tagDialog.and(page.locator('[aria-busy="false"]')).waitFor();
  assert.equal(await tagDialog.getByLabel('标题', { exact: true }).getAttribute('placeholder'), '多个值');
  await tagDialog.getByLabel(/^流派/).fill('流行');
  await tagDialog.getByRole('button', { name: '保存', exact: true }).click();
  await tagDialog.waitFor({ state: 'detached' });
  const batchTags = await page.evaluate(async () => window.music.readTags((await window.music.getLibrary()).tracks.map(t => t.id)));
  assert.equal(batchTags.every(t => t.fields.genre === '流行'), true);
  assert.equal(batchTags.find(t => t.id === nightId).fields.title, '夜色温柔');
  assert.equal(batchTags.find(t => t.id === walkId).fields.title, '');
  assert.equal(batchTags.find(t => t.id === walkId).fields.album, '播放中专辑');
  // 工具: 查找替换, 转为简体 and 按标签重命名 in one save; the lyric file named after the song moves with it.
  await page.locator('.track-row', { hasText: '夜色温柔' }).click();
  await page.locator('.track-row', { hasText: '夜色温柔' }).click({ button: 'right' });
  await page.getByRole('menu', { name: '夜色温柔 歌曲菜单', exact: true }).getByRole('menuitem', { name: '编辑标签…', exact: true }).click();
  await tagDialog.and(page.locator('[aria-busy="false"]')).waitFor();
  const openTool = async (name, submenu) => {
    await tagDialog.getByRole('button', { name: '工具', exact: true }).click();
    const menu = page.getByRole('menu', { name: '标签工具', exact: true });
    if (submenu) { await menu.getByRole('menuitem', { name, exact: true }).hover(); await page.getByRole('menu', { name, exact: true }).getByRole('menuitem', { name: submenu, exact: true }).click(); }
    else await menu.getByRole('menuitem', { name, exact: true }).click();
    await menu.waitFor({ state: 'detached' });
  };
  await openTool('查找替换…');
  await tagDialog.getByRole('textbox', { name: '查找', exact: true }).fill('合唱');
  await tagDialog.getByRole('textbox', { name: '替换为', exact: true }).fill('伴唱');
  await tagDialog.getByRole('button', { name: '替换', exact: true }).click();
  assert.equal(await tagDialog.getByLabel('歌手', { exact: true }).inputValue(), '测试歌手 / 伴唱');
  assert.equal(await tagDialog.locator('label.tag-field[data-changed]').count(), 1);
  await tagDialog.getByLabel('专辑', { exact: true }).fill('後來');
  await openTool('转为简体');
  await page.waitForFunction(() => document.querySelector('#tag-album')?.value === '后来');
  assert.equal(await tagDialog.getByLabel('标题', { exact: true }).inputValue(), '夜色温柔');
  await openTool('按标签重命名文件…');
  await tagDialog.getByRole('textbox', { name: '新文件名规则', exact: true }).fill('{音轨} - {标题}');
  await tagDialog.locator('.tag-tool-preview', { hasText: '02 - 夜色温柔' }).waitFor();
  await page.waitForTimeout(120); await page.screenshot({ path: path.join(root, 'tag-tools.png') });
  await tagDialog.getByRole('button', { name: '保存', exact: true }).click();
  await tagDialog.waitFor({ state: 'detached' });
  await page.waitForFunction(async id => { const t = (await window.music.getLibrary()).tracks.find(t => t.id === id); return t.path.endsWith('02 - 夜色温柔.wav') && t.artist === '测试歌手 / 伴唱' && t.album === '后来'; }, nightId);
  assert.equal((await readFile(path.join(root, 'songs', '02 - 夜色温柔.wav'))).length > 44, true);
  assert.equal((await readFile(path.join(root, 'songs', '02 - 夜色温柔.ttml'), 'utf8')).includes('你好'), true);
  await assert.rejects(readFile(path.join(root, 'songs', '夜色温柔.wav')));
  assert.equal((await page.evaluate(id => window.music.lyrics(id), nightId)).source, '02 - 夜色温柔.ttml');
  const badRename = await page.evaluate(id => window.music.renameTracks([{ id, name: 'a/b' }]), walkId);
  assert.equal(badRename.failed.length, 1); assert.equal(badRename.tracks.length, 0);
  assert.equal(await page.evaluate(() => window.music.renameTracks([{ id: 'not-a-track', name: 'x' }]).then(() => 'resolved', () => 'rejected')), 'rejected');
  // 在线查找: results with a thumbnail; a click fills the form and takes the cover, saved like any edit.
  await page.locator('.track-row', { hasText: '夜色温柔' }).click({ button: 'right' });
  await page.getByRole('menu', { name: '夜色温柔 歌曲菜单', exact: true }).getByRole('menuitem', { name: '编辑标签…', exact: true }).click();
  await tagDialog.and(page.locator('[aria-busy="false"]')).waitFor();
  await tagDialog.getByRole('button', { name: '在线查找', exact: true }).click();
  const found = tagDialog.getByRole('option').filter({ hasText: '在线专辑' });
  await found.waitFor();
  assert.equal(await found.innerText().then(text => text.includes('网易云') && text.includes('2020') && text.includes('#5')), true);
  await found.locator('.tag-online-thumb img').waitFor();
  await page.waitForTimeout(120); await page.screenshot({ path: path.join(root, 'tag-online.png') });
  // However tall the form grows, 保存 stays inside the window and the fields scroll.
  const fits = await page.evaluate(async () => {
    const body = document.querySelector('.tag-editor-body'), spacer = document.createElement('div');
    spacer.style.height = '2000px'; body.append(spacer); await new Promise(requestAnimationFrame);
    const save = [...document.querySelectorAll('.tag-editor-footer button')].pop().getBoundingClientRect(), form = document.querySelector('form.tag-editor').getBoundingClientRect();
    body.scrollTop = 500; const scrolled = body.scrollTop > 0;
    spacer.remove(); body.scrollTop = 0;
    return { save: save.bottom <= innerHeight && save.height > 0, form: form.top >= 0 && form.bottom <= innerHeight, scrolled };
  });
  assert.deepEqual(fits, { save: true, form: true, scrolled: true });
  // 仅用封面: the cover changes, the fields do not.
  await found.hover();
  await found.getByRole('button', { name: '仅用 夜色温柔 的封面', exact: true }).click();
  await tagDialog.locator('.tag-cover img[src^="data:image/png"]').waitFor();
  assert.equal(await tagDialog.getByLabel('专辑', { exact: true }).inputValue(), '后来');
  assert.equal(await tagDialog.locator('label.tag-field[data-changed]').count(), 0);
  await found.click();
  await page.waitForFunction(() => document.querySelector('#tag-album')?.value === '在线专辑' && document.querySelector('#tag-year')?.value === '2020' && document.querySelector('#tag-trackNumber')?.value === '5');
  await tagDialog.locator('.tag-cover img[src^="data:image/png"]').waitFor();
  await tagDialog.getByRole('button', { name: '保存', exact: true }).click();
  await tagDialog.waitFor({ state: 'detached' });
  await page.waitForFunction(async id => { const t = (await window.music.getLibrary()).tracks.find(t => t.id === id); return t.album === '在线专辑' && t.year === 2020 && t.trackNumber === 5 && t.coverSource === 'embedded'; }, nightId);
  // 更换封面 (right-click): a cover written alone; the song's tags stay as they were.
  const walkBefore = (await page.evaluate(id => window.music.readTags([id]), walkId))[0];
  const coverOnly = await page.evaluate(async ({ walkId, nightId }) => {
    const { results } = await window.music.onlineTags(nightId, { title: '夜色温柔', artist: '', album: '' });
    const picked = await window.music.onlineCover(results[0].key, 'full');
    return window.music.writeTags([{ id: walkId, fields: {} }], { token: picked.token });
  }, { walkId, nightId });
  assert.equal(coverOnly.failed.length, 0); assert.equal(coverOnly.tracks[0].coverSource, 'embedded');
  const walkAfter = (await page.evaluate(id => window.music.readTags([id]), walkId))[0];
  assert.deepEqual(walkAfter.fields, walkBefore.fields); assert.equal(walkAfter.cover, true);
  // Old keys expire with a new lookup; the switch in 设置 turns lookups off.
  assert.equal(await page.evaluate(() => window.music.onlineCover('0:0', 'full').then(() => 'resolved', () => 'rejected')), 'rejected');
  await page.evaluate(() => window.music.update({ settings: { onlineTags: false } }));
  assert.equal(await page.evaluate(id => window.music.onlineTags(id, { title: '夜色温柔', artist: '', album: '' }).then(() => 'resolved', () => 'rejected'), nightId), 'rejected');
  await page.evaluate(() => window.music.update({ settings: { onlineTags: true } }));
  // 从文件名填写 in a batch fills each song from its own file name; cancelling writes nothing.
  await page.locator('.track-row', { hasText: '夜色温柔' }).click();
  await page.keyboard.press('Control+A');
  await page.locator('.track-row', { hasText: '夜色温柔' }).click({ button: 'right' });
  await page.getByRole('menu', { name: '已选 3 首歌曲菜单', exact: true }).getByRole('menuitem', { name: '编辑 3 首的标签…', exact: true }).click();
  await tagDialog.and(page.locator('[aria-busy="false"]')).waitFor();
  await openTool('从文件名填写…');
  await tagDialog.getByRole('textbox', { name: '文件名规则', exact: true }).fill('{标题}');
  await tagDialog.getByRole('button', { name: '填入', exact: true }).click();
  assert.equal(await tagDialog.getByLabel('标题', { exact: true }).getAttribute('placeholder'), '各首不同（已修改）');
  await tagDialog.getByRole('button', { name: '取消', exact: true }).click();
  await tagDialog.waitFor({ state: 'detached' });
  assert.equal((await page.evaluate(id => window.music.readTags([id]), walkId))[0].fields.title, '');
  await page.keyboard.press('Escape');
  // Deliberately hold the native removal request: cached UI state, playback,
  // lyrics and queue must clear before any persistence result can arrive.
  await page.getByRole('button', { name: '音乐库 3', exact: true }).click();
  await page.getByRole('button', { name: '播放 午后散步', exact: true }).click();
  await page.getByRole('button', { name: /设置与关于/ }).click();
  await page.getByRole('tab', { name: '音乐库', exact: true }).click();
  await page.evaluate(() => {
    const original = window.music;
    window.music = { ...original, removeFolder: folder => new Promise((resolve, reject) => {
      window.__releaseRemoval = fail => fail ? reject(new Error('simulated save failure')) : original.removeFolder(folder).then(resolve, reject);
    }) };
  });
  const removeFolderButton = page.locator('.folder-list').getByRole('button', { name: /^移除文件夹 / });
  await removeFolderButton.click();
  await page.waitForFunction(() => document.querySelectorAll('.folder-list>div').length === 0 && document.querySelectorAll('.track-row:not(.table-head)').length === 0);
  assert.equal((await page.evaluate(() => window.music.getLibrary())).tracks.length, 3);
  await page.waitForFunction(() => navigator.mediaSession.metadata === null && navigator.mediaSession.playbackState !== 'playing');
  await page.evaluate(() => window.__releaseRemoval(true));
  await removeFolderButton.waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.track-row:not(.table-head)').length === 3);
  await removeFolderButton.click();
  await page.waitForFunction(() => document.querySelectorAll('.folder-list>div').length === 0 && document.querySelectorAll('.track-row:not(.table-head)').length === 0);
  await page.evaluate(() => window.__releaseRemoval(false));
  await page.waitForFunction(async () => (await window.music.getLibrary()).tracks.length === 0);
  const cleared = JSON.parse(await readFile(path.join(root, 'data', 'library.json'), 'utf8'));
  assert.deepEqual(cleared.tracks, []); assert.deepEqual(cleared.folders, []); assert.deepEqual(cleared.favorites, []);
  assert.equal(cleared.playlists.every(playlist => playlist.trackIds.length === 0), true);
  assert.equal((await readFile(path.join(root, 'songs', '午后散步.wav'))).length > 44, true);
  await page.getByRole('button', { name: '关闭设置', exact: true }).click();
  await page.getByRole('button', { name: /播放队列/ }).click();
  await page.waitForFunction(() => document.querySelector('.drawer-heading p')?.textContent === '0 首音乐');
  console.log('PASS: real C++/WebView2 host, native scan and bridge, audio playback and Range stream, favorites/playlists, AMLL LRC click seeking, TTML rendering, rescan, theme/titlebar switching and persistence, native command validation and network isolation.');
  console.log(`Screenshots: ${root}`);
} catch (error) {
  if (page) { console.error(await page.locator('body').innerText().catch(() => 'No page')); await page.screenshot({ path: path.join(root, 'failure.png') }).catch(() => {}); }
  throw error;
} finally {
  if (browser) await browser.close();
  if (child && child.exitCode === null) { child.kill(); await once(child, 'exit').catch(() => {}); }
  indexServer.closeAllConnections?.(); indexServer.close();
}
