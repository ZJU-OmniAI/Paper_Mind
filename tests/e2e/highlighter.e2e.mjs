// 真插件端到端：Playwright 自带的 Chromium 加载 extension/，假网页由路由拦截返回。
// 跑法：npm run test:e2e（无头；Chrome 正式版禁止命令行加载插件，所以用 channel: 'chromium'）
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import { chromium } from 'playwright';
import { BLOG_URL, WX_SHORT, WX_LONG, CSP_URL, APP_URL, blogHtml, weixinHtml, strictHtml, appHtml } from './fixtures.mjs';

// 让 context.route 也能拦到插件后台（service worker）发出的请求：测试里不碰真实的 alphaXiv
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';

const EXT = path.resolve('extension');
const pages = { blogEdited: false, alphaxivWorkerStatus: 401 };
const alphaxivNotes = [
  { id: 'ax-note-1', body: '核心想法：统一世界模型', tag: 'personal', universalId: '2509.11766v2', paperTitle: 'WALL-OSS', date: '2026-09-01T10:00:00Z',
    annotation: { type: 'highlight', selectedText: 'an end-to-end embodied foundation model', highlightColor: '#FF000040', anchorPosition: { pageIndex: 0, spanIndex: 3, offset: 0 }, focusPosition: { pageIndex: 0, spanIndex: 4, offset: 10 }, highlightRects: [] } },
  { id: 'ax-note-2', body: '整篇读完的感想', tag: 'personal', universalId: '2509.11766v2', paperTitle: 'WALL-OSS', date: '2026-09-02T10:00:00Z', annotation: null }
];

async function launch() {
  const userDataDir = await mkdtemp(path.join(os.tmpdir(), 'pm-e2e-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium', headless: true, viewport: { width: 1280, height: 900 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`]
  });
  await context.route('https://blog.example.test/**', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: blogHtml({ edited: pages.blogEdited }) }));
  await context.route('https://mp.weixin.qq.com/**', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: weixinHtml() }));
  // 假的 alphaXiv：后台直接请求时按 alphaxivWorkerStatus 回（401 = 没带上登录状态），页面里请求一律成功
  await context.route('https://www.alphaxiv.org/**', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>alphaXiv</title><p>Explore papers on alphaXiv with your own notes.</p>' }));
  await context.route('https://api.alphaxiv.org/**', (route) => {
    const fromWorker = Boolean(route.request().serviceWorker());
    const headers = { 'access-control-allow-origin': 'https://www.alphaxiv.org', 'access-control-allow-credentials': 'true' };
    if (fromWorker && pages.alphaxivWorkerStatus !== 200) return route.fulfill({ status: pages.alphaxivWorkerStatus, headers, contentType: 'application/json', body: '{"error":"unauthorized"}' });
    const page = Number(new URL(route.request().url()).searchParams.get('page'));
    return route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ data: { total: alphaxivNotes.length, comments: page === 0 ? alphaxivNotes : [] } }) });
  });
  await context.route('https://app.example.test/**', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: appHtml(new URL(route.request().url()).pathname.slice(1)) }));
  await context.route('https://strict.example.test/**', (route) => route.fulfill({
    contentType: 'text/html; charset=utf-8', body: strictHtml(),
    headers: { 'content-security-policy': "default-src 'none'; style-src 'self'; script-src 'none'" }
  }));
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');
  const extensionId = new URL(worker.url()).host;
  return { context, worker, extensionId, close: async () => { await context.close(); await rm(userDataDir, { recursive: true, force: true }); } };
}

// 在页面主环境里选中一段文字（可以跨多个文字节点）
async function selectText(page, text, root = 'body') {
  await page.evaluate(([needle, rootSelector]) => {
    const rootNode = document.querySelector(rootSelector);
    const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let all = '';
    for (let node = walker.nextNode(); node; node = walker.nextNode()) { nodes.push([node, all.length]); all += node.data; }
    const at = all.indexOf(needle);
    if (at < 0) throw new Error(`text not found: ${needle}`);
    const locate = (pos, preferEnd) => {
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        const [node, start] = nodes[i];
        if (start < pos || (start === pos && !preferEnd)) return [node, pos - start];
      }
      return [nodes[0][0], 0];
    };
    const [startNode, startOffset] = locate(at, false);
    const [endNode, endOffset] = locate(at + needle.length, true);
    const range = document.createRange();
    range.setStart(startNode, startOffset);
    range.setEnd(endNode, endOffset);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }, [text, root]);
}

const ui = (page, selector) => page.locator(`#paper-mind-annotator ${selector}`);

// 鼠标移到小图标上工具条就展开并盖住图标，所以直接派发事件
async function openToolbar(page) {
  await ui(page, '.pm-icon').waitFor();
  await ui(page, '.pm-icon').dispatchEvent('mouseenter');
  await ui(page, '.pm-toolbar').waitFor();
}

async function highlightSelection(page, color = 'yellow') {
  await openToolbar(page);
  await ui(page, `.pm-toolbar [data-color="${color}"]`).click();
}

async function highlights(page) {
  return page.evaluate(() => Object.fromEntries([...CSS.highlights.entries()].map(([name, set]) => [name, [...set].map((range) => range.toString().replace(/\s+/g, ' ').trim())])));
}

async function waitForHighlights(page, predicate, timeout = 6000) {
  const end = Date.now() + timeout;
  let last = {};
  while (Date.now() < end) {
    last = await highlights(page);
    if (predicate(last)) return last;
    await page.waitForTimeout(100);
  }
  throw new Error(`highlights not as expected: ${JSON.stringify(last)}`);
}

async function managerPage(context, extensionId) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/manager.html`);
  return page;
}

let env;
test.before(async () => {
  env = await launch();
  // 这组测试大多测划线本身：先设成“所有网页都开”，默认“点了才开”的行为在最后单独测
  await env.worker.evaluate(() => chrome.storage.local.set({ pmAnnotSettings: { pageMode: 'always' } }));
});
test.after(async () => { await env?.close(); });

test('blog: highlight, add a note, reload, survive page edits, edit by clicking the highlight', async () => {
  const page = await env.context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(BLOG_URL);
  await selectText(page, 'video pretraining improves long-horizon success by 18 percent');
  await highlightSelection(page, 'blue');
  await waitForHighlights(page, (h) => h['pm-hl-blue']?.[0] === 'video pretraining improves long-horizon success by 18 percent');

  // 跨两个文字节点（world model 在 <em> 里）+ 原文里有多个空格
  await selectText(page, 'world model learns the dynamics of the\n       environment so that the robot can plan');
  await openToolbar(page);
  await ui(page, '.pm-toolbar [data-act="note"]').click();
  await ui(page, '.pm-editor textarea').fill('核心想法：用世界模型代替真实试错');
  await ui(page, '.pm-editor [data-color="green"]').click();
  await ui(page, '.pm-editor textarea').press('Control+Enter');
  await waitForHighlights(page, (h) => h['pm-hl-green-n']?.[0]?.startsWith('world model learns the dynamics'));
  assert.equal(await ui(page, '.pm-badge span').textContent(), '2');

  // 刷新：从库里取回来重新上色
  await page.reload();
  await waitForHighlights(page, (h) => h['pm-hl-blue']?.length === 1 && h['pm-hl-green-n']?.length === 1);

  // 作者改了文章（前面加了一段）：按原句 + 前后文重新找到
  pages.blogEdited = true;
  await page.reload();
  await waitForHighlights(page, (h) => h['pm-hl-blue']?.[0] === 'video pretraining improves long-horizon success by 18 percent' && h['pm-hl-green-n']?.length === 1);
  pages.blogEdited = false;

  // 点已经划过的字：弹出笔记框，改颜色
  const box = await page.evaluate(() => {
    const range = [...CSS.highlights.get('pm-hl-blue')][0];
    const rect = range.getClientRects()[0];
    return { x: rect.left + 10, y: rect.top + rect.height / 2 };
  });
  await page.mouse.click(box.x, box.y);
  await ui(page, '.pm-editor [data-color="red"]').click();
  await ui(page, '.pm-editor textarea').fill('只在仿真里测的');
  await ui(page, '.pm-editor [data-act="save"]').click();
  await waitForHighlights(page, (h) => h['pm-hl-red-n']?.length === 1 && !h['pm-hl-blue']);

  // 本页笔记栏：按原文顺序列出，导出 Markdown 带上颜色含义和笔记
  await ui(page, '.pm-badge').click();
  assert.equal(await ui(page, '.pm-card').count(), 2);
  const first = await ui(page, '.pm-card .pm-card-quote').first().textContent();
  assert.match(first, /world model learns/);
  // 普通链接照常能点，不会被当成点高亮
  assert.deepEqual(errors, []);
  await page.close();
});

test('WeChat: the short link and the long link are the same article; highlights inside #js_content only', async () => {
  const page = await env.context.newPage();
  await page.goto(WX_SHORT);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#js_content')).visibility === 'visible');
  await selectText(page, '长程任务成功率提升了 23%，比上一代模型', '#js_content');
  await highlightSelection(page, 'yellow');
  await waitForHighlights(page, (h) => h['pm-hl-yellow']?.[0] === '长程任务成功率提升了 23%，比上一代模型');
  // 正文外的推荐阅读不出工具条
  await page.evaluate(() => getSelection().removeAllRanges());
  await selectText(page, '推荐阅读', '#js_pc_qr_code');
  await page.waitForTimeout(400);
  assert.equal(await ui(page, '.pm-sel').isVisible(), false);

  const other = await env.context.newPage();
  await other.goto(WX_LONG);
  await waitForHighlights(other, (h) => h['pm-hl-yellow']?.[0] === '长程任务成功率提升了 23%，比上一代模型');
  await other.close();
  await page.close();
});

test('strict CSP pages still show the toolbar and highlights', async () => {
  const page = await env.context.newPage();
  await page.goto(CSP_URL);
  await selectText(page, 'highlighting must still work');
  const icon = ui(page, '.pm-icon');
  await icon.waitFor();
  const size = await icon.evaluate((element) => element.getBoundingClientRect().width);
  assert.ok(size >= 24, '样式在严格 CSP 下也生效');
  await highlightSelection(page, 'purple');
  await waitForHighlights(page, (h) => h['pm-hl-purple']?.[0] === 'highlighting must still work');
  await page.close();
});

test('saving the page attaches earlier highlights; the library opens the original page at the highlight', async () => {
  const manager = await managerPage(env.context, env.extensionId);
  const saved = await manager.evaluate(async (url) => {
    const storage = await import('./storage.js');
    const result = await storage.handleApi('/api/papers', { method: 'POST', body: JSON.stringify({ title: 'World models for robots', sourceUrl: url, duplicateAction: 'create' }) });
    return { paper: result.paper, annotations: await storage.listAnnotations({ paperId: result.paper.id }) };
  }, BLOG_URL);
  assert.equal(saved.annotations.length, 2, '收藏前划的两条挂到了这篇下面');

  const blog = await env.context.newPage();
  await blog.goto(BLOG_URL);
  await waitForHighlights(blog, (h) => Object.keys(h).some((name) => name.startsWith('pm-hl-')));
  await ui(blog, '.pm-badge').click();
  await ui(blog, '.pm-panel-status').waitFor();
  assert.match(await ui(blog, '.pm-panel-status').textContent(), /World models for robots/);
  await blog.close();

  const target = saved.annotations.find((row) => row.color === 'red');
  const opened = env.context.waitForEvent('page');
  await manager.evaluate((id) => chrome.runtime.sendMessage({ type: 'pm-annot-open', annotationId: id }), target.id);
  const page = await opened;
  // 后台先开空白页记下要滚到哪条，再跳到原网页
  await page.waitForURL(BLOG_URL);
  await waitForHighlights(page, (h) => h['pm-hl-focus']?.[0] === 'video pretraining improves long-horizon success by 18 percent');
  await page.close();
  await manager.close();
});

test('commands from the shortcut / context menu reach the page script', async () => {
  const page = await env.context.newPage();
  await page.goto(CSP_URL);
  await selectText(page, 'forbids inline styles');
  await env.worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://strict.example.test/*' });
    await chrome.tabs.sendMessage(tab.id, { type: 'pm-annot-command', command: 'highlight' });
  });
  await waitForHighlights(page, (h) => h['pm-hl-yellow']?.includes('forbids inline styles'));
  await page.close();
});

test('library: paper detail lists highlights by material, paints them in the clipped text, and can add more there', async () => {
  const wx = await env.context.newPage();
  await wx.goto(WX_SHORT);
  await waitForHighlights(wx, (h) => h['pm-hl-yellow']?.length === 1);
  let manager = await managerPage(env.context, env.extensionId);
  // 弹窗收藏时的做法：先问网页里的划线脚本要这页的身份，再带着保存
  const saved = await manager.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://mp.weixin.qq.com/*' });
    const info = await chrome.tabs.sendMessage(tab.id, { type: 'pm-annot-page-info' });
    const storage = await import('./storage.js');
    const markdown = '# 具身智能新进展\n\n这篇工作提出了统一的世界模型，把感知、推理和动作放进同一个网络。\n\n在真实厨房里，**长程任务成功率提升了 23%**，比上一代模型更稳定。\n\n作者也承认数据采集成本仍然很高。';
    const result = await storage.handleApi('/api/papers', { method: 'POST', body: JSON.stringify({ title: '具身智能新进展', sourceUrl: tab.url, duplicateAction: 'create', annotationKeys: info.docKeys, clip: { markdown, sourceUrl: tab.url, title: '具身智能新进展' } }) });
    return { id: result.paper.id, info };
  });
  assert.equal(saved.info.unattached, 1, '弹窗能问到这页有 1 条还没收藏的高亮');
  await wx.close();

  await manager.close();
  manager = await env.context.newPage();
  await manager.goto(`chrome-extension://${env.extensionId}/manager.html#paper=${saved.id}`);
  await manager.locator('#paperDetailAnnotations .annot-item').first().waitFor();
  assert.equal(await manager.locator('#paperDetailAnnotations .annot-item').count(), 1);
  assert.match(await manager.locator('#paperDetailAnnotations h5').first().textContent(), /公众号 · 具身智能新进展/);
  await waitForHighlights(manager, (h) => h['pm-hl-yellow']?.[0] === '长程任务成功率提升了 23%，比上一代模型');

  // 直接在剪藏正文里划：原网页删了也能接着做笔记
  await selectText(manager, '作者也承认数据采集成本仍然很高', '#paperDetailClips');
  await manager.locator('.clip-annot-toolbar [data-annot-color="red"]').click();
  await manager.locator('#paperDetailAnnotations .annot-item').nth(1).waitFor();
  assert.equal(await manager.locator('#paperDetailAnnotations .annot-item').count(), 2);
  await waitForHighlights(manager, (h) => h['pm-hl-red']?.[0] === '作者也承认数据采集成本仍然很高');

  const item = manager.locator('#paperDetailAnnotations .annot-item').nth(1);
  await item.locator('[data-annot-act="edit"]').click();
  await item.locator('textarea').fill('**成本**是落地的关键');
  await item.locator('[data-annot-act="save"]').click();
  await manager.locator('#paperDetailAnnotations .annot-note strong').waitFor();

  // 这条也会出现在原网页上（剪藏里划的，按原句找回原网页的位置）
  const again = await env.context.newPage();
  await again.goto(WX_LONG);
  await waitForHighlights(again, (h) => h['pm-hl-red-n']?.[0] === '作者也承认数据采集成本仍然很高');
  await again.close();
  await manager.close();
});

test('notes page: one folded card per article; expand to handle single notes; delete a whole article; filters and search', async () => {
  // 先在一个临时页面上划两条，最后整篇删掉它（别的测试还要用其他页面的高亮）
  const scratch = await env.context.newPage();
  await scratch.goto(APP_URL('scratch'));
  await selectText(scratch, 'Paragraph 3 talks about robot learning');
  await highlightSelection(scratch, 'blue');
  await waitForHighlights(scratch, (h) => h['pm-hl-blue']?.length === 1);
  await addNote(scratch, 'tactile sensing halves the number of failed grasps', '临时笔记', 'purple');
  await scratch.close();

  const manager = await managerPage(env.context, env.extensionId);
  await manager.locator('[data-view="notes"]').click();
  await manager.locator('#notesList .annot-paper-group').first().waitFor();
  const groups = await manager.locator('#notesList .annot-paper-group').count();
  assert.ok(groups >= 4, `一篇文章一张卡片：${groups}`);
  assert.equal(await manager.locator('#notesList .annot-item').count(), 0, '平时收起，只看每篇的概况');
  const card = manager.locator('#notesList .annot-paper-group', { hasText: 'Long post' });
  assert.match(await card.locator('.annot-group-meta').textContent(), /2 条.*1 条写了笔记/);
  assert.match(await card.locator('.annot-group-preview').textContent(), /临时笔记/);
  assert.equal(await card.locator('.annot-badge').textContent(), '未收藏');

  // 点这一篇：展开后能一条条处理
  await card.locator('.annot-group-meta').click();
  assert.equal(await card.locator('.annot-item').count(), 2);
  assert.equal(await manager.locator('#notesList .annot-paper-group.open').count(), 1);
  await card.locator('.annot-item', { hasText: 'Paragraph 3' }).locator('[data-annot-act="edit"]').click();
  await card.locator('.annot-item textarea').fill('展开后单独写的笔记');
  await card.locator('.annot-item [data-annot-act="save"]').click();
  await card.locator('.annot-note', { hasText: '展开后单独写的笔记' }).waitFor();
  await card.locator('.annot-group-toggle').click();
  assert.equal(await card.locator('.annot-item').count(), 0, '再点一下收起');

  // 全部展开后筛选
  await manager.locator('#notesExpandAll').click();
  const total = await manager.locator('#notesList .annot-item').count();
  assert.ok(total >= 8, `全库高亮都在：${total}`);
  assert.equal(await manager.locator('#notesExpandAll').textContent(), '全部收起');
  await manager.locator('#notesColors [data-annot-filter-color="red"]').click();
  const reds = await manager.locator('#notesList .annot-item').count();
  assert.ok(reds >= 2 && reds < total);
  await manager.locator('#notesColors [data-annot-filter-color="red"]').click();
  await manager.locator('#notesSource').selectOption('wx');
  assert.equal(await manager.locator('#notesList .annot-item').count(), 2);
  await manager.locator('#notesSource').selectOption('');
  await manager.locator('#notesExpandAll').click();
  assert.equal(await manager.locator('#notesList .annot-item').count(), 0);
  // 搜索时有结果的那篇自动展开
  await manager.locator('#notesSearch').fill('成本 落地');
  assert.equal(await manager.locator('#notesList .annot-item').count(), 1);
  await manager.locator('#notesSearch').fill('');

  // 单篇导出
  const single = manager.waitForEvent('download');
  await card.locator('[data-annot-group-act="export"]').click();
  assert.match((await single).suggestedFilename(), /^Long post-笔记\.md$/);

  // 删除整篇：先问一句，可以取消
  await card.locator('[data-annot-group-act="delete"]').click();
  assert.match(await card.locator('.annot-group-warn').textContent(), /全部 2 条/);
  await card.locator('[data-annot-group-act="cancel-delete"]').click();
  assert.equal(await card.locator('.annot-group-warn').count(), 0);
  await card.locator('[data-annot-group-act="delete"]').click();
  await card.locator('[data-annot-group-act="confirm-delete"]').click();
  await card.waitFor({ state: 'detached' });
  assert.equal(await manager.locator('#notesList .annot-paper-group').count(), groups - 1);
  const index = (await env.worker.evaluate(() => chrome.storage.local.get('pmAnnotIndex'))).pmAnnotIndex;
  assert.ok(!Object.keys(index).some((key) => key.includes('app.example.test/scratch')), '那一页的高亮也不再显示');

  const download = manager.waitForEvent('download');
  await manager.locator('#notesExport').click();
  const file = await download;
  assert.match(file.suggestedFilename(), /^Paper_Mind-笔记-\d{4}-\d{2}-\d{2}\.md$/);
  await manager.close();
});

test('settings: turning the selection icon off hides it on web pages; renamed colors show up', async () => {
  const manager = await managerPage(env.context, env.extensionId);
  await manager.locator('[data-view="settings"]').click();
  await manager.locator('#annotSelectionIcon').uncheck();
  await manager.locator('[data-annot-label="yellow"]').fill('核心结论');
  await manager.locator('#annotSettingsForm [type="submit"]').click();
  const page = await env.context.newPage();
  await page.goto(CSP_URL);
  await selectText(page, 'This page forbids');
  await page.waitForTimeout(500);
  assert.equal(await ui(page, '.pm-sel').isVisible(), false);
  await ui(page, '.pm-badge').click();
  assert.match(await ui(page, '.pm-card-meta').first().textContent(), /核心结论|灵感/);
  await manager.locator('#annotSelectionIcon').check();
  await manager.locator('#annotSettingsForm [type="submit"]').click();
  await page.evaluate(() => getSelection().removeAllRanges());
  await selectText(page, 'must still work');
  await ui(page, '.pm-icon').waitFor();
  await page.close();
  await manager.close();
});

test('alphaXiv: notes are synced read-only (through the page when the direct request lacks the login), saved papers pick them up', async () => {
  const manager = await managerPage(env.context, env.extensionId);
  await manager.locator('[data-view="notes"]').click();
  await manager.locator('#notesAlphaxivSync').click();
  await manager.locator('#notesList .annot-paper-group', { hasText: 'WALL-OSS' }).waitFor();
  const last = await env.worker.evaluate(() => chrome.storage.local.get('pmAlphaxivSync'));
  assert.equal(last.pmAlphaxivSync.via, 'tab', '直接请求被拒后改在 alphaxiv.org 页面里请求');
  assert.equal(last.pmAlphaxivSync.added, 2);
  assert.equal((await env.context.pages()).filter((page) => page.url().startsWith('https://www.alphaxiv.org')).length, 0, '临时打开的 alphaXiv 页面用完关掉');
  // 只剩这一篇时直接展开
  await manager.locator('#notesSource').selectOption('alphaxiv');
  await manager.locator('#notesList [data-annotation-id="ax_ax-note-1"]').waitFor();
  assert.equal(await manager.locator('#notesList .annot-item').count(), 2);
  assert.match(await manager.locator('#notesList .annot-whole').textContent(), /整篇笔记/);
  assert.equal(await manager.locator('#notesList .annot-external').first().getAttribute('href'), 'https://www.alphaxiv.org/abs/2509.11766v2');
  assert.match(await manager.locator('#notesAlphaxivStatus').textContent(), /新增 2/);

  // 还没收藏这篇：一键收藏，两条笔记都挂上去
  await manager.locator('[data-annot-save-arxiv="2509.11766"]').click();
  await manager.locator('#notesList button.annot-paper-title', { hasText: 'WALL-OSS' }).waitFor();
  const attached = await manager.evaluate(async () => (await (await import('./storage.js')).listAnnotations()).filter((row) => row.external).map((row) => Boolean(row.paperId)));
  assert.deepEqual(attached, [true, true]);

  // 浏览器直接请求能带上登录状态时就不开页面
  pages.alphaxivWorkerStatus = 200;
  await manager.locator('#notesAlphaxivSync').click();
  await manager.locator('#notesAlphaxivStatus', { hasText: '未变 2' }).waitFor();
  assert.equal((await env.worker.evaluate(() => chrome.storage.local.get('pmAlphaxivSync'))).pmAlphaxivSync.via, 'direct');
  await manager.close();

  // alphaXiv 网页上有它自己的划线工具，不再叠 Paper_Mind 的小图标
  const page = await env.context.newPage();
  await page.goto('https://www.alphaxiv.org/abs/2509.11766');
  await selectText(page, 'Explore papers on alphaXiv');
  await page.waitForTimeout(500);
  assert.equal(await ui(page, '.pm-sel').isVisible(), false);
  await page.close();
});

// 两侧笔记的排版检查：每侧卡片互不重叠、在正文外面、不比原句高
async function marginLayout(page) {
  return page.evaluate(() => {
    const root = document.querySelector('#paper-mind-annotator').shadowRoot;
    const cards = [...root.querySelectorAll('.pm-margin .pm-mcard')].map((card) => ({ id: card.dataset.id, side: card.classList.contains('side-left') ? 'left' : 'right', box: card.getBoundingClientRect().toJSON() }));
    const article = document.querySelector('article').getBoundingClientRect().toJSON();
    return { cards, markers: root.querySelectorAll('.pm-margin .pm-marker').length, article };
  });
}

test('margin notes: all notes beside the text, aligned and not overlapping; markers when there is no room; off again', async () => {
  const page = await env.context.newPage();
  await page.goto(BLOG_URL);
  await waitForHighlights(page, (h) => Object.keys(h).some((name) => name.endsWith('-n')));
  await ui(page, '.pm-margin-toggle').click();
  await page.waitForFunction(() => document.querySelector('#paper-mind-annotator').shadowRoot.querySelectorAll('.pm-margin .pm-mcard').length >= 2);
  const layout = await marginLayout(page);
  for (const side of ['left', 'right']) {
    const boxes = layout.cards.filter((card) => card.side === side).map((card) => card.box).sort((a, b) => a.top - b.top);
    for (let i = 1; i < boxes.length; i += 1) assert.ok(boxes[i].top >= boxes[i - 1].bottom + 8, `${side} 侧卡片不重叠`);
  }
  for (const card of layout.cards) {
    if (card.side === 'left') assert.ok(card.box.right <= layout.article.left - 10, '左侧卡片在正文外');
    else assert.ok(card.box.left >= layout.article.right + 10, '右侧卡片在正文外');
  }
  // 卡片和原句同一高度（第一张没被挤下去的应该几乎对齐）
  const aligned = await page.evaluate((id) => {
    const ranges = ['pm-hl-green-n', 'pm-hl-red-n', 'pm-hl-yellow-n', 'pm-hl-blue-n', 'pm-hl-purple-n'].flatMap((name) => [...(CSS.highlights.get(name) || [])]);
    const card = document.querySelector('#paper-mind-annotator').shadowRoot.querySelector(`.pm-mcard[data-id="${id}"]`).getBoundingClientRect();
    return Math.min(...ranges.map((range) => Math.abs(range.getClientRects()[0].top - card.top)));
  }, [...layout.cards].sort((a, b) => a.box.top - b.box.top)[0].id);
  assert.ok(aligned < 12, `卡片和原句对齐（差 ${aligned}px）`);
  assert.equal(await ui(page, '.pm-margin-toggle').getAttribute('aria-pressed'), 'true');

  // 点有笔记的高亮：旁边那张卡片跳一下，不弹笔记框
  const point = await page.evaluate(() => { const range = [...CSS.highlights.get('pm-hl-red-n')][0]; const rect = range.getClientRects()[0]; return { x: rect.left + 8, y: rect.top + rect.height / 2 }; });
  await page.mouse.click(point.x, point.y);
  await ui(page, '.pm-mcard.pulse').waitFor();
  assert.equal(await ui(page, '.pm-editor').isVisible(), false);

  // 窗口变窄：两边放不下，改成原句末尾的小标记
  await page.setViewportSize({ width: 760, height: 900 });
  await page.waitForFunction(() => document.querySelector('#paper-mind-annotator').shadowRoot.querySelectorAll('.pm-margin .pm-marker').length >= 2);
  await ui(page, '.pm-marker').first().hover();
  await ui(page, '.pm-peek').waitFor();
  await page.setViewportSize({ width: 1280, height: 900 });

  // 设置是全局的：另一个页面也跟着显示；关掉后都收起
  await ui(page, '.pm-margin-toggle').click();
  await page.waitForFunction(() => !document.querySelector('#paper-mind-annotator').shadowRoot.querySelectorAll('.pm-margin .pm-mcard, .pm-margin .pm-marker').length);
  assert.equal((await env.worker.evaluate(() => chrome.storage.local.get('pmAnnotSettings'))).pmAnnotSettings.noteDisplay, 'click');
  await page.close();
});

// 卡片和对应原句的高度差（卡片没被挤下去时应该几乎为 0）；看不见（被裁掉）的卡片记 visible=false
async function cardOffsets(page) {
  return page.evaluate(() => {
    const root = document.querySelector('#paper-mind-annotator').shadowRoot;
    const ranges = ['pm-hl-green-n', 'pm-hl-red-n', 'pm-hl-yellow-n', 'pm-hl-blue-n', 'pm-hl-purple-n'].flatMap((name) => [...(CSS.highlights.get(name) || [])]);
    return [...root.querySelectorAll('.pm-margin .pm-mcard')].map((card) => {
      const box = card.getBoundingClientRect();
      const diff = Math.min(...ranges.map((range) => Math.abs(range.getClientRects()[0].top - box.top)));
      const hit = root.elementFromPoint(box.left + box.width / 2, box.top + 6);
      return { diff, visible: Boolean(hit && card.contains(hit)), top: box.top };
    });
  });
}

async function addNote(page, text, note, color) {
  await selectText(page, text);
  await openToolbar(page);
  await ui(page, '.pm-toolbar [data-act="note"]').click();
  await ui(page, '.pm-editor textarea').fill(note);
  await ui(page, `.pm-editor [data-color="${color}"]`).click();
  await ui(page, '.pm-editor textarea').press('Control+Enter');
  await waitForHighlights(page, (h) => h[`pm-hl-${color}-n`]?.some((part) => part === text));
}

test('margin notes follow their sentences when the page scrolls: the whole window, an inner box, or the body', async () => {
  for (const mode of ['window', 'div', 'body']) {
    const page = await env.context.newPage();
    await page.goto(APP_URL(mode));
    await addNote(page, 'simulation data alone transfers poorly', '仿真数据迁移差', 'red');
    await addNote(page, 'tactile sensing halves the number of failed grasps', '触觉很关键', 'green');
    const settings = (await env.worker.evaluate(() => chrome.storage.local.get('pmAnnotSettings'))).pmAnnotSettings;
    if (settings.noteDisplay !== 'all') await ui(page, '.pm-margin-toggle').click();
    await page.waitForFunction(() => document.querySelector('#paper-mind-annotator').shadowRoot.querySelectorAll('.pm-margin .pm-mcard').length === 2);
    const before = await cardOffsets(page);
    assert.ok(before.every((card) => card.diff < 12 && card.visible), `${mode}：一开始卡片和原句对齐 ${JSON.stringify(before)}`);

    // 往下滚 300px：卡片跟着原句一起上移
    await page.evaluate((how) => {
      if (how === 'window') window.scrollBy(0, 300);
      else document.getElementById('scroller').scrollTop += 300;
    }, mode);
    await page.waitForTimeout(150);
    const after = await cardOffsets(page);
    const sorted = [...after].sort((a, b) => a.top - b.top);
    assert.ok(after.every((card) => card.diff < 12), `${mode}：滚动后卡片还和原句对齐 ${JSON.stringify(after)}`);
    assert.ok(Math.abs(sorted[1].top - [...before].sort((a, b) => a.top - b.top)[1].top + 300) < 3, `${mode}：卡片随页面移动了 300px`);
    if (mode === 'div') assert.equal(sorted[0].visible, false, '滚到顶上标题栏底下的卡片被遮住，不浮在标题栏上');
    assert.equal(sorted[1].visible, true);

    // 悬停卡片：连线连到正文边上，滚动后位置照样对
    await ui(page, '.pm-mcard').nth(after.indexOf(sorted[1])).hover();
    const line = await page.evaluate(() => {
      const root = document.querySelector('#paper-mind-annotator').shadowRoot;
      const dot = root.querySelector('.pm-connector circle')?.getBoundingClientRect();
      const range = [...CSS.highlights.get('pm-hl-green-n')][0].getClientRects()[0];
      return dot ? Math.abs(dot.top + dot.height / 2 - (range.top + range.height / 2)) : null;
    });
    assert.ok(line !== null && line < 4, `${mode}：连线端点和原句同高（差 ${line}px）`);

    // 文章上面晚加载出一张图（整页大小不变的那两种也算）：卡片重新对齐
    await page.mouse.move(5, 5);
    await page.evaluate(() => document.querySelector('article').insertAdjacentHTML('afterbegin', '<div style="height:120px">image</div>'));
    await page.waitForTimeout(300);
    const shifted = await cardOffsets(page);
    assert.ok(shifted.every((card) => card.diff < 12), `${mode}：内容变高后卡片重新对齐 ${JSON.stringify(shifted)}`);
    await page.close();
  }
  // 还原成“点到才显示”，免得影响后面的测试
  await env.worker.evaluate(async () => {
    const { pmAnnotSettings } = await chrome.storage.local.get('pmAnnotSettings');
    await chrome.storage.local.set({ pmAnnotSettings: { ...pmAnnotSettings, noteDisplay: 'click' } });
  });
});

test('by default highlighting stays off until it is turned on for the page (as the popup switch does); off hides existing highlights', async () => {
  await env.worker.evaluate(async () => {
    const { pmAnnotSettings } = await chrome.storage.local.get('pmAnnotSettings');
    await chrome.storage.local.set({ pmAnnotSettings: { ...pmAnnotSettings, pageMode: 'manual', selectionIcon: true } });
  });
  const page = await env.context.newPage();
  await page.goto('https://strict.example.test/fresh-page');
  await selectText(page, 'highlighting must still work');
  await page.waitForTimeout(500);
  assert.equal(await ui(page, '.pm-sel').isVisible(), false, '没开的页面选中文字不弹图标');
  assert.equal(await ui(page, '.pm-dock').isVisible(), false);

  // 弹窗里的开关：先问这页的状态，再让网页脚本打开
  const toggle = (on) => env.worker.evaluate(async ([pageUrl, value]) => {
    const [tab] = await chrome.tabs.query({ url: pageUrl });
    const info = await chrome.tabs.sendMessage(tab.id, { type: 'pm-annot-page-info' });
    const result = await chrome.tabs.sendMessage(tab.id, { type: 'pm-annot-enable', on: value });
    return { before: info.enabled, after: result.enabled };
  }, ['https://strict.example.test/fresh-page', on]);
  assert.deepEqual(await toggle(true), { before: false, after: true });
  await page.evaluate(() => getSelection().removeAllRanges());
  await selectText(page, 'highlighting must still work');
  await ui(page, '.pm-icon').waitFor();
  await highlightSelection(page, 'green');
  await waitForHighlights(page, (h) => h['pm-hl-green']?.[0] === 'highlighting must still work');

  // 下次打开还是开着（记住了）
  await page.reload();
  await waitForHighlights(page, (h) => h['pm-hl-green']?.length === 1);

  // 在弹窗里关掉：高亮和标签都不显示，笔记还在库里
  assert.deepEqual(await toggle(false), { before: true, after: false });
  await waitForHighlights(page, (h) => !h['pm-hl-green']);
  assert.equal(await ui(page, '.pm-dock').isVisible(), false);
  await page.reload();
  await page.waitForTimeout(600);
  assert.equal((await highlights(page))['pm-hl-green'], undefined, '关掉的页面重新打开也不显示');
  const kept = await env.worker.evaluate(() => chrome.storage.local.get('pmAnnotIndex'));
  assert.ok(Object.keys(kept.pmAnnotIndex).some((key) => key.includes('strict.example.test/fresh-page')), '笔记还在库里');

  // 快捷键 / 右键菜单是主动叫 Paper_Mind：没开的页面顺便开上并划线
  const other = await env.context.newPage();
  await other.goto('https://strict.example.test/another');
  await selectText(other, 'forbids inline styles');
  await env.worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://strict.example.test/another' });
    await chrome.tabs.sendMessage(tab.id, { type: 'pm-annot-command', command: 'highlight' });
  });
  await waitForHighlights(other, (h) => h['pm-hl-yellow']?.includes('forbids inline styles'));
  await other.close();
  await page.close();
});
