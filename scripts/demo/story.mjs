// A short, benefit-led tour in four parts that mirror the README's core features.
// Every narrated claim has a matching view or action.
export const voices = {
  zh: { name: 'zh-CN-YunyangNeural', rate: '-8%', pitch: '-5Hz' },
  en: { name: 'en-US-AndrewNeural', rate: '-8%', pitch: '-4Hz' }
};
const ARTICLE = ['example.org/research/evidence-aware-agents', 'example.org/research/evidence-aware-agents'];
const PAGE_NOTE = ['示例网页 · 实际划线脚本 · 高亮只存在本机', 'Demo page · Actual highlighter · Highlights stay on your device'];
const MODEL_NOTE = ['示例论文库 · 模型回复为预置示例 · 未调用在线模型', 'Demo library · Prewritten model replies · No live model calls'];
const PART = {
  notes: ['01 · 任意网页划线与笔记', '01 · Highlights and notes on any web page'],
  save: ['02 · 按标签收藏网页与论文', '02 · Save pages and papers by tags'],
  review: ['03 · 按标签回顾论文', '03 · Review papers by tags'],
  ai: ['04 · 智能化检索与分析', '04 · AI search and analysis']
};
export const story = [
  { id: 'intro', mode: 'memory', section: ['你可能也有这样的阅读记忆', 'A familiar moment after reading'],
    title: ['明明读过，却想不起是哪一篇。', 'You read it. But which paper was it?'],
    kicker: ['标题忘了，方法细节也模糊了。', 'The title is gone. The method is hazy.'],
    beats: [
      { visual: 'forget', zh: '读过的论文，标题和方法都模糊了。脑海里，只剩几个印象。', en: 'You read the paper, but the title and method have faded. Just a few impressions remain.' },
      { visual: 'remember', zh: '好像是智能体的优化，似乎关于 OPD 算法，可能是某个团队出品。', en: 'Something about agent optimization. Perhaps the OPD algorithm. Maybe a paper from a particular team.' }
    ] },
  { id: 'recall', mode: 'recall', section: ['这就是 Paper_Mind 的标签系统', 'How Paper_Mind uses tags'],
    title: ['一篇论文，由多个标签共同描述。', 'One paper. Several tags.'],
    kicker: ['研究方向、方法、团队，都可以成为同一篇论文的线索。', 'Direction, method and team: different clues to the same paper.'],
    beats: [
      { visual: 'papers', zh: 'Paper Mind 用多个标签描述同一篇论文。研究方向、方法、团队，都是线索。', en: 'Paper Mind describes one paper with several tags. Its research direction, method and team are all clues.' }
    ] },
  { id: 'overview', mode: 'pillars', section: ['Paper_Mind 的四块功能', 'What Paper_Mind does'],
    title: ['四块功能，并列可用。', 'Four parts, side by side.'],
    kicker: ['前三块不需要模型；第四块接入你选择的大模型。', 'The first three need no model. The fourth uses the model you choose.'],
    note: ['功能总览 · 下面按这四块依次演示', 'Overview · The tour follows these four parts'],
    beats: [
      { zh: 'Paper Mind 分四块：任意网页划线笔记，按标签收藏网页与论文，按标签回顾，以及智能化检索与分析。', en: 'Paper Mind has four parts: highlights and notes on any web page, saving pages and papers by tags, reviewing by tags, and AI search and analysis.' }
    ] },
  { id: 'highlight', mode: 'manager', section: PART.notes,
    title: ['读到要紧处，就划下来。', 'Mark what matters as you read.'], note: PAGE_NOTE,
    beats: [
      { address: ARTICLE, headline: ['按页开启，平时不打扰。', 'Off until you turn it on.'], zh: '第一块，任意网页划线笔记：点 Paper Mind 图标，为这一页打开划线笔记，不打开就不打扰。', en: 'First, highlights and notes on any web page: click the Paper Mind icon to turn them on for this page. Until then, they stay out of the way.' },
      { address: ARTICLE, headline: ['选中文字，五种颜色各有含义。', 'Select text. Five colors, five meanings.'], zh: '选中文字，五种颜色分别标出重点、方法、数据、存疑和灵感。', en: 'Select text, and five colors mark key points, methods, results, doubts and ideas.' },
      { address: ARTICLE, headline: ['笔记像批注一样，排在正文两侧。', 'Notes sit in the margins, like comments.'], zh: '笔记像批注一样排在正文两侧；下次打开，高亮还在原来的位置。', en: 'Notes sit in the margins like comments, and your highlights are still there next time.' },
      { headline: ['全库的高亮，按文章汇总。', 'Every highlight, gathered by article.'], note: ['示例论文库 · PDF 与 alphaXiv 笔记为示例数据 · 只存在本机', 'Demo library · PDF and alphaXiv notes are sample data · Stored locally'], zh: '没收藏的页面也能划。所有高亮按文章汇总到笔记页，还能同步 alphaXiv 笔记。', en: 'Pages you have not saved can be highlighted too, and every highlight gathers by article on the Notes page, with alphaXiv notes synced in.', say: { zh: '没收藏的页面也能划。所有高亮按文章汇总到笔记页，还能同步 alpha archive 笔记。', en: 'Pages you have not saved can be highlighted too, and every highlight gathers by article on the Notes page, with alpha archive notes synced in.' } }
    ] },
  { id: 'capture', mode: 'popup', section: PART.save,
    title: ['论文的信息，\n和你的理解。', 'The paper’s details.\nYour own insight.'],
    kicker: ['为同一篇论文，留下多个角度的描述。', 'Keep several ways to recognize the same paper.'],
    chips: [['作者 · 年份 · 发表出处', '多个标签共同描述', '一句话记住它'], ['Authors · Year · Venue', 'Several tags per paper', 'A one-line memory']],
    beats: [
      { zh: '第二块，按标签收藏：作者、年份和出处自动带入，缺失的信息还能按论文编号补全。', en: 'Second, saving by tags: authors, year and venue come in automatically, and missing details can be filled in from the paper’s identifier.' },
      { headline: ['给同一篇论文，\n选上多个标签。', 'One paper.\nMore than one tag.'], zh: '再给同一篇论文选上多个标签。这里既是智能体优化，也关注评估与可靠性。', en: 'Give this paper several tags. This example is about both agent optimization and evaluation.' },
      { headline: ['再用一句话，\n记住为什么关注它。', 'One sentence.\nWhy it matters to you.'], zh: '再用一句话，留下你当时关注它的理由。刚才划的高亮，也会一起挂到这篇论文下。', en: 'Add one sentence about why it mattered to you. The highlights you made come along with the paper.' }
    ] },
  { id: 'organize', mode: 'manager', section: PART.save,
    title: ['一篇论文，相关材料放在一起。', 'One paper, with its supporting material.'],
    beats: [
      { zh: '相关解读、剪藏正文和高亮笔记，都归在同一篇论文里，回看时一目了然。', en: 'Commentary, saved article text and highlights all stay with the same paper, ready when you come back.' }
    ] },
  { id: 'search', mode: 'manager', section: PART.review,
    title: ['不记得标题，就从概念开始。', 'No title? Start with an idea.'],
    beats: [
      { zh: '第三块，按标签回顾：只记得智能体优化，就从这个概念找到已有标签。', en: 'Third, reviewing by tags: if you only remember agent optimization, start there to find an existing tag.' },
      { headline: ['一个标签，先找到相关的一组。', 'One tag finds a group of papers.'], result: ['9 篇 → 3 篇', '9 papers → 3'], zh: '选中这个标签，先找到三篇相关论文。系统会提示还能怎样缩小范围。', en: 'That tag finds three related papers. Suggestions show which clue can narrow them further.' },
      { headline: ['同时包含两个标签，范围更小。', 'Both tags together narrow the results.'], result: ['3 篇 → 2 篇', '3 papers → 2'], zh: '再选评估与可靠性，只看同时包含两个标签的论文，就剩两篇。', en: 'Add evaluation. Only papers with both tags remain: two papers.' },
      { headline: ['当时的那句话，让你认出它。', 'Your own words help you recognize it.'], result: ['2 篇 → 1 篇', '2 papers → 1'], zh: '再搜一点记得的内容，看到当时那句话和命中笔记：对，就是这篇。', en: 'Search a remembered phrase. Your own sentence and matching notes make it clear: that is the one.' }
    ] },
  { id: 'discovery', mode: 'manager', section: PART.review,
    title: ['顺着标签，看清一个方向。', 'Follow tags across a direction.'],
    beats: [
      { headline: ['一个标签关联多篇，一篇论文也有多标签。', 'Tags connect papers in more than one way.'], zh: '标签映射还能看到：一个标签关联多篇论文，一篇论文也有多个标签。', en: 'The map shows both sides: one tag can link many papers, and one paper can have several tags.' }
    ] },
  { id: 'topics', mode: 'manager', section: PART.review,
    title: ['把一组标签，变成持续更新的清单。', 'Turn a tag combination into a living list.'],
    beats: [
      { zh: '用包含和排除标签组成主题包，自动汇集相关论文，为下一次组会做准备。', en: 'Topic packs use inclusion and exclusion tags to collect relevant papers automatically for your next reading group.' }
    ] },
  { id: 'aisearch', mode: 'manager', section: PART.ai,
    title: ['想不起关键词，就描述印象。', 'No keywords? Describe what you remember.'], note: MODEL_NOTE,
    beats: [
      { headline: ['AI 找论文：给出候选和理由。', 'AI paper search: candidates with reasons.'], result: ['“回答之前先核对证据的方法”', '“check evidence before answering”'], zh: '第四块，智能化检索与分析：直接描述印象，大模型从论文库里找出相关论文，并说明理由。', en: 'Fourth, AI search and analysis: describe what you remember, and the model finds related papers in your library and explains why.' }
    ] },
  { id: 'analysis', mode: 'manager', section: PART.ai,
    title: ['一个方向的论文，放在一起比较。', 'Compare the papers in one direction.'], note: MODEL_NOTE,
    beats: [
      { headline: ['设计空间图：离得越近，思路越接近。', 'Closer on the chart, closer in design.'], zh: '专题分析比较同一标签下论文的设计理念：在图上离得越近，思路越接近。', en: 'Topic analysis compares the design thinking of papers under one tag. Closer on the chart means closer in design.' },
      { headline: ['对照表：同色就是同一种选择。', 'Same color, same design choice.'], zh: '对照表里，同色就是同一种设计选择，分歧在哪一眼可见。', en: 'In the design matrix, the same color means the same design choice, so differences stand out.' }
    ] },
  { id: 'explore', mode: 'manager', section: PART.ai,
    title: ['把不同标签的理念，组合成新想法。', 'Combine principles from different tags.'], note: MODEL_NOTE,
    beats: [
      { headline: ['融合图：每个想法借用了哪些理念。', 'The fusion map shows what each idea borrows.'], zh: '深度探索把两到四个标签的设计理念交叉融合，融合图标出每个想法借用了哪些理念。', en: 'Deep exploration fuses the design principles of two to four tags. The fusion map shows which principles each idea borrows.' },
      { headline: ['每个想法，都能拿去验证。', 'Every idea comes with a test.'], zh: '每个想法都说明怎样融合、要检验什么假设，还能继续和研究智能体讨论。', en: 'Each idea explains how the principles combine and what to test, and you can keep discussing it with your research agent.' }
    ] },
  { id: 'models', mode: 'manager', section: ['另外 · 选择你习惯的模型', 'Also · Use the models you prefer'],
    title: ['Claude Code · Codex · 兼容 API', 'Claude Code · Codex · Compatible APIs'],
    beats: [
      { zh: '接入本机的 Claude Code 或 Codex，自选模型与思考强度；也可以用兼容的模型 API。', en: 'Connect Claude Code or Codex on your machine with your choice of model and effort, or use a compatible model API.', say: { zh: '接入本机的克劳德 Code 或 Codex，自选模型与思考强度；也可以用兼容的模型 API。' } }
    ] },
  { id: 'data', mode: 'manager', section: ['另外 · 轻量使用，数据在本地', 'Also · Lightweight, with local control'],
    title: ['无需注册，论文库留在本地。', 'No sign-up. Your library stays local.'],
    beats: [
      { zh: '无需注册，基础功能不用模型；论文库留在本地，支持中英文界面、深色模式和自动备份。', en: 'No sign-up, and the basics need no model. Your library stays local, with two languages, dark mode and automatic backups.' }
    ] },
  { id: 'outro', mode: 'outro', section: ['Paper_Mind', 'Paper_Mind'],
    title: ['通过脑海中的标签，\n找到你的论文。', 'Remember an idea.\nFind your paper.'],
    kicker: ['划线笔记 · 按标签收藏 · 按标签回顾 · 智能化检索　｜　开源 · 轻量', 'Highlight · Save by tags · Review by tags · AI search  |  Open source · Lightweight'],
    beats: [
      { zh: 'Paper Mind：任意网页划线笔记，按标签收藏与回顾，再用智能检索读懂一个方向。开源，轻量，从下一篇开始。', en: 'Paper Mind. Highlight any page, save and review papers by tags, and let AI help you understand a field. Open source and lightweight.' }
    ] }
];
