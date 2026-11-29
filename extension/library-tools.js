// Shared, dependency-free rules for capture, library search and storage.
export const DEFAULT_TAG_POLICY = { autoDescribeTags: true };

export const READING_STATUSES = ["unread", "reading", "read", "revisit"];
export const normalizeReadingStatus = (value) => READING_STATUSES.includes(value) ? value : "unread";
export const normalizeMemory = (value) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 280);
export function readingStatusLabel(value, language = "zh") {
  const labels = language === "en" ? ["To read", "Reading", "Read", "Revisit"] : ["未读", "在读", "已读", "待重读"];
  return labels[READING_STATUSES.indexOf(normalizeReadingStatus(value))];
}

// Suggestions never create tags. Match concepts against the vocabulary the user
// already chose, including aliases and generated descriptions.
export function conceptTagMatches(tags, query, limit = 6) {
  const q = searchText(query);
  if (!q) return [];
  return tags.filter((tag) => !tag.system && tag.id !== "system-unsorted").map((tag) => {
    const names = [tag.name, ...(tag.aliases || [])].map(searchText).filter(Boolean);
    const exact = names.includes(q);
    const contained = names.some((name) => q.includes(name) || name.includes(q));
    const description = matchesText(tag.description || "", q);
    return { tagId: tag.id, tagName: tag.name, confidence: exact ? 1 : contained ? 0.8 : 0.5,
      score: exact ? 100 : contained ? 60 : description ? 20 : 0 };
  }).filter((match) => match.score).sort((a, b) => b.score - a.score || a.tagName.localeCompare(b.tagName)).slice(0, limit);
}

export function normalizeTagName(value) {
  return String(value ?? "").normalize("NFKC").replace(/^\s*#+/, "").trim().replace(/\s+/g, " ");
}

export function searchText(value) {
  return String(value ?? "").normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim();
}

export function tagKey(value) {
  return searchText(normalizeTagName(value));
}

export function splitTags(value) {
  const parts = (Array.isArray(value) ? value : [value]).flatMap((part) => String(part ?? "").split(/[,，;；、\n]/));
  return [...new Map(parts.map(normalizeTagName).filter(Boolean).map((name) => [tagKey(name), name])).values()];
}

export function queryTerms(query) {
  return [...searchText(query).matchAll(/"([^"]+)"|“([^”]+)”|(\S+)/g)].map((match) => match[1] || match[2] || match[3]);
}

export function matchesText(text, query) {
  const haystack = searchText(text);
  return queryTerms(query).every((term) => haystack.includes(term));
}

function paperSearchFields(paper, tags) {
  const linked = tags.filter((tag) => paper.tagIds?.includes(tag.id));
  return [
    { field: 'title', text: paper.title, weight: 8 },
    { field: 'memory', text: paper.memory, weight: 7 },
    ...['authors', 'year', 'venue'].map(field => ({field, text: Array.isArray(paper[field]) ? paper[field].join('; ') : paper[field], weight: 5})),
    { field: 'tags', text: linked.flatMap(tag => [tag.name, ...(tag.aliases || [])]).join(' · '), weight: 5 },
    ...['abstract', 'abstractZh', 'sourceUrl'].map(field => ({field, text: paper[field], weight: 3})),
    ...(paper.links || []).map(link => ({ field: 'links', text: `${link.title || ''} ${link.url || ''}`, weight: 3 })),
    { field: 'conversation', text: paper.conversation, weight: 1 },
    // 管理页临时拼上的“这篇的高亮原文 + 笔记”，不存库
    { field: 'annotations', text: paper.annotationText, weight: 4 },
    ...(paper.clips || (paper.clip ? [paper.clip] : [])).map(clip => ({ field: 'clip', clipId: clip.id, text: clip.markdown, weight: 1 })),
    ...linked.map(tag => ({ field: 'description', text: tag.description, weight: 1 }))
  ].filter(item => typeof item.text === 'string' && item.text.trim());
}

export function paperSearchScore(paper, tags, query) {
  const terms = queryTerms(query);
  if (!terms.length) return 1;
  const fields = paperSearchFields(paper, tags).map(item => [searchText(item.text), item.weight]);
  let score = 0;
  for (const term of terms) {
    const weight = fields.find(([text]) => text.includes(term))?.[1];
    if (!weight) return 0;
    score += weight;
  }
  return score;
}

// Return text segments, never HTML; callers escape each segment before rendering.
export function highlightedParts(value, query) {
  const text = String(value || '');
  const terms = queryTerms(query);
  if (!terms.length) return [{ text, match: false }];
  let normalized = '', offset = 0;
  const positions = [];
  for (const character of text) {
    const next = character.normalize('NFKC').toLocaleLowerCase();
    for (let i = 0; i < next.length; i++) positions.push([offset, offset + character.length]);
    normalized += next;
    offset += character.length;
  }
  const ranges = [];
  for (const term of terms) {
    let start = normalized.indexOf(term);
    while (start !== -1) {
      ranges.push([positions[start][0], positions[start + term.length - 1][1]]);
      start = normalized.indexOf(term, start + term.length);
    }
  }
  const merged = [];
  for (const range of ranges.sort((a,b) => a[0]-b[0])) {
    const last = merged.at(-1);
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push(range);
  }
  const parts = []; let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) parts.push({text: text.slice(cursor,start), match:false});
    parts.push({text:text.slice(start,end), match:true}); cursor = end;
  }
  if (cursor < text.length) parts.push({text:text.slice(cursor), match:false});
  return parts;
}

export function paperSearchEvidence(paper, tags, query) {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  const pattern = new RegExp(terms.map(term=>term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'iu');
  const evidence = [];
  const fields = paperSearchFields(paper, tags).sort((a, b) =>
    Number(['sourceUrl', 'links'].includes(a.field)) - Number(['sourceUrl', 'links'].includes(b.field)));
  // Find the passage first. Only the short excerpt needs per-character highlight
  // ranges, even when the match is at the end of a large clipped article.
  for (const item of fields) {
    if (item.field === 'memory') continue;
    const text = item.text.replace(/\s+/g, ' ').trim();
    let first = text.search(pattern);
    if (first < 0) {
      const normalized = searchText(text);
      const positions = terms.map(term=>normalized.indexOf(term)).filter(index=>index>=0);
      if (!positions.length) continue;
      const target = Math.min(...positions);
      first = 0; let cursor = 0;
      for (const character of text) {
        if (cursor >= target) break;
        cursor += character.normalize('NFKC').toLocaleLowerCase().length;
        first += character.length;
      }
    }
    const start = Math.max(0, first - 48), end = Math.min(text.length, Math.max(first + 100, start + 160));
    evidence.push({ ...item, text: `${start ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}` });
    if (evidence.length === 3) break;
  }
  return evidence;
}

export function libraryTagFacets(basePapers, tags, selected = [], mode = 'all') {
  const matches = (paper, ids) => !ids.length || (mode === 'any' ? ids.some(id => paper.tagIds?.includes(id)) : ids.every(id => paper.tagIds?.includes(id)));
  const current = basePapers.filter(paper => matches(paper, selected));
  const counts = papers => {
    const result = new Map();
    for (const paper of papers) for (const id of new Set(paper.tagIds || [])) result.set(id, (result.get(id) || 0) + 1);
    return result;
  };
  const currentCounts = counts(current), baseCounts = counts(basePapers);
  return tags.map(tag => {
    const chosen = selected.includes(tag.id);
    const currentCount = currentCounts.get(tag.id) || 0;
    const nextCount = chosen ? current.length : mode === 'all' || !selected.length ? currentCount
      : current.length + (baseCounts.get(tag.id) || 0) - currentCount;
    return { tag, selected: chosen, currentCount, nextCount,
      narrows: !chosen && mode === 'all' && nextCount > 0 && nextCount < current.length };
  });
}

export function suggestTags(tags, query, { selected = [], context = "", limit = 8 } = {}) {
  const q = tagKey(query);
  const selectedKeys = new Set(selected.map(tagKey));
  const ctx = searchText(context);
  return tags
    .filter((tag) => !tag.system && tag.id !== "system-unsorted")
    .filter((tag) => ![tag.name, ...(tag.aliases || [])].some((name) => selectedKeys.has(tagKey(name))))
    .map((tag) => {
      const names = [tag.name, ...(tag.aliases || [])].map(tagKey);
      const match = !q || matchesText(`${names.join(" ")} ${tag.description || ""}`, q);
      const score = (names.includes(q) ? 100 : names.some((name) => name.startsWith(q)) && q ? 60 : 0)
        + (names.some((name) => ctx.includes(name)) ? 10 : 0);
      return { tag, match, score };
    })
    .filter((item) => item.match)
    .sort((a, b) => b.score - a.score || (b.tag.paperIds?.length || 0) - (a.tag.paperIds?.length || 0) || a.tag.name.localeCompare(b.tag.name))
    .slice(0, limit).map((item) => item.tag);
}

export function safeWebUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}

export function descriptionContext(tag, papers) {
  return {
    id: tag.id, name: tag.name, aliases: tag.aliases || [],
    papers: papers.filter((paper) => paper.tagIds?.includes(tag.id))
      .sort((a, b) => String(b.contentUpdatedAt || b.updatedAt || "").localeCompare(String(a.contentUpdatedAt || a.updatedAt || "")) || a.id.localeCompare(b.id))
      .slice(0, 6).map((paper) => ({
        id: paper.id, title: paper.title,
        memory: normalizeMemory(paper.memory),
        abstract: String(paper.abstract || "").slice(0, 2400),
        notes: String(paper.conversation || "").slice(0, 1200),
        content: (paper.clips || []).map((clip) => clip.markdown).join("\n").slice(0, 3600)
      }))
  };
}

export function contextFingerprint(context) {
  // Deterministic cache key; never used as a security hash.
  let hash = 2166136261;
  for (const char of JSON.stringify(context)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(36);
}

// A field-level three-way merge preserves unrelated background updates. An edit
// to the same field, or edit/delete conflict, fails explicitly instead of losing data.
export function mergeStoreChanges(base, edited, current) {
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const conflict = () => { throw new Error("数据已在另一个页面更新，请刷新后重试；本次修改未覆盖已有数据。"); };
  const result = structuredClone(current);
  for (const collection of ["papers", "tags", "topicPacks"]) {
    const before = new Map((base[collection] || []).map((row) => [row.id, row]));
    const next = new Map((edited[collection] || []).map((row) => [row.id, row]));
    const live = new Map((current[collection] || []).map((row) => [row.id, row]));
    for (const [id, old] of before) {
      const value = next.get(id);
      if (equal(old, value)) continue;
      const latest = live.get(id);
      if (!value) { if (latest && !equal(latest, old)) conflict(); live.delete(id); continue; }
      if (!latest) conflict();
      const merged = { ...latest };
      for (const key of new Set([...Object.keys(old), ...Object.keys(value)])) {
        if (equal(old[key], value[key]) || (collection === "tags" && key === "paperIds")) continue;
        if (key !== "updatedAt" && !equal(latest[key], old[key]) && !equal(latest[key], value[key])) conflict();
        if (Object.hasOwn(value, key)) merged[key] = value[key]; else delete merged[key];
      }
      live.set(id, merged);
    }
    for (const [id, value] of next) if (!before.has(id)) { if (live.has(id)) conflict(); live.set(id, value); }
    result[collection] = [...live.values()];
  }
  result.meta = { ...current.meta };
  for (const [key, value] of Object.entries(edited.meta || {})) {
    if (key === 'researchReports') {
      if (!equal(base.meta?.libraryGeneration, current.meta?.libraryGeneration) && !equal(base.meta?.researchReports, value)) conflict();
      const before = base.meta?.researchReports || {};
      const changed = value || {};
      const live = current.meta?.researchReports || {};
      const reports = { ...live };
      for (const id of new Set([...Object.keys(before), ...Object.keys(changed)])) {
        if (equal(before[id], changed[id])) continue;
        if (!equal(live[id], before[id]) && !equal(live[id], changed[id])) conflict();
        if (Object.hasOwn(changed, id)) reports[id] = changed[id]; else delete reports[id];
      }
      result.meta.researchReports = reports;
    } else if (!equal(base.meta?.[key], value)) result.meta[key] = value;
  }
  return result;
}

// Model quotes of saved text often differ only in whitespace, full-width versus
// ASCII punctuation or quote-mark style (common with Chinese notes). Match on a
// folded form, then return the EXACT saved substring, so stored evidence never
// contains model edits. Different words or different punctuation never match.
const QUOTE_FOLDS = { '，': ',', '、': ',', '；': ';', '：': ':', '！': '!', '？': '?', '。': '.', '（': '(', '）': ')', '【': '[', '】': ']', '《': '<', '》': '>', '“': '"', '”': '"', '„': '"', '「': '"', '」': '"', '『': '"', '』': '"', '‘': "'", '’': "'", '—': '-', '–': '-', '－': '-', '…': '...' };
function foldQuoteText(text) {
  const units = [], starts = [], ends = [];
  let offset = 0;
  for (const char of text) {
    const code = char.codePointAt(0), next = offset + char.length;
    if (!/\s/u.test(char)) {
      const folded = QUOTE_FOLDS[char] ?? (code >= 0xff01 && code <= 0xff5e ? String.fromCharCode(code - 0xfee0) : char);
      for (let index = 0; index < folded.length; index++) { units.push(folded[index]); starts.push(offset); ends.push(next); }
    }
    offset = next;
  }
  return { text: units.join(''), starts, ends };
}

export function matchSavedQuote(body, quote) {
  if (typeof body !== 'string' || typeof quote !== 'string' || !quote.trim()) return '';
  if (body.includes(quote)) return quote;
  const target = foldQuoteText(quote).text;
  if (target.length < 4) return '';
  const folded = foldQuoteText(body), at = folded.text.indexOf(target);
  return at < 0 ? '' : body.slice(folded.starts[at], folded.ends[at + target.length - 1]);
}
