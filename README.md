# DR Music

本地离线音乐播放器，带 Apple Music 风格的逐字歌词。**C++20 / Win32 原生宿主 + WebView2 + Direct2D 标题栏**，React 与 [Apple Music-like Lyrics](https://github.com/amll-dev/applemusic-like-lyrics) 在 WebView2 中渲染。运行时不需要 Node.js，不打包浏览器，也不使用 Electron。

项目源自 [MySpotify](https://github.com/margbug01/MySpotify) 的产品结构和歌词分词逻辑，原始说明、原作者与许可证保留在 `docs/upstream/`、[LICENSE](LICENSE) 和 [第三方声明](THIRD_PARTY_NOTICES.md)。

## 安装

需要 Windows 10/11 x64 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)（Windows 11 已自带）。

通过 [Scoop](https://scoop.sh/) 安装：

```powershell
scoop bucket add yldm https://github.com/yldm-ai/scoop-bucket
scoop install yldm/dr-music
```

或从 [Releases](https://github.com/yldm-ai/dr-music/releases) 下载 `DR-Music-<版本>-Windows-x64.zip`，解压后运行 `dr-music.exe`。请保留旁边的 `web/`、`licenses/`、`LICENSE` 与声明文件。

## 快速上手

1. **添加音乐**：点“导入文件夹”选择音乐目录（包含子目录），也可以单独导入音频文件；之后可在“设置 → 音乐库”中添加更多文件夹或重新扫描。歌曲先按文件名出现并可立即播放，标签、时长、音质、封面和内嵌歌词在后台补齐。
2. **浏览与播放**：按歌曲、专辑、艺术家、文件夹浏览，或搜索（Ctrl+F）；双击歌曲播放，右键可“下一首播放”、加入歌单、编辑标签等。
3. **看歌词**：点播放栏的“打开歌词播放页”按钮或按 Ctrl+L 打开歌词页。歌词逐字高亮，点击某一行跳转到对应位置。
4. **找歌词**：把同名的 `.ttml` / `.yrc` / `.lrc` / `.txt` 放在歌曲旁边即可；没有歌词时，可在设置中开启“在线歌词”自动查找。
5. **翻译与注音**：歌词页右上角的“译”把歌词逐行译成中文或英文，“音”为粤语歌词标注粤拼、为日语歌词标注罗马音或假名。

### 快捷键

| 操作 | 快捷键 |
| --- | --- |
| 播放 / 暂停 | Space |
| 上一首 / 下一首 | Ctrl + ← / → |
| 打开 / 收起歌词页 | Ctrl + L |
| 喜欢当前歌曲 | Ctrl + D |
| 搜索 | Ctrl + F |
| 关闭面板 | Esc |

输入框内不会拦截空格。系统媒体键和锁屏 / 音量浮窗中的播放信息通过 Windows 原生 SMTC 接入。

### 放置歌词文件

```text
Music/
  某首歌.flac
  某首歌.ttml
  某首歌.yrc
  某首歌.lrc
  某首歌.txt
```

优先级：手动关联 → 同名 TTML / YRC / LRC / TXT → 内嵌文本歌词 → 在线歌词（开启时）。编码支持 UTF-8 与带 BOM 的 UTF-16LE。TTML、YRC、增强 LRC 保留原字词时间；普通 LRC 估算字词时间并明确标注；纯文本静态显示。歌词偏移范围 ±30 秒，正值提前显示。歌词文件不会被修改。

## 功能

- **音乐库**：文件夹递归扫描与后台补齐元数据（中断后下次启动继续）；支持压缩 ID3、多艺术家、专辑艺术家、曲目 / 碟片序号；封面优先读取内嵌图片，再尝试同目录的同名图片、cover、folder、front、album 图片。
- **整轨 CD**：音频文件 + `.cue` 导入时按 CUE 拆成单曲（UTF-8、GBK、Shift-JIS 均可），扩展名不符时自动匹配同名音频。
- **整理**：搜索、多种排序（最近添加、修改日期、歌曲名称、艺术家、专辑、文件名、时长）、专辑与艺术家浏览、侧边栏“文件夹”、收藏、歌单、多选与批量操作；可选“简繁通搜”（OpenCC）；可改为直接显示文件名。
- **编辑标签**：修改歌曲标签和封面；可选“在线查找标签”从网易云音乐、QQ 音乐、酷狗音乐搜索标签和封面，只在点击时联网，点“保存”前不会写入文件。
- **播放**：播放 / 暂停、切歌、音量、进度定位、随机与循环、播放队列、下一首播放。
- **歌词**：AMLL 弹簧滚动与逐字高亮、点击跳转、歌词文件关联与全局时间偏移；歌词可在“原 / 简 / 繁”间切换。
- **在线歌词**（可选）：同时查询 AMLL TTML DB、lrc.red、QQ 音乐、网易云音乐、酷狗音乐、LRCLIB 与 Apple Music（需自己的 media-user-token），按标题 / 歌手 / 专辑 / 时长匹配度选用最佳结果并缓存；歌词页右下角可在所有来源间切换，选择按歌曲保存；歌词源顺序和开关可在设置中调整。
- **歌词翻译**：在“设置 → 工具”选择翻译服务：默认为哔哩哔哩 Index-Translate（免费，无需密钥，可选 2B / 9B / 35B-A3B 模型），备选小牛翻译（填写自己的 App ID 与 API Key，加密保存在本机）。歌词自带译文时（网易云、QQ 音乐、酷狗、TTML 或双语 LRC）也可直接显示。译文缓存在数据目录。
- **歌词注音**：粤语粤拼（ToJyutping，按词组判断多音字）；日语罗马音或假名（kuromoji 本地分词，不联网）；在线歌词自带罗马音时可选“在线”或“本地”。可在设置中改为整行下方显示。
- **外观**：深浅色主题；Direct2D 原生自绘标题栏，可在“设置与关于 → 外观 → 原生标题栏”切换 WebView2 沉浸式标题栏或 Windows 系统标题栏；支持 Snap Layouts、DPI 变化；页面与列表使用 Motion 动画，并遵循系统的减少动态效果设置。
- **字体**：网页界面与标题栏首选 Noto Sans SC，依次回退至 Noto Sans CJK SC、微软雅黑和 Segoe UI，使用本机已安装的字体。

支持的格式：扫描 MP3、FLAC、WAV、M4A、AAC、OGG、OPUS、WEBM、MP4；播放由 FFmpeg 解码、miniaudio 输出，支持 PCM、MP3、FLAC、AAC、ALAC、Vorbis 和 Opus。不支持 WMA / APE / DSD 解码与转码，受 DRM 保护的音频不可播放。

### 隐私与联网

应用不包含账号、Spotify API / DRM、在线曲库、遥测或自动更新，页面本身不能联网。只有以下功能会由 C++ 宿主联网，且都可在设置中关闭：

- **在线歌词**：只访问各歌词源的接口地址（raw.githubusercontent.com 或自定义的 AMLL TTML DB 镜像、lrc.red、QQ 音乐、网易云音乐、酷狗音乐、lrclib.net、Apple Music），不跟随重定向，结果缓存在本机。Apple Music 令牌用 Windows 数据保护（DPAPI）加密保存。
- **歌词翻译**：使用“译”时，歌词发送到所选翻译服务（index-translate.bilibili.com 或 api.niutrans.com）。
- **在线查找标签**：仅在“编辑标签 → 在线查找”时访问网易云音乐 / QQ 音乐 / 酷狗音乐的搜索接口和封面 CDN。

### 数据与命令行

数据保存在 `%APPDATA%/DR Music/`（音乐库索引、收藏、歌单、封面缓存与设置），只保存音频的绝对路径，不复制、不修改、不上传音频。移除文件夹只删除索引与缓存封面，不删除音频；损坏的索引会先备份。

命令行参数：`--data-dir <目录>`、`--import <文件或文件夹>`、`--shell direct2d|webview2|system`。`--debug-port <端口>` 仅供显式开启本机 CDP 调试。

当前边界：文件夹需手动重新扫描，不持续监听；队列和当前进度仅在本次运行保留；未接入系统托盘、全局热键、均衡器；关闭窗口即退出；仅支持 Windows x64。验证范围见 [验证记录](docs/VALIDATION.md)。

## 从源码构建

需要 Windows 10/11 x64、Visual Studio 的“使用 C++ 的桌面开发”、CMake 3.25+、Node.js 22.12+（仅构建前端时使用）、已 bootstrap 并加入 PATH 的 vcpkg、用于生成测试文件的 FFmpeg CLI、Python 3（构建时编译 OpenCC 词典），以及 WebView2 Runtime。

```powershell
.\scripts\build.ps1 -Run               # 安装依赖 → CMake 构建 → CTest → 启动
.\scripts\build.ps1                    # 只构建和测试
.\scripts\build.ps1 -Run -SkipInstall  # 已安装 npm 依赖时跳过 npm ci
.\scripts\build.ps1 -Package           # 构建、测试并生成 Windows 分发 zip
```

支持 `-Generator 'Visual Studio 18 2026'`，默认由 CMake 选择本机 Visual Studio，目标架构为 x64。编译输出 `build/bin/Release/dr-music.exe`，打包输出 `release/DR-Music-<版本>-Windows-x64.zip`。首次构建会下载 npm 依赖及固定版本的 C++ 依赖（nlohmann/json、TagLib、zlib、miniaudio、精简 FFmpeg、WebView2 SDK）。

```powershell
npm test                                         # 前端歌词 / 队列等逻辑测试
ctest --test-dir build -C Release --output-on-failure
npm run test:smoke                               # 先构建；用独立测试库和自动生成的音频驱动真实应用
```

`npm run dev` 仅启动 Vite 界面预览，完整功能须从 C++ 程序打开。

```text
native/
  main.cpp            Win32/COM 启动、数据目录锁、命令行
  window.*            D2D/DirectWrite 标题栏、系统标题栏、命中测试与 DPI
  webview.*           WebView2 控制器、页面映射、消息与资源边界
  application.*       原生文件选择、固定命令分发、后台工作队列
  library.*           TagLib 扫描、收藏/歌单/设置、原子 JSON 保存
  media.*             Range 请求与可定位的有界文件/缓存流
  decoder.*           精简 FFmpeg 解封装、解码与重采样
  playback.*          miniaudio 设备、PCM 环形缓冲、播放命令与时钟
  system_media.*      Windows 原生系统媒体控制
  online_lyrics.*     在线歌词查询、匹配与缓存
src/                  React 页面、WebView2 消息桥、原生播放状态适配、AMLL
tests/                原生与前端测试
scripts/              构建 / 打包 / 冒烟测试 / 许可证收集 / 图标生成
docs/upstream/        原项目声明与来源文件
```

原生音频依赖由 `vcpkg.json`、`cmake/ports/ffmpeg` 和 `cmake/triplets/x64-dr-music.cmake` 固定。只分发四个 FFmpeg 音频 DLL，不分发 ffmpeg.exe；运行目录和安装包包含 FFmpeg 许可证、源码压缩包和补丁 / 构建配方。前端依赖的许可证用 `npm run notices` 收集到 `licenses/DEPENDENCY_LICENSES.txt`。Logo 更新后在装有 ImageMagick 的环境运行 `./scripts/make-icon.ps1` 重新生成 PNG 和 ICO。

## 致谢

DR Music 建立在以下项目及其作者的劳动成果之上：

- [MySpotify](https://github.com/margbug01/MySpotify)（AGPL-3.0，margbug01 及贡献者）：原项目，提供产品结构与 SpreadWords 歌词分词思路。
- [Apple Music-like Lyrics](https://github.com/amll-dev/applemusic-like-lyrics)（AGPL-3.0，amll-dev）：歌词渲染、弹簧滚动、逐字高亮与歌词解析。
- [MyGo Music](https://github.com/egoist/mygo-music)（AGPL-3.0，egoist）：封面叠放、唱片旋转、封面倾斜高光与毛玻璃播放栏等界面效果。
- [BetterLyrics](https://github.com/jayfunc/BetterLyrics)（GPL-3.0）、[Lyricify Lyrics Helper](https://github.com/WXRIW/Lyricify-Lyrics-Helper)（Apache-2.0）、[Better Lyrics](https://github.com/better-lyrics/better-lyrics)（GPL-3.0）：在线歌词的匹配设计、各歌词源的请求与解密逻辑。
- [AMLL TTML DB](https://github.com/amll-dev/amll-ttml-db)（CC0）与 [lrc.red](https://lrc.red)：社区逐词歌词库。
- [FFmpeg](https://ffmpeg.org/)（LGPL-2.1-or-later）、[miniaudio](https://github.com/mackron/miniaudio)（Public Domain / MIT-0）、[TagLib](https://taglib.org/)（LGPL-2.1 / MPL-1.1）、[zlib](https://zlib.net/)、[OpenCC](https://github.com/BYVoid/OpenCC)（Apache-2.0）、[nlohmann/json](https://github.com/nlohmann/json)（MIT）、[Microsoft WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2)。
- [React](https://react.dev/)（MIT）、[Motion](https://motion.dev/)（MIT）、[Lucide](https://lucide.dev/)（ISC）、[ToJyutping](https://github.com/CanCLID/ToJyutping)（BSD-2-Clause）、[kuromoji.js](https://github.com/takuyaa/kuromoji.js) 的 [@sglkc/kuromoji](https://github.com/sglkc/kuromoji.js) 分支（Apache-2.0，含 NAIST 的 IPADIC 词典）、[WanaKana](https://github.com/WaniKani/WanaKana)（MIT）。
- [哔哩哔哩 Index-Translate](https://github.com/bilibili/Index-Translate) 与 [小牛翻译](https://niutrans.com)：歌词翻译服务。
- [DR Dict](https://github.com/yldm-ai/dr-dict) 与 [DR Reader](https://github.com/yldm-ai/dr-reader)（同作者项目）：原生窗口、WebView2 消息桥与构建方式的参考。

各组件的版本、用途与许可证原文见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 和 `licenses/`。

## 许可证

本项目以 [GNU Affero 通用公共许可证第 3 版（AGPL-3.0-only）](LICENSE) 发布。由于原项目 MySpotify 及所用的 AMLL、MyGo Music 均为 AGPL-3.0，本项目须继续采用 AGPL-3.0（GPL 家族中与 GPL-3.0 兼容、并额外要求网络服务也提供源码的版本）。分发时请保留 LICENSE、原项目声明、第三方许可及对应源代码。
