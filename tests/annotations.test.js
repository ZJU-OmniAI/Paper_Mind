import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleApi, createAnnotation, lookupAnnotations, annotationPageStatus, updateAnnotation, deleteAnnotation, setPageNotes, pageNotesEnabled, ANNOTATION_INDEX_KEY, ANNOTATION_PAGES_KEY } from '../extension/storage.js';

const Annot = globalThis.PaperMindAnnot;
const values = {};
const locks = new Map();
if (!globalThis.navigator) Object.defineProperty(globalThis, 'navigator', { value: {} });
Object.defineProperty(globalThis.navigator, 'locks', { value: { request(name, fn) { const task = (locks.get(name) || Promise.resolve()).then(fn); locks.set(name, task.catch(() => {})); return task; } } });
globalThis.chrome = {
  storage: { local: {
    async get(keys) { return Object.fromEntries(keys.map((key) => [key, structuredClone(values[key])])); },
    async set(data) { Object.assign(values, structuredClone(data)); },
    async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete values[key]; }
  } },
  runtime: { sendMessage() { return Promise.resolve(); } }
};
const api = (path, body, method = 'POST') => handleApi(path, { method, body });
async function reset() { await api('/api/import', { papers: [], tags: [], topicPacks: [], annotations: [] }); }

const WX_SHORT = 'https://mp.weixin.qq.com/s/AbCdEf123';
const WX_LONG = 'https://mp.weixin.qq.com/s?__biz=MzA3MzI4MjgzMw==&mid=2650900001&idx=1&sn=abc&chksm=zz&scene=21#wechat_redirect';
const wxKeys = Annot.webDocKeys(WX_SHORT, { weixin: 'MzA3MzI4MjgzMw==:2650900001:1' });
const webNote = (extra = {}) => ({ surface: 'web', docKeys: wxKeys, url: WX_SHORT, title: '一篇解读', quote: { exact: '这是一句重要的话', prefix: '前文', suffix: '后文' }, position: { start: 10, end: 18 }, color: 'yellow', ...extra });

test('page identities: share parameters, arXiv versions and both WeChat address forms', () => {
  assert.deepEqual(Annot.webDocKeys('https://www.example.com/post/?utm_source=x&b=2&a=1#top'), ['url:example.com/post?a=1&b=2']);
  assert.deepEqual(Annot.webDocKeys('https://arxiv.org/html/2405.19209v3'), ['url:arxiv.org/html/2405.19209']);
  const long = Annot.webDocKeys(WX_LONG);
  assert.ok(long.includes('wx:MzA3MzI4MjgzMw==:2650900001:1'));
  assert.ok(wxKeys.includes('wx:MzA3MzI4MjgzMw==:2650900001:1'), '短链靠页面里读到的 biz/mid/idx 认成同一篇');
  assert.ok(!long.some((key) => key.includes('chksm')), '分享参数不进身份');
});

test('quotes are found again after whitespace changes, edits nearby, or a small rewrite', () => {
  const text = Annot.strip('第一段。这里有一句重要的话，后面还有。第二段：这里有一句重要的话，但上下文不同。');
  const target = Annot.strip('这里有一句重要的话');
  const second = Annot.locateQuote(text, target, { prefix: Annot.strip('第二段：'), suffix: Annot.strip('，但上下文') });
  assert.equal(text.slice(second.start, second.end), target);
  assert.ok(second.start > text.indexOf(target), '同一句出现两次时按前后文认出第二处');
  const exact = Annot.locateQuote(text, target, { position: { start: second.start, end: second.end } });
  assert.equal(exact.start, second.start);
  const original = Annot.strip('The quick brown fox jumps over the lazy dog near the river bank today');
  const edited = Annot.strip('Intro. The quick brown fox leaps over the lazy dog near the river bank today. End.');
  const fuzzy = Annot.locateQuote(edited, original, {});
  assert.ok(fuzzy?.approx, '小改过的句子靠首尾夹出来');
  assert.equal(Annot.locateQuote(edited, Annot.strip('completely different sentence that does not exist here'), {}), null, '真找不到就是找不到，不乱划');
});

test('highlights on an unsaved page are kept, indexed for the page script, and attached when the page is saved', async () => {
  await reset();
  const first = await createAnnotation(webNote());
  assert.equal(first.paperId, '', '还没收藏');
  assert.equal(values[ANNOTATION_INDEX_KEY]['wx:MzA3MzI4MjgzMw==:2650900001:1'].n, 1, '网页脚本靠这个小目录判断要不要取高亮');
  // 用另一种地址打开同一篇：靠 biz+mid+idx 认出来
  const found = await lookupAnnotations(Annot.webDocKeys(WX_LONG));
  assert.deepEqual(found.map((row) => row.id), [first.id]);

  const saved = await api('/api/papers', { title: '公众号解读', sourceUrl: WX_LONG, duplicateAction: 'create', annotationKeys: wxKeys, clip: { markdown: '# 标题\n\n这是一句重要的话', sourceUrl: WX_LONG, title: '公众号解读' } });
  const [attached] = await lookupAnnotations(wxKeys);
  assert.equal(attached.paperId, saved.paper.id);
  assert.equal(attached.clipId, saved.paper.clips[0].id, '挂在这份剪藏上');

  // 收藏后再划：直接挂到这篇下面
  const second = await createAnnotation(webNote({ quote: { exact: '另一句' }, position: null, color: 'green' }));
  assert.equal(second.paperId, saved.paper.id);
  const status = await annotationPageStatus({ docKeys: wxKeys, url: WX_SHORT });
  assert.equal(status.paper.id, saved.paper.id);
  assert.equal(status.count, 2);
});

test('PDF highlights from the reader attach to the arXiv paper and keep page rectangles', async () => {
  await reset();
  const reader = 'chrome-extension://acafiedlcaibhilacmadmiklkfhmlhjo/reader/reader.html?id=2405.19209v2';
  const pdfNote = await createAnnotation({ surface: 'pdf', docKeys: ['pdf:arxiv:2405.19209', 'pdf:fp:abc123'], url: reader, arxivId: '2405.19209', quote: { exact: 'we propose VideoTree' }, pdf: { page: 3, fingerprint: 'abc123', rects: [{ p: 3, x: 0.1, y: 0.2, w: 0.5, h: 0.02 }, { p: 3, x: 'bad' }] } });
  assert.equal(pdfNote.paperId, '');
  assert.deepEqual(pdfNote.pdf.rects, [{ p: 3, x: 0.1, y: 0.2, w: 0.5, h: 0.02 }], '坏坐标丢掉');
  const saved = await api('/api/papers', { title: 'VideoTree', sourceUrl: 'https://arxiv.org/abs/2405.19209', duplicateAction: 'create' });
  const [attached] = await lookupAnnotations(['pdf:fp:abc123']);
  assert.equal(attached.paperId, saved.paper.id, '按 arXiv 编号挂上');
  assert.equal(attached.clipId, '');
  // 已收藏的论文：从 alphaXiv 打开再划也认得
  const more = await createAnnotation({ surface: 'pdf', docKeys: ['pdf:fp:other'], url: 'https://www.alphaxiv.org/abs/2405.19209', quote: { exact: 'x' }, pdf: { page: 1, rects: [] } });
  assert.equal(more.paperId, saved.paper.id);
});

test('notes and colors can be edited, other fields cannot, and deletes refresh the page index', async () => {
  await reset();
  const row = await createAnnotation(webNote());
  const edited = await updateAnnotation(row.id, { note: '我的想法', color: 'red', quote: { exact: '篡改' }, paperId: 'paper_x' });
  assert.equal(edited.note, '我的想法');
  assert.equal(edited.color, 'red');
  assert.equal(edited.quote.exact, row.quote.exact);
  assert.equal(edited.paperId, '');
  await assert.rejects(createAnnotation({ surface: 'web', docKeys: [], quote: { exact: 'x' } }), /空/);
  await assert.rejects(createAnnotation({ surface: 'web', docKeys: ['url:a'], quote: { exact: '  ' } }), /空/);
  assert.deepEqual(await deleteAnnotation(row.id), { deleted: true, annotation: edited });
  assert.equal(values[ANNOTATION_INDEX_KEY]['wx:MzA3MzI4MjgzMw==:2650900001:1'], undefined);
});

test('deleting a paper deletes its highlights; deleting a clip keeps them; absorbing moves them', async () => {
  await reset();
  const host = (await api('/api/papers', { title: 'Host paper', sourceUrl: 'https://arxiv.org/abs/2401.00001', duplicateAction: 'create' })).paper;
  const reading = (await api('/api/papers', { title: '解读文章', sourceUrl: WX_SHORT, duplicateAction: 'create', clip: { markdown: '正文 这是一句重要的话', sourceUrl: WX_SHORT } })).paper;
  const note = await createAnnotation(webNote());
  assert.equal(note.paperId, reading.id);
  assert.equal(note.clipId, reading.clips[0].id);
  await api(`/api/papers/${host.id}/absorb`, { sourcePaperId: reading.id });
  const state = await api('/api/state', undefined, 'GET');
  const hostAfter = state.papers.find((paper) => paper.id === host.id);
  const [moved] = await lookupAnnotations(wxKeys);
  assert.equal(moved.paperId, host.id);
  assert.equal(moved.clipId, hostAfter.clips[0].id, '材料编号跟着换成新的');

  await api(`/api/papers/${host.id}/clips/${hostAfter.clips[0].id}`, undefined, 'DELETE');
  const [kept] = await lookupAnnotations(wxKeys);
  assert.equal(kept.paperId, host.id);
  assert.equal(kept.clipId, '');

  const removed = await api(`/api/papers/${host.id}`, undefined, 'DELETE');
  assert.equal(removed.deletedAnnotations, 1);
  assert.deepEqual(await lookupAnnotations(wxKeys), []);
});

test('backups carry highlights; an old backup without them keeps existing notes but unlinks missing papers', async () => {
  await reset();
  const paper = (await api('/api/papers', { title: '解读文章', sourceUrl: WX_SHORT, duplicateAction: 'create' })).paper;
  const note = await createAnnotation(webNote({ note: '笔记内容' }));
  assert.equal(note.paperId, paper.id);
  const backup = await api('/api/export', undefined, 'GET');
  assert.equal(backup.store.annotations.length, 1);

  await api('/api/import', { papers: [], tags: [], topicPacks: [] });
  const [unlinked] = await lookupAnnotations(wxKeys);
  assert.equal(unlinked.note, '笔记内容', '旧备份不带笔记：现有笔记不删');
  assert.equal(unlinked.paperId, '');

  await api('/api/import', backup);
  const [restored] = await lookupAnnotations(wxKeys);
  assert.equal(restored.paperId, paper.id);
  assert.equal(restored.createdAt, note.createdAt);
  await assert.rejects(api('/api/import', { papers: [], tags: [], annotations: [{ id: 'bad id!', docKeys: [] }] }), /高亮笔记格式不对/);
});

test('manager routes list, filter by paper, edit and delete highlights; settings keep only valid labels', async () => {
  await reset();
  const paper = (await api('/api/papers', { title: '解读文章', sourceUrl: WX_SHORT, duplicateAction: 'create' })).paper;
  const created = (await api('/api/annotations', { ...webNote(), paperId: paper.id, clipId: 'clip_missing' })).annotation;
  assert.equal(created.clipId, '', '不存在的材料编号不留');
  await createAnnotation({ surface: 'web', docKeys: ['url:example.com/a'], url: 'https://example.com/a', quote: { exact: '别处' } });
  assert.equal((await api('/api/annotations', undefined, 'GET')).annotations.length, 2);
  assert.equal((await api(`/api/annotations?paperId=${paper.id}`, undefined, 'GET')).annotations.length, 1);
  assert.equal((await api(`/api/annotations/${created.id}`, { note: '改过' }, 'PUT')).annotation.note, '改过');
  await api(`/api/annotations/${created.id}`, undefined, 'DELETE');
  assert.equal((await api('/api/annotations', undefined, 'GET')).annotations.length, 1);
  // 一次删一批（管理页「删除这篇的全部笔记」）；不合法的编号忽略
  const more = await Promise.all(['甲', '乙'].map((exact) => createAnnotation({ surface: 'web', docKeys: ['url:example.com/b'], url: 'https://example.com/b', quote: { exact } })));
  assert.deepEqual(await api('/api/annotations/delete', { ids: [...more.map((row) => row.id), '../bad id'] }), { deleted: 2 });
  assert.equal((await api('/api/annotations', undefined, 'GET')).annotations.length, 1);
  assert.equal(values[ANNOTATION_INDEX_KEY]['url:example.com/b'], undefined, '页面索引跟着更新');
  const settings = await api('/api/annotation-settings', { selectionIcon: false, labels: { yellow: '核心', pink: 'x', red: '   ' } });
  assert.deepEqual(settings, { selectionIcon: false, noteDisplay: 'click', pageMode: 'manual', labels: { yellow: '核心' } });
  assert.equal((await api('/api/annotation-settings', { noteDisplay: 'all' })).noteDisplay, 'all');
  assert.equal((await api('/api/annotation-settings', { noteDisplay: 'weird' })).noteDisplay, 'all', '无效值不改');
  assert.equal(Annot.colorLabel('yellow', settings.labels), '核心');
  assert.equal(Annot.colorLabel('red', settings.labels), '存疑');
});

test('markdown export lists quote, color meaning, page and note per material', () => {
  const md = Annot.annotationsToMarkdown([{ title: 'VideoTree', url: 'https://arxiv.org/abs/2405.19209', items: [{ color: 'blue', quote: { exact: 'accuracy  improves\nby 7%' }, pdf: { page: 5 }, note: '和 baseline 比' }] }]);
  assert.match(md, /^## VideoTree/);
  assert.match(md, /> accuracy improves by 7%/);
  assert.match(md, /> — 实验数据 · 第 5 页/);
  assert.match(md, /和 baseline 比/);
});

test('highlighting is off by default, on per page from the popup, on where highlights exist, and off where switched off', async () => {
  await reset();
  await api('/api/annotation-settings', { pageMode: 'manual' });
  const page = ['url:example.com/post', 'wx:A:1:1'];
  assert.equal(await pageNotesEnabled(page), false, '默认不开');
  await setPageNotes(['url:example.com/post'], true);
  assert.equal(await pageNotesEnabled(page), true, '弹窗里开了就开（任何一个身份对上都算）');
  assert.equal(values[ANNOTATION_PAGES_KEY]['url:example.com/post'], 'on');
  await createAnnotation({ surface: 'web', docKeys: ['url:other.com/a'], url: 'https://other.com/a', quote: { exact: '已有高亮' } });
  assert.equal(await pageNotesEnabled(['url:other.com/a']), true, '有高亮的页面自动开');
  await setPageNotes(['url:other.com/a'], false);
  assert.equal(await pageNotesEnabled(['url:other.com/a']), false, '关掉的页面就算有高亮也不显示');
  await api('/api/annotation-settings', { pageMode: 'always' });
  assert.equal(await pageNotesEnabled(['url:new.com/x']), true, '设成所有网页都开');
  assert.equal(await pageNotesEnabled(['url:other.com/a']), false, '但关掉的页面还是关着');
  await api('/api/annotation-settings', { pageMode: 'manual' });
  await assert.rejects(setPageNotes([], true), /地址/);
});
