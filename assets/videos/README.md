# Paper_Mind · 功能全景 / Feature tour

**中文配音 · 1:14**

https://github.com/user-attachments/assets/f919448a-83fa-4440-b8f7-0657849a1b14

[下载 MP4](paper-mind-intro-zh.mp4) · [双语 SRT](paper-mind-intro-zh.srt) · [文字稿与章节](transcript.zh-CN.md)

**English narration · 1:15**

https://github.com/user-attachments/assets/646ca6cb-0d79-49fd-8409-da21fd3a5775

[Download MP4](paper-mind-intro-en.mp4) · [Bilingual SRT](paper-mind-intro-en.srt) · [Transcript and chapters](transcript.en.md)

中文版 1:14，英文版 1:15，1920 × 1080。画面里只显示配音语言的字幕，保持画面简洁；SRT 字幕文件同时包含中英两种语言。英文版使用英文产品界面。

Each edition shows subtitles in its narration language only, to keep the frame clean; both SRT files contain Chinese and English. Each edition uses the matching interface language.

## 内容范围 / Coverage

一个镜头只讲一件事。开场用一句话交代“读过却想不起是哪一篇”，接着一张总览列出 **四大功能**，正片按主页 README 的顺序依次演示：同一篇示例论文先 **按标签收藏**，再在它的网页上 **划线、写笔记**（笔记随这篇论文一起收藏），之后从记得的概念 **按标签找回**，最后用 **AI 检索与分析** 整个方向。镜头之间淡入淡出。

One idea per shot. A single line sets up the problem, an overview lists the **four core features**, and the tour follows them in the README's order: one demo paper is **saved with tags**, **highlighted and annotated** on its own page (the notes are saved with the paper), **found again** from a remembered concept, and finally explored with **AI search and analysis**. Shots dissolve into each other.

| 章节 | What the tour covers |
| --- | --- |
| 开场 · 总览 | The forgotten paper; four parallel features — the first three need no model, the fourth uses the model you choose |
| 01 按标签收藏网页与论文 | One-click capture with two tags on one paper; a one-line memory |
| 02 网页划线与笔记 | The five-color selection toolbar; notes in the margins; the paper's notes on the Notes page |
| 03 按标签回顾论文 | Remembered concept → existing tag; two tags narrow 9 → 3 → 2; the remembered sentence finds the paper (→ 1) |
| 04 智能化检索与分析 | AI paper search with reasons; a topic analysis design-space chart; a Deep exploration fusion map |

## 配音与素材 / Voice and footage

- 中文：`zh-CN-YunyangNeural`，沉稳男声，语速 `-4%`，音高 `-5Hz`。
- English: `en-US-AndrewNeural`, warm male voice, rate `-4%`, pitch `-4Hz`.
- 两版均做轻微低频修饰、柔和压缩与两遍响度校准，并在重采样后限制峰值，为 AAC 编码保留余量；无背景音乐。
- 使用 [edge-tts](https://github.com/rany2/edge-tts) 调用在线语音服务，发送的内容仅为本仓库公开的介绍文案。语音合成需要联网，不是全离线制作；未发送个人论文库或凭据。两版均为合成配音。

**录制环境**。页面在浏览器内以文档保留域名 `https://example.org` 提供（由录制脚本直接返回仓库文件），其余网络请求一律拦截；浏览器使用独立的临时环境，不读取个人浏览器资料。扩展页面用最小的 Chrome 接口适配层运行：`chrome.storage` 是内存对象，后台 service worker 要处理的划线消息（网页划线脚本 ↔ 弹窗 ↔ 存储）直接调用同一份 `storage.js`。

- **收藏与找回**：表单提交、IndexedDB 保存、概念匹配、筛选、阅读状态和导出都执行真实应用代码；脚本核对每一步的计数、作者 / 年份 / 出处、记忆句、评分、阅读状态、主题包的 2 篇论文及导出结果。
- **划线笔记**：示例论文页（`/research/evidence-aware-agents`，合成文本）里运行的是扩展自己的 `highlighter.js` 与 `annotation-core.js`。为了把网页放进缩放后的画框，录制时去掉了划线脚本里唯一一处“只在顶层页面运行”的检查，其余代码原样运行；弹窗开关、选色、写笔记、两侧笔记和「笔记」页都是真实操作。笔记页里的 PDF、alphaXiv 和未收藏博客卡片是录制前写入的示例高亮。
- **AI 找论文、专题分析与深度探索**：模型设置指向示例地址 `https://api.example.com/v1`（兼容 API，模型名 `demo-model`），对它的请求由录制脚本用 [预置示例回复](../../scripts/demo/ai.mjs) 应答：1 次论文检索、4 篇论文的方法画像、1 次专题综合、1 次跨标签融合。论文检索只返回请求目录里已有的论文编号；专题分析和融合回复里的每条引用都从请求携带的已保存原文中取出，再经应用自己的引用校验和渲染。这些都不是现场模型生成，也没有调用任何在线模型。脚本断言只出现这 7 次预期请求。
- 标签说明、摘要译文、论文、作者、出处与剪藏材料均为合成演示内容，不代表真实研究结论。模型接入部分只展示配置选项，不填写真实凭据。外层标题、双语字幕、指针和高亮框用于讲解，不修改产品界面。
- 产品现状：标签说明和专题分析目前固定用中文生成（与界面语言无关），深度探索跟随界面语言。英文版为便于观看，专题分析使用英文示例回复。

Pages are served inside the browser from the reserved documentation domain `example.org`; every other request is blocked and no personal browser profile is used. The highlighting scenes run the extension's own `highlighter.js` in a synthetic paper page; the only change is skipping its top-frame check so the page can sit in the scaled frame. AI paper search, topic analysis and Deep exploration run through the application's real code against a demo endpoint whose replies are [prewritten examples](../../scripts/demo/ai.mjs); every quoted excerpt is taken from the saved text sent in the request and passes the application's own validation. No live model is called. Tag descriptions and topic analyses are currently generated in Chinese whatever the interface language; the English edition uses English example replies for readability.

每个镜头先完成导航、滚动和界面断言，再设置独立的帧标记。编码时按标记裁出已就绪的画面，去掉操作等待，相邻镜头以 0.4 秒交叉淡化衔接，并在同一条 25 fps 时间轴上放置旁白与 SRT：画面先出现 240 毫秒再开始该段旁白，两段旁白之间至少留 0.3 秒停顿。标记在成片中移除。

Each shot is prepared and checked before recording its ready-frame marker. The encoder cuts out navigation waits, joins neighbouring shots with a 0.4 s crossfade, and places narration and SRT on the same 25 fps edit timeline: each view appears 240 ms before its narration, with at least 0.3 s between sentences. Frame markers are removed from the finished video.

## 本地重新制作 / Reproduce

依赖：Node.js、FFmpeg / ffprobe（支持 H.264 / AAC）、Python 与 `edge-tts`（7.4 或更新；旧版本可能被语音服务拒绝），以及项目的 Playwright 开发依赖。默认录制中英文两版；首次语音合成需要联网，后续按文案和声音参数复用缓存。

```bash
npm ci
python3 -m pip install "edge-tts>=7.4.2"
npx playwright install chromium ffmpeg
npm run demo:video
# 使用已安装的 Chrome / use an installed Chrome
# PW_CHANNEL=chrome npm run demo:video
```

可选环境变量：

```bash
# 仅验证界面、功能断言和双语字幕，不生成配音或视频
DEMO_CHECK=1 npm run demo:video
# 只制作一种配音版本 / render one edition
DEMO_LANG=en npm run demo:video
# 已录好画面，仅重新编码音视频 / reuse existing raw footage and timeline
DEMO_ENCODE_ONLY=1 npm run demo:video
```

`DEMO_VOICE_ZH` / `DEMO_VOICE_EN` 可覆盖默认声线；`EDGE_TTS_BIN` 可指定语音命令路径。语速、音高和双语文案在分镜文件中维护。更改文案会生成新的音频缓存。

- 旁白与分镜：[story.mjs](../../scripts/demo/story.mjs)
- 神经网络配音、重试与缓存：[speech.mjs](../../scripts/demo/speech.mjs)
- 双语字幕、弹窗浮层与画面包装：[stage.html](../../scripts/demo/stage.html)
- 截图与视频共用的隔离数据和 Chrome 接口适配层：[fixture.mjs](../../scripts/demo/fixture.mjs)
- 划线用的示例论文页：[article.mjs](../../scripts/demo/article.mjs)
- 专题分析与深度探索的预置模型回复：[ai.mjs](../../scripts/demo/ai.mjs)
- 录制、断言与编码：[make-demo.mjs](../../scripts/make-demo.mjs)
- 逐镜头帧定位与时间轴：[timing.mjs](../../scripts/demo/timing.mjs)
- 成片参数与章节起点：[中文 metadata](production-zh.json) · [English metadata](production-en.json)

成片、封面、SRT 与文字稿输出到本目录；同一次录制还会生成 `assets/screenshots/concept-recall-*.png`，以及 README 用的新功能截图 `highlights-*`、`notes-page-*`、`ai-search-*`、`topic-analysis-*`、`design-matrix-*`、`deep-exploration-*`。音轨、逐镜头检查截图、原始录屏和完整时间轴位于被 Git 忽略的 `dist/demo-v4/`。MP4 使用 H.264 / AAC、1080p 和 faststart；主页通过 GitHub 视频附件直接内嵌播放，仓库中的 MP4 保留用于下载。重新生成成片后，需要重新上传视频附件，并同步更新两份主页 README 与本页中的附件地址；仅替换仓库 MP4 不会更新已上传的附件。production JSON 包含每个镜头的画面、旁白起止时间及原始录像帧位置。
