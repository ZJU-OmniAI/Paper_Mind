// PDF 高亮端到端：同时装 Paper_Mind 和 LLM_in_PDF 两个插件。
// LLM_in_PDF 默认找同级目录 ../LLM_in_Work/LLM_in_PDF/extension，也可以用 LLM_IN_PDF_EXTENSION 指定；找不到就跳过。
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { chromium } from 'playwright';

const PAPER_MIND = path.resolve('extension');
const READER_EXT = process.env.LLM_IN_PDF_EXTENSION || path.resolve('..', 'LLM_in_Work', 'LLM_in_PDF', 'extension');
const READER_ID = 'acafiedlcaibhilacmadmiklkfhmlhjo';
const available = existsSync(path.join(READER_EXT, 'manifest.json'));

const paperHtml = (edited) => `<!doctype html><html><body style="font:15px/1.6 Helvetica;margin:60px">
  <h1>Unified World Models for Embodied Agents</h1>
  ${edited ? '<p>Version 2 note: we rewrote the introduction and added a new related-work paragraph before the method section.</p>'.repeat(3) : ''}
  <p>Abstract. We present a unified world model that predicts future observations and actions jointly.</p>
  <p>Our model improves long-horizon success by twenty three percent on the real kitchen benchmark.</p>
  <p>However, collecting robot data remains expensive and slow.</p></body></html>`;

let env;
test.before(async () => {
  if (!available) return;
  const userDataDir = await mkdtemp(path.join(os.tmpdir(), 'pm-pdf-e2e-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium', headless: true, viewport: { width: 1400, height: 900 },
    args: [`--disable-extensions-except=${PAPER_MIND},${READER_EXT}`, `--load-extension=${PAPER_MIND},${READER_EXT}`]
  });
  // 现场生成两版 PDF：第二版前面多了几段，同一句话换了位置（相当于 arXiv 出了 v2）
  const maker = await context.newPage();
  const pdfs = {};
  for (const version of ['v1', 'v2']) {
    await maker.setContent(paperHtml(version === 'v2'));
    pdfs[version] = await maker.pdf({ format: 'A4' });
  }
  // 另一篇完全不同的 PDF：同一个文件（指纹相同）在哪个地址打开都算同一篇
  await maker.setContent('<body style="font:15px Helvetica;margin:60px"><h1>A Different Paper About Navigation</h1><p>Agents navigate long corridors with sparse rewards.</p></body>');
  pdfs.fresh = await maker.pdf({ format: 'A4' });
  await maker.close();
  const served = { version: 'v1' };
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/pdf');
    res.end(req.url.includes('fresh') ? pdfs.fresh : pdfs[served.version]);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const pdfUrl = `http://127.0.0.1:${server.address().port}/paper.pdf`;
  const workers = () => context.serviceWorkers().map((worker) => new URL(worker.url()).host);
  while (!workers().includes(READER_ID) || workers().length < 2) await context.waitForEvent('serviceworker');
  const paperMindId = workers().find((id) => id !== READER_ID);
  // 先设成“所有网页都开”测划线本身；默认“点了才开”的行为在最后单独测
  await context.serviceWorkers().find((worker) => worker.url().includes(paperMindId)).evaluate(() => chrome.storage.local.set({ pmAnnotSettings: { pageMode: 'always' } }));
  env = { context, server, served, pdfUrl, paperMindId, userDataDir };
});
test.after(async () => {
  if (!env) return;
  await env.context.close();
  env.server.close();
  await rm(env.userDataDir, { recursive: true, force: true });
});

async function readerPage(hash = '') {
  const page = await env.context.newPage();
  await page.goto(`chrome-extension://${READER_ID}/reader/reader.html?url=${encodeURIComponent(env.pdfUrl)}${hash}`);
  await page.locator('#pm-notes-button').waitFor();
  return page;
}

async function selectInPdf(page, text) {
  await page.waitForFunction((needle) => [...document.querySelectorAll('.textLayer')].some((layer) => layer.textContent.replace(/\s+/g, ' ').includes(needle)), text);
  await page.evaluate((needle) => {
    for (const layer of document.querySelectorAll('.textLayer')) {
      const nodes = [];
      let all = '';
      const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) { nodes.push([node, all.length]); all += node.data; }
      const at = all.indexOf(needle);
      if (at < 0) continue;
      const locate = (pos, end) => { for (let i = nodes.length - 1; i >= 0; i -= 1) { const [node, start] = nodes[i]; if (start < pos || (start === pos && !end)) return [node, pos - start]; } };
      const range = document.createRange();
      range.setStart(...locate(at, false));
      range.setEnd(...locate(at + needle.length, true));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      return;
    }
    throw new Error(`not in text layer: ${needle}`);
  }, text);
}

const overlayCount = (page) => page.locator('.pm-annot-rect').count();

test('PDF in LLM_in_PDF: highlight, note, survive reload and zoom, relocate in a new version, jump back from the library', { skip: !available && 'LLM_in_PDF extension not found' }, async () => {
  const reader = await env.context.serviceWorkers().find((worker) => worker.url().includes(READER_ID));
  assert.equal((await reader.evaluate(() => chrome.storage.local.get('paperMindId'))).paperMindId, env.paperMindId, 'Paper_Mind 启动时报了到');

  let page = await readerPage();
  const sentence = 'improves long-horizon success by twenty three percent';
  await selectInPdf(page, sentence);
  await page.locator('.pm-toolbar [data-color="green"]').click();
  await page.locator('.pm-annot-rect').first().waitFor();
  assert.match(await page.locator('#pm-notes-button').textContent(), /笔记 1/);

  await selectInPdf(page, 'collecting robot data remains expensive');
  await page.locator('.pm-toolbar [data-act="note"]').click();
  await page.locator('.pm-editor textarea').fill('数据成本是瓶颈');
  await page.locator('.pm-editor [data-act="save"]').click();
  await page.waitForFunction(() => document.querySelectorAll('.pm-annot-rect.has-note').length >= 1);

  // 刷新、缩放后都还在
  await page.reload();
  await page.locator('.pm-annot-rect.has-note').first().waitFor();
  await page.waitForFunction(() => !document.querySelector('.page.loading'));
  const before = await page.evaluate(() => document.querySelector('.pm-annot-rect').getBoundingClientRect().width);
  await page.locator('#zoom').selectOption('1.5');
  await page.waitForFunction((width) => { const box = document.querySelector('.pm-annot-rect')?.getBoundingClientRect(); return box && box.width > width * 1.2; }, before);

  // 点高亮：弹出笔记框，里面是刚写的笔记
  await page.locator('#zoom').selectOption('page-width');
  await page.waitForTimeout(600);
  const target = await page.locator('.pm-annot-rect.has-note').first().boundingBox();
  await page.mouse.click(target.x + 4, target.y + target.height / 2);
  assert.equal(await page.locator('.pm-editor textarea').inputValue(), '数据成本是瓶颈');
  await page.keyboard.press('Escape');

  // 本文笔记栏
  await page.locator('#pm-notes-button').click();
  assert.equal(await page.locator('.pm-panel .pm-card').count(), 2);
  await page.close();

  // 出了新版本：同一地址、内容变了（文件指纹不同），按原句重新找到
  env.served.version = 'v2';
  page = await readerPage();
  await page.waitForFunction(() => document.querySelectorAll('.pm-annot-rect').length >= 2, null, { timeout: 15000 });
  await page.locator('#pm-notes-button').click();
  assert.equal(await page.locator('.pm-panel .pm-card.lost').count(), 0, '两条都在新版本里找到了');
  await page.close();
  env.served.version = 'v1';

  // 收藏这篇：之前划的线挂到论文下；从库里「回原文」跳到那一页并闪一下
  const manager = await env.context.newPage();
  await manager.goto(`chrome-extension://${env.paperMindId}/manager.html`);
  const saved = await manager.evaluate(async (url) => {
    const storage = await import('./storage.js');
    const result = await storage.handleApi('/api/papers', { method: 'POST', body: JSON.stringify({ title: 'Unified World Models for Embodied Agents', sourceUrl: url, duplicateAction: 'create' }) });
    return storage.listAnnotations({ paperId: result.paper.id });
  }, env.pdfUrl);
  assert.equal(saved.length, 2);
  assert.ok(saved.every((row) => row.surface === 'pdf' && row.pdf.rects.length));
  const opened = env.context.waitForEvent('page');
  await manager.evaluate((id) => chrome.runtime.sendMessage({ type: 'pm-annot-open', annotationId: id }), saved.find((row) => row.note).id);
  page = await opened;
  await page.waitForFunction(() => document.querySelector('.pm-annot-rect.flash'), null, { timeout: 15000 });
  assert.ok(await overlayCount(page) >= 2);
  await page.close();
  await manager.close();
});

test('PDF: notes that carry only the quote (as synced from alphaXiv) are found by their text; whole-paper notes are listed apart', { skip: !available && 'LLM_in_PDF extension not found' }, async () => {
  env.served.version = 'v2';
  const manager = await env.context.newPage();
  await manager.goto(`chrome-extension://${env.paperMindId}/manager.html`);
  await manager.evaluate(async (url) => {
    const storage = await import('./storage.js');
    const base = { surface: 'pdf', docKeys: [`pdf:url:${url}`], url: '', external: { source: 'alphaxiv', id: 'x', url: 'https://www.alphaxiv.org/abs/2509.11766v2', hash: 'h' } };
    await storage.importExternalAnnotations([
      { ...base, id: 'ax_quote', quote: { exact: 'predicts future observations and actions jointly' }, pdf: { page: 1, rects: [] }, color: 'purple', note: '从 alphaXiv 来的' },
      { ...base, id: 'ax_whole', quote: { exact: '' }, pdf: { page: 0, rects: [] }, note: '整篇的想法' }
    ]);
  }, env.pdfUrl);
  await manager.close();
  const page = await readerPage();
  await page.waitForFunction(() => document.querySelector('.pm-annot-rect.has-note'), null, { timeout: 15000 });
  await page.locator('#pm-notes-button').click();
  await page.locator('.pm-panel .pm-whole').waitFor();
  assert.match(await page.locator('.pm-panel .pm-whole').textContent(), /整篇笔记 · 1/);
  assert.match(await page.locator('.pm-panel').textContent(), /来自 alphaXiv/);
  await page.close();
  env.served.version = 'v1';
});

test('PDF margin notes: fit-width leaves room on both sides; an explicit zoom with no room shows markers', { skip: !available && 'LLM_in_PDF extension not found' }, async () => {
  const page = await readerPage();
  await page.locator('.pm-annot-rect.has-note').first().waitFor();
  const before = await page.evaluate(() => document.querySelector('.page').offsetWidth);
  await page.locator('#pm-margin-button').click();
  await page.waitForFunction(() => document.querySelectorAll('.pm-margin-layer .pm-mcard').length >= 1);
  await page.waitForFunction((width) => document.querySelector('.page').offsetWidth < width - 200, before);
  const layout = await page.evaluate(() => {
    const pageBox = document.querySelector('.page').getBoundingClientRect();
    return { page: pageBox.toJSON(), cards: [...document.querySelectorAll('.pm-margin-layer .pm-mcard')].map((card) => ({ side: card.classList.contains('side-left') ? 'left' : 'right', box: card.getBoundingClientRect().toJSON() })) };
  });
  for (const card of layout.cards) {
    if (card.side === 'left') assert.ok(card.box.right <= layout.page.left - 8, '左侧卡片在页面外');
    else assert.ok(card.box.left >= layout.page.right + 8, '右侧卡片在页面外');
  }
  // 上下滚动：卡片跟着对应的高亮一起走，不钉在屏幕上
  const offsets = () => page.evaluate(() => [...document.querySelectorAll('.pm-margin-layer .pm-mcard')].map((card) => {
    const mark = document.querySelector(`.pm-annot-rect[data-id="${CSS.escape(card.dataset.id)}"]`);
    return { card: card.getBoundingClientRect().top, mark: mark?.getBoundingClientRect().top };
  }));
  // 测试 PDF 只有一页，缩小后整页放得下；把窗口调矮才滚得动
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: viewport.width, height: 520 });
  await page.waitForTimeout(500);
  const still = await offsets();
  const moved = await page.evaluate(() => { const box = document.querySelector('#viewer-container'); const from = box.scrollTop; box.scrollTop += 160; return box.scrollTop - from; });
  assert.ok(moved > 50, `阅读器能往下滚（滚了 ${moved}px）`);
  await page.waitForTimeout(150);
  const scrolled = await offsets();
  scrolled.forEach((now, index) => {
    assert.ok(Math.abs((still[index].card - now.card) - moved) < 2, `卡片随页面上移 ${moved}px`);
    // 整篇笔记没有对应的高亮，只看卡片本身
    if (now.mark !== undefined) assert.ok(Math.abs((now.card - now.mark) - (still[index].card - still[index].mark)) < 2, '卡片和高亮的相对位置不变');
  });
  await page.setViewportSize(viewport);
  // 手动选了 200%：页面撑满，两侧放不下，改成小标记
  await page.locator('#zoom').selectOption('2');
  await page.waitForFunction(() => document.querySelectorAll('.pm-margin-layer .pm-marker').length >= 1, null, { timeout: 10000 });
  await page.locator('#zoom').selectOption('page-width');
  await page.locator('#pm-margin-button').click();
  await page.waitForFunction(() => !document.querySelector('.pm-margin-layer').children.length);
  await page.close();
});

test('PDF: by default the notes buttons stay hidden until the popup switch turns them on for that PDF', { skip: !available && 'LLM_in_PDF extension not found' }, async () => {
  const worker = env.context.serviceWorkers().find((item) => item.url().includes(env.paperMindId));
  await worker.evaluate(async () => {
    const { pmAnnotSettings } = await chrome.storage.local.get('pmAnnotSettings');
    await chrome.storage.local.set({ pmAnnotSettings: { ...pmAnnotSettings, pageMode: 'manual', noteDisplay: 'click' } });
  });
  const freshUrl = env.pdfUrl.replace('paper.pdf', 'fresh.pdf');
  const page = await env.context.newPage();
  await page.goto(`chrome-extension://${READER_ID}/reader/reader.html?url=${encodeURIComponent(freshUrl)}`);
  // 注意：Chrome 生成的 PDF 里 “fi” 是合字（Uniﬁed），按别的词等文字层出来
  await page.waitForFunction(() => document.querySelector('.textLayer')?.textContent.includes('Navigation'));
  await page.waitForTimeout(800);
  assert.equal(await page.locator('#pm-notes-button').isVisible(), false, '没开的 PDF 不显示笔记按钮');
  // 弹窗打开开关时走的路：Paper_Mind 后台 → LLM_in_PDF 后台 → 这个阅读器页面
  const manager = await env.context.newPage();
  await manager.goto(`chrome-extension://${env.paperMindId}/manager.html`);
  const result = await manager.evaluate(async (readerUrl) => {
    const [tab] = await chrome.tabs.query({ url: readerUrl });
    return chrome.runtime.sendMessage({ type: 'pm-reader-notes', tabId: tab.id, url: tab.url, on: true });
  }, `chrome-extension://${READER_ID}/reader/reader.html*`);
  assert.equal(result.enabled, true);
  await page.locator('#pm-notes-button').waitFor();
  await manager.close();
  await page.close();
});
