import { normalizeReadingStatus, tagKey, splitTags, suggestTags } from "./library-tools.js";
import { pagePaperMetadata } from "./bibliography.js";
import { cleanPaperTitle, isPaperHost, isProjectHost, isWeakTitle, resolvePaperSource } from "./paper-source.js";
import { isTruncatedAbstract, lookupPaperMetadata, sameTitleIgnoringCase } from "./paper-metadata.js";
import { bibliographyEditor } from "./bibliography-ui.js";
import { handleApi } from "./storage.js";
import { renderWorkflowLabels } from "./workflow-ui.js";
import { CLIP_MIN_TEXT_LENGTH, buildClipRecord, clipExcerpt, pageClipExtractor } from "./clipper.js";

const isMac = (navigator.userAgentData?.platform || navigator.userAgent).toUpperCase().includes("MAC");

const VALUE_SCORE_LABELS = {
  zh: {
    1: "故事理念",
    2: "方法参考",
    3: "热点引领",
    4: "开创新坑",
    5: "传世经典"
  },
  en: {
    1: "Story idea",
    2: "Method reference",
    3: "Trend signal",
    4: "New direction",
    5: "Classic"
  }
};

const state = {
  tags: [],
  config: {},
  paperCount: 0,
  selectedTags: [],
  currentTab: null,
  // 保存用的论文地址：阅读器页面（LLM_in_PDF 等）会还原成原论文地址
  source: null,
  sourceUrl: "",
  page: null,
  lookup: null,
  readToken: 0,
  // 自动填进去的值；用户改过就不再被联网结果覆盖
  autoFilled: { title: "", abstract: "" },
  // "paper"：论文自己的摘要；"description" / "clip"：网页简介或正文开头，查到论文摘要时可以替换
  abstractKind: "",
  language: localStorage.getItem("paperTagLanguage") || "zh",
  loaded: false,
  submitting: false,
  suggestionIndex: -1,
  existingPaper: null,
  forceCreate: false,
  clip: null,
  clipEnabled: false,
  clipPreviewOpen: false,
  // 识别到"这份剪藏是库里某篇论文的解读"时的候选和选择
  mergeTarget: null,
  // 这页上还没收藏时划的高亮：{ docKeys, count }，保存时一起挂到论文上
  pageAnnot: null,
  // 划线笔记开关：{ kind: "web" | "reader", tabId, url, enabled, count }，不能划线的页面为 null
  notesTarget: null,
  mergeChoice: "merge"
};

const els = {
  popupTitle: document.querySelector("#popupTitle"),
  serverStatus: document.querySelector("#serverStatus"),
  languageSelect: document.querySelector("#languageSelect"),
  reloadButton: document.querySelector("#reloadButton"),
  openManagerButton: document.querySelector("#openManagerButton"),
  form: document.querySelector("#paperForm"),
  titleLabel: document.querySelector("#titleLabel"),
  title: document.querySelector("#titleInput"),
  valueScoreLabel: document.querySelector("#valueScoreLabel"),
  valueScore: document.querySelector("#valueScoreInput"),
  valueScoreText: document.querySelector("#valueScoreText"),
  abstractLabel: document.querySelector("#abstractLabel"),
  abstract: document.querySelector("#abstractInput"),
  notesLabel: document.querySelector("#notesLabel"),
  conversation: document.querySelector("#conversationInput"),
  tagsLabel: document.querySelector("#tagsLabel"),
  tagBox: document.querySelector("#tagBox"),
  tagInput: document.querySelector("#tagInput"),
  tagSuggestions: document.querySelector("#tagSuggestions"),
  quickTags: document.querySelector("#quickTags"),
  quickTagsLabel: document.querySelector("#quickTagsLabel"),
  quickTagsList: document.querySelector("#quickTagsList"),
  savedBanner: document.querySelector("#savedBanner"),
  savedBannerText: document.querySelector("#savedBannerText"),
  savedBannerTags: document.querySelector("#savedBannerTags"),
  savedOpenButton: document.querySelector("#savedOpenButton"),
  savedCreateNewButton: document.querySelector("#savedCreateNewButton"),
  duplicatePanel: document.querySelector("#duplicatePanel"),
  duplicateText: document.querySelector("#duplicateText"),
  duplicateTagsLine: document.querySelector("#duplicateTagsLine"),
  dupCreateButton: document.querySelector("#dupCreateButton"),
  dupCancelButton: document.querySelector("#dupCancelButton"),
  saveButton: document.querySelector("#saveButton"),
  message: document.querySelector("#message"),
  clipPanel: document.querySelector("#clipPanel"),
  clipEnabled: document.querySelector("#clipEnabledInput"),
  clipToggleLabel: document.querySelector("#clipToggleLabel"),
  clipPreviewButton: document.querySelector("#clipPreviewButton"),
  clipStats: document.querySelector("#clipStats"),
  annotationNote: document.querySelector("#annotationNote"),
  notesSwitch: document.querySelector("#notesSwitch"),
  notesSwitchTitle: document.querySelector("#notesSwitchTitle"),
  notesSwitchHint: document.querySelector("#notesSwitchHint"),
  notesSwitchInput: document.querySelector("#notesSwitchInput"),
  clipPreview: document.querySelector("#clipPreview"),
  mergePanel: document.querySelector("#mergePanel"),
  mergeText: document.querySelector("#mergeText"),
  mergeChoiceMerge: document.querySelector("#mergeChoiceMerge"),
  mergeChoiceNew: document.querySelector("#mergeChoiceNew")
};

const captureBibliography = bibliographyEditor(document.getElementById('captureBibliography'), {
  getContext: () => ({ title: els.title.value.trim(), sourceUrl: state.sourceUrl, doi: state.page?.doi || '' }),
  getLanguage: () => state.language
});

const translations = {
  zh: {
    title: "收藏论文",
    connecting: "读取本地论文库…",
    statusReady: (papers, tags) => `本地论文库 · ${papers} 篇论文 · ${tags} 个标签`,
    disconnected: "本地论文库不可用",
    storageError: (message) => `插件本地存储暂时不可用：${message}`,
    manager: "管理",
    openManagerTitle: "打开管理页",
    reloadTitle: "重新读取当前页面",
    paperTitle: "论文标题",
    titlePlaceholder: "已自动读取页面标题，可修改",
    valueScore: "价值评分",
    abstract: "摘要",
    abstractPlaceholder: "自动读取页面摘要，也可手动粘贴 abstract",
    notes: "备注 / 对话记录",
    notesPlaceholder: "保存来源链接、选中文本或阅读笔记",
    tags: "标签",
    tagInputPlaceholder: "输入或搜索标签，回车添加",
    quickTags: "全部标签",
    createTag: (name) => `新建「${name}」`,
    paperCount: (count) => `${count} 篇`,
    removeTag: "移除标签",
    save: "保存到论文库",
    updateExisting: "合并更新已有论文",
    alreadySaved: (date) => `✓ 这篇论文已收藏过${date ? `（${date}）` : ""}，保存会合并更新`,
    viewInManager: "在管理页查看",
    createSeparate: "仍要新建一篇",
    saving: "保存中…",
    saved: "已收藏到本地论文库 ✓",
    savedWithAuto: "已收藏 ✓ 后台正在翻译摘要并生成相似推荐…",
    savedDuplicate: "已存在相似论文，新标签已合并到已有论文",
    savedMerged: "已合并到已有论文，标签、摘要和备注已取并集",
    titleRequired: "请填写论文标题",
    duplicateFound: (title, score) => `库里已有标题相似的论文（相似度 ${Math.round(score * 100)}%）：${title}\n如果不是同一篇，请点「仍然新建」。`,
    duplicateTags: (names) => `已有标签：${names}`,
    dupCreate: "仍然新建",
    dupCancel: "取消",
    sourcePage: (url) => `来源页面：${url}`,
    selectedText: "选中文本：",
    clipboardLabel: "剪贴板内容：",
    clipToggle: "保存网页正文",
    clipPreview: "预览",
    clipHidePreview: "收起",
    clipStats: (words, images) => `已读到正文 ${words} 字${images ? ` · ${images} 张图` : ""}，正文会存进「简介」里`,
    clipSource: (site, author) => [site, author].filter(Boolean).join(" · "),
    clipOffHint: "不勾选就只存标题和摘要",
    savedWithClip: (images) => `已收藏 ✓ ${images ? `后台正在把 ${images} 张图片存到下载目录…` : "网页正文已存入"}`,
    pageAnnotations: (count) => `🖍 这页有 ${count} 条高亮笔记，保存后会一起挂到这篇论文下`,
    notesSwitchTitle: "🖍 划线笔记",
    notesOff: (pdf) => `在这${pdf ? "篇 PDF" : "页"}开启后，选中文字就能划线、写笔记`,
    notesOn: (count, pdf) => (count ? `已开启 · 这${pdf ? "篇" : "页"}有 ${count} 条高亮` : "已开启 · 选中文字就能划线"),
    notesFailed: (message) => `没能开启：${message}。刷新这个网页后再试`,
    mergeFound: (title, reason) => `这篇像是《${title}》的解读（${reason}），并进去就不用存两条`,
    mergeFoundReverse: (title, reason) => `库里已经存过这篇论文的解读《${title}》（${reason}），并进去就不用存两条`,
    mergeHintPromote: "并入后：这条记录的标题、摘要和来源会换成论文本身的，已存的解读作为材料保留",
    mergeInto: "并入这篇",
    mergeSeparate: "单独保存",
    mergeHint: "并入后：正文作为一份材料挂到那篇论文下，标题和摘要不会被覆盖",
    saveMerge: (title) => `并入《${title}》`,
    savedMergedIntoPaper: (title, images) => `已并入《${title}》✓${images ? ` 后台正在存 ${images} 张图…` : ""}`,
    lookupRunning: "正在按论文编号联网补全作者、年份和摘要…",
    lookupFilled: (provider, fields) => `已从 ${provider} 补全${fields}，请核对后保存。`,
    lookupNotFound: "没有查到这篇论文的信息，可手动填写。",
    lookupAmbiguous: "存在同名论文，没有自动填写，请手动核对。",
    lookupFailed: (error) => `联网补全失败（${error}），可点「补全空缺信息」重试或手动填写。`,
    fieldNames: { title: "标题", authors: "作者", year: "年份", venue: "出处", abstract: "完整摘要" },
    fieldJoin: "、"
  },
  en: {
    title: "Save Paper",
    connecting: "Reading local library...",
    statusReady: (papers, tags) => `Local library · ${papers} papers · ${tags} tags`,
    disconnected: "Local library unavailable",
    storageError: (message) => `Extension storage is unavailable: ${message}`,
    manager: "Open",
    openManagerTitle: "Open manager",
    reloadTitle: "Reload current page",
    paperTitle: "Paper title",
    titlePlaceholder: "Page title is read automatically; edit as needed",
    valueScore: "Value score",
    abstract: "Abstract",
    abstractPlaceholder: "Page abstract is read automatically; paste manually if needed",
    notes: "Notes / Conversation",
    notesPlaceholder: "Source URL, selected text, or reading notes",
    tags: "Tags",
    tagInputPlaceholder: "Type to search tags, Enter to add",
    quickTags: "All tags",
    createTag: (name) => `Create "${name}"`,
    paperCount: (count) => `${count} papers`,
    removeTag: "Remove tag",
    save: "Save to Library",
    updateExisting: "Update Existing (merge)",
    alreadySaved: (date) => `✓ Already saved${date ? ` (${date})` : ""}; saving will merge updates`,
    viewInManager: "View in manager",
    createSeparate: "Create a separate entry",
    saving: "Saving...",
    saved: "Saved to the local library ✓",
    savedWithAuto: "Saved ✓ translating the abstract and generating recommendations in the background...",
    savedDuplicate: "A similar paper already exists; new tags were merged into it",
    savedMerged: "Merged into the existing paper; tags, abstract, and notes were unioned",
    titleRequired: "Paper title is required",
    duplicateFound: (title, score) => `A paper with a similar title already exists (${Math.round(score * 100)}% match): ${title}\nIf it is a different paper, click "Create anyway".`,
    duplicateTags: (names) => `Existing tags: ${names}`,
    dupCreate: "Create anyway",
    dupCancel: "Cancel",
    sourcePage: (url) => `Source page: ${url}`,
    selectedText: "Selected text:",
    clipboardLabel: "Clipboard:",
    clipToggle: "Save page content",
    clipPreview: "Preview",
    clipHidePreview: "Hide",
    clipStats: (words, images) => `Captured ${words} characters${images ? ` · ${images} images` : ""}; the content goes into the abstract`,
    clipSource: (site, author) => [site, author].filter(Boolean).join(" · "),
    clipOffHint: "Unchecked saves only the title and abstract",
    savedWithClip: (images) => `Saved ✓ ${images ? `saving ${images} images to your downloads folder...` : "page content stored"}`,
    pageAnnotations: (count) => `🖍 ${count} highlight${count > 1 ? "s" : ""} on this page will be saved with this paper`,
    notesSwitchTitle: "🖍 Highlights & notes",
    notesOff: (pdf) => `Turn on to highlight and take notes on this ${pdf ? "PDF" : "page"}`,
    notesOn: (count) => (count ? `On · ${count} highlight${count > 1 ? "s" : ""} here` : "On · select text to highlight"),
    notesFailed: (message) => `Could not turn on: ${message}. Reload the page and try again`,
    mergeFound: (title, reason) => `This looks like a write-up of "${title}" (${reason}); merge it instead of keeping two entries`,
    mergeFoundReverse: (title, reason) => `Your library already has a write-up of this paper: "${title}" (${reason}); merge instead of keeping two entries`,
    mergeHintPromote: "Merging replaces that entry's title, abstract, and source with the paper's own; the saved write-up stays as a material",
    mergeInto: "Merge into it",
    mergeSeparate: "Keep separate",
    mergeHint: "Merging attaches this page as one more material; the paper's title and abstract stay unchanged",
    saveMerge: (title) => `Merge into "${title}"`,
    savedMergedIntoPaper: (title, images) => `Merged into "${title}" ✓${images ? ` saving ${images} images...` : ""}`,
    lookupRunning: "Looking up authors, year and abstract from the paper identifier…",
    lookupFilled: (provider, fields) => `Filled ${fields} from ${provider}. Review before saving.`,
    lookupNotFound: "No record found for this paper. You can enter the details manually.",
    lookupAmbiguous: "Several papers share this title; nothing was filled. Please check manually.",
    lookupFailed: (error) => `Lookup failed (${error}). Retry with "Fill missing details" or enter them manually.`,
    fieldNames: { title: "title", authors: "authors", year: "year", venue: "venue", abstract: "full abstract" },
    fieldJoin: ", "
  }
};

function t(key, ...args) {
  const value = translations[state.language]?.[key] ?? translations.zh[key] ?? key;
  return typeof value === "function" ? value(...args) : value;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalize(value) { return tagKey(value); }

function normalizeValueScore(value, fallback = 3) {
  if (value === null || value === undefined || value === "") return fallback;
  const numeric = Number(value);
  const base = Number.isFinite(numeric) ? numeric : fallback;
  return Math.min(5, Math.max(1, Math.round(base * 2) / 2));
}

function valueScoreLabel(score) {
  const normalized = normalizeValueScore(score);
  const labels = VALUE_SCORE_LABELS[state.language] || VALUE_SCORE_LABELS.zh;
  if (Number.isInteger(normalized)) return `${normalized}${state.language === "en" ? " pts" : "分"}=${labels[normalized]}`;
  const lower = Math.floor(normalized);
  const upper = Math.ceil(normalized);
  return `${normalized}${state.language === "en" ? " pts" : "分"}=${labels[lower]} / ${labels[upper]}`;
}

function renderValueScore() {
  const score = normalizeValueScore(els.valueScore.value);
  els.valueScore.value = String(score);
  els.valueScoreText.textContent = valueScoreLabel(score);
}

function isSystemTag(tag) {
  return Boolean(tag?.system) || tag?.id === "system-unsorted";
}

async function api(path, options = {}) {
  return handleApi(path, options);
}

function setMessage(text, type = "") {
  els.message.textContent = text;
  els.message.className = `message ${type}`.trim();
}

function applyLanguage() {
  renderWorkflowLabels(state.language);
  document.documentElement.lang = state.language === "en" ? "en" : "zh-CN";
  els.languageSelect.value = state.language;
  els.popupTitle.textContent = t("title");
  renderAnnotationNote();
  renderNotesSwitch();
  els.openManagerButton.textContent = t("manager");
  els.openManagerButton.title = t("openManagerTitle");
  els.reloadButton.title = t("reloadTitle");
  els.titleLabel.textContent = t("paperTitle");
  els.valueScoreLabel.textContent = t("valueScore");
  els.abstractLabel.textContent = t("abstract");
  els.notesLabel.textContent = t("notes");
  document.getElementById("pasteNotesButton").textContent = state.language === "en" ? "Paste clipboard" : "粘贴剪贴板";
  els.title.placeholder = t("titlePlaceholder");
  els.abstract.placeholder = t("abstractPlaceholder");
  els.conversation.placeholder = t("notesPlaceholder");
  els.tagsLabel.textContent = t("tags");
  els.tagInput.placeholder = t("tagInputPlaceholder");
  els.quickTagsLabel.textContent = state.language === "en" ? "Frequently used · search for more" : "常用标签 · 输入可查找更多";
  els.dupCreateButton.textContent = t("dupCreate");
  els.dupCancelButton.textContent = t("dupCancel");
  els.savedOpenButton.textContent = t("viewInManager");
  els.savedCreateNewButton.textContent = t("createSeparate");
  renderSavedBanner();
  renderSaveButton();
  renderStatus();
  renderChips();
  renderValueScore();
  renderClipPanel();
  renderMergePanel();
}

function isMergeMode() {
  return Boolean(state.existingPaper && !state.forceCreate);
}

function renderSaveButton() {
  const label = isMergingIntoPaper() ? t("saveMerge", state.mergeTarget.title) : isMergeMode() ? t("updateExisting") : t("save");
  els.saveButton.innerHTML = `${escapeHtml(label)} <kbd>${isMac ? "⌘" : "Ctrl"}⏎</kbd>`;
}

function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat(state.language === "en" ? "en" : "zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(value));
}

function renderSavedBanner() {
  if (!isMergeMode()) {
    els.savedBanner.hidden = true;
    return;
  }
  const duplicate = state.existingPaper;
  els.savedBannerText.textContent = t("alreadySaved", formatDate(duplicate.paper?.createdAt));
  const tagNames = (duplicate.tagNames || []).filter(Boolean);
  els.savedBannerTags.hidden = !tagNames.length;
  els.savedBannerTags.textContent = tagNames.length ? t("duplicateTags", tagNames.join(state.language === "en" ? ", " : "、")) : "";
  els.savedBanner.hidden = false;
}

async function detectExistingPaper() {
  state.existingPaper = null;
  state.forceCreate = false;
  const title = els.title.value.replace(/\s+/g, " ").trim();
  const sourceUrl = state.sourceUrl;
  if (title || sourceUrl) {
    try {
      const duplicate = await api("/api/papers/check-duplicate", {
        method: "POST",
        body: JSON.stringify({ title, sourceUrl })
      });
      if (duplicate.duplicate) state.existingPaper = duplicate;
    } catch {
      // Detection is best-effort; saving still re-checks duplicates.
    }
  }
  if (state.existingPaper?.paper && !state.forceCreate) {
    const existing = state.existingPaper.paper;
    const detected = captureBibliography.read();
    captureBibliography.set({ authors: existing.authors?.length ? existing.authors : detected.authors, year: existing.year || detected.year, venue: existing.venue || detected.venue });
    document.getElementById("captureMemory").value = state.existingPaper.paper.memory || "";
    document.getElementById("captureReadingStatus").value = normalizeReadingStatus(state.existingPaper.paper.readingStatus);
    els.valueScore.value = String(normalizeValueScore(state.existingPaper.paper.valueScore, 3));
    renderValueScore();
  }
  renderSavedBanner();
  renderSaveButton();
}

function renderStatus() {
  els.serverStatus.textContent = state.loaded ? t("statusReady", state.paperCount, state.tags.length) : t("connecting");
}

/* ----- chip tag input ----- */

function renderChips() {
  els.tagBox.querySelectorAll(".chip").forEach((chip) => chip.remove());
  for (const name of state.selectedTags) {
    const chip = document.createElement("span");
    chip.className = "chip";
    const label = document.createElement("span");
    label.className = "chip-label";
    label.textContent = name;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "chip-remove";
    remove.title = t("removeTag");
    remove.dataset.removeTag = name;
    remove.textContent = "×";
    chip.append(label, remove);
    els.tagBox.insertBefore(chip, els.tagInput);
  }
  renderQuickTags();
}

function addTag(name) {
  const incoming = splitTags(name).map((name) => state.tags.find((tag) => [tag.name, ...(tag.aliases || [])].some((value) => tagKey(value) === tagKey(name)))?.name || name);
  const next = [...new Map([...state.selectedTags, ...incoming].map((name) => [tagKey(name), name])).values()];
  state.selectedTags = next;
  renderChips();
  els.tagInput.value = "";
  hideSuggestions();
}

function removeTag(name) {
  state.selectedTags = state.selectedTags.filter((tag) => normalize(tag) !== normalize(name));
  renderChips();
}

function renderQuickTags() {
  document.getElementById("tagPolicyNote").textContent = state.language === "en" ? `${state.selectedTags.length} tags · reuse existing topics${state.config.autoDescribeTags !== false ? " · AI writes descriptions after saving" : ""}` : `${state.selectedTags.length} 个标签 · 优先复用已有概念${state.config.autoDescribeTags !== false ? " · 保存后 AI 编写说明" : ""}`;

  const selected = new Set(state.selectedTags.map(normalize));
  const top = state.tags
    .filter((tag) => !isSystemTag(tag) && !selected.has(normalize(tag.name)))
    .sort((a, b) => (b.paperIds?.length || 0) - (a.paperIds?.length || 0) || a.name.localeCompare(b.name, "zh-CN")).slice(0, 8);
  els.quickTags.hidden = !top.length;
  els.quickTagsList.innerHTML = top
    .map((tag) => `<button type="button" class="quick-tag" data-quick-tag="${escapeHtml(tag.name)}" title="${escapeHtml(tag.description || tag.name)}">${escapeHtml(tag.name)}</button>`)
    .join("");
}

/* ----- tag suggestions ----- */

function paperContextText() {
  return `${els.title.value} ${els.abstract.value} ${els.conversation.value}`;
}

function matchingTags(query) {
  return suggestTags(state.tags, query, { selected: state.selectedTags, context: paperContextText() });
}

function suggestionItems() {
  const query = els.tagInput.value.trim();
  const matches = matchingTags(query);
  const items = matches.map((tag) => ({ value: tag.name, count: tag.paperIds?.length || 0, description: tag.description || "", create: false }));
  const exact = query && state.tags.some((tag) => [tag.name, ...(tag.aliases || [])].some((name) => tagKey(name) === tagKey(query)));
  if (query && !exact) items.push({ value: query, count: 0, create: true });
  return items;
}

function renderSuggestions() {
  const items = suggestionItems();
  if (!items.length) {
    hideSuggestions();
    return;
  }
  if (state.suggestionIndex >= items.length) state.suggestionIndex = items.length - 1;
  els.tagSuggestions.innerHTML = items
    .map((item, index) => {
      const active = index === state.suggestionIndex ? " active" : "";
      if (item.create) {
        return `<button type="button" class="tag-suggestion create${active}" data-tag-value="${escapeHtml(item.value)}">${escapeHtml(t("createTag", item.value))}</button>`;
      }
      return `
        <button type="button" class="tag-suggestion${active}" data-tag-value="${escapeHtml(item.value)}">
          <span>${escapeHtml(item.value)}${item.description ? `<small class="suggestion-description">${escapeHtml(item.description)}</small>` : ""}</span>
          <small>${escapeHtml(t("paperCount", item.count))}</small>
        </button>
      `;
    })
    .join("");
  els.tagSuggestions.hidden = false;
}

function hideSuggestions() {
  state.suggestionIndex = -1;
  els.tagSuggestions.hidden = true;
  els.tagSuggestions.innerHTML = "";
}

function moveSuggestion(delta) {
  const total = els.tagSuggestions.querySelectorAll(".tag-suggestion").length;
  if (!total) return;
  state.suggestionIndex = (state.suggestionIndex + delta + total) % total;
  renderSuggestions();
  els.tagSuggestions.querySelector(".tag-suggestion.active")?.scrollIntoView({ block: "nearest" });
}

/* ----- read current page ----- */

function setAutoValue(field, value, key) {
  field.value = value;
  state.autoFilled[key] = value;
}

function isAutoValue(field, key) {
  return field.value === state.autoFilled[key];
}

// 只填空缺：作者/年份/出处为空才填；标题只替换占位标题和网页标题（用户改过的不动）；
// 摘要只替换空的、网页简介或截断的开头
function applyLookup(result) {
  const filled = [];
  const title = cleanPaperTitle(result.title);
  const current = els.title.value.replace(/\s+/g, " ").trim();
  if (title && result.matchedBy !== "title" && title !== current && isAutoValue(els.title, "title")
    && (isWeakTitle(current) || state.page?.titleSource !== "meta" || sameTitleIgnoringCase(current, title))) {
    setAutoValue(els.title, title, "title");
    filled.push("title");
  }
  const before = captureBibliography.read();
  captureBibliography.set(result, { onlyMissing: true });
  const after = captureBibliography.read();
  if (!before.authors.length && after.authors.length) filled.push("authors");
  if (!before.year && after.year) filled.push("year");
  if (!before.venue && after.venue) filled.push("venue");
  const abstract = String(result.abstract || "").replace(/\s+/g, " ").trim();
  const currentAbstract = els.abstract.value.trim();
  if (abstract && isAutoValue(els.abstract, "abstract") && (!currentAbstract || state.abstractKind !== "paper" || isTruncatedAbstract(currentAbstract, abstract))) {
    setAutoValue(els.abstract, abstract, "abstract");
    state.abstractKind = "paper";
    filled.push("abstract");
  }
  return filled;
}

// 页面上缺的信息按论文身份联网补：阅读器 / PDF 靠地址里的 arXiv 编号、OpenReview 编号、会议落地页、DOI；
// 项目主页和代码仓库靠页面上的 arXiv 链接（标题对得上才用）；PDF 和论文站点最后按标题精确检索。
// 返回标题是否被换掉（换了要重新查重）。
async function completeFromIdentity(token) {
  const page = state.page || {};
  const source = state.source || {};
  const bibliography = captureBibliography.read();
  const title = els.title.value.trim();
  const missing = !bibliography.authors.length || !bibliography.year || isWeakTitle(title) || state.abstractKind !== "paper";
  // arXiv 论文总是查一次：页面上一般没有会议出处，arXiv 的备注里常写着"CVPR 2025"
  if (!source.arxivId && !missing) return false;
  const doi = source.doi || page.doi || "";
  const input = {
    sourceUrl: state.sourceUrl,
    title,
    doi,
    // 项目主页上读到了作者但没有年份/出处时，也去核对它链接的 arXiv 论文
    arxivCandidates: bibliography.authors.length && bibliography.year ? [] : page.arxivIds || [],
    titleCandidates: [...(page.titleCandidates || []), title, state.currentTab?.title || ""].filter(Boolean),
    looseTitleMatch: isProjectHost(state.sourceUrl),
    // 只有 PDF、本地文件和论文站点才按标题查；别的扩展页面（新标签页之类）的标题不发出去
    allowTitleSearch: Boolean(source.pdf || source.local || page.scholarly || isPaperHost(state.sourceUrl))
  };
  const identified = Boolean(source.arxivId || source.openreviewId || source.landingUrl || doi);
  if (!identified && !input.arxivCandidates.length && !input.allowTitleSearch) return false;
  captureBibliography.status(t("lookupRunning"));
  let result;
  try {
    result = await lookupPaperMetadata(input);
  } catch (error) {
    if (token === state.readToken) captureBibliography.status(t("lookupFailed", error.message));
    return false;
  }
  if (token !== state.readToken) return false;
  if (!result?.found) {
    captureBibliography.status(result?.ambiguous ? t("lookupAmbiguous") : identified ? t("lookupNotFound") : "");
    return false;
  }
  const filled = applyLookup(result);
  const names = translations[state.language]?.fieldNames || translations.zh.fieldNames;
  captureBibliography.status(filled.length ? t("lookupFilled", result.provider, filled.map((field) => names[field]).join(t("fieldJoin"))) : "");
  return filled.includes("title");
}

/* ----- 网页剪藏 ----- */

function renderClipPanel() {
  const clip = state.clip;
  els.clipPanel.hidden = !clip;
  if (!clip) {
    renderMergePanel();
    return;
  }
  els.clipEnabled.checked = state.clipEnabled;
  els.clipToggleLabel.textContent = t("clipToggle");
  els.clipPreviewButton.textContent = state.clipPreviewOpen ? t("clipHidePreview") : t("clipPreview");
  const source = t("clipSource", clip.siteName, clip.author);
  const stats = state.clipEnabled ? t("clipStats", clip.textLength, clip.imageCount) : t("clipOffHint");
  els.clipStats.textContent = [source, stats].filter(Boolean).join(" · ");
  els.clipPreview.hidden = !state.clipPreviewOpen;
  if (state.clipPreviewOpen) els.clipPreview.textContent = clip.markdown.slice(0, 4000);
  renderMergePanel();
}

function isMergingIntoPaper() {
  return Boolean(state.mergeTarget && state.mergeChoice === "merge");
}

function renderMergePanel() {
  const target = state.mergeTarget;
  els.mergePanel.hidden = !target;
  if (!target) return;
  // 两个方向文案不一样：存解读时是"挂到论文下"，存论文时是"库里已有它的解读"
  const found = target.direction === "paper-about-clip" ? t("mergeFoundReverse", target.title, target.reason) : t("mergeFound", target.title, target.reason);
  const hint = target.promote ? t("mergeHintPromote") : t("mergeHint");
  els.mergeText.textContent = `${found}。${hint}`;
  els.mergeChoiceMerge.textContent = t("mergeInto");
  els.mergeChoiceNew.textContent = t("mergeSeparate");
  els.mergeChoiceMerge.classList.toggle("active", state.mergeChoice === "merge");
  els.mergeChoiceNew.classList.toggle("active", state.mergeChoice !== "merge");
}

// 公众号解读和原论文常常是同一件事，存两条没意义。这里问后端"这份剪藏讲的是库里哪篇论文"，
// 只认 arXiv 编号 / DOI / 论文标题这类硬证据，命中才提示，免得误并。
async function detectMergeTarget() {
  state.mergeTarget = null;
  state.mergeChoice = "merge";
  const sourceUrl = state.sourceUrl;
  if (!state.clip?.markdown && !els.title.value.trim() && !sourceUrl) {
    renderMergePanel();
    return;
  }
  try {
    const result = await api("/api/papers/match-clip", {
      method: "POST",
      body: JSON.stringify({
        // 剪藏正文用来找"我提到了库里哪篇论文"；标题和地址用来找"库里哪条解读讲的是我"
        markdown: state.clipEnabled && state.clip ? state.clip.markdown : "",
        title: els.title.value,
        sourceUrl
      })
    });
    const best = (result.matches || [])[0];
    // 已经识别为"这篇本身就收藏过"时不再提合并，那条路走查重逻辑
    if (best && !state.existingPaper) state.mergeTarget = best;
  } catch {
    // 配对只是锦上添花，失败就当没有
  }
  renderMergePanel();
  renderSaveButton();
}

// 正文抽取跑在页面里：公众号这类反爬站点，浏览器里的 DOM 才是拿得到全文的地方
async function readPageClip(tab) {
  state.clip = null;
  state.clipEnabled = false;
  state.clipPreviewOpen = false;
  try {
    const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: pageClipExtractor });
    const clip = result?.result;
    if (!clip?.ok) return;
    if (clip.textLength < CLIP_MIN_TEXT_LENGTH && !clip.imageCount) return;
    state.clip = clip;
    // arXiv/alphaXiv/HF Papers 有专门的摘要来源，整页剪下来反而是噪声，这类页面默认不勾
    state.clipEnabled = !state.source?.arxivId;
    // 页面上读到了论文自己的摘要就留着，只有网页简介时才换成正文开头
    if (state.clipEnabled && state.abstractKind !== "paper" && isAutoValue(els.abstract, "abstract")) {
      const excerpt = clipExcerpt(clip.markdown, 600);
      if (excerpt) {
        setAutoValue(els.abstract, excerpt, "abstract");
        state.abstractKind = "clip";
      }
    }
  } catch {
    // chrome:// 、应用商店等页面不允许注入脚本，静默跳过
  } finally {
    renderClipPanel();
  }
}

async function readCurrentPage({ lookup = true } = {}) {
  const token = ++state.readToken;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  state.currentTab = tab;
  state.page = null;
  state.lookup = null;
  state.abstractKind = "";
  captureBibliography.set();
  if (!tab) return;

  const source = resolvePaperSource(tab.url);
  state.source = source;
  // 阅读器页面存原论文地址；本地 PDF 没有网址，保留阅读器地址以便查重
  state.sourceUrl = source.reader && !source.local ? source.url : tab.url || "";
  setAutoValue(els.title, isWeakTitle(tab.title) ? "" : cleanPaperTitle(tab.title), "title");
  setAutoValue(els.abstract, "", "abstract");
  const urlLine = state.sourceUrl ? t("sourcePage", state.sourceUrl) : "";
  els.conversation.value = urlLine;

  let page = null;
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: pagePaperMetadata
    });
    page = result?.result || null;
  } catch {
    // 别的扩展的页面（PDF 阅读器）、chrome:// 页面、应用商店不允许注入脚本：只能靠地址里的编号联网查
  }
  if (token !== state.readToken) return;
  state.page = page;
  if (page) {
    captureBibliography.set(page, { onlyMissing: true });
    const pageTitle = cleanPaperTitle(page.title);
    const current = els.title.value;
    if (pageTitle && !isWeakTitle(pageTitle) && (!current || page.titleSource === "meta" || current.length > pageTitle.length + 20)) setAutoValue(els.title, pageTitle, "title");
    if (page.description) {
      setAutoValue(els.abstract, page.description, "abstract");
      state.abstractKind = page.abstractSource === "paper" ? "paper" : "description";
    }
    if (page.selectedText) {
      els.conversation.value = `${urlLine}${urlLine ? "\n\n" : ""}${t("selectedText")}\n${page.selectedText}`;
    }
  }
  // 联网补全不阻塞弹窗：先显示页面上读到的，查到再补进来
  if (lookup) state.lookup = completeFromIdentity(token).catch(() => false);
  await readPageClip(tab);
  await readPageAnnotations(tab, token);
}

// 网页上的划线脚本知道这页的全部“身份”（公众号短链也认得出文章编号）；
// PDF 阅读器页面没有划线脚本，就按论文地址去库里数
const READER_PREFIX = "chrome-extension://acafiedlcaibhilacmadmiklkfhmlhjo/reader/reader.html";

async function readPageAnnotations(tab, token) {
  let docKeys = [];
  let enabled = false;
  try {
    const info = await chrome.tabs.sendMessage(tab.id, { type: "pm-annot-page-info" });
    if (info?.ok && Array.isArray(info.docKeys)) docKeys = info.docKeys;
    enabled = Boolean(info?.enabled);
  } catch {
    // 别的扩展页面、chrome:// 页面、装插件前打开的网页都没有划线脚本
  }
  // 划线笔记开关：普通网页问网页里的脚本，LLM_in_PDF 打开的 PDF 问后台
  let target = null;
  if (/^https?:/i.test(tab.url || "")) target = { kind: "web", tabId: tab.id, url: tab.url, enabled };
  else if (String(tab.url || "").startsWith(READER_PREFIX)) {
    try {
      const result = await chrome.runtime.sendMessage({ type: "pm-reader-notes", tabId: tab.id, url: tab.url });
      if (result?.ok) target = { kind: "reader", tabId: tab.id, url: tab.url, enabled: result.enabled, count: result.count };
    } catch {
      target = null;
    }
  }
  let count = 0;
  try {
    count = (await api("/api/annotations/loose-count", { method: "POST", body: JSON.stringify({ docKeys, url: state.sourceUrl || tab.url || "" }) })).count || 0;
  } catch {
    count = 0;
  }
  if (token !== state.readToken) return;
  state.pageAnnot = { docKeys, count };
  if (target?.kind === "web") target.count = count;
  state.notesTarget = target;
  renderAnnotationNote();
  renderNotesSwitch();
}

function renderNotesSwitch() {
  const target = state.notesTarget;
  els.notesSwitch.hidden = !target;
  if (!target) return;
  const pdf = target.kind === "reader";
  els.notesSwitchTitle.textContent = t("notesSwitchTitle");
  els.notesSwitchInput.checked = Boolean(target.enabled);
  els.notesSwitchHint.textContent = target.enabled ? t("notesOn", target.count || 0, pdf) : t("notesOff", pdf);
  els.notesSwitch.classList.toggle("on", Boolean(target.enabled));
}

// 网页还是装插件前打开的，就没有划线脚本：先补注入
async function sendToPageScript(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    await chrome.scripting.insertCSS({ target: { tabId }, files: ["highlighter.css"] });
    await chrome.scripting.executeScript({ target: { tabId }, files: ["annotation-core.js", "highlighter.js"] });
    return chrome.tabs.sendMessage(tabId, message);
  }
}

async function toggleNotes(on) {
  const target = state.notesTarget;
  if (!target) return;
  els.notesSwitchInput.disabled = true;
  try {
    const result = target.kind === "reader"
      ? await chrome.runtime.sendMessage({ type: "pm-reader-notes", tabId: target.tabId, url: target.url, on })
      : await sendToPageScript(target.tabId, { type: "pm-annot-enable", on });
    if (!result?.ok) throw new Error(result?.error || "no response");
    target.enabled = Boolean(result.enabled);
    if (typeof result.count === "number") target.count = result.count;
  } catch (err) {
    setMessage(t("notesFailed", err.message), "error");
  } finally {
    els.notesSwitchInput.disabled = false;
    renderNotesSwitch();
  }
}

function renderAnnotationNote() {
  const count = state.pageAnnot?.count || 0;
  els.annotationNote.hidden = !count;
  els.annotationNote.textContent = count ? t("pageAnnotations", count) : "";
}

async function fillConversationFromClipboard() {
  if (!navigator.clipboard?.readText) return;
  try {
    const text = (await navigator.clipboard.readText()).trim();
    if (!text) return;
    if (els.conversation.value.includes(text)) return;
    els.conversation.value = `${els.conversation.value.trim()}${els.conversation.value.trim() ? "\n\n" : ""}${t("clipboardLabel")}\n${text}`;
  } catch {
    setMessage(state.language === "en" ? "Clipboard unavailable. Paste directly into notes." : "无法读取剪贴板，请直接粘贴到备注框。", "error");
  }
}

/* ----- save flow ----- */

function showDuplicatePanel(duplicate) {
  els.duplicateText.textContent = t("duplicateFound", duplicate.paper?.title || "", duplicate.score || 1);
  const tagNames = (duplicate.tagNames || []).filter(Boolean);
  els.duplicateTagsLine.hidden = !tagNames.length;
  els.duplicateTagsLine.textContent = tagNames.length ? t("duplicateTags", tagNames.join(state.language === "en" ? ", " : "、")) : "";
  els.duplicatePanel.hidden = false;
  els.duplicatePanel.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function hideDuplicatePanel() {
  els.duplicatePanel.hidden = true;
}

function collectPayload() {
  return {
    title: els.title.value.replace(/\s+/g, " ").trim(),
    ...captureBibliography.read(),
    abstract: els.abstract.value.trim(),
    conversation: els.conversation.value.trim(),
    memory: document.getElementById("captureMemory").value.trim(),
    readingStatus: document.getElementById("captureReadingStatus").value,
    replacePersonalFields: Boolean(state.existingPaper && !state.forceCreate && !isMergingIntoPaper()),
    sourceUrl: state.sourceUrl,
    valueScore: normalizeValueScore(els.valueScore.value),
    manualTags: [...state.selectedTags],
    clip: state.clipEnabled && state.clip ? buildClipRecord(state.clip) : null,
    annotationKeys: state.pageAnnot?.docKeys || [],
    mergeIntoPaperId: isMergingIntoPaper() ? state.mergeTarget.paperId : "",
    promote: isMergingIntoPaper() ? Boolean(state.mergeTarget.promote) : false
  };
}

async function submitPaper(duplicateAction = "") {
  if (state.submitting) return;
  const pendingText = els.tagInput.value.trim();
  if (pendingText) addTag(pendingText);

  if (!duplicateAction) {
    if (isMergeMode()) duplicateAction = "merge";
    else if (state.forceCreate) duplicateAction = "create";
  }

  const payload = collectPayload();
  if (!payload.title && !payload.mergeIntoPaperId) {
    setMessage(t("titleRequired"), "error");
    els.title.focus();
    return;
  }

  state.submitting = true;
  els.saveButton.disabled = true;
  els.saveButton.textContent = t("saving");
  setMessage("");
  try {
    if (!duplicateAction && !payload.mergeIntoPaperId) {
      const duplicate = await api("/api/papers/check-duplicate", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      if (duplicate.duplicate) {
        showDuplicatePanel(duplicate);
        return;
      }
    }
    hideDuplicatePanel();
    const result = await api("/api/papers", {
      method: "POST",
      body: JSON.stringify({ ...payload, duplicateAction })
    });
    state.tags = result.tags || state.tags;
    state.paperCount = result.papers?.length ?? state.paperCount;
    state.selectedTags = [];
    els.form.reset();
    els.valueScore.value = "3";
    renderChips();
    renderValueScore();
    renderStatus();
    setMessage(
      result.mergedIntoPaper
        ? t("savedMergedIntoPaper", result.paper?.title || state.mergeTarget?.title || "", payload.clip?.imageCount || 0)
        : result.duplicateMerged
        ? t("savedMerged")
        : result.duplicate
          ? t("savedDuplicate")
          : payload.clip
            ? t("savedWithClip", payload.clip.imageCount)
            : llmConfigured()
              ? t("savedWithAuto")
              : t("saved"),
      "success"
    );
    if (result.paper?.id) {
      api(`/api/papers/${encodeURIComponent(result.paper.id)}/citation`, { method: "POST" }).catch(() => {});
    }
    await readCurrentPage({ lookup: false });
    await detectExistingPaper();
  } catch (err) {
    setMessage(err.message, "error");
  } finally {
    state.submitting = false;
    els.saveButton.disabled = false;
    renderSaveButton();
  }
}

/* ----- state loading ----- */

// 当前选中的 LLM 是否已配好 key，配好了保存后台会自动生成相似推荐
function llmConfigured() {
  const config = state.config || {};
  if (["claude", "codex"].includes(config.provider)) return Boolean(config.hasBridgeToken);
  if (config.provider === "custom") return Boolean(config.customModel);
  const keyFlags = { qwen: "hasQwenKey", zhipu: "hasZhipuKey", kimi: "hasKimiKey", deepseek: "hasDeepseekKey" };
  return Boolean(config[keyFlags[config.provider]]);
}

async function loadState() {
  const data = await api("/api/state");
  state.tags = data.tags || [];
  state.config = data.config || {};
  state.paperCount = (data.papers || []).length;
  state.loaded = true;
  renderStatus();
  renderQuickTags();
}

async function initialize() {
  applyLanguage();
  try {
    await Promise.all([loadState(), readCurrentPage()]);
    await detectExistingPaper();
    await detectMergeTarget();
    // 阅读器里一开始只有编号，联网查到真标题后再判断一次是否已收藏
    const token = state.readToken;
    if (await state.lookup && token === state.readToken) {
      if (!state.existingPaper) await detectExistingPaper();
      await detectMergeTarget();
    }
  } catch (err) {
    els.serverStatus.textContent = t("disconnected");
    setMessage(t("storageError", err.message), "error");
  }
}

/* ----- events ----- */

document.getElementById("pasteNotesButton").addEventListener("click", fillConversationFromClipboard);
els.notesSwitchInput.addEventListener("change", () => toggleNotes(els.notesSwitchInput.checked));

els.reloadButton.addEventListener("click", async () => {
  setMessage("");
  hideDuplicatePanel();
  await initialize();
});

els.languageSelect.addEventListener("change", () => {
  state.language = els.languageSelect.value === "en" ? "en" : "zh";
  localStorage.setItem("paperTagLanguage", state.language);
  applyLanguage();
});

els.openManagerButton.addEventListener("click", async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL("manager.html") });
});

els.tagBox.addEventListener("click", (event) => {
  const remove = event.target.closest("[data-remove-tag]");
  if (remove) {
    removeTag(remove.dataset.removeTag);
    return;
  }
  els.tagInput.focus();
});

els.tagInput.addEventListener("input", () => {
  state.suggestionIndex = -1;
  renderSuggestions();
});

els.tagInput.addEventListener("focus", () => {
  renderSuggestions();
});

els.tagInput.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if (els.tagSuggestions.hidden) renderSuggestions();
    moveSuggestion(event.key === "ArrowDown" ? 1 : -1);
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    const active = els.tagSuggestions.querySelector(".tag-suggestion.active");
    if (!els.tagSuggestions.hidden && active) {
      addTag(active.dataset.tagValue || "");
    } else if (els.tagInput.value.trim()) {
      addTag(els.tagInput.value);
    }
    return;
  }
  if (event.key === "Escape") {
    hideSuggestions();
    return;
  }
  if (event.key === "Backspace" && !els.tagInput.value && state.selectedTags.length) {
    removeTag(state.selectedTags[state.selectedTags.length - 1]);
  }
});

els.tagSuggestions.addEventListener("click", (event) => {
  const suggestion = event.target.closest(".tag-suggestion");
  if (!suggestion) return;
  addTag(suggestion.dataset.tagValue || "");
  els.tagInput.focus();
});

els.quickTagsList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-quick-tag]");
  if (button) addTag(button.dataset.quickTag);
});

document.addEventListener("click", (event) => {
  if (!event.target.closest(".tag-box-wrap")) hideSuggestions();
});

els.title.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !(event.metaKey || event.ctrlKey)) event.preventDefault();
});

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
    event.preventDefault();
    submitPaper();
  }
});

for (const field of [els.title, els.abstract, els.conversation]) {
  field.addEventListener("input", () => hideDuplicatePanel());
}

els.valueScore.addEventListener("input", renderValueScore);

els.clipEnabled.addEventListener("change", () => {
  state.clipEnabled = els.clipEnabled.checked;
  if (state.clipEnabled && state.clip && !els.abstract.value.trim()) {
    els.abstract.value = clipExcerpt(state.clip.markdown, 600);
  }
  renderClipPanel();
  // 勾不勾正文会改变配对依据，重判一次
  detectMergeTarget();
});

els.mergeChoiceMerge.addEventListener("click", () => {
  state.mergeChoice = "merge";
  renderMergePanel();
  renderSaveButton();
});

els.mergeChoiceNew.addEventListener("click", () => {
  state.mergeChoice = "new";
  renderMergePanel();
  renderSaveButton();
});

els.clipPreviewButton.addEventListener("click", () => {
  state.clipPreviewOpen = !state.clipPreviewOpen;
  renderClipPanel();
});

els.savedOpenButton.addEventListener("click", async () => {
  const paperId = state.existingPaper?.paper?.id;
  if (!paperId) return;
  await chrome.tabs.create({ url: chrome.runtime.getURL(`manager.html#paper=${encodeURIComponent(paperId)}`) });
});

els.savedCreateNewButton.addEventListener("click", () => {
  state.forceCreate = true;
  els.valueScore.value = "3";
  renderValueScore();
  renderSavedBanner();
  renderSaveButton();
});

els.dupCreateButton.addEventListener("click", () => submitPaper("create"));
els.dupCancelButton.addEventListener("click", () => {
  hideDuplicatePanel();
  setMessage("");
});

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  submitPaper();
});

initialize();
