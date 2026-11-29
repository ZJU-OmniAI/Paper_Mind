/* 把 alphaXiv 上的私人笔记同步进 Paper_Mind（只读，不往 alphaXiv 写任何东西）。
   alphaXiv 的接口（2026-11 从它的官方插件前端读出来、并用真实账号只读验证过）：
   GET https://api.alphaxiv.org/v1/users/placeholder/notes?page=N&limit=10  → { data: { comments: [...], total } }
   靠浏览器里 alphaXiv 的登录 Cookie 认人（credentials: include），uid 写 placeholder 即可。
   每条笔记：id、body（笔记正文）、universalId（带版本的 arXiv 编号）、paperTitle、date、
   annotation（划线时才有）：{ selectedText, highlightColor, anchorPosition: { pageIndex, spanIndex, offset }, highlightRects }。
   alphaXiv 的高亮坐标依赖它自己的文字层，这里只取原文和页码，到 LLM_in_PDF 里按原文重新找位置。 */

export const ALPHAXIV_API = "https://api.alphaxiv.org";
export const ALPHAXIV_NOTES_PATH = "/v1/users/placeholder/notes";
const PAGE_SIZE = 10;
const MAX_PAGES = 200;
const READER_BASE = "chrome-extension://acafiedlcaibhilacmadmiklkfhmlhjo/reader/reader.html";
const ARXIV_ID = /^(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?$/i;

// alphaXiv 是彩虹七色，Paper_Mind 五色：按色相就近归类（橙色归黄色），原色另存
const COLOR_MAP = {
  "#FF0000": "red",
  "#FFA500": "yellow",
  "#FFD700": "yellow",
  "#00FF00": "green",
  "#0000FF": "blue",
  "#4B0082": "purple",
  "#8F00FF": "purple"
};

export function alphaxivColor(value) {
  const hex = String(value || "").toUpperCase().slice(0, 7);
  return COLOR_MAP[hex] || "yellow";
}

function hashText(value) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

// 一条 alphaXiv 笔记 → Paper_Mind 高亮。拿不到论文编号的返回 null
export function alphaxivNoteToAnnotation(note) {
  const universalId = String(note?.universalId || "").trim();
  if (!note?.id || !ARXIV_ID.test(universalId)) return null;
  const arxivId = universalId.replace(/v\d+$/i, "").toLowerCase();
  const annotation = note.annotation && typeof note.annotation === "object" ? note.annotation : null;
  const exact = String(annotation?.selectedText || "").replace(/\s+/g, " ").trim();
  const body = String(note.body || "").trim();
  if (!exact && !body) return null;
  const pageIndex = Number.isInteger(annotation?.anchorPosition?.pageIndex) ? annotation.anchorPosition.pageIndex : annotation?.highlightRects?.[0]?.pageIndex;
  const page = Number.isInteger(pageIndex) && pageIndex >= 0 ? pageIndex + 1 : 0;
  const originalColor = String(annotation?.highlightColor || "").slice(0, 9);
  return {
    id: `ax_${String(note.id).replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 120)}`,
    surface: "pdf",
    docKeys: [`pdf:arxiv:${arxivId}`],
    url: `${READER_BASE}?id=${encodeURIComponent(universalId)}`,
    arxivId,
    title: String(note.paperTitle || "").trim(),
    quote: { exact, prefix: "", suffix: "" },
    pdf: { page, rects: [], fingerprint: "" },
    color: annotation ? alphaxivColor(originalColor) : "yellow",
    note: body,
    createdAt: String(note.date || ""),
    external: {
      source: "alphaxiv",
      id: String(note.id),
      url: `https://www.alphaxiv.org/abs/${universalId}`,
      color: originalColor,
      // 内容指纹：alphaXiv 上改过才更新，没改过的不碰
      hash: hashText(JSON.stringify([exact, body, originalColor, page]))
    }
  };
}

// 翻页拿全部笔记。fetchPage(page) 返回接口原样的 JSON；没登录时抛出 status=401 的错误
export async function collectAlphaxivNotes(fetchPage) {
  const notes = [];
  let total = 0;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const payload = await fetchPage(page);
    const data = payload?.data || payload || {};
    const comments = Array.isArray(data.comments) ? data.comments : [];
    total = Number(data.total) || total;
    notes.push(...comments);
    if (comments.length < PAGE_SIZE || (total && notes.length >= total)) break;
  }
  return { notes, total: total || notes.length };
}

export function alphaxivNotesUrl(page) {
  return `${ALPHAXIV_API}${ALPHAXIV_NOTES_PATH}?page=${page}&limit=${PAGE_SIZE}`;
}

// 插件后台直接请求（和 alphaXiv 官方插件同样的做法）：带上浏览器里 alphaXiv 的登录 Cookie
export async function fetchAlphaxivPageDirect(page, fetchImpl = fetch) {
  const response = await fetchImpl(alphaxivNotesUrl(page), { credentials: "include", headers: { Accept: "application/json" } });
  if (response.status === 401 || response.status === 403) {
    const error = new Error("alphaXiv 没有登录");
    error.status = 401;
    throw error;
  }
  if (!response.ok) throw new Error(`alphaXiv 返回 ${response.status}`);
  return response.json();
}

// 在 alphaxiv.org 页面里执行的版本（同站请求一定带登录状态）。必须自包含：executeScript 只传函数体
export async function alphaxivPageFetcher(url) {
  const response = await fetch(url, { credentials: "include", headers: { Accept: "application/json" } });
  return { status: response.status, body: response.ok ? await response.json() : null };
}
