/* 网页划线 + 笔记（content script，跑在每个 http/https 网页里）。
   - 打开网页时先查 chrome.storage 里的小目录（ANNOTATION_INDEX_KEY），这页没高亮就什么都不做；
   - 选中文字 → 旁边出一个小图标 → 鼠标移上去展开：5 种颜色 / 写笔记 / 复制；
   - 高亮用 CSS 高亮接口上色，不改网页结构；页面改动后按“原句 + 前后文”重新找位置；
   - 有高亮的页面右边缘有个小标签，点开是本页笔记栏。
   数据都存在 Paper_Mind 库里（经 background 转给 storage.js），这里只负责显示和交互。 */
(() => {
  "use strict";
  if (window.__paperMindHighlighter || window.top !== window) return;
  const A = globalThis.PaperMindAnnot;
  if (!A || typeof Highlight !== "function" || !globalThis.CSS?.highlights) return;
  window.__paperMindHighlighter = true;

  const INDEX_KEY = "pmAnnotIndex";
  const SETTINGS_KEY = "pmAnnotSettings";
  const PAGES_KEY = "pmAnnotPages";
  const lang = String(chrome.i18n?.getUILanguage?.() || navigator.language || "zh").toLowerCase().startsWith("zh") ? "zh" : "en";
  const TEXT = {
    zh: {
      note: "写笔记", copy: "复制", copied: "已复制原文和出处", saved: "已收藏", unsaved: "未收藏", collect: "收藏这页",
      collectHint: "点浏览器右上角的 Paper_Mind 图标，就能收藏这页（高亮会一起带进去）", panelTitle: "本页笔记",
      orphans: "找不到位置", orphanHint: "原文可能改过，或者那部分还没加载出来。笔记本身还在。", exportMd: "导出 Markdown",
      copyAll: "复制全部", edit: "编辑", del: "删除", confirmDel: "确认删除", cancel: "取消", save: "保存",
      placeholder: "写下你的想法…（⌘/Ctrl + Enter 保存，Esc 取消）", selectFirst: "先选中一段文字",
      notInContent: "这段文字不在正文里，没法高亮", failed: "没存上：", reload: "Paper_Mind 刚更新过，刷新这个网页后再划线",
      onlyNotes: "只看有笔记", open: "在 Paper_Mind 里打开", savedTo: "已收藏到", empty: "这一页还没有高亮。选中文字就能划。",
      approx: "原文有改动，位置是按相近的句子找的", close: "关闭", exported: "已导出", copiedAll: "已复制全部笔记",
      deleted: "已删除", highlight: "高亮", badge: "本页笔记", noteSaved: "笔记已保存", untitled: "未命名网页",
      display: "笔记显示", displayClick: "点到才显示", displayAll: "两侧全部", marginOn: "在两侧显示全部笔记", marginOff: "收起两侧笔记（点到高亮才显示）",
      noRoom: "两侧空间不够，笔记收成了小标记：鼠标移上去看，点一下编辑", noNotesYet: "这页的高亮还没写笔记，写了笔记才会显示在两侧"
    },
    en: {
      note: "Add note", copy: "Copy", copied: "Quote and source copied", saved: "Saved", unsaved: "Not saved", collect: "Save page",
      collectHint: "Click the Paper_Mind icon in the toolbar to save this page (highlights come along)", panelTitle: "Notes on this page",
      orphans: "Not found on page", orphanHint: "The text may have changed or not loaded yet. The note is kept.", exportMd: "Export Markdown",
      copyAll: "Copy all", edit: "Edit", del: "Delete", confirmDel: "Confirm delete", cancel: "Cancel", save: "Save",
      placeholder: "Write your thoughts… (⌘/Ctrl + Enter to save, Esc to cancel)", selectFirst: "Select some text first",
      notInContent: "This text is outside the article and can't be highlighted", failed: "Not saved: ", reload: "Paper_Mind was updated. Reload this page to highlight.",
      onlyNotes: "With notes", open: "Open in Paper_Mind", savedTo: "Saved to", empty: "No highlights yet. Select text to start.",
      approx: "The text changed; matched to the closest sentence", close: "Close", exported: "Exported", copiedAll: "All notes copied",
      deleted: "Deleted", highlight: "Highlight", badge: "Page notes", noteSaved: "Note saved", untitled: "Untitled page",
      display: "Notes", displayClick: "On click", displayAll: "In margins", marginOn: "Show all notes in the margins", marginOff: "Hide margin notes (show on click)",
      noRoom: "No room in the margins: hover a marker to read the note, click to edit", noNotesYet: "Add a note to a highlight to see it in the margins"
    }
  }[lang];

  const state = {
    href: location.href,
    keys: [],
    canonicalUrl: "",
    root: null,
    items: [], // { data, range, approx, start }
    index: null,
    settings: { selectionIcon: true, labels: {}, noteDisplay: "click" },
    paperStatus: null,
    panelOpen: false,
    filterColors: new Set(),
    onlyNotes: false,
    selection: null, // { range, rect }
    toolbarOpen: false,
    editor: null, // { mode, item?, range, anchor?, color }
    pendingFocus: "",
    loaded: false,
    // 这一页开没开划线笔记：默认不开，在 Paper_Mind 弹窗里打开；有高亮的页面自动开
    enabled: false,
    pages: {},
    index: {}
  };

  /* ----- 这页是谁 ----- */

  function sameSiteCanonical(value) {
    try {
      const url = new URL(value, location.href);
      if (!/^https?:$/.test(url.protocol)) return "";
      const host = (name) => name.replace(/^www\./, "");
      // 很多网站把 canonical 写成首页或别的栏目，那样会把不相干页面的高亮混进来
      if (host(url.hostname) !== host(location.hostname) || url.pathname.replace(/\/+$/, "") === "") return "";
      return url.href;
    } catch {
      return "";
    }
  }

  function readPageHints() {
    const hints = {};
    const og = document.querySelector('meta[property="og:url"]')?.getAttribute("content") || "";
    const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute("href") || "";
    hints.canonicalUrl = sameSiteCanonical(og) || sameSiteCanonical(canonical);
    if (location.hostname === "mp.weixin.qq.com") {
      // 公众号短链（/s/xxxx）里没有文章编号，编号写在页面脚本的变量里
      const vars = {};
      for (const script of document.scripts) {
        if (script.src) continue;
        const text = script.textContent || "";
        if (!text.includes("mid")) continue;
        for (const match of text.matchAll(/\bvar\s+(biz|mid|idx|msg_link)\s*=\s*["']([^"']+)["']/g)) vars[match[1]] ||= match[2];
        if (vars.biz && vars.mid && vars.idx) break;
      }
      if (vars.biz && vars.mid && vars.idx) hints.weixin = `${vars.biz}:${vars.mid}:${vars.idx}`;
      if (!hints.canonicalUrl && vars.msg_link) hints.canonicalUrl = sameSiteCanonical(vars.msg_link.replace(/&amp;/g, "&"));
    }
    return hints;
  }

  function contentRoot() {
    if (location.hostname === "mp.weixin.qq.com") return document.querySelector("#js_content") || document.body;
    return document.body;
  }

  function computeIdentity() {
    const hints = readPageHints();
    state.href = location.href;
    state.canonicalUrl = hints.canonicalUrl || "";
    state.keys = A.webDocKeys(location.href, hints);
    state.root = contentRoot();
    state.index = null;
  }

  /* ----- 和后台说话 ----- */

  function contextAlive() {
    try {
      return Boolean(chrome.runtime?.id);
    } catch {
      return false;
    }
  }

  function send(action, payload = {}) {
    return new Promise((resolve, reject) => {
      if (!contextAlive()) {
        reject(new Error(TEXT.reload));
        return;
      }
      try {
        chrome.runtime.sendMessage({ type: "pm-annot", action, ...payload }, (result) => {
          const error = chrome.runtime.lastError;
          if (error) reject(new Error(error.message));
          else if (!result?.ok) reject(new Error(result?.error || "failed"));
          else resolve(result);
        });
      } catch (err) {
        reject(new Error(TEXT.reload));
      }
    });
  }

  /* ----- 定位与上色 ----- */

  function ignoreNode(element) {
    return element === host || element.id === "paper-read-host" || element.hasAttribute?.("data-paper-mind-ignore");
  }

  function textIndex() {
    if (!state.index || state.index.root !== state.root) state.index = A.buildTextIndex(state.root, { ignore: ignoreNode });
    return state.index;
  }

  function rangeStillValid(item) {
    const range = item.range;
    if (!range || range.collapsed || !range.startContainer.isConnected || !range.endContainer.isConnected) return false;
    return item.approx || A.strip(range.toString()) === A.strip(item.data.quote.exact);
  }

  function anchorAll({ force = false } = {}) {
    if (!state.root?.isConnected) state.root = contentRoot();
    if (!state.root) return;
    let index = null;
    for (const item of state.items) {
      if (!force && rangeStillValid(item)) continue;
      index ||= textIndex();
      const found = A.anchorQuote(item.data, state.root, { index });
      item.range = found?.range || null;
      item.approx = Boolean(found?.approx);
      item.start = found ? found.start : Infinity;
    }
    paint();
  }

  const HIGHLIGHT_NAMES = A.COLOR_IDS.flatMap((color) => [`pm-hl-${color}`, `pm-hl-${color}-n`]);

  // 只有这页有高亮时才盯着页面变化，平时不给网页添负担
  let observing = false;
  function syncObserver() {
    if (state.items.length && !observing) {
      observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
      observing = true;
    } else if (!state.items.length && observing) {
      observer.disconnect();
      observing = false;
    }
  }

  function paint() {
    syncObserver();
    const groups = new Map();
    for (const item of state.items) {
      if (!item.range) continue;
      const name = `pm-hl-${item.data.color}${item.data.note.trim() ? "-n" : ""}`;
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(item.range);
    }
    for (const name of HIGHLIGHT_NAMES) {
      const ranges = groups.get(name);
      if (ranges?.length) CSS.highlights.set(name, new Highlight(...ranges));
      else CSS.highlights.delete(name);
    }
    scheduleLayout();
  }

  let flashTimer = 0;
  function flash(range) {
    clearTimeout(flashTimer);
    CSS.highlights.set("pm-hl-focus", new Highlight(range));
    flashTimer = setTimeout(() => CSS.highlights.delete("pm-hl-focus"), 1600);
  }

  function scrollToRange(range) {
    const rect = range.getBoundingClientRect();
    // 正文在页面里某个框里滚的网站，滚窗口没用，让浏览器把那几层框一起滚到位
    if (scrollChain(range.commonAncestorContainer).length) {
      range.startContainer.parentElement?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    if (!rect.width && !rect.height) {
      range.startContainer.parentElement?.scrollIntoView({ block: "center" });
      return;
    }
    const target = window.scrollY + rect.top - window.innerHeight / 3;
    window.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
  }

  function focusItem(id, { edit = false } = {}) {
    const item = state.items.find((entry) => entry.data.id === id);
    if (!item?.range) return false;
    scrollToRange(item.range);
    setTimeout(() => {
      flash(item.range);
      if (edit) openEditor({ mode: "edit", item, range: item.range, color: item.data.color });
    }, 380);
    return true;
  }

  /* ----- 拉取与同步 ----- */

  let refreshing = null;
  async function refresh() {
    if (!state.enabled) return null;
    if (refreshing) return refreshing;
    refreshing = (async () => {
      try {
        const result = await send("lookup", { docKeys: state.keys });
        const old = new Map(state.items.map((item) => [item.data.id, item]));
        state.items = (result.annotations || []).map((data) => {
          const previous = old.get(data.id);
          const reuse = previous && previous.data.quote.exact === data.quote.exact;
          return { data, range: reuse ? previous.range : null, approx: reuse ? previous.approx : false, start: reuse ? previous.start : Infinity };
        });
        if (result.focusId) state.pendingFocus = result.focusId;
        state.loaded = true;
        anchorAll();
        if (state.items.some((item) => item.data.paperId)) state.paperStatus = null;
        render();
        if (state.pendingFocus) {
          const id = state.pendingFocus;
          if (focusItem(id)) state.pendingFocus = "";
          else if (state.items.some((item) => item.data.id === id)) openPanel();
        }
      } catch (err) {
        if (err.message === TEXT.reload) teardown();
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  async function loadPaperStatus() {
    try {
      const result = await send("page-status", { docKeys: state.keys, url: location.href, canonicalUrl: state.canonicalUrl });
      state.paperStatus = { paper: result.paper || null };
    } catch {
      state.paperStatus = { paper: null, unknown: true };
    }
    render();
  }

  function indexHasOurKeys(index) {
    return state.keys.some((key) => index?.[key]);
  }

  function relevantEntries(index) {
    return JSON.stringify(state.keys.map((key) => index?.[key] || null));
  }

  /* ----- 界面（都在 Shadow DOM 里，不受网页样式影响） ----- */

  const host = document.createElement("div");
  host.id = "paper-mind-annotator";
  host.setAttribute("data-paper-mind-ignore", "");
  host.style.cssText = "all: initial !important; position: static !important;";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${UI_CSS()}</style>
    <div class="pm-sel" hidden>
      <button class="pm-icon" type="button" aria-label="Paper_Mind ${TEXT.highlight}">${PEN_SVG()}</button>
      <div class="pm-toolbar" hidden>
        <div class="pm-colors"></div>
        <span class="pm-sep"></span>
        <button type="button" class="pm-tool" data-act="note">✎ ${TEXT.note}</button>
        <button type="button" class="pm-tool" data-act="copy">⧉ ${TEXT.copy}</button>
        <span class="pm-status"></span>
      </div>
    </div>
    <div class="pm-editor" hidden></div>
    <div class="pm-dock" hidden><button class="pm-badge" type="button"></button><button class="pm-margin-toggle" type="button"></button></div>
    <div class="pm-margin"><svg class="pm-connector" hidden></svg></div>
    <div class="pm-peek pm-mcard" hidden></div>
    <aside class="pm-panel" hidden></aside>
    <div class="pm-toast" hidden></div>`;
  const $ = (selector) => shadow.querySelector(selector);
  const els = {
    sel: $(".pm-sel"), icon: $(".pm-icon"), toolbar: $(".pm-toolbar"), colors: $(".pm-colors"), status: $(".pm-status"),
    editor: $(".pm-editor"), badge: $(".pm-badge"), panel: $(".pm-panel"), toast: $(".pm-toast"),
    dock: $(".pm-dock"), marginToggle: $(".pm-margin-toggle"), margin: $(".pm-margin"), connector: $(".pm-connector"), peek: $(".pm-peek")
  };

  // 在我们的输入框里打字，别让网页的快捷键（j/k、/ 搜索…）也收到
  for (const type of ["keydown", "keyup", "keypress", "input"]) {
    shadow.addEventListener(type, (event) => event.stopPropagation());
  }
  // 点工具条不要把网页上的选区点没了
  els.sel.addEventListener("mousedown", (event) => event.preventDefault());

  function colorLabel(id) {
    return A.colorLabel(id, state.settings.labels, lang);
  }

  function renderColorButtons(container, selected = "") {
    container.innerHTML = A.COLORS.map((color) => `<button type="button" class="pm-color${color.id === selected ? " selected" : ""}" data-color="${color.id}" title="${escapeHtml(colorLabel(color.id))}" style="--c:${color.solid}"></button>`).join("");
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }

  let toastTimer = 0;
  function toast(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2600);
  }

  function ensureHost() {
    if (!host.isConnected) document.documentElement.appendChild(host);
  }

  function render() {
    ensureHost();
    renderBadge();
    renderStatus();
    if (state.panelOpen) renderPanel();
  }

  function renderBadge() {
    const count = state.items.length;
    els.dock.hidden = !state.enabled || !count || state.panelOpen;
    els.badge.innerHTML = `${PEN_SVG()}<span>${count}</span>`;
    els.badge.title = `${TEXT.badge} (${count})`;
    const on = state.settings.noteDisplay === "all";
    els.marginToggle.innerHTML = MARGIN_SVG();
    els.marginToggle.classList.toggle("on", on);
    els.marginToggle.setAttribute("aria-pressed", String(on));
    els.marginToggle.title = on ? TEXT.marginOff : TEXT.marginOn;
  }

  function renderStatus() {
    const status = state.paperStatus;
    if (!status || status.unknown) {
      els.status.innerHTML = "";
      return;
    }
    els.status.innerHTML = status.paper
      ? `<span class="pm-saved">✓ ${TEXT.saved}</span>`
      : `<span class="pm-unsaved">${TEXT.unsaved}</span> <button type="button" class="pm-link" data-act="collect">${TEXT.collect}</button>`;
    // 状态文字是后到的，工具条变宽了要重新摆，免得伸出屏幕
    if (state.toolbarOpen) placeSelectionUi();
  }

  /* ----- 选中文字 → 小图标 → 工具条 ----- */

  function currentSelection() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    if (!state.root || !state.root.contains(range.commonAncestorContainer)) return null;
    const anchorElement = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
    if (anchorElement?.closest("input, textarea, [contenteditable=''], [contenteditable='true']")) return null;
    if (!selection.toString().trim()) return null;
    const rects = [...range.getClientRects()].filter((rect) => rect.width || rect.height);
    if (!rects.length) return null;
    return { range: range.cloneRange(), rect: rects[rects.length - 1] };
  }

  function placeSelectionUi() {
    const rect = state.selection?.rect;
    if (!rect) return;
    const width = state.toolbarOpen ? Math.min(els.toolbar.offsetWidth || 360, window.innerWidth - 16) : 28;
    const left = Math.max(8, Math.min(rect.right + 4, window.innerWidth - width - 8));
    let top = rect.bottom + 6;
    if (top + 44 > window.innerHeight) top = Math.max(8, rect.top - 44);
    els.sel.style.left = `${left}px`;
    els.sel.style.top = `${top}px`;
  }

  function showSelectionUi(info, { expand = false } = {}) {
    ensureHost();
    state.selection = info;
    els.sel.hidden = false;
    setToolbar(expand);
    placeSelectionUi();
  }

  function hideSelectionUi() {
    state.selection = null;
    els.sel.hidden = true;
    setToolbar(false);
  }

  function setToolbar(open) {
    state.toolbarOpen = open;
    els.toolbar.hidden = !open;
    els.icon.hidden = open;
    if (open) {
      renderColorButtons(els.colors);
      renderStatus();
      if (!state.paperStatus) loadPaperStatus();
      placeSelectionUi();
    }
  }

  // alphaXiv 自己有划线笔记（选中文字会弹它的工具条），那里的笔记用「同步 alphaXiv 笔记」拿进来，
  // 这里不再叠一个图标；快捷键和右键菜单照常能用
  const SITE_HAS_OWN_NOTES = /(^|\.)alphaxiv\.org$/i.test(location.hostname);

  let selectionTimer = 0;
  function onSelectionChange() {
    if (!state.enabled) return;
    // alphaXiv 页面除非你在弹窗里专门给它打开，否则不叠 Paper_Mind 的小图标
    if (SITE_HAS_OWN_NOTES && !state.keys.some((key) => state.pages[key] === "on")) return;
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(() => {
      if (state.editor) return;
      const info = currentSelection();
      if (!info) {
        if (!els.sel.matches(":hover")) hideSelectionUi();
        return;
      }
      if (!state.settings.selectionIcon) return;
      showSelectionUi(info, { expand: state.toolbarOpen });
    }, 140);
  }

  els.icon.addEventListener("mouseenter", () => setToolbar(true));
  els.icon.addEventListener("click", () => setToolbar(true));
  els.sel.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.color) createFromSelection(button.dataset.color);
    else if (button.dataset.act === "note") createFromSelection(A.DEFAULT_COLOR, { withNote: true });
    else if (button.dataset.act === "copy") copySelection();
    else if (button.dataset.act === "collect") collectPage();
  });

  function describe(range) {
    try {
      return A.describeRange(range, state.root, { index: textIndex(), ignore: ignoreNode });
    } catch {
      return null;
    }
  }

  async function createFromSelection(color, { withNote = false, info = state.selection || currentSelection() } = {}) {
    if (!info) {
      toast(TEXT.selectFirst);
      return;
    }
    state.index = null; // 选区所在的内容可能刚加载出来
    const anchor = describe(info.range);
    if (!anchor) {
      toast(TEXT.notInContent);
      return;
    }
    hideSelectionUi();
    if (withNote) {
      window.getSelection()?.removeAllRanges();
      openEditor({ mode: "new", range: info.range, anchor, color });
      return;
    }
    window.getSelection()?.removeAllRanges();
    await saveNew({ range: info.range, anchor, color, note: "" });
  }

  async function saveNew({ range, anchor, color, note }) {
    const item = { data: { id: `pending-${Date.now()}`, color, note, quote: anchor.quote, paperId: "" }, range, approx: false, start: anchor.position.start };
    state.items.push(item);
    paint();
    renderBadge();
    try {
      const result = await send("create", {
        annotation: {
          surface: "web",
          docKeys: state.keys,
          url: location.href,
          canonicalUrl: state.canonicalUrl,
          title: document.title,
          quote: anchor.quote,
          position: anchor.position,
          color,
          note
        }
      });
      item.data = result.annotation;
      if (result.annotation.paperId) state.paperStatus = null;
      render();
      return item;
    } catch (err) {
      state.items = state.items.filter((entry) => entry !== item);
      paint();
      render();
      toast(err.message === TEXT.reload ? err.message : `${TEXT.failed}${err.message}`);
      return null;
    }
  }

  function sourceLine() {
    return `${document.title || TEXT.untitled} ${state.canonicalUrl || location.href}`;
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  async function copySelection() {
    const info = state.selection || currentSelection();
    if (!info) return;
    const text = `“${A.collapse(info.range.toString())}”\n—— ${sourceLine()}`;
    if (await copyText(text)) toast(TEXT.copied);
    hideSelectionUi();
  }

  async function collectPage() {
    try {
      await send("open-popup");
    } catch {
      toast(TEXT.collectHint);
    }
  }

  /* ----- 笔记框 ----- */

  function openEditor({ mode, item = null, range, anchor = null, color }) {
    ensureHost();
    hideSelectionUi();
    state.editor = { mode, item, range, anchor, color, confirmDelete: false };
    if (range) CSS.highlights.set("pm-hl-pending", new Highlight(range));
    const data = item?.data;
    const quote = data?.quote?.exact || anchor?.quote?.exact || "";
    els.editor.innerHTML = `
      <div class="pm-quote">${escapeHtml(quote)}</div>
      ${item?.approx ? `<p class="pm-hint">${TEXT.approx}</p>` : ""}
      <div class="pm-colors pm-editor-colors"></div>
      <textarea rows="4" placeholder="${escapeHtml(TEXT.placeholder)}">${escapeHtml(data?.note || "")}</textarea>
      <div class="pm-actions">
        ${mode === "edit" ? `<button type="button" class="pm-danger" data-act="delete">${TEXT.del}</button>` : ""}
        <span class="pm-grow"></span>
        <button type="button" data-act="cancel">${TEXT.cancel}</button>
        <button type="button" class="pm-primary" data-act="save">${TEXT.save}</button>
      </div>`;
    renderColorButtons(els.editor.querySelector(".pm-editor-colors"), color);
    els.editor.hidden = false;
    placeEditor();
    els.editor.querySelector("textarea").focus();
  }

  function placeEditor() {
    if (!state.editor) return;
    const width = Math.min(340, window.innerWidth - 16);
    els.editor.style.width = `${width}px`;
    const rects = state.editor.range ? [...state.editor.range.getClientRects()].filter((rect) => rect.width || rect.height) : [];
    const rect = rects[rects.length - 1];
    const height = els.editor.offsetHeight || 220;
    let left = rect ? rect.left : (window.innerWidth - width) / 2;
    let top = rect ? rect.bottom + 8 : window.innerHeight / 3;
    if (top + height > window.innerHeight - 8) top = rect ? Math.max(8, rect.top - height - 8) : 8;
    left = Math.max(8, Math.min(left, window.innerWidth - width - (state.panelOpen ? 376 : 8)));
    els.editor.style.left = `${left}px`;
    els.editor.style.top = `${Math.max(8, top)}px`;
  }

  function closeEditor() {
    state.editor = null;
    els.editor.hidden = true;
    els.editor.innerHTML = "";
    CSS.highlights.delete("pm-hl-pending");
  }

  async function saveEditor() {
    const editor = state.editor;
    if (!editor) return;
    const note = els.editor.querySelector("textarea").value;
    const color = editor.color;
    closeEditor();
    if (editor.mode === "new") {
      const item = await saveNew({ range: editor.range, anchor: editor.anchor, color, note });
      if (item && note.trim()) toast(TEXT.noteSaved);
      return;
    }
    const item = editor.item;
    const before = { ...item.data };
    item.data = { ...item.data, note, color };
    paint();
    render();
    try {
      const result = await send("update", { id: item.data.id, note, color });
      item.data = result.annotation;
      render();
    } catch (err) {
      item.data = before;
      paint();
      render();
      toast(`${TEXT.failed}${err.message}`);
    }
  }

  async function removeItem(item) {
    state.items = state.items.filter((entry) => entry !== item);
    paint();
    render();
    try {
      await send("delete", { id: item.data.id });
      toast(TEXT.deleted);
    } catch (err) {
      toast(`${TEXT.failed}${err.message}`);
      refresh();
    }
  }

  els.editor.addEventListener("click", (event) => {
    const editor = state.editor;
    const button = event.target.closest("button");
    if (!editor || !button) return;
    if (button.dataset.color) {
      editor.color = button.dataset.color;
      renderColorButtons(els.editor.querySelector(".pm-editor-colors"), editor.color);
    } else if (button.dataset.act === "save") saveEditor();
    else if (button.dataset.act === "cancel") closeEditor();
    else if (button.dataset.act === "delete") {
      if (!editor.confirmDelete) {
        editor.confirmDelete = true;
        button.textContent = TEXT.confirmDel;
        return;
      }
      const item = editor.item;
      closeEditor();
      removeItem(item);
    }
  });

  els.editor.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeEditor();
    else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      saveEditor();
    }
  });

  /* ----- 点已经划过的地方 ----- */

  function caretAt(x, y) {
    if (document.caretPositionFromPoint) {
      const position = document.caretPositionFromPoint(x, y);
      return position ? { node: position.offsetNode, offset: position.offset } : null;
    }
    const range = document.caretRangeFromPoint?.(x, y);
    return range ? { node: range.startContainer, offset: range.startOffset } : null;
  }

  function hitTest(x, y) {
    const caret = caretAt(x, y);
    if (!caret?.node) return null;
    let best = null;
    for (const item of state.items) {
      const range = item.range;
      if (!range) continue;
      let inside = false;
      try {
        inside = range.isPointInRange(caret.node, caret.offset);
      } catch {
        inside = false;
      }
      if (!inside) continue;
      const onText = [...range.getClientRects()].some((rect) => x >= rect.left - 1 && x <= rect.right + 1 && y >= rect.top - 1 && y <= rect.bottom + 1);
      if (!onText) continue;
      const length = item.data.quote.exact.length;
      if (!best || length < best.data.quote.exact.length) best = item;
    }
    return best;
  }

  document.addEventListener("click", (event) => {
    if (!state.items.length || event.button !== 0 || event.defaultPrevented) return;
    if (event.composedPath().includes(host)) return;
    if (!window.getSelection()?.isCollapsed) return;
    if (event.target.closest?.("a[href], button, input, textarea, select, label, summary, [contenteditable='true']")) return;
    const item = hitTest(event.clientX, event.clientY);
    if (!item) return;
    // 两侧显示时，点有笔记的高亮就让旁边那张卡片跳一下；没笔记的照常弹出笔记框
    if (marginEnabled() && item.data.note.trim() && pulseCard(item)) return;
    openEditor({ mode: "edit", item, range: item.range, color: item.data.color });
  });

  // 点到别处就收起笔记框；已经写了字的不收，免得一手滑把笔记丢了
  document.addEventListener("mousedown", (event) => {
    if (event.composedPath().includes(host) || !state.editor) return;
    const typed = els.editor.querySelector("textarea")?.value || "";
    if (typed === (state.editor.item?.data.note || "")) closeEditor();
  }, true);

  /* ----- 本页笔记栏 ----- */

  function openPanel() {
    state.panelOpen = true;
    if (!state.paperStatus) loadPaperStatus();
    render();
    scheduleLayout();
  }

  function closePanel() {
    state.panelOpen = false;
    els.panel.hidden = true;
    renderBadge();
    scheduleLayout();
  }

  function visibleItems() {
    return state.items.filter((item) => (!state.filterColors.size || state.filterColors.has(item.data.color)) && (!state.onlyNotes || item.data.note.trim()));
  }

  function formatTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString(lang === "zh" ? "zh-CN" : "en-US", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  }

  function cardHtml(item) {
    const color = A.colorOf(item.data.color);
    const note = item.data.note.trim();
    return `<article class="pm-card${item.range ? "" : " orphan"}" data-id="${escapeHtml(item.data.id)}" style="--c:${color.solid}">
      <div class="pm-card-quote">${escapeHtml(item.data.quote.exact)}</div>
      ${note ? `<div class="pm-card-note">${escapeHtml(note)}</div>` : ""}
      <div class="pm-card-meta"><span>${escapeHtml(colorLabel(item.data.color))} · ${escapeHtml(formatTime(item.data.createdAt))}${item.approx ? " · ≈" : ""}</span>
        <span class="pm-grow"></span>
        <button type="button" class="pm-link" data-act="edit">${TEXT.edit}</button>
        <button type="button" class="pm-link pm-danger-link" data-act="delete">${TEXT.del}</button></div>
    </article>`;
  }

  function renderPanel() {
    ensureHost();
    els.panel.hidden = false;
    const items = visibleItems();
    const placed = items.filter((item) => item.range).sort((a, b) => a.start - b.start);
    const orphans = items.filter((item) => !item.range);
    const status = state.paperStatus;
    const statusHtml = !status
      ? ""
      : status.paper
        ? `<div class="pm-panel-status">✓ ${TEXT.savedTo}《${escapeHtml(status.paper.title)}》 <button type="button" class="pm-link" data-act="open-paper">${TEXT.open}</button></div>`
        : status.unknown ? "" : `<div class="pm-panel-status"><span class="pm-unsaved">${TEXT.unsaved}</span> <button type="button" class="pm-link" data-act="collect">${TEXT.collect}</button></div>`;
    els.panel.innerHTML = `
      <header><strong>${TEXT.panelTitle}</strong><span class="pm-count">${state.items.length}</span><span class="pm-grow"></span><button type="button" class="pm-x" data-act="close" title="${TEXT.close}">✕</button></header>
      ${statusHtml}
      <div class="pm-display"><span>${TEXT.display}</span><div class="pm-seg"><button type="button" data-display="click" class="${state.settings.noteDisplay === "all" ? "" : "on"}">${TEXT.displayClick}</button><button type="button" data-display="all" class="${state.settings.noteDisplay === "all" ? "on" : ""}">${TEXT.displayAll}</button></div></div>
      <div class="pm-filters"><div class="pm-colors pm-filter-colors"></div><label><input type="checkbox" data-act="only-notes"${state.onlyNotes ? " checked" : ""}> ${TEXT.onlyNotes}</label></div>
      <div class="pm-list">
        ${placed.map(cardHtml).join("") || (orphans.length ? "" : `<p class="pm-empty">${TEXT.empty}</p>`)}
        ${orphans.length ? `<h4>${TEXT.orphans} · ${orphans.length}</h4><p class="pm-hint">${TEXT.orphanHint}</p>${orphans.map(cardHtml).join("")}` : ""}
      </div>
      <footer><button type="button" data-act="export">${TEXT.exportMd}</button><button type="button" data-act="copy-all">${TEXT.copyAll}</button></footer>`;
    const filters = els.panel.querySelector(".pm-filter-colors");
    renderColorButtons(filters);
    filters.querySelectorAll("[data-color]").forEach((button) => button.classList.toggle("selected", state.filterColors.has(button.dataset.color)));
    renderBadge();
  }

  function markdownForPage() {
    const items = state.items.slice().sort((a, b) => a.start - b.start).map((item) => item.data);
    return A.annotationsToMarkdown([{ title: document.title || TEXT.untitled, url: state.canonicalUrl || location.href, items }], { language: lang, labels: state.settings.labels });
  }

  function exportMarkdown() {
    const blob = new Blob([markdownForPage()], { type: "text/markdown;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${(document.title || "notes").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "notes"}-笔记.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
    toast(TEXT.exported);
  }

  els.panel.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    const card = event.target.closest(".pm-card");
    const item = card ? state.items.find((entry) => entry.data.id === card.dataset.id) : null;
    if (button?.dataset.color) {
      const color = button.dataset.color;
      if (state.filterColors.has(color)) state.filterColors.delete(color);
      else state.filterColors.add(color);
      renderPanel();
      return;
    }
    if (button?.dataset.display) {
      setNoteDisplay(button.dataset.display);
      return;
    }
    const act = button?.dataset.act;
    if (act === "close") closePanel();
    else if (act === "collect") collectPage();
    else if (act === "open-paper" && state.paperStatus?.paper) send("open-paper", { paperId: state.paperStatus.paper.id }).catch((err) => toast(err.message));
    else if (act === "export") exportMarkdown();
    else if (act === "copy-all") {
      if (await copyText(markdownForPage())) toast(TEXT.copiedAll);
    } else if (act === "edit" && item) {
      if (item.range) focusItem(item.data.id, { edit: true });
      else openEditor({ mode: "edit", item, range: null, color: item.data.color });
    } else if (act === "delete" && item) {
      if (button.dataset.confirm) removeItem(item);
      else {
        button.dataset.confirm = "1";
        button.textContent = TEXT.confirmDel;
      }
    } else if (!button && item?.range) focusItem(item.data.id);
  });

  els.panel.addEventListener("change", (event) => {
    if (event.target.dataset.act === "only-notes") {
      state.onlyNotes = event.target.checked;
      renderPanel();
    }
  });

  els.badge.addEventListener("click", openPanel);
  els.marginToggle.addEventListener("click", toggleNoteDisplay);

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (state.editor) closeEditor();
    else if (state.panelOpen) closePanel();
    else hideSelectionUi();
  });

  /* ----- 两侧笔记：在正文左右的空白处排出全部笔记 -----
     每张卡片和它那句话对齐；放在离原句最近、又不和别的卡片重叠的一侧，左右自然均衡；
     两侧卡片一样宽，颜色条朝正文。两边都没空位时，在原句末尾放个小标记，鼠标移上去看笔记。 */

  const CARD_MIN = 170;
  const CARD_MAX = 300;
  const GAP_TEXT = 24;
  const EDGE = 14;
  const CARD_GAP = 10;
  const expandedCards = new Set();
  // 最近一次排版时正文这一栏的左右边界（卡片层坐标）：连线只连到这里，不横穿正文
  let column = { left: 0, right: 0 };

  /* 卡片层跟着谁滚。多数网页是整个窗口在滚：卡片层按整页坐标放，浏览器自己让它跟着走。
     也有不少网站（文档站、单页应用）窗口不动、正文在页面里某个框里滚：这时卡片层钉在屏幕上，
     记下排版那一刻各个框滚到哪，之后框滚多少、卡片层就反向挪多少，并裁掉框外面（比如顶上标题栏底下）的部分。 */
  const frame = { chain: [], start: [], win: [0, 0] };

  function scrollsByItself(element) {
    const style = getComputedStyle(element);
    return /^(auto|scroll|overlay)$/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 1;
  }

  // 从原句往外，所有自己会滚的框（不算窗口本身）。body 的 overflow 在 html 没设时是交给窗口的，不算
  function scrollChain(node) {
    const chain = [];
    const docEl = document.documentElement;
    const bodyIsWindow = document.scrollingElement === document.body || getComputedStyle(docEl).overflowY === "visible";
    let element = node?.nodeType === 1 ? node : node?.parentElement;
    while (element && element !== docEl) {
      if (!(element === document.body && bodyIsWindow) && scrollsByItself(element)) chain.push(element);
      const rootNode = element.parentElement ? null : element.getRootNode();
      element = element.parentElement || (rootNode instanceof ShadowRoot ? rootNode.host : null);
    }
    return chain;
  }

  // 框里的内容变高变矮（图片晚加载、展开折叠）时整页大小不变，要单独盯着框里那一层，好重新排卡片
  const boxContentObserver = new ResizeObserver(() => {
    if (marginEnabled() && state.items.length) scheduleLayout();
  });
  function setFrame(chain) {
    if (chain[0] !== frame.chain[0]) {
      boxContentObserver.disconnect();
      for (const child of [...(chain[0]?.children || [])].slice(0, 50)) boxContentObserver.observe(child);
    }
    frame.chain = chain;
    frame.start = chain.map((element) => [element.scrollLeft, element.scrollTop]);
    frame.win = [window.scrollX, window.scrollY];
    els.margin.classList.toggle("pm-boxed", chain.length > 0);
    applyFrame();
  }

  // 屏幕坐标 + 这个偏移 = 卡片层坐标
  function frameOffset() {
    if (!frame.chain.length) return { x: window.scrollX, y: window.scrollY };
    let x = window.scrollX - frame.win[0];
    let y = window.scrollY - frame.win[1];
    frame.chain.forEach((element, index) => {
      x += element.scrollLeft - frame.start[index][0];
      y += element.scrollTop - frame.start[index][1];
    });
    return { x, y };
  }

  // 框里滚动时：整层反向平移，并只露出框里能看见的那一截
  function applyFrame() {
    if (!frame.chain.length) {
      els.margin.style.transform = "";
      els.margin.style.clipPath = "";
      return;
    }
    const { x, y } = frameOffset();
    let top = 0;
    let bottom = window.innerHeight;
    for (const element of frame.chain) {
      const rect = element.getBoundingClientRect();
      top = Math.max(top, rect.top + element.clientTop);
      bottom = Math.min(bottom, rect.top + element.clientTop + element.clientHeight);
    }
    const far = 100000;
    els.margin.style.transform = `translate(${-x}px, ${-y}px)`;
    els.margin.style.clipPath = `polygon(${-far}px ${top + y}px, ${far}px ${top + y}px, ${far}px ${bottom + y}px, ${-far}px ${bottom + y}px)`;
  }

  let followFrame = 0;
  function followScroll() {
    if (!frame.chain.length || followFrame) return;
    followFrame = requestAnimationFrame(() => {
      followFrame = 0;
      applyFrame();
    });
  }

  function marginEnabled() {
    return state.settings.noteDisplay === "all";
  }

  let layoutFrame = 0;
  function scheduleLayout() {
    if (layoutFrame) return;
    layoutFrame = requestAnimationFrame(() => {
      layoutFrame = 0;
      layoutMargins();
    });
  }

  function blockRect(range) {
    let element = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
    while (element && element !== document.body && element !== state.root && getComputedStyle(element).display.startsWith("inline")) element = element.parentElement;
    return (element || state.root).getBoundingClientRect();
  }

  // 按目标高度依次放：每张选左右两侧里离原句最近、不和上一张重叠的位置；原句在偏哪边就稍微偏向哪边
  // minTop：最上面能放到哪（整页顶，或者滚动框里内容的顶），卡片不会被挤到这上面
  function placeCards(cards, sides, minTop = 8) {
    const bottoms = { left: minTop - CARD_GAP, right: minTop - CARD_GAP };
    return cards.slice().sort((a, b) => a.target - b.target).map((card) => {
      const options = ["left", "right"].filter((side) => sides[side]).map((side) => {
        const y = Math.max(card.target, bottoms[side] + CARD_GAP);
        return { side, y, cost: y - card.target + (card.prefer === side ? 0 : 18) };
      });
      options.sort((a, b) => a.cost - b.cost);
      const best = options[0];
      bottoms[best.side] = best.y + card.height;
      return { ...card, side: best.side, y: best.y };
    });
  }

  function marginCardHtml(item) {
    const color = A.colorOf(item.data.color);
    return `<div class="pm-mcard-head"><span class="pm-mdot" style="background:${color.solid}"></span><span>${escapeHtml(colorLabel(item.data.color))}</span><span class="pm-grow"></span><button type="button" class="pm-link" data-act="edit">${TEXT.edit}</button></div>
      <div class="pm-mcard-body">${escapeHtml(item.data.note.trim())}</div>`;
  }

  function clearMargins() {
    for (const element of els.margin.querySelectorAll(".pm-mcard, .pm-marker")) element.remove();
    hideConnector();
  }

  function layoutMargins() {
    clearMargins();
    renderBadge();
    if (!marginEnabled() || !state.root || !state.enabled) {
      setFrame([]);
      return;
    }
    let entries = state.items.filter((item) => item.range && item.data.note.trim()).map((item) => {
      const rects = [...item.range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0);
      return rects.length ? { item, first: rects[0], last: rects[rects.length - 1], block: blockRect(item.range), chain: scrollChain(item.range.commonAncestorContainer) } : null;
    }).filter(Boolean);
    // 高亮分在不同的滚动框里时（很少见），只排正文所在、高亮最多的那个框
    const groups = new Map();
    for (const entry of entries) groups.set(entry.chain[0] || null, [...(groups.get(entry.chain[0] || null) || []), entry]);
    entries = [...groups.values()].sort((a, b) => b.length - a.length)[0] || [];
    setFrame(entries[0]?.chain || []);
    if (!entries.length) return;
    const { x: sx, y: sy } = frameOffset();

    // 正文这一栏的左右边界：取这些句子所在段落的范围（公众号就是正文区那一栏）
    let colLeft = Math.min(...entries.map((entry) => entry.block.left));
    let colRight = Math.max(...entries.map((entry) => entry.block.right));
    if (state.root !== document.body) {
      const rootRect = state.root.getBoundingClientRect();
      colLeft = Math.min(colLeft, rootRect.left);
      colRight = Math.max(colRight, rootRect.right);
    }
    column = { left: sx + colLeft, right: sx + colRight };
    const viewportWidth = document.documentElement.clientWidth;
    const reservedRight = (state.panelOpen ? 360 : 0) + (state.items.length && !state.panelOpen ? 40 : 0);
    // 卡片放在正文所在的那个框里（不压到侧边目录上）；框里实在放不下才用整个窗口的宽度
    let bounds = { left: 0, right: viewportWidth - reservedRight };
    let minTop = 8;
    const spaces = (edge) => ({ left: colLeft - GAP_TEXT - EDGE - edge.left, right: edge.right - colRight - GAP_TEXT - EDGE });
    if (frame.chain.length) {
      const box = frame.chain[0].getBoundingClientRect();
      minTop = sy + box.top + frame.chain[0].clientTop - frame.chain[0].scrollTop + 8;
      const inner = { left: Math.max(bounds.left, box.left + frame.chain[0].clientLeft), right: Math.min(bounds.right, box.left + frame.chain[0].clientLeft + frame.chain[0].clientWidth) };
      const room = spaces(inner);
      if (room.left >= CARD_MIN || room.right >= CARD_MIN) bounds = inner;
    }
    const { left: leftSpace, right: rightSpace } = spaces(bounds);
    const sides = { left: leftSpace >= CARD_MIN, right: rightSpace >= CARD_MIN };
    if (!sides.left && !sides.right) {
      layoutMarkers(entries, sx, sy);
      return;
    }
    // 两侧一样宽才好看；只有一侧能放就用那一侧的宽度
    const width = Math.floor(Math.min(CARD_MAX, sides.left && sides.right ? Math.min(leftSpace, rightSpace) : sides.left ? leftSpace : rightSpace));
    const center = (colLeft + colRight) / 2;
    const cards = entries.map((entry) => {
      const element = document.createElement("article");
      element.className = `pm-mcard${expandedCards.has(entry.item.data.id) ? " expanded" : ""}`;
      element.dataset.id = entry.item.data.id;
      element.style.cssText = `width:${width}px;--c:${A.colorOf(entry.item.data.color).solid};visibility:hidden`;
      element.innerHTML = marginCardHtml(entry.item);
      els.margin.append(element);
      const body = element.querySelector(".pm-mcard-body");
      element.classList.toggle("clamped", body.scrollHeight > body.clientHeight + 2);
      const middle = (entry.first.left + entry.first.right) / 2;
      return { entry, element, height: element.offsetHeight, target: sy + entry.first.top - 4, prefer: middle < center ? "left" : "right" };
    });
    for (const card of placeCards(cards, sides, minTop)) {
      const x = card.side === "left" ? sx + colLeft - GAP_TEXT - width : sx + colRight + GAP_TEXT;
      card.element.classList.add(card.side === "left" ? "side-left" : "side-right");
      card.element.style.left = `${Math.max(sx + bounds.left + EDGE, x)}px`;
      card.element.style.top = `${card.y}px`;
      card.element.style.visibility = "";
    }
  }

  // 两边都没空位：原句末尾一个小标记，像脚注角标
  function layoutMarkers(entries, sx, sy) {
    for (const { item, last } of entries) {
      const marker = document.createElement("button");
      marker.type = "button";
      marker.className = "pm-marker";
      marker.dataset.id = item.data.id;
      marker.title = TEXT.noRoom;
      marker.style.cssText = `left:${sx + last.right - 3}px;top:${sy + last.top - 7}px;--c:${A.colorOf(item.data.color).solid}`;
      marker.textContent = "✎";
      els.margin.append(marker);
    }
  }

  function itemById(id) {
    return state.items.find((entry) => entry.data.id === id) || null;
  }

  // 鼠标移到卡片上：连一条线到原句，原句亮一下
  function showConnector(card, item) {
    const rects = [...(item.range?.getClientRects() || [])].filter((rect) => rect.width > 0);
    if (!rects.length) return;
    CSS.highlights.set("pm-hl-hover", new Highlight(item.range));
    if (!card.classList.contains("pm-mcard")) return;
    const { x: sx, y: sy } = frameOffset();
    const box = card.getBoundingClientRect();
    const left = card.classList.contains("side-left");
    const x1 = sx + (left ? box.right : box.left);
    const y1 = sy + box.top + 15;
    const first = rects[0];
    const x2 = left ? column.left - 6 : column.right + 6;
    const y2 = sy + first.top + first.height / 2;
    const minX = Math.min(x1, x2) - 6;
    const minY = Math.min(y1, y2) - 6;
    const w = Math.abs(x2 - x1) + 12;
    const h = Math.abs(y2 - y1) + 12;
    const dx = (x2 - x1) / 2;
    const color = A.colorOf(item.data.color).solid;
    els.connector.setAttribute("width", w);
    els.connector.setAttribute("height", h);
    els.connector.style.cssText = `left:${minX}px;top:${minY}px`;
    const p = (x, y) => `${(x - minX).toFixed(1)} ${(y - minY).toFixed(1)}`;
    els.connector.innerHTML = `<path d="M ${p(x1, y1)} C ${p(x1 + dx, y1)} ${p(x2 - dx, y2)} ${p(x2, y2)}" fill="none" stroke="${color}" stroke-width="1.6" stroke-opacity=".8"/><circle cx="${(x2 - minX).toFixed(1)}" cy="${(y2 - minY).toFixed(1)}" r="3" fill="${color}"/>`;
    // SVG 元素没有 hidden 属性的开关，要直接删掉 hidden 属性
    els.connector.removeAttribute("hidden");
  }

  function hideConnector() {
    els.connector.setAttribute("hidden", "");
    CSS.highlights.delete("pm-hl-hover");
  }

  function showPeek(marker, item) {
    els.peek.innerHTML = marginCardHtml(item);
    els.peek.style.setProperty("--c", A.colorOf(item.data.color).solid);
    els.peek.hidden = false;
    const box = marker.getBoundingClientRect();
    const width = Math.min(300, window.innerWidth - 16);
    els.peek.style.width = `${width}px`;
    const left = Math.max(8, Math.min(box.left - width / 2, window.innerWidth - width - 8));
    let top = box.bottom + 8;
    if (top + els.peek.offsetHeight > window.innerHeight - 8) top = Math.max(8, box.top - els.peek.offsetHeight - 8);
    els.peek.style.left = `${left}px`;
    els.peek.style.top = `${top}px`;
    els.peek.dataset.id = item.data.id;
  }

  els.margin.addEventListener("mouseover", (event) => {
    const target = event.target.closest(".pm-mcard, .pm-marker");
    const item = target && itemById(target.dataset.id);
    if (!item) return;
    target.classList.add("active");
    showConnector(target, item);
    if (target.classList.contains("pm-marker")) showPeek(target, item);
  });
  els.margin.addEventListener("mouseout", (event) => {
    const target = event.target.closest(".pm-mcard, .pm-marker");
    if (!target || target.contains(event.relatedTarget)) return;
    target.classList.remove("active");
    hideConnector();
    if (target.classList.contains("pm-marker") && !els.peek.matches(":hover")) els.peek.hidden = true;
  });
  els.peek.addEventListener("mouseleave", () => { els.peek.hidden = true; });
  els.margin.addEventListener("click", (event) => {
    const target = event.target.closest(".pm-mcard, .pm-marker");
    const item = target && itemById(target.dataset.id);
    if (!item) return;
    if (event.target.closest("[data-act='edit']") || target.classList.contains("pm-marker")) {
      els.peek.hidden = true;
      hideConnector();
      openEditor({ mode: "edit", item, range: item.range, color: item.data.color });
      return;
    }
    // 点卡片：笔记长的展开 / 收起，原句闪一下
    if (target.classList.contains("clamped") || target.classList.contains("expanded")) {
      if (expandedCards.has(item.data.id)) expandedCards.delete(item.data.id);
      else expandedCards.add(item.data.id);
      scheduleLayout();
    }
    if (item.range) flash(item.range);
  });
  els.peek.addEventListener("click", (event) => {
    const item = itemById(els.peek.dataset.id);
    if (!item || !event.target.closest("[data-act='edit']")) return;
    els.peek.hidden = true;
    openEditor({ mode: "edit", item, range: item.range, color: item.data.color });
  });

  function pulseCard(item) {
    const card = els.margin.querySelector(`[data-id="${CSS.escape(item.data.id)}"]`);
    if (!card) return false;
    card.classList.remove("pulse");
    void card.offsetWidth;
    card.classList.add("pulse");
    showConnector(card, item);
    setTimeout(hideConnector, 1400);
    return true;
  }

  async function setNoteDisplay(mode) {
    state.settings = { ...state.settings, noteDisplay: mode };
    scheduleLayout();
    if (state.panelOpen) renderPanel();
    if (mode === "all" && state.items.length && !state.items.some((item) => item.data.note.trim())) toast(TEXT.noNotesYet);
    try {
      await send("set-note-display", { noteDisplay: mode });
    } catch (err) {
      toast(err.message);
    }
  }

  function toggleNoteDisplay() {
    setNoteDisplay(marginEnabled() ? "click" : "all");
  }

  new ResizeObserver(() => {
    if (marginEnabled() && state.items.length) scheduleLayout();
  }).observe(document.documentElement);
  document.fonts?.ready?.then(() => scheduleLayout()).catch(() => {});

  /* ----- 页面变化：重新找位置 ----- */

  let mutationTimer = 0;
  const observer = new MutationObserver((records) => {
    if (records.every((record) => host.contains(record.target))) return;
    state.index = null;
    if (!state.items.length) return;
    clearTimeout(mutationTimer);
    mutationTimer = setTimeout(() => {
      anchorAll();
      if (state.panelOpen) renderPanel();
    }, 700);
  });

  let repositionFrame = 0;
  function reposition() {
    if (repositionFrame) return;
    repositionFrame = requestAnimationFrame(() => {
      repositionFrame = 0;
      if (state.selection && !els.sel.hidden) {
        const rects = [...state.selection.range.getClientRects()].filter((rect) => rect.width || rect.height);
        if (rects.length) state.selection.rect = rects[rects.length - 1];
        placeSelectionUi();
      }
      if (state.editor) placeEditor();
    });
  }

  // 单页应用换文章时地址变了但页面不刷新
  setInterval(() => {
    if (location.href === state.href) return;
    const oldKeys = JSON.stringify(state.keys);
    computeIdentity();
    if (JSON.stringify(state.keys) === oldKeys) return;
    state.items = [];
    state.paperStatus = null;
    state.enabled = false;
    paint();
    closeEditor();
    render();
    updateEnabled();
  }, 1000);

  /* ----- 开 / 关这一页的划线笔记 ----- */

  function updateEnabled() {
    const next = A.notesEnabledFor({ keys: state.keys, pages: state.pages, index: state.index, settings: state.settings });
    if (next === state.enabled) return;
    state.enabled = next;
    if (next) {
      render();
      if (indexHasOurKeys(state.index)) refresh();
      return;
    }
    // 关掉：页面上什么都不留，笔记还在库里
    state.items = [];
    state.paperStatus = null;
    closeEditor();
    hideSelectionUi();
    if (state.panelOpen) closePanel();
    paint();
    render();
  }

  async function setPageEnabled(on) {
    await send("set-page-notes", { docKeys: state.keys, on });
    state.pages = { ...state.pages, ...Object.fromEntries(state.keys.map((key) => [key, on ? "on" : "off"])) };
    updateEnabled();
    return state.enabled;
  }

  // 快捷键、右键菜单是你主动叫 Paper_Mind，没开的页面顺便开上
  async function ensureEnabled() {
    if (state.enabled) return true;
    try {
      return await setPageEnabled(true);
    } catch (err) {
      toast(err.message);
      return false;
    }
  }

  /* ----- 收后台的命令（快捷键、右键菜单、弹窗问“这页有几条”） ----- */

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "pm-annot-command") {
      // 先把选区记下来：开启这一页要等一下后台，期间选区可能被点没
      const info = currentSelection();
      ensureEnabled().then((enabled) => {
        if (!enabled) return;
        if (message.command === "highlight") createFromSelection(A.DEFAULT_COLOR, { info: info || currentSelection() });
        else if (message.command === "note") createFromSelection(A.DEFAULT_COLOR, { withNote: true, info: info || currentSelection() });
        else if (message.command === "toggle-panel") (state.panelOpen ? closePanel : openPanel)();
        else if (message.command === "toggle-margin") toggleNoteDisplay();
      });
      sendResponse({ ok: true });
      return;
    }
    if (message?.type === "pm-annot-enable") {
      setPageEnabled(Boolean(message.on)).then(
        (enabled) => sendResponse({ ok: true, enabled, count: state.items.length }),
        (err) => sendResponse({ ok: false, error: err.message })
      );
      return true;
    }
    if (message?.type === "pm-annot-page-info") {
      sendResponse({ ok: true, docKeys: state.keys, enabled: state.enabled, count: state.items.length, unattached: state.items.filter((item) => !item.data.paperId).length });
    }
  });

  function teardown() {
    observer.disconnect();
    boxContentObserver.disconnect();
    for (const name of [...HIGHLIGHT_NAMES, "pm-hl-pending", "pm-hl-focus", "pm-hl-hover"]) CSS.highlights.delete(name);
    host.remove();
  }

  function readSettings(value = {}) {
    return { selectionIcon: value?.selectionIcon !== false, labels: value?.labels || {}, noteDisplay: value?.noteDisplay === "all" ? "all" : "click", pageMode: value?.pageMode === "always" ? "always" : "manual" };
  }

  async function init() {
    computeIdentity();
    let values = {};
    try {
      values = await chrome.storage.local.get([INDEX_KEY, SETTINGS_KEY, PAGES_KEY]);
    } catch {
      return;
    }
    state.settings = readSettings(values[SETTINGS_KEY]);
    state.pages = values[PAGES_KEY] || {};
    state.index = values[INDEX_KEY] || {};
    let lastEntries = relevantEntries(values[INDEX_KEY]);
    document.addEventListener("selectionchange", onSelectionChange);
    window.addEventListener("scroll", reposition, { passive: true, capture: true });
    window.addEventListener("scroll", followScroll, { passive: true, capture: true });
    window.addEventListener("resize", reposition, { passive: true });
    window.addEventListener("resize", scheduleLayout, { passive: true });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[SETTINGS_KEY]) {
        state.settings = readSettings(changes[SETTINGS_KEY].newValue);
        if (!state.settings.selectionIcon) hideSelectionUi();
        render();
        scheduleLayout();
      }
      if (changes[PAGES_KEY]) state.pages = changes[PAGES_KEY].newValue || {};
      if (changes[INDEX_KEY]) {
        state.index = changes[INDEX_KEY].newValue || {};
        const entries = relevantEntries(changes[INDEX_KEY].newValue);
        if (entries !== lastEntries) {
          lastEntries = entries;
          refresh();
        }
      }
      if (changes[SETTINGS_KEY] || changes[PAGES_KEY] || changes[INDEX_KEY]) updateEnabled();
    });
    // 没开的页面什么都不做；开了的页面只有有高亮才去问后台
    updateEnabled();
  }

  function MARGIN_SVG() {
    return `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M3 4h5v16H3zM16 4h5v16h-5zM10 6h4v2h-4zm0 4h4v2h-4zm0 4h4v2h-4z"/></svg>`;
  }

  function PEN_SVG() {
    return `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M15.2 3.6a2 2 0 0 1 2.8 0l2.4 2.4a2 2 0 0 1 0 2.8l-8.9 8.9-5.2-5.2 8.9-8.9zM5.3 13.5l5.2 5.2-1.6 1.6H3.7v-5.2l1.6-1.6zM3 21.5h9v1.5H3z"/></svg>`;
  }

  function UI_CSS() {
    return `
      :host { all: initial; }
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
      [hidden] { display: none !important; }
      button { font: inherit; cursor: pointer; }
      .pm-sel { position: fixed; z-index: 2147483646; }
      .pm-icon { width: 28px; height: 28px; border-radius: 50%; border: 1px solid #d9dceb; background: #fff; color: #4338ca; display: grid; place-items: center; box-shadow: 0 3px 12px rgba(30, 35, 70, .18); padding: 0; }
      .pm-icon:hover { background: #eef0ff; }
      .pm-toolbar { display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: #fff; border: 1px solid #dfe2ee; border-radius: 10px; box-shadow: 0 8px 26px rgba(30, 35, 70, .2); white-space: nowrap; font-size: 12.5px; color: #283044; }
      .pm-colors { display: flex; gap: 5px; align-items: center; }
      .pm-color { width: 20px; height: 20px; border-radius: 50%; border: 2px solid #fff; background: var(--c); box-shadow: 0 0 0 1px rgba(0,0,0,.12); padding: 0; }
      .pm-color:hover { transform: scale(1.12); }
      .pm-color.selected { box-shadow: 0 0 0 2px #283044; }
      .pm-sep { width: 1px; height: 18px; background: #e4e6ef; margin: 0 2px; }
      .pm-tool { border: none; background: transparent; padding: 4px 6px; border-radius: 6px; color: #283044; font-size: 12.5px; }
      .pm-tool:hover { background: #f1f2f8; }
      .pm-status { color: #6b7287; font-size: 12px; padding-left: 4px; }
      .pm-saved { color: #2f9e5a; }
      .pm-unsaved { color: #8a90a2; }
      .pm-link { border: none; background: none; color: #4338ca; padding: 0 2px; font-size: 12px; }
      .pm-link:hover { text-decoration: underline; }
      .pm-danger-link { color: #c43c3c; }
      .pm-editor { position: fixed; z-index: 2147483647; background: #fff; border: 1px solid #dfe2ee; border-radius: 12px; box-shadow: 0 14px 40px rgba(30, 35, 70, .24); padding: 12px; color: #283044; font-size: 13px; }
      .pm-quote { max-height: 66px; overflow: hidden; color: #535a6e; border-left: 3px solid #c9cdea; padding-left: 8px; line-height: 1.5; margin-bottom: 8px; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
      .pm-hint { color: #8a6a12; font-size: 12px; margin: 0 0 8px; }
      .pm-editor-colors { margin-bottom: 8px; }
      .pm-editor textarea { width: 100%; min-height: 86px; resize: vertical; border: 1px solid #d8dbe8; border-radius: 8px; padding: 8px; font-size: 13px; line-height: 1.55; color: #1f2433; outline: none; }
      .pm-editor textarea:focus { border-color: #6366f1; box-shadow: 0 0 0 3px rgba(99, 102, 241, .15); }
      .pm-actions { display: flex; gap: 8px; align-items: center; margin-top: 8px; }
      .pm-actions button { border: 1px solid #d8dbe8; background: #fff; border-radius: 7px; padding: 5px 12px; font-size: 12.5px; color: #283044; }
      .pm-actions .pm-primary { background: #4f46e5; border-color: #4f46e5; color: #fff; }
      .pm-actions .pm-danger { color: #c43c3c; border-color: #efc8c8; }
      .pm-grow { flex: 1; }
      .pm-dock { position: fixed; right: 0; top: 38%; z-index: 2147483645; display: flex; flex-direction: column; border: 1px solid #d9dceb; border-right: none; border-radius: 10px 0 0 10px; background: #fff; box-shadow: -2px 4px 16px rgba(30, 35, 70, .16); overflow: hidden; }
      .pm-dock button { border: none; background: #fff; color: #4338ca; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 7px; font-size: 12px; font-weight: 600; }
      .pm-dock button:hover { background: #eef0ff; }
      .pm-dock .pm-margin-toggle { border-top: 1px solid #eceef4; color: #8a90a2; }
      .pm-dock .pm-margin-toggle.on { color: #fff; background: #4f46e5; }
      .pm-margin { position: absolute; left: 0; top: 0; width: 0; height: 0; z-index: 2147483640; }
      .pm-margin.pm-boxed { position: fixed; will-change: transform; }
      .pm-mcard { position: absolute; box-sizing: border-box; background: #fff; color: #283044; border: 1px solid #e6e8f0; border-radius: 10px; padding: 8px 11px 9px; box-shadow: 0 4px 16px rgba(30, 35, 70, .09); font-size: 12.5px; line-height: 1.6; cursor: pointer; transition: box-shadow .2s, transform .2s; }
      .pm-mcard.side-left { border-right: 3px solid var(--c); text-align: left; }
      .pm-mcard.side-right { border-left: 3px solid var(--c); }
      .pm-mcard.active { box-shadow: 0 8px 26px rgba(30, 35, 70, .2); z-index: 2; }
      .pm-mcard.pulse { animation: pm-pulse .9s ease; }
      @keyframes pm-pulse { 0% { transform: scale(1); } 30% { transform: scale(1.04); box-shadow: 0 0 0 4px rgba(79, 70, 229, .25); } 100% { transform: scale(1); } }
      .pm-mcard-head { display: flex; align-items: center; gap: 6px; font-size: 11px; color: #8a90a2; margin-bottom: 2px; }
      .pm-mcard-head .pm-link { opacity: 0; transition: opacity .15s; font-size: 11px; }
      .pm-mcard:hover .pm-mcard-head .pm-link, .pm-peek .pm-mcard-head .pm-link { opacity: 1; }
      .pm-mdot { width: 7px; height: 7px; border-radius: 50%; flex: 0 0 auto; }
      .pm-mcard-body { white-space: pre-wrap; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 8; -webkit-box-orient: vertical; overflow: hidden; }
      .pm-mcard.expanded .pm-mcard-body { display: block; -webkit-line-clamp: unset; }
      .pm-mcard.clamped:not(.expanded)::after { content: "…"; position: absolute; right: 10px; bottom: 4px; color: #8a90a2; }
      .pm-marker { position: absolute; width: 18px; height: 18px; padding: 0; border-radius: 50%; border: 1.5px solid #fff; background: var(--c); color: #fff; font-size: 11px; line-height: 15px; box-shadow: 0 2px 6px rgba(0,0,0,.25); cursor: pointer; }
      .pm-marker.active { transform: scale(1.15); }
      .pm-peek { position: fixed; z-index: 2147483647; border-left: 3px solid var(--c); }
      .pm-connector { position: absolute; pointer-events: none; overflow: visible; }
      .pm-display { display: flex; align-items: center; justify-content: space-between; padding: 8px 14px 0; font-size: 12px; color: #535a6e; }
      .pm-seg { display: inline-flex; border: 1px solid #d8dbe8; border-radius: 8px; overflow: hidden; }
      .pm-seg button { border: none; background: #fff; padding: 4px 10px; font-size: 12px; color: #535a6e; }
      .pm-seg button + button { border-left: 1px solid #d8dbe8; }
      .pm-seg button.on { background: #4f46e5; color: #fff; }
      .pm-panel { position: fixed; top: 0; right: 0; bottom: 0; width: 360px; max-width: 100vw; z-index: 2147483646; background: #fff; border-left: 1px solid #e3e5ee; box-shadow: -4px 0 26px rgba(30, 35, 70, .14); display: flex; flex-direction: column; color: #283044; font-size: 13px; }
      .pm-panel header { display: flex; align-items: center; gap: 8px; padding: 14px 14px 10px; border-bottom: 1px solid #eef0f5; }
      .pm-panel header strong { font-size: 15px; }
      .pm-count { background: #eef0ff; color: #4338ca; border-radius: 999px; padding: 1px 8px; font-size: 12px; }
      .pm-x { border: none; background: none; font-size: 15px; color: #6b7287; }
      .pm-panel-status { padding: 8px 14px; font-size: 12.5px; color: #2f9e5a; border-bottom: 1px solid #f1f2f6; }
      .pm-filters { display: flex; align-items: center; justify-content: space-between; padding: 8px 14px; font-size: 12px; color: #535a6e; }
      .pm-filters .pm-color { width: 16px; height: 16px; opacity: .55; }
      .pm-filters .pm-color.selected { opacity: 1; }
      .pm-list { flex: 1; overflow: auto; padding: 4px 14px 14px; }
      .pm-list h4 { margin: 16px 0 4px; font-size: 12.5px; color: #8a6a12; }
      .pm-card { border: 1px solid #eceef4; border-left: 4px solid var(--c); border-radius: 8px; padding: 9px 10px; margin-top: 8px; cursor: pointer; background: #fff; }
      .pm-card:hover { border-color: #d8dbe8; border-left-color: var(--c); background: #fbfbfe; }
      .pm-card.orphan { cursor: default; background: #fffcf3; }
      .pm-card-quote { line-height: 1.55; color: #3a4155; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
      .pm-card-note { margin-top: 6px; padding: 6px 8px; background: #f6f7fb; border-radius: 6px; white-space: pre-wrap; line-height: 1.55; color: #1f2433; }
      .pm-card-meta { display: flex; align-items: center; gap: 4px; margin-top: 6px; font-size: 11.5px; color: #8a90a2; }
      .pm-empty { color: #8a90a2; margin-top: 18px; line-height: 1.6; }
      .pm-panel footer { display: flex; gap: 8px; padding: 10px 14px; border-top: 1px solid #eef0f5; }
      .pm-panel footer button { flex: 1; border: 1px solid #d8dbe8; background: #fff; border-radius: 7px; padding: 6px 8px; font-size: 12.5px; color: #283044; }
      .pm-panel footer button:hover { background: #f4f5fa; }
      .pm-toast { position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%); z-index: 2147483647; background: #1f2433; color: #fff; border-radius: 999px; padding: 8px 16px; font-size: 13px; box-shadow: 0 8px 24px rgba(0,0,0,.25); max-width: 80vw; }
    `;
  }

  init();
})();
