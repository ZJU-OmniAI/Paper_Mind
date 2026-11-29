/* 高亮笔记的共用核心：网页身份（docKey）+ 原文定位（锚点）+ 导出。
   这个文件要同时给三种地方用：
   - 网页里的划线脚本（content script，普通脚本，不能 import）；
   - 管理页 / 弹窗 / 后台（ES module，用 `import "./annotation-core.js"` 引进来）；
   - Node 单元测试。
   所以这里不写 import/export，只把东西挂到 globalThis.PaperMindAnnot 上。 */
(function attachPaperMindAnnot(root) {
  "use strict";
  if (root.PaperMindAnnot) return;

  // 颜色顺序就是工具条上的顺序；含义可以在设置里改名字
  const COLORS = [
    { id: "yellow", zh: "重点", en: "Key point", fill: "rgba(255, 213, 0, 0.42)", solid: "#e0b100" },
    { id: "green", zh: "方法", en: "Method", fill: "rgba(70, 200, 110, 0.34)", solid: "#2f9e5a" },
    { id: "blue", zh: "实验数据", en: "Results", fill: "rgba(70, 150, 255, 0.32)", solid: "#3b7be0" },
    { id: "red", zh: "存疑", en: "Doubt", fill: "rgba(255, 90, 90, 0.32)", solid: "#d94848" },
    { id: "purple", zh: "灵感", en: "Idea", fill: "rgba(170, 110, 255, 0.32)", solid: "#8b5cf6" }
  ];
  const COLOR_IDS = COLORS.map((color) => color.id);
  const DEFAULT_COLOR = "yellow";

  const QUOTE_CONTEXT = 32;
  const MAX_EXACT = 5000;

  /* ----- 网页身份 ----- */

  // 分享和统计参数：同一篇文章换个入口点进来，地址不同但还是同一页
  const DROP_PARAMS = new Set([
    "chksm", "scene", "srcid", "sharer_shareinfo", "sharer_shareinfo_first", "sharer_sharetime", "from", "isappinstalled",
    "clicktime", "enterid", "ascene", "devicetype", "version", "nettype", "abtest_cookie", "pass_ticket", "wx_header",
    "exportkey", "subscene", "sessionid", "key", "uin", "fbclid", "gclid", "mc_cid", "mc_eid", "spm", "spm_id_from",
    "vd_source", "share_source", "share_medium", "share_plat", "xsec_token", "xsec_source", "utm_psn", "ref", "ref_src"
  ]);

  function parseUrl(value) {
    try {
      const url = new URL(String(value || "").trim());
      return /^https?:$/.test(url.protocol) ? url : null;
    } catch {
      return null;
    }
  }

  // 正规化成 "host/path?排好序的参数"，作为网页的身份证
  function normalizedPageId(value) {
    const url = parseUrl(value);
    if (!url) return "";
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    let path = url.pathname.replace(/\/+$/g, "") || "/";
    // arXiv 的 v1/v2 是同一篇（HTML 版、摘要页都一样）
    const arxiv = host === "arxiv.org" && path.match(/^\/(abs|html)\/(.+?)(v\d+)?$/i);
    if (arxiv) path = `/${arxiv[1].toLowerCase()}/${arxiv[2].toLowerCase()}`;
    const params = [...url.searchParams.entries()]
      .filter(([name]) => !name.toLowerCase().startsWith("utm_") && !DROP_PARAMS.has(name.toLowerCase()))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const query = params.map(([name, val]) => `${encodeURIComponent(name)}=${encodeURIComponent(val)}`).join("&");
    return `${host}${path}${query ? `?${query}` : ""}`;
  }

  function weixinKey(value) {
    const url = parseUrl(value);
    if (!url || url.hostname !== "mp.weixin.qq.com") return "";
    const biz = url.searchParams.get("__biz");
    const mid = url.searchParams.get("mid") || url.searchParams.get("appmsgid");
    const idx = url.searchParams.get("idx") || url.searchParams.get("itemidx");
    return biz && mid && idx ? `wx:${biz}:${mid}:${idx}` : "";
  }

  // 一张网页可能有好几个身份：自己的地址、页面声明的规范地址、公众号的 biz+mid+idx。
  // 任何一个对上，就是同一页
  function webDocKeys(url, hints = {}) {
    const keys = new Set();
    for (const candidate of [url, hints.canonicalUrl]) {
      const id = normalizedPageId(candidate);
      if (id) keys.add(`url:${id}`);
      const wx = weixinKey(candidate);
      if (wx) keys.add(wx);
    }
    if (hints.weixin && /^[\w=+/-]+:\d+:\d+$/.test(hints.weixin)) keys.add(`wx:${hints.weixin}`);
    return [...keys];
  }

  /* ----- 原文定位（锚点） -----
     记录方式：选中的原文 + 前后各 32 个字 + 它在正文里是第几字到第几字。
     比较时把所有空白都去掉：同一段文字在原网页、剪藏正文、不同排版里换行和空格常常不一样。 */

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TEXTAREA", "SELECT", "OPTION", "SVG", "MATH", "IFRAME"]);
  const INVISIBLE = /[\s\u00ad\u200b-\u200d\u2060\ufeff]/;

  function strip(text) {
    let out = "";
    for (const char of String(text || "")) if (!INVISIBLE.test(char)) out += char;
    return out;
  }

  function collapse(text) {
    return String(text || "").replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim();
  }

  // 把 root 下的文字拼成一条长字符串，并记住每个字来自哪个文字节点
  function buildTextIndex(rootNode, { ignore } = {}) {
    const doc = rootNode.ownerDocument || rootNode;
    const walker = doc.createTreeWalker(rootNode, 1 | 4, {
      acceptNode(node) {
        if (node.nodeType === 1) {
          if (SKIP_TAGS.has(node.tagName.toUpperCase()) || (ignore && ignore(node))) return 2; // FILTER_REJECT：整棵子树都不看
          return 3; // FILTER_SKIP：继续看子节点
        }
        return node.data ? 1 : 2;
      }
    });
    const nodes = [];
    const nodeStarts = [];
    let rawLength = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType !== 3) continue;
      nodes.push(node);
      nodeStarts.push(rawLength);
      rawLength += node.data.length;
    }
    const rawToStripped = new Int32Array(rawLength + 1);
    const strippedToRaw = [];
    let stripped = "";
    let raw = 0;
    for (const node of nodes) {
      const data = node.data;
      for (let i = 0; i < data.length; i += 1) {
        rawToStripped[raw] = stripped.length;
        const char = data[i];
        if (!INVISIBLE.test(char)) {
          strippedToRaw.push(raw);
          stripped += char;
        }
        raw += 1;
      }
    }
    rawToStripped[rawLength] = stripped.length;
    strippedToRaw.push(rawLength);
    return { root: rootNode, nodes, nodeStarts, rawLength, stripped, rawToStripped, strippedToRaw };
  }

  function nodeIndexAt(index, raw) {
    let low = 0;
    let high = index.nodes.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (index.nodeStarts[mid] <= raw) low = mid;
      else high = mid - 1;
    }
    return low;
  }

  // 选区 → 在长字符串里的位置
  function rawOffsetsOfRange(index, range) {
    let start = -1;
    let end = -1;
    for (let i = 0; i < index.nodes.length; i += 1) {
      const node = index.nodes[i];
      let hit = false;
      try {
        hit = range.intersectsNode(node);
      } catch {
        hit = false;
      }
      if (!hit) {
        if (start >= 0) break;
        continue;
      }
      const from = node === range.startContainer ? range.startOffset : 0;
      const to = node === range.endContainer ? range.endOffset : node.data.length;
      if (from >= node.data.length && node !== range.endContainer) continue;
      if (start < 0) start = index.nodeStarts[i] + from;
      end = index.nodeStarts[i] + to;
    }
    return start >= 0 && end > start ? { start, end } : null;
  }

  // 把选区描述成可以长期保存的“锚点”
  function describeRange(range, rootNode, options = {}) {
    const index = options.index || buildTextIndex(rootNode, options);
    const raw = rawOffsetsOfRange(index, range);
    if (!raw) return null;
    const start = index.rawToStripped[raw.start];
    const end = index.rawToStripped[raw.end];
    if (end <= start) return null;
    let display = "";
    for (let i = nodeIndexAt(index, raw.start); i < index.nodes.length && index.nodeStarts[i] < raw.end; i += 1) {
      const node = index.nodes[i];
      const from = Math.max(0, raw.start - index.nodeStarts[i]);
      const to = Math.min(node.data.length, raw.end - index.nodeStarts[i]);
      display += node.data.slice(from, to);
      // 块级元素之间补个空格，免得两段话粘成一个词
      if (i + 1 < index.nodes.length && blockBoundary(node, index.nodes[i + 1])) display += " ";
    }
    const exact = collapse(display).slice(0, MAX_EXACT);
    if (!exact) return null;
    return {
      quote: {
        exact,
        prefix: index.stripped.slice(Math.max(0, start - QUOTE_CONTEXT), start),
        suffix: index.stripped.slice(end, end + QUOTE_CONTEXT)
      },
      position: { start, end }
    };
  }

  function blockBoundary(left, right) {
    const a = left.parentElement;
    const b = right.parentElement;
    if (!a || !b || a === b) return false;
    const view = a.ownerDocument.defaultView;
    if (!view) return false;
    const display = (element) => view.getComputedStyle(element).display;
    return !String(display(a)).startsWith("inline") || !String(display(b)).startsWith("inline");
  }

  function commonSuffixLength(a, b) {
    let n = 0;
    while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n += 1;
    return n;
  }

  function commonPrefixLength(a, b) {
    let n = 0;
    while (n < a.length && n < b.length && a[n] === b[n]) n += 1;
    return n;
  }

  // 在去空白的正文里找回原文。返回 { start, end, approx } 或 null
  function locateQuote(text, target, { prefix = "", suffix = "", position = null } = {}) {
    if (!target) return null;
    if (position && text.slice(position.start, position.end) === target) return { start: position.start, end: position.end, approx: false };
    const hits = [];
    for (let at = text.indexOf(target); at >= 0 && hits.length < 500; at = text.indexOf(target, at + 1)) hits.push(at);
    if (hits.length) {
      let best = hits[0];
      let bestScore = -Infinity;
      for (const at of hits) {
        const before = text.slice(Math.max(0, at - prefix.length), at);
        const after = text.slice(at + target.length, at + target.length + suffix.length);
        let score = commonSuffixLength(before, prefix) + commonPrefixLength(after, suffix);
        if (position && text.length) score -= Math.abs(at - position.start) / text.length;
        if (score > bestScore) {
          bestScore = score;
          best = at;
        }
      }
      return { start: best, end: best + target.length, approx: false };
    }
    // 原文被小改过：用开头和结尾两小段夹出来，长度差太多就放弃，宁可标“找不到”也不乱划
    if (target.length < 24) return null;
    const piece = Math.min(16, Math.floor(target.length / 3));
    const head = target.slice(0, piece);
    const tail = target.slice(-piece);
    let found = null;
    for (let at = text.indexOf(head); at >= 0; at = text.indexOf(head, at + 1)) {
      const tailAt = text.indexOf(tail, at + piece);
      if (tailAt < 0) break;
      const length = tailAt + piece - at;
      if (length < target.length * 0.7 || length > target.length * 1.4) continue;
      const before = text.slice(Math.max(0, at - prefix.length), at);
      const score = commonSuffixLength(before, prefix) - Math.abs(length - target.length);
      if (!found || score > found.score) found = { start: at, end: at + length, approx: true, score };
    }
    return found ? { start: found.start, end: found.end, approx: true } : null;
  }

  function rangeFromStripped(index, start, end) {
    if (!index.nodes.length || end <= start) return null;
    const rawStart = index.strippedToRaw[start];
    const rawEnd = index.strippedToRaw[end - 1] + 1;
    const startNode = nodeIndexAt(index, rawStart);
    const endNode = nodeIndexAt(index, rawEnd - 1);
    const doc = index.root.ownerDocument || index.root;
    const range = doc.createRange();
    range.setStart(index.nodes[startNode], rawStart - index.nodeStarts[startNode]);
    range.setEnd(index.nodes[endNode], rawEnd - index.nodeStarts[endNode]);
    return range;
  }

  // 锚点 → DOM Range；找不到返回 null（这条就是“找不到位置”）
  function anchorQuote(annotation, rootNode, options = {}) {
    const quote = annotation?.quote || {};
    const index = options.index || buildTextIndex(rootNode, options);
    const located = locateQuote(index.stripped, strip(quote.exact), {
      prefix: quote.prefix || "",
      suffix: quote.suffix || "",
      position: annotation.position || null
    });
    if (!located) return null;
    const range = rangeFromStripped(index, located.start, located.end);
    return range ? { range, approx: located.approx, start: located.start } : null;
  }

  /* ----- 这一页开没开划线笔记 -----
     默认（pageMode=manual）哪个网页都不开，在 Paper_Mind 弹窗里给这一页打开才开；
     已经有高亮的页面自动开（不然像笔记丢了）；在弹窗里关掉的页面一律不开。
     pages：{ docKey: "on" | "off" }，index：ANNOTATION_INDEX_KEY 那份“哪些网页有高亮”。 */
  function notesEnabledFor({ keys = [], pages = {}, index = {}, settings = {} } = {}) {
    if (keys.some((key) => pages?.[key] === "off")) return false;
    if (settings?.pageMode === "always") return true;
    return keys.some((key) => pages?.[key] === "on" || index?.[key]);
  }

  /* ----- 显示与导出 ----- */

  function colorOf(id) {
    return COLORS.find((color) => color.id === id) || COLORS[0];
  }

  function colorLabel(id, labels = {}, language = "zh") {
    const custom = String(labels?.[id] || "").trim();
    if (custom) return custom;
    const color = colorOf(id);
    return language === "en" ? color.en : color.zh;
  }

  function locationLabel(annotation, language = "zh") {
    const page = annotation?.pdf?.page;
    if (page) return language === "en" ? `p. ${page}` : `第 ${page} 页`;
    return "";
  }

  // 导出成 Markdown：标题 → 引用原文 → 笔记 → 出处
  function annotationsToMarkdown(groups, { language = "zh", labels = {} } = {}) {
    const lines = [];
    for (const group of groups) {
      if (!group.items?.length) continue;
      lines.push(`## ${group.title || (language === "en" ? "Untitled" : "未命名")}`);
      if (group.url) lines.push("", `<${group.url}>`);
      lines.push("");
      for (const item of group.items) {
        const where = [colorLabel(item.color, labels, language), locationLabel(item, language)].filter(Boolean).join(" · ");
        lines.push(`> ${collapse(item.quote?.exact).replace(/\n/g, "\n> ")}`);
        lines.push(">", `> — ${where}`);
        const note = String(item.note || "").trim();
        if (note) lines.push("", note);
        lines.push("");
      }
    }
    return `${lines.join("\n").trim()}\n`;
  }

  root.PaperMindAnnot = Object.freeze({
    COLORS,
    COLOR_IDS,
    DEFAULT_COLOR,
    QUOTE_CONTEXT,
    MAX_EXACT,
    normalizedPageId,
    weixinKey,
    webDocKeys,
    strip,
    collapse,
    buildTextIndex,
    describeRange,
    locateQuote,
    anchorQuote,
    rangeFromStripped,
    colorOf,
    colorLabel,
    locationLabel,
    annotationsToMarkdown,
    notesEnabledFor
  });
})(typeof globalThis !== "undefined" ? globalThis : self);
