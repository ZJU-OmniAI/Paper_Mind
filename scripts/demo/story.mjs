// A short tour in the README's four parts: save, highlight, review, AI search.
// One idea per shot, short lines, and every narrated claim has a matching view.
export const voices = {
  zh: { name: 'zh-CN-YunyangNeural', rate: '-4%', pitch: '-5Hz' },
  en: { name: 'en-US-AndrewNeural', rate: '-4%', pitch: '-4Hz' }
};
const ARTICLE = ['example.org/research/evidence-aware-agents', 'example.org/research/evidence-aware-agents'];
const PAGE_NOTE = ['示例网页 · 实际划线脚本 · 笔记只存在本机', 'Demo page · Actual highlighter · Notes stay on your device'];
const MODEL_NOTE = ['示例论文库 · 模型回复为预置示例 · 未调用在线模型', 'Demo library · Prewritten model replies · No live model calls'];
const PART = {
  save: ['01 · 按标签收藏网页与论文', '01 · Save pages and papers by tags'],
  notes: ['02 · 网页划线与笔记', '02 · Highlight and annotate pages'],
  review: ['03 · 按标签回顾论文', '03 · Review papers by tags'],
  ai: ['04 · 智能化检索与分析', '04 · AI search and analysis']
};
export const story = [
  { id: 'intro', mode: 'memory', section: ['你可能也有这样的阅读记忆', 'A familiar moment after reading'],
    title: ['读过，却想不起是哪一篇。', 'You read it. Which paper was it?'],
    beats: [
      { visual: 'remember', zh: '读过的论文，标题忘了，只剩几个模糊的印象。', en: 'You read the paper, but the title is gone. Only a few impressions remain.' }
    ] },
  { id: 'overview', mode: 'pillars', section: ['Paper_Mind', 'Paper_Mind'],
    title: ['四件事，留住每一篇论文。', 'Four ways to keep every paper.'],
    kicker: ['前三件无需模型；第四件接入你选的模型。', 'The first three need no model. The fourth uses the one you choose.'],
    note: ['实际界面 · 示例论文库', 'Actual interface · Demo library'],
    beats: [
      { zh: 'Paper Mind 帮你留住它：按标签收藏，划线记笔记，按标签回顾，再用 AI 检索。', en: 'Paper Mind keeps it within reach: save by tags, highlight and take notes, review by tags, and search with AI.' }
    ] },
  { id: 'capture', mode: 'popup', section: PART.save,
    title: ['一键收藏，\n多个标签。', 'One click.\nSeveral tags.'],
    beats: [
      { zh: '第一，按标签收藏：论文和网页一键收藏，一篇可以有多个标签。', en: 'First, save by tags: papers and pages in one click, with several tags each.' },
      { headline: ['一句话，\n记住它。', 'One sentence\nto remember it.'], zh: '再用一句话，记下为什么关注它。', en: 'Add one sentence on why it matters to you.' }
    ] },
  { id: 'highlight', mode: 'manager', section: PART.notes,
    title: ['读到要紧处，就划下来。', 'Mark what matters as you read.'], note: PAGE_NOTE,
    beats: [
      { address: ARTICLE, headline: ['五色划线。', 'Five colors.'], zh: '第二，网页划线笔记：选中文字，五种颜色标出重点、方法和存疑。', en: 'Second, highlights and notes: select text and highlight it in five colors, for key points, methods or doubts.' },
      { address: ARTICLE, headline: ['笔记就在原文旁。', 'Notes beside the text.'], zh: '笔记像批注一样，排在正文两侧。', en: 'Notes sit beside the text, like margin comments.' },
      { headline: ['笔记，也一起收藏。', 'Notes are saved too.'], zh: '这些笔记也随论文一起收藏，在笔记页按文章汇总。', en: 'Your notes are saved with the paper and gathered by article on the Notes page.' }
    ] },
  { id: 'search', mode: 'manager', section: PART.review,
    title: ['从记得的概念找起。', 'Start from what you remember.'],
    beats: [
      { zh: '第三，按标签回顾：只记得一个概念，就从已有标签找起。', en: 'Third, review by tags: start from a concept you remember and find an existing tag.' },
      { headline: ['组合标签，逐步缩小。', 'Combine tags to narrow it down.'], result: ['9 → 3 → 2', '9 → 3 → 2'], zh: '组合两个标签，范围一步步缩小。', en: 'Combine two tags, and the list narrows step by step.' },
      { headline: ['认出当时那句话。', 'Recognize your own words.'], result: ['→ 1', '→ 1'], zh: '看到当时那句话，就认出了它。', en: 'Your own sentence tells you it is the one.' }
    ] },
  { id: 'aisearch', mode: 'manager', section: PART.ai,
    title: ['描述印象，AI 找论文。', 'Describe it. AI finds it.'], note: MODEL_NOTE,
    beats: [
      { result: ['“回答之前先核对证据的方法”', '“check evidence before answering”'], zh: '第四，智能检索：描述印象，AI 找出论文并说明理由。', en: 'Fourth, AI search: describe what you remember, and AI finds papers and explains why.' }
    ] },
  { id: 'analysis', mode: 'manager', section: PART.ai,
    title: ['比较一个方向。', 'Compare a research direction.'], note: MODEL_NOTE,
    beats: [
      { zh: '专题分析，比较同一方向论文的设计理念。', en: 'Topic analysis compares the design ideas of papers in one direction.' }
    ] },
  { id: 'explore', mode: 'manager', section: PART.ai,
    title: ['融合出新想法。', 'Fuse directions into ideas.'], note: MODEL_NOTE,
    beats: [
      { zh: '深度探索，把不同方向融合成新想法。', en: 'Deep exploration fuses different directions into new ideas.' }
    ] },
  { id: 'outro', mode: 'outro', section: ['Paper_Mind', 'Paper_Mind'],
    title: ['通过脑海中的标签，\n找到你的论文。', 'Remember an idea.\nFind your paper.'],
    kicker: ['按标签收藏 · 网页划线笔记 · 按标签回顾 · 智能化检索　｜　开源 · 轻量 · 数据在本地', 'Save by tags · Highlight and annotate · Review by tags · AI search  |  Open source · Lightweight · Local'],
    beats: [
      { zh: 'Paper Mind，开源、轻量，从下一篇论文开始。', en: 'Paper Mind. Open source, lightweight, and ready for your next paper.' }
    ] }
];
