/* 管理页里和高亮笔记有关的界面：
   - 论文详情的「高亮与笔记」区块（按材料分组：PDF 原文 / 每份剪藏 / 其他网页）；
   - 剪藏正文里把高亮涂出来，也能直接在正文里接着划（原网页被删了也照样能用）；
   - 「笔记」页：全库高亮，可筛选、搜索、导出 Markdown；
   - 设置页里的「高亮笔记」小面板。
   数据走 storage.js 的 /api/annotations；网页和 PDF 里划的线写进库后，
   chrome.storage 里的小目录会变，这里收到变化就重新读。 */
import "./annotation-core.js";

const A = globalThis.PaperMindAnnot;
const INDEX_KEY = "pmAnnotIndex";
const CLIP_NAMES = A.COLOR_IDS.flatMap((color) => [`pm-hl-${color}`, `pm-hl-${color}-n`]);

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function isWeixin(url) {
  return hostOf(url) === "mp.weixin.qq.com";
}

export function createAnnotationsUi({ getState, api, toast, openPaper, renderMarkdown, escapeHtml, onChange = () => {}, syncLibrary = async () => {} }) {
  const ui = (zh, en) => (getState().language === "en" ? en : zh);
  const lang = () => (getState().language === "en" ? "en" : "zh");
  let annotations = [];
  let settings = { selectionIcon: true, labels: {} };
  const editing = new Set();
  const pendingDelete = new Set();
  const filters = { query: "", colors: new Set(), source: "", tagId: "", sort: "recent", onlyNotes: false };
  // 「笔记」页按文章折叠：哪几篇展开了、搜索时自动展开后又被手动收起的、哪篇正在确认“删除全部”
  const openGroups = new Set();
  const closedGroups = new Set();
  const pendingGroupDelete = new Set();
  let currentPaperId = "";
  let notesActive = false;
  const clipRanges = new Map(); // annotationId → Range（剪藏正文里的位置）

  const paperById = (id) => getState().papers.find((paper) => paper.id === id) || null;
  const colorLabel = (id) => A.colorLabel(id, settings.labels, lang());

  async function load() {
    const [list, stored] = await Promise.all([api("/api/annotations"), api("/api/annotation-settings")]);
    annotations = list.annotations || [];
    settings = stored || settings;
  }

  function forPaper(paperId) {
    return annotations.filter((row) => row.paperId === paperId);
  }

  function count(paperId) {
    return forPaper(paperId).length;
  }

  // 给论文库搜索用：把这篇的高亮原文和笔记也算进去
  function searchable(paper) {
    const items = forPaper(paper.id);
    if (!items.length) return paper;
    return { ...paper, annotationText: items.map((row) => `${row.quote.exact}\n${row.note}`).join("\n\n") };
  }

  /* ----- 分组与排序 ----- */

  function orderKey(row) {
    if (row.surface === "pdf") {
      const rect = row.pdf?.rects?.[0];
      return [row.pdf?.page || 0, rect ? rect.y : 0];
    }
    return [0, row.position?.start ?? Number.MAX_SAFE_INTEGER];
  }

  function sortByPlace(items) {
    return items.slice().sort((a, b) => {
      const [pa, ya] = orderKey(a);
      const [pb, yb] = orderKey(b);
      return pa - pb || ya - yb || String(a.createdAt).localeCompare(String(b.createdAt));
    });
  }

  function materialGroups(paper, items) {
    const groups = new Map();
    const clips = paper?.clips || [];
    for (const row of items) {
      let key;
      let title;
      let url = "";
      if (row.surface === "pdf") {
        key = "pdf";
        title = ui("PDF 原文", "PDF");
        url = row.url;
      } else {
        const clip = row.clipId ? clips.find((item) => item.id === row.clipId) : null;
        url = clip?.sourceUrl || row.url;
        key = clip ? `clip:${clip.id}` : `url:${row.docKeys[0] || row.url}`;
        const name = clip?.title || row.title || hostOf(url) || ui("网页", "Web page");
        title = `${isWeixin(url) ? ui("公众号", "WeChat") : ui("网页", "Web")} · ${name}`;
      }
      if (!groups.has(key)) groups.set(key, { key, title, url, items: [] });
      groups.get(key).items.push(row);
    }
    const list = [...groups.values()];
    for (const group of list) group.items = sortByPlace(group.items);
    // PDF 原文排最前，其余按材料顺序
    return list.sort((a, b) => Number(b.key === "pdf") - Number(a.key === "pdf"));
  }

  /* ----- 单条的样子 ----- */

  function formatTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(lang() === "en" ? "en-US" : "zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  }

  function colorDots(selected) {
    return A.COLORS.map((color) => `<button type="button" class="annot-color${color.id === selected ? " selected" : ""}" data-annot-color="${color.id}" title="${escapeHtml(colorLabel(color.id))}" style="--annot-color:${color.solid}"></button>`).join("");
  }

  function itemHtml(row, { showSource = false } = {}) {
    const color = A.colorOf(row.color);
    const note = String(row.note || "").trim();
    const where = [colorLabel(row.color), A.locationLabel(row, lang()), formatTime(row.createdAt)].filter(Boolean).join(" · ");
    const external = row.external?.source === "alphaxiv"
      ? `<a class="annot-external" href="${escapeHtml(row.external.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(ui("这条来自 alphaXiv 的私人笔记，点开在 alphaXiv 查看", "Synced from your alphaXiv private notes"))}">alphaXiv</a>`
      : "";
    const source = showSource ? sourceLine(row) : "";
    const body = editing.has(row.id)
      ? `<div class="annot-editor"><div class="annot-colors">${colorDots(row.color)}</div>
          <textarea rows="4" placeholder="${escapeHtml(ui("写下你的想法（支持 Markdown）", "Your thoughts (Markdown supported)"))}">${escapeHtml(row.note || "")}</textarea>
          <div class="annot-editor-actions"><button type="button" class="secondary-button small-button" data-annot-act="cancel">${ui("取消", "Cancel")}</button><button type="button" class="primary-button small-button" data-annot-act="save">${ui("保存", "Save")}</button></div></div>`
      : note
        ? `<div class="annot-note markdown-body">${renderMarkdown(note)}</div>`
        : "";
    return `<article class="annot-item" data-annotation-id="${escapeHtml(row.id)}" style="--annot-color:${color.solid}">
      ${source}
      ${row.quote.exact || row.pdf?.rects?.length ? `<blockquote class="annot-quote">${escapeHtml(row.quote.exact || ui("（框选的区域）", "(selected area)"))}</blockquote>` : `<p class="annot-whole muted">${ui("整篇笔记（没有划线）", "Note on the whole paper")}</p>`}
      ${body}
      <div class="annot-meta"><span class="annot-dot"></span><span>${escapeHtml(where)}</span>${external}<span class="annot-spacer"></span>
        <button type="button" class="link-button" data-annot-act="open">${ui("回原文", "Open source")}</button>
        <button type="button" class="link-button" data-annot-act="edit">${note ? ui("编辑", "Edit") : ui("写笔记", "Add note")}</button>
        <button type="button" class="link-button danger-link" data-annot-act="delete">${pendingDelete.has(row.id) ? ui("确认删除", "Confirm delete") : ui("删除", "Delete")}</button></div>
    </article>`;
  }

  function sourceLine(row) {
    const paper = row.paperId ? paperById(row.paperId) : null;
    if (paper) return `<p class="annot-source"><button type="button" class="link-button" data-annot-paper="${escapeHtml(paper.id)}">${escapeHtml(paper.title)}</button></p>`;
    return `<p class="annot-source muted">${ui("未收藏", "Not saved")} · ${escapeHtml(row.title || hostOf(row.url))}</p>`;
  }

  /* ----- 论文详情 ----- */

  function renderPaper(paper) {
    currentPaperId = paper?.id || "";
    const block = document.getElementById("paperDetailAnnotations");
    if (!block) return;
    if (!paper) {
      block.innerHTML = "";
      return;
    }
    const items = forPaper(paper.id);
    const groups = materialGroups(paper, items);
    block.innerHTML = `
      <div class="annot-head"><h4>${ui("高亮与笔记", "Highlights & notes")}${items.length ? ` <span class="annot-count">${items.length}</span>` : ""}</h4>
        ${items.length ? `<button type="button" class="secondary-button small-button" data-annot-act="export-paper">${ui("导出 Markdown", "Export Markdown")}</button>` : ""}</div>
      ${items.length
        ? groups.map((group) => `<section class="annot-group"><h5>${escapeHtml(group.title)}</h5>${group.items.map((row) => itemHtml(row)).join("")}</section>`).join("")
        : `<p class="muted annot-empty">${ui("还没有高亮。在网页、公众号或 LLM_in_PDF 阅读器里点 Paper_Mind 图标、打开「划线笔记」，选中文字就能划线写笔记；也可以直接在上面的剪藏正文里划。", "No highlights yet. Select text on a web page, WeChat article or in the LLM_in_PDF reader — or right in the clipped text above.")}</p>`}`;
  }

  /* ----- 剪藏正文里的高亮 ----- */

  function clipItems(paper, clip) {
    const clipKeys = new Set([...(clip.sourceUrl ? A.webDocKeys(clip.sourceUrl) : []), ...(clip.docKeys || [])]);
    return forPaper(paper.id).filter((row) => row.surface === "web" && (row.clipId === clip.id || (!row.clipId && row.docKeys.some((key) => clipKeys.has(key)))));
  }

  function paintClips(paper) {
    clipRanges.clear();
    const groups = new Map();
    const container = document.getElementById("paperDetailClips");
    for (const section of container?.querySelectorAll(".clip-section") || []) {
      const clip = (paper?.clips || []).find((item) => item.id === section.dataset.clipId);
      const body = section.querySelector(".clip-body");
      if (!clip || !body) continue;
      const items = clipItems(paper, clip);
      if (!items.length) continue;
      const index = A.buildTextIndex(body);
      for (const row of items) {
        const found = A.anchorQuote(row, body, { index });
        if (!found) continue;
        clipRanges.set(row.id, found.range);
        const name = `pm-hl-${row.color}${row.note.trim() ? "-n" : ""}`;
        if (!groups.has(name)) groups.set(name, []);
        groups.get(name).push(found.range);
      }
    }
    for (const name of CLIP_NAMES) {
      const ranges = groups.get(name);
      if (ranges?.length) CSS.highlights.set(name, new Highlight(...ranges));
      else CSS.highlights.delete(name);
    }
  }

  function flashItem(id) {
    const element = document.querySelector(`#paperDetailAnnotations [data-annotation-id="${CSS.escape(id)}"]`);
    if (!element) return;
    element.scrollIntoView({ block: "center", behavior: "smooth" });
    element.classList.add("annot-flash");
    setTimeout(() => element.classList.remove("annot-flash"), 1500);
  }

  // 在剪藏正文里选中文字：出一个小工具条
  const toolbar = document.createElement("div");
  toolbar.className = "clip-annot-toolbar";
  toolbar.hidden = true;
  document.body.append(toolbar);
  toolbar.addEventListener("mousedown", (event) => event.preventDefault());

  function clipSelection() {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const element = node.nodeType === 1 ? node : node.parentElement;
    const body = element?.closest("#paperDetailClips .clip-body");
    if (!body || !selection.toString().trim()) return null;
    const section = body.closest(".clip-section");
    return { range: range.cloneRange(), body, clipId: section?.dataset.clipId || "" };
  }

  let selectionTimer = 0;
  document.addEventListener("selectionchange", () => {
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(() => {
      const info = clipSelection();
      if (!info) {
        if (!toolbar.matches(":hover")) toolbar.hidden = true;
        return;
      }
      const rects = [...info.range.getClientRects()].filter((rect) => rect.width || rect.height);
      const rect = rects[rects.length - 1];
      if (!rect) return;
      toolbar.innerHTML = `${colorDots("")}<button type="button" class="link-button" data-annot-act="clip-note">✎ ${ui("写笔记", "Add note")}</button>`;
      toolbar.hidden = false;
      const left = Math.max(8, Math.min(rect.right + 6, window.innerWidth - toolbar.offsetWidth - 8));
      toolbar.style.left = `${left}px`;
      toolbar.style.top = `${Math.min(window.innerHeight - 44, rect.bottom + 8)}px`;
    }, 140);
  });

  toolbar.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const withNote = button.dataset.annotAct === "clip-note";
    const color = button.dataset.annotColor || A.DEFAULT_COLOR;
    await createFromClip(color, withNote);
  });

  async function createFromClip(color, withNote) {
    const info = clipSelection();
    toolbar.hidden = true;
    const paper = paperById(currentPaperId);
    const clip = paper?.clips?.find((item) => item.id === info?.clipId);
    if (!info || !clip) return;
    const anchor = A.describeRange(info.range, info.body);
    if (!anchor) return;
    const docKeys = A.webDocKeys(clip.sourceUrl);
    try {
      const result = await api("/api/annotations", {
        method: "POST",
        body: JSON.stringify({
          surface: "web",
          docKeys: docKeys.length ? docKeys : [`clip:${clip.id}`],
          url: clip.sourceUrl || "",
          title: clip.title || paper.title,
          quote: anchor.quote,
          position: anchor.position,
          color,
          paperId: paper.id,
          clipId: clip.id
        })
      });
      window.getSelection()?.removeAllRanges();
      annotations.unshift(result.annotation);
      if (withNote) editing.add(result.annotation.id);
      refreshViews();
      if (withNote) {
        flashItem(result.annotation.id);
        document.querySelector(`#paperDetailAnnotations [data-annotation-id="${CSS.escape(result.annotation.id)}"] textarea`)?.focus();
      }
    } catch (err) {
      toast(err.message);
    }
  }

  // 点剪藏正文里的高亮：跳到下面对应那条笔记
  document.addEventListener("click", (event) => {
    if (!clipRanges.size || !window.getSelection()?.isCollapsed) return;
    if (!event.target.closest?.("#paperDetailClips .clip-body") || event.target.closest("a[href]")) return;
    const position = document.caretPositionFromPoint?.(event.clientX, event.clientY);
    if (!position) return;
    for (const [id, range] of clipRanges) {
      let inside = false;
      try {
        inside = range.isPointInRange(position.offsetNode, position.offset);
      } catch {
        inside = false;
      }
      if (inside) {
        flashItem(id);
        return;
      }
    }
  });

  /* ----- 「笔记」页 ----- */

  function sourceType(row) {
    if (row.surface === "pdf") return "pdf";
    const paper = row.paperId ? paperById(row.paperId) : null;
    const clip = paper?.clips?.find((item) => item.id === row.clipId);
    return isWeixin(clip?.sourceUrl || row.url) ? "wx" : "web";
  }

  function filtered() {
    const query = filters.query.trim().toLocaleLowerCase();
    return annotations.filter((row) => {
      if (filters.colors.size && !filters.colors.has(row.color)) return false;
      if (filters.onlyNotes && !row.note.trim()) return false;
      if (filters.source === "alphaxiv" ? row.external?.source !== "alphaxiv" : filters.source && sourceType(row) !== filters.source) return false;
      const paper = row.paperId ? paperById(row.paperId) : null;
      if (filters.tagId && !paper?.tagIds?.includes(filters.tagId)) return false;
      if (query) {
        const haystack = `${row.quote.exact}\n${row.note}\n${row.title}\n${paper?.title || ""}`.toLocaleLowerCase();
        if (!query.split(/\s+/).every((term) => haystack.includes(term))) return false;
      }
      return true;
    });
  }

  // 一篇文章 = 论文库里的一篇论文（PDF、公众号解读、网页剪藏都算它的）；没收藏的按网页 / PDF 各算一篇
  function groupKeyOf(row) {
    return row.paperId && paperById(row.paperId) ? `paper:${row.paperId}` : `loose:${row.docKeys[0] || row.url}`;
  }

  function notesGroups(rows) {
    const groups = new Map();
    for (const row of rows) {
      const key = groupKeyOf(row);
      if (!groups.has(key)) {
        const paper = key.startsWith("paper:") ? paperById(row.paperId) : null;
        groups.set(key, {
          key,
          paper,
          title: paper ? paper.title : row.title || hostOf(row.url) || ui("网页", "Web page"),
          url: paper ? paper.sourceUrl : row.url,
          arxivId: paper ? "" : row.arxivId,
          items: [],
          latest: ""
        });
      }
      const group = groups.get(key);
      group.items.push(row);
      if (String(row.createdAt) > group.latest) group.latest = String(row.createdAt);
    }
    const list = [...groups.values()];
    for (const group of list) {
      // 同一篇里和论文详情一样：PDF 原文在前，再按各份材料
      group.materials = group.paper ? materialGroups(group.paper, group.items) : [{ key: "all", title: "", items: sortByPlace(group.items) }];
      group.items = group.materials.flatMap((material) => material.items);
    }
    const byRecent = (a, b) => b.latest.localeCompare(a.latest);
    if (filters.sort === "count") return list.sort((a, b) => b.items.length - a.items.length || byRecent(a, b));
    if (filters.sort === "title") return list.sort((a, b) => a.title.localeCompare(b.title, lang() === "en" ? "en" : "zh-CN"));
    return list.sort(byRecent);
  }

  function filtersActive() {
    return Boolean(filters.query.trim() || filters.colors.size || filters.source || filters.tagId || filters.onlyNotes);
  }

  // 搜索时有结果的文章自动展开（手动收起的除外）；只剩一篇时也直接展开
  function groupOpen(key, total) {
    if (openGroups.has(key)) return true;
    if (closedGroups.has(key)) return false;
    return Boolean(filters.query.trim()) || total === 1;
  }

  function sourceKinds(items) {
    const kinds = new Set(items.map((row) => (row.external?.source === "alphaxiv" ? "alphaxiv" : sourceType(row))));
    const names = { pdf: ui("PDF", "PDF"), wx: ui("公众号", "WeChat"), web: ui("网页", "Web"), alphaxiv: "alphaXiv" };
    return ["pdf", "wx", "web", "alphaxiv"].filter((kind) => kinds.has(kind)).map((kind) => names[kind]);
  }

  function groupHtml(group, total) {
    const all = annotations.filter((row) => groupKeyOf(row) === group.key);
    const open = groupOpen(group.key, total);
    const withNotes = group.items.filter((row) => row.note.trim()).length;
    const colors = [...new Set(group.items.map((row) => row.color))];
    const shown = group.items.length < all.length
      ? ui(`${all.length} 条中 ${group.items.length} 条符合`, `${group.items.length} of ${all.length} match`)
      : ui(`${all.length} 条`, `${all.length} highlights`);
    const meta = [shown, withNotes ? ui(`${withNotes} 条写了笔记`, `${withNotes} with notes`) : "", sourceKinds(group.items).join(ui("、", ", ")), group.latest ? ui(`最近 ${formatTime(group.latest)}`, `Latest ${formatTime(group.latest)}`) : ""].filter(Boolean).join(" · ");
    const sample = group.items.find((row) => row.note.trim()) || group.items[0];
    const preview = sample ? (sample.note.trim() ? `${ui("笔记", "Note")}：${sample.note.trim()}` : sample.quote.exact) : "";
    const title = group.paper
      ? `<button type="button" class="link-button annot-paper-title" data-annot-paper="${escapeHtml(group.paper.id)}" title="${escapeHtml(ui("打开论文详情", "Open paper details"))}">${escapeHtml(group.title)}</button>`
      : `<span class="annot-paper-title">${escapeHtml(group.title)}</span><span class="annot-badge">${ui("未收藏", "Not saved")}</span>`;
    const saveButton = !group.paper && group.arxivId
      ? `<button type="button" class="secondary-button small-button" data-annot-save-arxiv="${escapeHtml(group.arxivId)}" data-annot-save-title="${escapeHtml(group.items.find((row) => row.title)?.title || "")}">${ui("收藏到论文库", "Save to library")}</button>`
      : "";
    const deleting = pendingGroupDelete.has(group.key);
    const actions = deleting
      ? `<span class="annot-group-warn">${ui(`删除这篇的全部 ${all.length} 条高亮和笔记？删了不能恢复`, `Delete all ${all.length} highlights and notes of this article? This cannot be undone`)}</span>
         <button type="button" class="danger-button small-button" data-annot-group-act="confirm-delete">${ui("确认删除", "Delete")}</button>
         <button type="button" class="secondary-button small-button" data-annot-group-act="cancel-delete">${ui("取消", "Cancel")}</button>`
      : `${saveButton}
         <button type="button" class="link-button" data-annot-group-act="export">${ui("导出", "Export")}</button>
         <button type="button" class="link-button danger-link" data-annot-group-act="delete">${ui("删除全部", "Delete all")}</button>`;
    return `<section class="annot-paper-group${open ? " open" : ""}${deleting ? " deleting" : ""}" data-annot-group="${escapeHtml(group.key)}">
      <div class="annot-group-head">
        <button type="button" class="annot-group-toggle" data-annot-group-act="toggle" aria-expanded="${open}" title="${escapeHtml(open ? ui("收起", "Collapse") : ui("展开这篇的笔记", "Show this article's notes"))}"><span class="annot-caret" aria-hidden="true"></span></button>
        <div class="annot-group-main" data-annot-group-act="toggle">
          <div class="annot-group-title">${title}</div>
          <div class="annot-group-meta"><span class="annot-group-dots">${colors.map((color) => `<span class="annot-dot" style="--annot-color:${A.colorOf(color).solid}" title="${escapeHtml(colorLabel(color))}"></span>`).join("")}</span><span>${escapeHtml(meta)}</span></div>
          ${open || !preview ? "" : `<p class="annot-group-preview">${escapeHtml(preview)}</p>`}
        </div>
        <div class="annot-group-actions">${actions}</div>
      </div>
      ${open ? `<div class="annot-group-body">${group.materials.map((material) => `<section class="annot-group">${material.title && group.materials.length > 1 ? `<h5>${escapeHtml(material.title)}</h5>` : ""}${material.items.map((row) => itemHtml(row)).join("")}</section>`).join("")}</div>` : ""}
    </section>`;
  }

  function renderNotesView() {
    const root = document.getElementById("view-notes");
    if (!root) return;
    const colorBox = document.getElementById("notesColors");
    colorBox.innerHTML = A.COLORS.map((color) => `<button type="button" class="annot-filter-chip${filters.colors.has(color.id) ? " selected" : ""}" data-annot-filter-color="${color.id}" style="--annot-color:${color.solid}"><span class="annot-dot"></span>${escapeHtml(colorLabel(color.id))}</button>`).join("");
    const tagSelect = document.getElementById("notesTag");
    const tags = getState().tags.filter((tag) => !tag.system && (tag.paperIds || []).some((id) => annotations.some((row) => row.paperId === id)));
    tagSelect.replaceChildren(new Option(ui("全部标签", "All tags"), ""), ...tags.map((tag) => new Option(tag.name, tag.id)));
    tagSelect.value = tags.some((tag) => tag.id === filters.tagId) ? filters.tagId : "";
    const sourceSelect = document.getElementById("notesSource");
    sourceSelect.replaceChildren(...[["", ui("全部来源", "All sources")], ["pdf", "PDF"], ["wx", ui("公众号", "WeChat")], ["web", ui("网页", "Web")], ["alphaxiv", ui("alphaXiv 同步", "From alphaXiv")]].map(([value, label]) => new Option(label, value)));
    sourceSelect.value = filters.source;
    const sortSelect = document.getElementById("notesSort");
    sortSelect.replaceChildren(new Option(ui("最近划线的在前", "Most recent first"), "recent"), new Option(ui("笔记多的在前", "Most highlights first"), "count"), new Option(ui("按标题", "By title"), "title"));
    sortSelect.value = filters.sort;
    document.getElementById("notesOnlyWithNote").checked = filters.onlyNotes;

    const rows = filtered();
    const list = document.getElementById("notesList");
    const groups = rows.length ? notesGroups(rows) : [];
    const expandAll = document.getElementById("notesExpandAll");
    const allOpen = groups.length > 0 && groups.every((group) => groupOpen(group.key, groups.length));
    expandAll.hidden = groups.length < 2;
    expandAll.textContent = allOpen ? ui("全部收起", "Collapse all") : ui("全部展开", "Expand all");
    expandAll.dataset.mode = allOpen ? "collapse" : "expand";
    document.getElementById("notesSummary").textContent = annotations.length
      ? ui(`${groups.length} 篇文章，共 ${rows.length} 条高亮${filtersActive() ? "（已筛选）" : ""}`, `${groups.length} articles, ${rows.length} highlights${filtersActive() ? " (filtered)" : ""}`)
      : "";
    if (!annotations.length) {
      list.innerHTML = `<div class="annot-empty-state"><p>${ui("还没有任何高亮笔记。", "No highlights yet.")}</p><p class="muted">${ui("在网页、公众号或 LLM_in_PDF 打开的 PDF 上点 Paper_Mind 图标，打开「划线笔记」，选中文字就能划线。划过的线都会汇总到这里。", "Select text on any web page or WeChat article and a small icon appears; for PDFs, select text in the LLM_in_PDF reader. Everything you highlight is collected here.")}</p></div>`;
      return;
    }
    if (!rows.length) {
      list.innerHTML = `<p class="muted annot-empty">${ui("没有符合筛选条件的高亮。", "No highlights match these filters.")}</p>`;
      return;
    }
    list.innerHTML = groups.map((group) => groupHtml(group, groups.length)).join("");
  }

  function toggleGroup(key, open) {
    if (open) {
      openGroups.add(key);
      closedGroups.delete(key);
    } else {
      openGroups.delete(key);
      closedGroups.add(key);
    }
  }

  async function handleGroupAction(element) {
    const key = element.closest("[data-annot-group]")?.dataset.annotGroup;
    if (!key) return;
    const act = element.dataset.annotGroupAct;
    const rows = annotations.filter((row) => groupKeyOf(row) === key);
    if (act === "toggle") {
      const groups = notesGroups(filtered());
      toggleGroup(key, !groupOpen(key, groups.length));
      renderNotesView();
    } else if (act === "export") {
      const [group] = notesGroups(rows);
      if (!group) return;
      const name = group.paper ? group.paper.title : group.title;
      const parts = group.materials.map((material) => ({ ...material, title: material.title ? `${name} · ${material.title}` : name }));
      downloadMarkdown(A.annotationsToMarkdown(parts, { language: lang(), labels: settings.labels }), `${safeName(name)}-${ui("笔记", "notes")}.md`);
    } else if (act === "delete") {
      pendingGroupDelete.clear();
      pendingGroupDelete.add(key);
      renderNotesView();
    } else if (act === "cancel-delete") {
      pendingGroupDelete.delete(key);
      renderNotesView();
    } else if (act === "confirm-delete") {
      element.disabled = true;
      try {
        const result = await api("/api/annotations/delete", { method: "POST", body: JSON.stringify({ ids: rows.map((row) => row.id) }) });
        const gone = new Set(rows.map((row) => row.id));
        annotations = annotations.filter((row) => !gone.has(row.id));
        pendingGroupDelete.delete(key);
        openGroups.delete(key);
        closedGroups.delete(key);
        refreshViews();
        const synced = rows.some((row) => row.external?.source === "alphaxiv");
        toast(ui(`已删除 ${result.deleted} 条${synced ? "；其中从 alphaXiv 同步来的，以后同步也不会再加回来" : ""}`, `Deleted ${result.deleted}${synced ? "; synced alphaXiv notes will not come back on the next sync" : ""}`));
      } catch (err) {
        element.disabled = false;
        toast(err.message);
      }
    }
  }

  function downloadMarkdown(markdown, filename) {
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  }

  function safeName(value) {
    return String(value || "notes").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "notes";
  }

  function exportPaper() {
    const paper = paperById(currentPaperId);
    if (!paper) return;
    const groups = materialGroups(paper, forPaper(paper.id)).map((group) => ({ ...group, title: `${paper.title} · ${group.title}` }));
    downloadMarkdown(A.annotationsToMarkdown(groups, { language: lang(), labels: settings.labels }), `${safeName(paper.title)}-${ui("笔记", "notes")}.md`);
  }

  function exportFiltered() {
    const rows = filtered();
    if (!rows.length) {
      toast(ui("没有可导出的高亮", "Nothing to export"));
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    downloadMarkdown(A.annotationsToMarkdown(notesGroups(rows), { language: lang(), labels: settings.labels }), `Paper_Mind-${ui("笔记", "notes")}-${today}.md`);
  }

  /* ----- 交互：详情区块和笔记页共用 ----- */

  function rowById(id) {
    return annotations.find((row) => row.id === id) || null;
  }

  // 有笔记但还没收藏的 arXiv 论文：一键收藏，笔记自动挂上去，作者/摘要由后台按编号补全
  async function saveArxivPaper(button) {
    const arxivId = button.dataset.annotSaveArxiv;
    const title = button.dataset.annotSaveTitle || `arXiv:${arxivId}`;
    button.disabled = true;
    try {
      const result = await api("/api/papers", { method: "POST", body: JSON.stringify({ title, sourceUrl: `https://arxiv.org/abs/${arxivId}`, duplicateAction: "merge" }) });
      await load();
      await syncLibrary();
      refreshViews();
      toast(ui(`已收藏：${result.paper?.title || title}`, `Saved: ${result.paper?.title || title}`));
    } catch (err) {
      toast(err.message);
      button.disabled = false;
    }
  }

  async function syncAlphaxiv() {
    const button = document.getElementById("notesAlphaxivSync");
    const status = document.getElementById("notesAlphaxivStatus");
    button.disabled = true;
    status.textContent = ui("正在读取你在 alphaXiv 上的笔记…", "Reading your alphaXiv notes…");
    try {
      const result = await chrome.runtime.sendMessage({ type: "alphaxiv-sync" });
      if (!result?.ok) throw new Error(result?.error || ui("同步失败", "Sync failed"));
      await load();
      refreshViews();
      toast(ui(`alphaXiv 同步完成：新增 ${result.added} 条，更新 ${result.updated} 条`, `alphaXiv synced: ${result.added} added, ${result.updated} updated`));
    } catch (err) {
      status.textContent = err.message;
      toast(err.message);
    } finally {
      button.disabled = false;
      renderSyncStatus();
    }
  }

  async function renderSyncStatus() {
    const status = document.getElementById("notesAlphaxivStatus");
    if (!status) return;
    let last = null;
    try {
      last = (await chrome.storage.local.get("pmAlphaxivSync")).pmAlphaxivSync || null;
    } catch {
      last = null;
    }
    if (!last) {
      status.textContent = ui("可以把你在 alphaXiv 上的私人笔记（划线和整篇笔记）同步进来：只读取，不会改动 alphaXiv 上的内容。需要浏览器里已登录 alphaXiv。", "Bring in your alphaXiv private notes (highlights and paper notes). Read-only; nothing on alphaXiv changes. Requires being signed in to alphaXiv in this browser.");
      return;
    }
    const when = new Date(last.at).toLocaleString(lang() === "en" ? "en-US" : "zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    status.textContent = ui(
      `上次同步 ${when}：alphaXiv 上共 ${last.total} 条笔记（${last.papers} 篇论文），新增 ${last.added}、更新 ${last.updated}、未变 ${last.unchanged}${last.keptLocal ? `，${last.keptLocal} 条你在这里改过的保留了这里的版本` : ""}${last.dismissed ? `，${last.dismissed} 条你在这里删过的没再加回来` : ""}。`,
      `Last sync ${when}: ${last.total} notes on alphaXiv (${last.papers} papers); ${last.added} added, ${last.updated} updated, ${last.unchanged} unchanged${last.keptLocal ? `, ${last.keptLocal} edited here kept` : ""}${last.dismissed ? `, ${last.dismissed} deleted here not re-added` : ""}.`
    );
  }

  async function handleItemAction(event) {
    const saveButton = event.target.closest("[data-annot-save-arxiv]");
    if (saveButton) {
      await saveArxivPaper(saveButton);
      return;
    }
    const paperButton = event.target.closest("[data-annot-paper]");
    if (paperButton) {
      openPaper(paperButton.dataset.annotPaper);
      return;
    }
    const groupAction = event.target.closest("[data-annot-group-act]");
    if (groupAction) {
      await handleGroupAction(groupAction);
      return;
    }
    const button = event.target.closest("button");
    const item = event.target.closest("[data-annotation-id]");
    const row = item ? rowById(item.dataset.annotationId) : null;
    if (button?.dataset.annotAct === "export-paper") {
      exportPaper();
      return;
    }
    if (!row || !button) return;
    if (button.dataset.annotColor) {
      item.querySelectorAll(".annot-editor [data-annot-color]").forEach((dot) => dot.classList.toggle("selected", dot === button));
      return;
    }
    const act = button.dataset.annotAct;
    if (act === "open") {
      try {
        const result = await chrome.runtime.sendMessage({ type: "pm-annot-open", annotationId: row.id });
        if (result && !result.ok) toast(result.error);
      } catch (err) {
        toast(err.message);
      }
    } else if (act === "edit") {
      editing.add(row.id);
      refreshViews();
      document.querySelector(`[data-annotation-id="${CSS.escape(row.id)}"] textarea`)?.focus();
    } else if (act === "cancel") {
      editing.delete(row.id);
      refreshViews();
    } else if (act === "save") {
      const note = item.querySelector("textarea")?.value ?? row.note;
      const color = item.querySelector(".annot-editor .selected")?.dataset.annotColor || row.color;
      try {
        const result = await api(`/api/annotations/${encodeURIComponent(row.id)}`, { method: "PUT", body: JSON.stringify({ note, color }) });
        Object.assign(row, result.annotation);
        editing.delete(row.id);
        refreshViews();
        toast(ui("笔记已保存", "Note saved"));
      } catch (err) {
        toast(err.message);
      }
    } else if (act === "delete") {
      if (!pendingDelete.has(row.id)) {
        pendingDelete.add(row.id);
        refreshViews();
        return;
      }
      try {
        await api(`/api/annotations/${encodeURIComponent(row.id)}`, { method: "DELETE" });
        annotations = annotations.filter((entry) => entry.id !== row.id);
        pendingDelete.delete(row.id);
        refreshViews();
        toast(ui("已删除", "Deleted"));
      } catch (err) {
        toast(err.message);
      }
    }
  }

  function refreshViews() {
    const paper = currentPaperId ? paperById(currentPaperId) : null;
    if (paper && document.getElementById("view-paper-detail")?.classList.contains("active")) {
      renderPaper(paper);
      paintClips(paper);
    }
    if (notesActive) renderNotesView();
    onChange();
  }

  function bind() {
    document.getElementById("paperDetailAnnotations")?.addEventListener("click", handleItemAction);
    document.getElementById("notesList")?.addEventListener("click", handleItemAction);
    document.getElementById("notesColors")?.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-annot-filter-color]");
      if (!chip) return;
      const color = chip.dataset.annotFilterColor;
      if (filters.colors.has(color)) filters.colors.delete(color);
      else filters.colors.add(color);
      renderNotesView();
    });
    document.getElementById("notesSearch")?.addEventListener("input", (event) => {
      filters.query = event.target.value;
      closedGroups.clear();
      renderNotesView();
    });
    document.getElementById("notesExpandAll")?.addEventListener("click", (event) => {
      const open = event.currentTarget.dataset.mode !== "collapse";
      for (const group of notesGroups(filtered())) toggleGroup(group.key, open);
      renderNotesView();
    });
    for (const [id, key] of [["notesSource", "source"], ["notesTag", "tagId"], ["notesSort", "sort"]]) {
      document.getElementById(id)?.addEventListener("change", (event) => {
        filters[key] = event.target.value;
        renderNotesView();
      });
    }
    document.getElementById("notesOnlyWithNote")?.addEventListener("change", (event) => {
      filters.onlyNotes = event.target.checked;
      renderNotesView();
    });
    document.getElementById("notesExport")?.addEventListener("click", exportFiltered);
    document.getElementById("notesAlphaxivSync")?.addEventListener("click", syncAlphaxiv);
    document.getElementById("annotSettingsForm")?.addEventListener("submit", saveSettings);

    // 网页 / PDF 里刚划的线写进库以后，小目录会变：重新读一遍
    let reloadTimer = 0;
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local" || !changes[INDEX_KEY]) return;
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(async () => {
        try {
          await load();
          refreshViews();
        } catch {
          // 下次变化再读
        }
      }, 300);
    });
  }

  /* ----- 设置 ----- */

  function renderSettings() {
    const form = document.getElementById("annotSettingsForm");
    if (!form) return;
    document.getElementById("annotSelectionIcon").checked = settings.selectionIcon !== false;
    document.querySelectorAll('input[name="annotNoteDisplay"]').forEach((input) => { input.checked = input.value === (settings.noteDisplay === "all" ? "all" : "click"); });
    document.querySelectorAll('input[name="annotPageMode"]').forEach((input) => { input.checked = input.value === (settings.pageMode === "always" ? "always" : "manual"); });
    document.getElementById("annotLabelInputs").innerHTML = A.COLORS.map((color) => `<label class="annot-label-input" style="--annot-color:${color.solid}"><span class="annot-dot"></span><input data-annot-label="${color.id}" maxlength="12" value="${escapeHtml(settings.labels?.[color.id] || "")}" placeholder="${escapeHtml(lang() === "en" ? color.en : color.zh)}" /></label>`).join("");
  }

  async function saveSettings(event) {
    event.preventDefault();
    const labels = {};
    document.querySelectorAll("[data-annot-label]").forEach((input) => {
      labels[input.dataset.annotLabel] = input.value;
    });
    try {
      const noteDisplay = document.querySelector('input[name="annotNoteDisplay"]:checked')?.value || "click";
      const pageMode = document.querySelector('input[name="annotPageMode"]:checked')?.value || "manual";
      settings = await api("/api/annotation-settings", { method: "POST", body: JSON.stringify({ selectionIcon: document.getElementById("annotSelectionIcon").checked, noteDisplay, pageMode, labels }) });
      renderSettings();
      refreshViews();
      toast(ui("高亮笔记设置已保存", "Highlight settings saved"));
    } catch (err) {
      toast(err.message);
    }
  }

  bind();

  return {
    load,
    count,
    searchable,
    renderPaper,
    paintClips,
    renderSettings,
    renderNotesView,
    setNotesActive(active) {
      notesActive = active;
      if (active) {
        renderNotesView();
        renderSyncStatus();
      }
    },
    refreshViews
  };
}
