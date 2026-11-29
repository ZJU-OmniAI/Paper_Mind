import { handleApi, createAnnotation, updateAnnotation, deleteAnnotation, getAnnotation, lookupAnnotations, annotationPageStatus, readAnnotationSettings, importExternalAnnotations, setNoteDisplay, setPageNotes, pageNotesEnabled } from "./storage.js";
import { alphaxivNoteToAnnotation, alphaxivNotesUrl, alphaxivPageFetcher, collectAlphaxivNotes, fetchAlphaxivPageDirect } from "./alphaxiv-notes.js";
import { archiveClipImages, askOffscreen, waitForDownload } from "./clip-archive.js";
import { createTagAnalysisRunner } from "./tag-analysis-worker.js";

const DAILY_BACKUP_ALARM = "daily-json-backup";
const PAPER_ANALYSIS_ALARM = "paper-analyses-update";
const LEGACY_PAPER_GRAPH_ALARM = "paper-graphs-update";
const BACKUP_META_KEY = "paperTagDailyBackupMeta";
const BACKUP_HOUR = 16;
const BACKUP_MINUTE = 0;
const ALARM_DRIFT_TOLERANCE_MS = 60 * 1000;

function todayString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function backupTimeFor(date = new Date()) {
  const backupTime = new Date(date);
  backupTime.setHours(BACKUP_HOUR, BACKUP_MINUTE, 0, 0);
  return backupTime;
}

function nextBackupTime(from = new Date()) {
  const backupTime = backupTimeFor(from);
  if (backupTime <= from) {
    backupTime.setDate(backupTime.getDate() + 1);
  }
  return backupTime;
}

function isPastBackupTime(date = new Date()) {
  return date >= backupTimeFor(date);
}

async function scheduleDailyBackup() {
  const existing = await chrome.alarms.get(DAILY_BACKUP_ALARM);
  const nextTime = nextBackupTime();
  if (existing && Math.abs((existing.scheduledTime || 0) - nextTime.getTime()) < ALARM_DRIFT_TOLERANCE_MS) {
    return;
  }
  if (existing) {
    await chrome.alarms.clear(DAILY_BACKUP_ALARM);
  }
  await chrome.alarms.create(DAILY_BACKUP_ALARM, {
    when: nextTime.getTime()
  });
}

async function shouldBackupNow() {
  const values = await chrome.storage.local.get([BACKUP_META_KEY]);
  const meta = values[BACKUP_META_KEY] || {};
  const now = new Date();
  if (meta.lastDate === todayString()) return false;
  return isPastBackupTime(now);
}

async function markBackupComplete() {
  await chrome.storage.local.set({
    [BACKUP_META_KEY]: {
      lastDate: todayString(),
      lastBackupAt: new Date().toISOString()
    }
  });
}

// Chrome 把 URL 长度卡在 2MB，中文用 encodeURIComponent 一个字要 9 个字符，
// 库大一点（尤其存了网页剪藏正文）就会超限导致备份静默失败；base64 只涨 1/3。
function jsonDataUrl(json) {
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return `data:application/json;base64,${btoa(binary)}`;
}

// 以前整库都拼成 data: 地址下载，库一过 2MB（存几篇公众号剪藏就过了）Chrome 就拒收，
// 备份从此静默跳过。现在小库照旧走 data:，大库交给 offscreen 变成 blob: 地址再下载。
async function downloadBackupJson(json, filename) {
  let url = "";
  let objectUrl = "";
  if (json.length < 1000000) url = jsonDataUrl(json);
  else {
    await ensureOffscreen();
    objectUrl = (await askOffscreen({ type: "text-blob", text: json, mime: "application/json" })).objectUrl;
    url = objectUrl;
  }
  try {
    const downloadId = await chrome.downloads.download({ url, filename, saveAs: false, conflictAction: "uniquify" });
    await waitForDownload(downloadId);
  } finally {
    if (objectUrl) askOffscreen({ type: "clip-blob-release", objectUrls: [objectUrl] }).catch(() => {});
  }
}

async function runDailyBackup() {
  if (!(await shouldBackupNow())) return;
  const payload = await handleApi("/api/export");
  const json = `${JSON.stringify(payload, null, 2)}\n`;
  const stopKeepAlive = startKeepAlive();
  try {
    await downloadBackupJson(json, `Paper_Mind-backup-${todayString()}.json`);
    await markBackupComplete();
  } catch (err) {
    console.warn("每日自动备份失败", err?.message || err);
  } finally {
    stopKeepAlive();
  }
}

/* ----- 新论文自动生成 LLM 相似推荐 ----- */

// 连续添加多篇时排队串行执行，避免并发写库互相覆盖
let autoRecommendQueue = Promise.resolve();

// LLM 一次要跑几十秒，期间每 20 秒调一次扩展 API 重置 service worker
// 的 30 秒空闲计时，避免后台中途被杀导致推荐丢失
function startKeepAlive() {
  const timer = setInterval(() => {
    chrome.runtime.getPlatformInfo(() => {});
  }, 20000);
  return () => clearInterval(timer);
}

// Wakeups may come from source edits or legacy callers. Storage selects only
// explicitly requested manual analyses; a wakeup never authorizes model work.
const paperAnalysisRunner = createTagAnalysisRunner({
  updateNext: body => handleApi("/api/paper-analyses/update-next", { method: "POST", body }),
  notify: message => chrome.runtime.sendMessage(message).catch(() => {}),
  keepAlive: startKeepAlive,
  scheduleWake: async () => {
    if (!await chrome.alarms.get(PAPER_ANALYSIS_ALARM)) {
      await chrome.alarms.create(PAPER_ANALYSIS_ALARM, { delayInMinutes: 1, periodInMinutes: 1 });
    }
  },
  clearWake: () => chrome.alarms.clear(PAPER_ANALYSIS_ALARM)
});

async function autoRecommendForPaper(paperId) {
  const stopKeepAlive = startKeepAlive();
  try {
    const result = await handleApi(`/api/papers/${encodeURIComponent(paperId)}/similar-llm`, { method: "POST" });
    // 只有真的调通模型并落库时才广播；模型没配 key 或调用失败时静默跳过
    if (result?.llmUsed && result.paper) {
      chrome.runtime
        .sendMessage({ type: "auto-recommend-similar-done", paperId, paper: result.paper })
        .catch(() => {});
    }
  } catch (err) {
    console.warn("自动相似推荐失败", paperId, err?.message || err);
  } finally {
    stopKeepAlive();
  }
}

async function autoTranslateForPaper(paperId) {
  const stopKeepAlive = startKeepAlive();
  try {
    const result = await handleApi(`/api/papers/${encodeURIComponent(paperId)}/translate-abstract`, { method: "POST" });
    if (result?.translated && result.paper) {
      chrome.runtime
        .sendMessage({ type: "auto-translate-abstract-done", paperId, paper: result.paper })
        .catch(() => {});
    }
  } catch (err) {
    console.warn("自动翻译摘要失败", paperId, err?.message || err);
  } finally {
    stopKeepAlive();
  }
}

/* ----- 保存后补全论文信息（作者 / 年份 / 出处 / 完整摘要） ----- */

// 单独排队：查 arXiv / Semantic Scholar 只要几秒，不该排在几十秒的 LLM 任务后面；
// 串行执行，连续保存多篇时也不会同时打满学术数据库的限流
let bibliographyQueue = Promise.resolve();

async function fillBibliographyForPaper(paperId) {
  const stopKeepAlive = startKeepAlive();
  try {
    const result = await handleApi(`/api/papers/${encodeURIComponent(paperId)}/bibliography`, { method: "POST" });
    if (result?.status === "filled" && result.paper) {
      chrome.runtime.sendMessage({ type: "bibliography-filled", paperId, paper: result.paper, filled: result.filled }).catch(() => {});
    }
  } catch (err) {
    console.warn("论文信息补全失败", paperId, err?.message || err);
  } finally {
    stopKeepAlive();
  }
}

// Separate queue: saving papers never waits for descriptions, translations or recommendations.
let descriptionRunning = false;
let descriptionRequested = false;
let descriptionManualRequested = false;
async function queueTagDescriptions({ retry = false } = {}) {
  descriptionRequested = true;
  descriptionManualRequested ||= retry;
  if (descriptionRunning) return;
  descriptionRunning = true;
  const stop = startKeepAlive();
  let manualRun = false;
  const attempted = new Set();
  try {
    do {
      descriptionRequested = false;
      manualRun ||= descriptionManualRequested;
      descriptionManualRequested = false;
      const state = await handleApi("/api/state");
      if (state.config.autoDescribeTags === false && !manualRun) break;
      const result = await handleApi("/api/tags/describe", { method: "POST", body: { retry: manualRun, excludeTagIds: [...attempted] } });
      for (const id of result.attemptedIds || []) attempted.add(id);
      chrome.runtime.sendMessage({ type: "tag-descriptions-updated", generated: result.generated || 0, error: result.error || "" }).catch(() => {});
      if (result.error || (!result.generated && !result.remaining)) break;
      if (result.remaining > 0) descriptionRequested = true;
    } while (descriptionRequested);
  } catch (err) {
    chrome.runtime.sendMessage({ type: "tag-descriptions-updated", error: err.message }).catch(() => {});
  } finally {
    descriptionRunning = false;
    stop();
  }
}

/* ----- 网页剪藏：把正文里的图片存成磁盘上的真实文件 ----- */

const OFFSCREEN_URL = "offscreen.html";

// 存图必须在后台做：popup 保存完就关了，在 popup 里下载会被中途掐断。
// 具体流程在 clip-archive.js（跑在这个 SW 里，因为只有这里能用 chrome.downloads），
// 其中"把 Blob 变成一个可下载的地址"这一步 SW 干不了，转交给 offscreen 文档。
let offscreenReady = null;

async function ensureOffscreen() {
  const existing = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
  if (existing.length) return;
  if (!offscreenReady) {
    offscreenReady = chrome.offscreen
      .createDocument({
        url: OFFSCREEN_URL,
        reasons: ["BLOBS"],
        justification: "把剪藏正文里的图片写成本地文件"
      })
      .catch((err) => {
        // 并发调用时可能已经被别的任务建好了，这种报错忽略
        if (!String(err?.message || err).includes("Only a single offscreen")) throw err;
      })
      .finally(() => {
        offscreenReady = null;
      });
  }
  await offscreenReady;
}

async function runClipArchive(paperId, { clipId = "", refresh = false } = {}) {
  const stopKeepAlive = startKeepAlive();
  try {
    await ensureOffscreen();
    const result = await archiveClipImages(paperId, { clipId, refresh });
    if (result.archived) {
      chrome.runtime
        .sendMessage({
          type: "clip-archive-images-done",
          paperId,
          paper: result.paper,
          saved: result.saved,
          total: result.total,
          status: result.status,
          dir: result.dir,
          error: result.error
        })
        .catch(() => {});
    }
  } catch (err) {
    const reason = err?.message || String(err);
    console.warn("剪藏图片存档失败", paperId, reason);
    // 写进论文记录：不然失败只在 service worker 控制台里，用户永远看不到
    if (clipId) {
      await handleApi(`/api/papers/${encodeURIComponent(paperId)}/clips/${encodeURIComponent(clipId)}/assets`, {
        method: "PUT",
        body: JSON.stringify({ status: "error", error: `图片存盘失败：${reason}` })
      }).catch(() => {});
    }
    chrome.runtime.sendMessage({ type: "clip-archive-images-failed", paperId, error: reason }).catch(() => {});
  } finally {
    stopKeepAlive();
  }
}

// 存图必须和 LLM 任务分开排队：LLM 一跑几十秒，挤在同一条队列里存图会被拖到
// service worker 被回收，任务就永远停在 pending 了
let clipArchiveQueue = Promise.resolve();

function queueClipArchive(paperId, { clipId = "", refresh = false } = {}) {
  clipArchiveQueue = clipArchiveQueue.then(() => runClipArchive(paperId, { clipId, refresh }));
  return clipArchiveQueue;
}

// 上次没存成的（service worker 中途被杀、Chrome 关掉等）在这里补上，不然会一直卡着
async function sweepPendingClipArchives() {
  try {
    const state = await handleApi("/api/state");
    const pending = (state.papers || [])
      .filter((paper) => (paper.clips || []).some((clip) => clip.imageCount && clip.assetStatus === "pending"))
      .slice(0, 10);
    for (const paper of pending) queueClipArchive(paper.id);
  } catch (err) {
    console.warn("补跑剪藏图片存档失败", err?.message || err);
  }
}

chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== chrome.runtime.id) return;
  if (["auto-update-paper-analyses", "auto-update-paper-graphs"].includes(message?.type)) { paperAnalysisRunner.request(); return; }
  if (message?.type === "auto-describe-tags") { queueTagDescriptions({ retry: Boolean(message.retry) }); return; }
  if (message?.target === "offscreen") return;
  if (message?.type === "clip-archive-sweep") {
    sweepPendingClipArchives();
    return;
  }
  if (!message?.paperId) return;
  if (message.type === "auto-translate-abstract") {
    autoRecommendQueue = autoRecommendQueue.then(() => autoTranslateForPaper(message.paperId));
  } else if (message.type === "auto-recommend-similar") {
    autoRecommendQueue = autoRecommendQueue.then(() => autoRecommendForPaper(message.paperId));
  } else if (message.type === "clip-archive-images") {
    queueClipArchive(message.paperId, { clipId: message.clipId || "", refresh: Boolean(message.refresh) });
  } else if (message.type === "auto-fill-bibliography") {
    bibliographyQueue = bibliographyQueue.then(() => fillBibliographyForPaper(message.paperId));
  }
});

chrome.runtime.onInstalled.addListener(() => {
  scheduleDailyBackup();
  sweepPendingClipArchives();
  queueTagDescriptions();
  paperAnalysisRunner.request({ recover: true });
});

chrome.runtime.onStartup.addListener(() => {
  scheduleDailyBackup();
  runDailyBackup().catch(() => {});
  sweepPendingClipArchives();
  queueTagDescriptions();
  paperAnalysisRunner.request({ recover: true });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === LEGACY_PAPER_GRAPH_ALARM) { chrome.alarms.clear(LEGACY_PAPER_GRAPH_ALARM).catch(() => {}); return; }
  if (alarm.name === PAPER_ANALYSIS_ALARM) { paperAnalysisRunner.request({ recover: true }); return; }
  if (alarm.name !== DAILY_BACKUP_ALARM) return;
  runDailyBackup()
    .catch(() => {})
    .finally(() => {
      scheduleDailyBackup().catch(() => {});
    });
});

scheduleDailyBackup().catch(() => {});
// Retire the old pairwise graph queue when this extension version loads.
chrome.alarms.clear(LEGACY_PAPER_GRAPH_ALARM).catch(() => {});
// Resume unfinished manual requests after a service worker is recreated,
// including a crash between saving the request and sending its wakeup.
paperAnalysisRunner.request({ recover: true });

/* ----- 高亮笔记：网页划线脚本、LLM_in_PDF 阅读器、快捷键、右键菜单 ----- */

// LLM_in_PDF 的扩展编号是写死的（它的 manifest 里有 key）；Paper_Mind 只认它发来的 PDF 高亮
const LLM_IN_PDF_ID = "acafiedlcaibhilacmadmiklkfhmlhjo";
const FOCUS_PREFIX = "pmFocus:";

async function takePendingFocus(tabId) {
  if (!(tabId >= 0)) return "";
  const key = `${FOCUS_PREFIX}${tabId}`;
  const value = (await chrome.storage.session.get(key))[key] || "";
  if (value) await chrome.storage.session.remove(key);
  return value;
}

async function openCollectPopup(windowId) {
  // Chrome 127 起所有扩展都能用；打不开时网页那边会提示“点右上角图标收藏”
  await chrome.action.openPopup(windowId ? { windowId } : undefined);
}

async function handleAnnotationMessage(message, { surface, tab }) {
  const action = message.action;
  if (action === "ping") return { name: "Paper_Mind", version: chrome.runtime.getManifest().version };
  if (action === "lookup") {
    const annotations = (await lookupAnnotations(message.docKeys)).filter((row) => row.surface === surface);
    return { annotations, focusId: await takePendingFocus(tab?.id) };
  }
  if (action === "create") return { annotation: await createAnnotation({ ...(message.annotation || {}), surface }) };
  if (action === "update") return { annotation: await updateAnnotation(message.id, { note: message.note, color: message.color }, { surface }) };
  if (action === "delete") return deleteAnnotation(message.id, { surface });
  if (action === "page-status") {
    return annotationPageStatus({ docKeys: message.docKeys, url: message.url, canonicalUrl: message.canonicalUrl, arxivId: message.arxivId, surface });
  }
  if (action === "settings") return { settings: await readAnnotationSettings() };
  // 网页和 PDF 阅读器里切换“两侧显示全部笔记 / 点到才显示”，存成全局设置，所有页面跟着变
  if (action === "set-note-display") return { settings: await setNoteDisplay(message.noteDisplay) };
  // 这一页开没开划线笔记（PDF 阅读器读不到 Paper_Mind 的存储，要来问）
  if (action === "page-enabled") return { enabled: await pageNotesEnabled(message.docKeys) };
  if (action === "set-page-notes") return setPageNotes(message.docKeys, Boolean(message.on));
  if (action === "open-popup") {
    await openCollectPopup(tab?.windowId);
    return {};
  }
  if (action === "open-paper") {
    await chrome.tabs.create({ url: chrome.runtime.getURL(`manager.html#paper=${encodeURIComponent(String(message.paperId || ""))}`) });
    return {};
  }
  throw new Error(`未知操作：${action}`);
}

function replyWith(promise, sendResponse) {
  promise
    .then((result) => sendResponse({ ok: true, ...(result || {}) }))
    .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
  return true;
}

// LLM_in_PDF 阅读器的地址 → 这篇 PDF 的身份（和阅读器自己算的一致，少一个文件指纹）
function readerDocKeys(readerUrl) {
  const keys = [];
  try {
    const url = new URL(readerUrl);
    if (url.protocol !== "chrome-extension:" || url.host !== LLM_IN_PDF_ID) return keys;
    const id = url.searchParams.get("id");
    if (id) keys.push(`pdf:arxiv:${id.toLowerCase().replace(/v\d+$/, "")}`);
    const local = url.searchParams.get("local");
    if (local?.startsWith("local:")) keys.push(`pdf:local:${local.slice(6)}`);
    const source = url.searchParams.get("url") || (id ? `https://arxiv.org/pdf/${id}` : "");
    if (source) {
      const pdf = new URL(source);
      pdf.hash = "";
      keys.push(`pdf:url:${pdf.href}`);
    }
  } catch {
    // 不是阅读器地址
  }
  return keys;
}

// 弹窗里给 LLM_in_PDF 打开的 PDF 开 / 关划线笔记，再通知那个阅读器页面
async function readerPageNotes({ tabId, url, on }) {
  const keys = readerDocKeys(url);
  if (!keys.length) throw new Error("这个页面不是 LLM_in_PDF 打开的 PDF");
  if (typeof on === "boolean") {
    await setPageNotes(keys, on);
    await chrome.runtime.sendMessage(LLM_IN_PDF_ID, { type: "paper-mind-page-notes", tabId, on }).catch(() => {});
  }
  return { enabled: await pageNotesEnabled(keys), count: (await lookupAnnotations(keys)).filter((row) => row.surface === "pdf").length };
}

// 管理页「回原文」：网页就打开原地址并记下要滚到哪条；PDF 用 LLM_in_PDF 打开并跳到那一页
async function openAnnotationSource(annotationId) {
  const annotation = await getAnnotation(annotationId);
  if (!annotation) throw new Error("这条高亮已经不存在");
  if (annotation.surface === "pdf") {
    const reader = new URL(annotation.url);
    if (reader.protocol !== "chrome-extension:" || reader.host !== LLM_IN_PDF_ID) throw new Error("这条 PDF 高亮没有可打开的阅读器地址");
    reader.hash = `page=${annotation.pdf?.page || 1}&pmAnn=${encodeURIComponent(annotation.id)}`;
    await chrome.tabs.create({ url: reader.href });
    return {};
  }
  if (!/^https?:/i.test(annotation.url)) throw new Error("这条高亮没有原网页地址");
  // 先开空白页、记下要滚到哪条，再跳到原网页：网页加载得快时会抢在记录之前来问
  const tab = await chrome.tabs.create({ url: "about:blank" });
  await chrome.storage.session.set({ [`${FOCUS_PREFIX}${tab.id}`]: annotation.id });
  await chrome.tabs.update(tab.id, { url: annotation.url });
  return {};
}

/* ----- 同步 alphaXiv 上的私人笔记（只读） ----- */

const ALPHAXIV_SYNC_KEY = "pmAlphaxivSync";

function waitForTabComplete(tabId, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { chrome.tabs.onUpdated.removeListener(listener); reject(new Error("打开 alphaXiv 超时")); }, timeoutMs);
    function listener(id, info) {
      if (id !== tabId || info.status !== "complete") return;
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }
    chrome.tabs.onUpdated.addListener(listener);
    chrome.tabs.get(tabId).then((tab) => { if (tab.status === "complete") listener(tabId, { status: "complete" }); }).catch(() => {});
  });
}

// 插件直接请求没带上登录状态时（例如浏览器拦了第三方 Cookie），改在 alphaxiv.org 页面里请求：同站一定带登录状态
async function collectAlphaxivNotesInTab() {
  let [tab] = await chrome.tabs.query({ url: ["https://www.alphaxiv.org/*", "https://alphaxiv.org/*"] });
  const created = !tab;
  if (created) {
    tab = await chrome.tabs.create({ url: "https://www.alphaxiv.org/", active: false });
    await waitForTabComplete(tab.id);
  }
  try {
    return await collectAlphaxivNotes(async (page) => {
      const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: "MAIN", func: alphaxivPageFetcher, args: [alphaxivNotesUrl(page)] });
      const value = result?.result;
      if (value?.status === 401 || value?.status === 403) {
        const error = new Error("请先在 alphaxiv.org 登录，再同步");
        error.status = 401;
        throw error;
      }
      if (!value?.body) throw new Error(`alphaXiv 返回 ${value?.status || "空结果"}`);
      return value.body;
    });
  } finally {
    if (created) chrome.tabs.remove(tab.id).catch(() => {});
  }
}

async function syncAlphaxivNotes() {
  const stopKeepAlive = startKeepAlive();
  try {
    let collected;
    let via = "direct";
    try {
      collected = await collectAlphaxivNotes((page) => fetchAlphaxivPageDirect(page));
    } catch {
      via = "tab";
      collected = await collectAlphaxivNotesInTab();
    }
    const rows = collected.notes.map(alphaxivNoteToAnnotation).filter(Boolean);
    const stats = await importExternalAnnotations(rows);
    const summary = { at: new Date().toISOString(), total: collected.total, papers: new Set(rows.map((row) => row.arxivId)).size, via, ...stats };
    await chrome.storage.local.set({ [ALPHAXIV_SYNC_KEY]: summary });
    return summary;
  } finally {
    stopKeepAlive();
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return;
  // 只接受管理页发起的同步（网页里的划线脚本不能触发）
  if (message?.type === "alphaxiv-sync" && sender.url?.startsWith(chrome.runtime.getURL(""))) {
    return replyWith(syncAlphaxivNotes(), sendResponse);
  }
  if (message?.type === "pm-annot" && sender.tab) {
    return replyWith(handleAnnotationMessage(message, { surface: "web", tab: sender.tab }), sendResponse);
  }
  if (message?.type === "pm-annot-open") return replyWith(openAnnotationSource(message.annotationId), sendResponse);
  if (message?.type === "pm-reader-notes" && sender.url?.startsWith(chrome.runtime.getURL(""))) {
    return replyWith(readerPageNotes(message), sendResponse);
  }
});

chrome.runtime.onMessageExternal?.addListener((message, sender, sendResponse) => {
  if (sender.id !== LLM_IN_PDF_ID || message?.type !== "pm-annot") return;
  return replyWith(handleAnnotationMessage(message, { surface: "pdf", tab: sender.tab }), sendResponse);
});

// 告诉 LLM_in_PDF“我在这儿”：Paper_Mind 以解压方式安装时编号随文件夹位置变，它没法写死
function announceToReader() {
  if (!chrome.runtime.onMessageExternal) return;
  chrome.runtime.sendMessage(LLM_IN_PDF_ID, { type: "paper-mind-hello", version: chrome.runtime.getManifest().version }).catch(() => {});
}

const HIGHLIGHTER_FILES = ["annotation-core.js", "highlighter.js"];

// 网页还是装插件之前打开的，就没有划线脚本：先补注入再发命令
async function sendHighlighterCommand(tab, command) {
  if (!tab?.id || !/^https?:/i.test(tab.url || "")) return;
  const message = { type: "pm-annot-command", command };
  try {
    await chrome.tabs.sendMessage(tab.id, message);
  } catch {
    try {
      await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ["highlighter.css"] });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: HIGHLIGHTER_FILES });
      await chrome.tabs.sendMessage(tab.id, message);
    } catch (err) {
      console.warn("这个页面不能划线", err?.message || err);
    }
  }
}

const COMMAND_MAP = { "highlight-selection": "highlight", "toggle-annotation-panel": "toggle-panel", "toggle-margin-notes": "toggle-margin" };

chrome.commands?.onCommand.addListener(async (name, tab) => {
  const command = COMMAND_MAP[name];
  if (!command) return;
  const target = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  await sendHighlighterCommand(target, command);
});

function setupContextMenus() {
  if (!chrome.contextMenus) return;
  const zh = chrome.i18n.getUILanguage().toLowerCase().startsWith("zh");
  chrome.contextMenus.removeAll(() => {
    const common = { contexts: ["selection"], documentUrlPatterns: ["http://*/*", "https://*/*"] };
    chrome.contextMenus.create({ id: "pm-highlight", title: zh ? "Paper_Mind：高亮" : "Paper_Mind: Highlight", ...common });
    chrome.contextMenus.create({ id: "pm-note", title: zh ? "Paper_Mind：高亮并写笔记" : "Paper_Mind: Highlight with note", ...common });
  });
}

chrome.contextMenus?.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "pm-highlight") sendHighlighterCommand(tab, "highlight");
  else if (info.menuItemId === "pm-note") sendHighlighterCommand(tab, "note");
});

chrome.runtime.onInstalled.addListener(() => {
  setupContextMenus();
  announceToReader();
});
chrome.runtime.onStartup.addListener(announceToReader);
announceToReader();
