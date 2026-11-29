import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleApi, importExternalAnnotations, listAnnotations, updateAnnotation } from '../extension/storage.js';
import { alphaxivColor, alphaxivNoteToAnnotation, collectAlphaxivNotes, fetchAlphaxivPageDirect, alphaxivNotesUrl } from '../extension/alphaxiv-notes.js';

const values = {};
const locks = new Map();
if (!globalThis.navigator) Object.defineProperty(globalThis, 'navigator', { value: {} });
Object.defineProperty(globalThis.navigator, 'locks', { value: { request(name, fn) { const task = (locks.get(name) || Promise.resolve()).then(fn); locks.set(name, task.catch(() => {})); return task; } } });
globalThis.chrome = { storage: { local: {
  async get(keys) { return Object.fromEntries([].concat(keys).map((key) => [key, structuredClone(values[key])])); },
  async set(data) { Object.assign(values, structuredClone(data)); },
  async remove(keys) { for (const key of [].concat(keys)) delete values[key]; }
} }, runtime: { sendMessage() { return Promise.resolve(); } } };
const api = (path, body, method = 'POST') => handleApi(path, { method, body });

// 和 alphaXiv 接口返回的结构一致（字段来自它的前端代码和一次只读实测），内容是编的
const note = (extra = {}) => ({
  id: '01a094da-5d28-7f13-ae06-1f9562f33cdb', userId: 'u1', isAuthor: false, title: null, body: '', tag: 'personal',
  universalId: '2502.18864v2', paperGroupId: 'g1', paperVersionId: 'v1', paperTitle: 'Towards an AI co-scientist', date: '2025-05-23T17:31:13.124Z',
  annotation: { type: 'highlight', selectedText: ' empower scientists in creatively traversing domains. ', highlightColor: null,
    anchorPosition: { pageIndex: 1, spanIndex: 65, offset: 50 }, focusPosition: { pageIndex: 1, spanIndex: 67, offset: 52 },
    highlightRects: [{ pageIndex: 1, rects: [{ x1: 314.5, x2: 522.1, y1: 249.0, y2: 265.9 }] }] },
  ...extra
});

test('an alphaXiv note becomes a PDF highlight on the arXiv paper, keeping quote, page, color and note', () => {
  const row = alphaxivNoteToAnnotation(note({ body: '1、如何让 VLA 输出 text token' }));
  assert.equal(row.id, 'ax_01a094da-5d28-7f13-ae06-1f9562f33cdb');
  assert.deepEqual(row.docKeys, ['pdf:arxiv:2502.18864'], '去掉版本号：在 v1、v2 里都能找');
  assert.equal(row.quote.exact, 'empower scientists in creatively traversing domains.');
  assert.equal(row.pdf.page, 2, 'pageIndex 从 0 开始');
  assert.deepEqual(row.pdf.rects, [], '坐标交给阅读器按原文重新找');
  assert.equal(row.color, 'yellow');
  assert.equal(row.note, '1、如何让 VLA 输出 text token');
  assert.equal(row.external.url, 'https://www.alphaxiv.org/abs/2502.18864v2');
  assert.match(row.url, /reader\.html\?id=2502\.18864v2$/);
  assert.equal(alphaxivColor('#FF000040'), 'red');
  assert.equal(alphaxivColor('#FFA50040'), 'yellow');
  assert.equal(alphaxivColor('#4B008240'), 'purple');
  assert.equal(alphaxivColor('#0000FF40'), 'blue');
  const whole = alphaxivNoteToAnnotation(note({ id: 'n2', annotation: null, body: '整篇的想法' }));
  assert.equal(whole.quote.exact, '');
  assert.equal(whole.note, '整篇的想法');
  assert.equal(alphaxivNoteToAnnotation(note({ id: 'n3', annotation: null, body: '' })), null, '空笔记不要');
  assert.equal(alphaxivNoteToAnnotation(note({ id: 'n4', universalId: 'not-an-id' })), null);
});

test('paging stops at the total; a signed-out session is reported as 401', async () => {
  const pages = [];
  const result = await collectAlphaxivNotes(async (page) => {
    pages.push(page);
    const count = page < 2 ? 10 : 3;
    return { data: { total: 23, comments: Array.from({ length: count }, (_, i) => note({ id: `p${page}-${i}` })) } };
  });
  assert.deepEqual(pages, [0, 1, 2]);
  assert.equal(result.notes.length, 23);
  assert.equal(alphaxivNotesUrl(3), 'https://api.alphaxiv.org/v1/users/placeholder/notes?page=3&limit=10');
  await assert.rejects(fetchAlphaxivPageDirect(0, async () => ({ status: 401, ok: false })), (error) => error.status === 401);
});

test('syncing adds new notes, attaches them to saved papers, updates changed ones and keeps edits made in Paper_Mind', async () => {
  await api('/api/import', { papers: [], tags: [], topicPacks: [], annotations: [] });
  const saved = (await api('/api/papers', { title: 'Towards an AI co-scientist', sourceUrl: 'https://www.alphaxiv.org/abs/2502.18864', duplicateAction: 'create' })).paper;
  const first = [note(), note({ id: 'other', universalId: '2601.00001v1', paperTitle: 'Unsaved paper', body: '没收藏的论文上的笔记' })].map(alphaxivNoteToAnnotation);
  assert.deepEqual(await importExternalAnnotations(first), { added: 2, updated: 0, unchanged: 0, keptLocal: 0, attached: 1, skipped: 0, dismissed: 0 });
  const rows = await listAnnotations();
  assert.equal(rows.find((row) => row.id === 'ax_01a094da-5d28-7f13-ae06-1f9562f33cdb').paperId, saved.id);
  assert.equal(rows.find((row) => row.id === 'ax_other').paperId, '');

  // 再同步一次：没变的不动
  assert.equal((await importExternalAnnotations(first)).unchanged, 2);
  // alphaXiv 上改了笔记：更新
  const changed = [note({ body: '后来补的笔记' })].map(alphaxivNoteToAnnotation);
  assert.equal((await importExternalAnnotations(changed)).updated, 1);
  assert.equal((await listAnnotations()).find((row) => row.id === 'ax_01a094da-5d28-7f13-ae06-1f9562f33cdb').note, '后来补的笔记');
  // 在 Paper_Mind 里改过：再同步时以这里为准
  await updateAnnotation('ax_01a094da-5d28-7f13-ae06-1f9562f33cdb', { note: '我在 Paper_Mind 里改的', color: 'green' });
  const again = [note({ body: 'alphaXiv 上又改了' })].map(alphaxivNoteToAnnotation);
  assert.equal((await importExternalAnnotations(again)).keptLocal, 1);
  const kept = (await listAnnotations()).find((row) => row.id === 'ax_01a094da-5d28-7f13-ae06-1f9562f33cdb');
  assert.equal(kept.note, '我在 Paper_Mind 里改的');
  assert.equal(kept.color, 'green');

  // 之后收藏那篇没收藏的论文：笔记自动挂上
  const later = (await api('/api/papers', { title: 'Unsaved paper', sourceUrl: 'https://arxiv.org/abs/2601.00001', duplicateAction: 'create' })).paper;
  assert.equal((await listAnnotations()).find((row) => row.id === 'ax_other').paperId, later.id);
  // 备份里带着来源信息
  const backup = await api('/api/export', undefined, 'GET');
  assert.equal(backup.store.annotations.find((row) => row.id === 'ax_other').external.source, 'alphaxiv');
});

test('notes deleted in Paper_Mind, one by one or a whole article at once, are not added back by the next sync', async () => {
  await api('/api/import', { papers: [], tags: [], topicPacks: [], annotations: [] });
  const notes = [note(), note({ id: 'second', body: '第二条' }), note({ id: 'third', universalId: '2601.00002v1', paperTitle: 'Another', body: '另一篇' })];
  assert.equal((await importExternalAnnotations(notes.map(alphaxivNoteToAnnotation))).added, 3);
  // 整篇删：一次删两条（再带一个不存在的编号也不报错）
  const result = await api('/api/annotations/delete', { ids: ['ax_01a094da-5d28-7f13-ae06-1f9562f33cdb', 'ax_second', 'ax_missing'] });
  assert.equal(result.deleted, 2);
  // 单条删
  await api('/api/annotations/ax_third', undefined, 'DELETE');
  assert.equal((await listAnnotations()).length, 0);
  const again = await importExternalAnnotations([...notes, note({ id: 'fresh', body: 'alphaXiv 上新写的' })].map(alphaxivNoteToAnnotation));
  assert.equal(again.dismissed, 3, '删过的不加回来');
  assert.equal(again.added, 1, '新写的照常同步');
  assert.deepEqual((await listAnnotations()).map((row) => row.id), ['ax_fresh']);
});
