// A synthetic paper page for the highlighting demo. It is served at the demo
// paper's own address, so the saved record and its highlights share one page.
export const ARTICLE_PATH = '/research/evidence-aware-agents';

const copy = {
  zh: {
    lang: 'zh-CN', site: 'example.org · 研究方法研讨会 2026（示例论文）',
    subtitle: '让智能体先核验证据，再回答论文问题', venue: '研究方法研讨会 2026（示例）',
    abstractLabel: '摘要', abstract: '探索研究型智能体如何收集证据、比较观点，并将每一步结论关联到可追溯的来源。',
    sections: [
      ['1　引言', [
        '研究型智能体回答论文问题时，往往直接采信工具返回的内容。检索结果可能不完整，阅读工具也可能截断长段落，这些错误会一路传到最终答案里。',
        '本文提出“先核验、再回答”的工作流：智能体每次调用工具后，先检查返回的证据是否足够、是否相互矛盾，再决定继续检索还是开始作答。'
      ]],
      ['2　方法', [
        '一次回答被拆成三个阶段：收集证据、比较观点、生成带出处的结论。每条结论都附上原文位置，读者可以一键回到来源核对。',
        '初步实验中，核验步骤减少了没有依据的回答，代价是每个问题平均多一次工具调用。证据相互冲突时该如何表达不确定性，仍是一个开放问题。'
      ]]
    ],
    footer: '示例页面，内容为演示用合成文本。'
  },
  en: {
    lang: 'en', site: 'example.org · Research Methods Workshop 2026 (demo paper)',
    subtitle: 'Check the evidence first, then answer questions about a paper', venue: 'Research Methods Workshop 2026 (demo)',
    abstractLabel: 'Abstract', abstract: 'Explore how research agents gather evidence, compare claims and connect each conclusion to a traceable source.',
    sections: [
      ['1  Introduction', [
        'When research agents answer questions about a paper, they often trust whatever a tool returns. Search results can be incomplete and reading tools may cut long passages, so errors flow straight into the final answer.',
        'We propose a check-then-answer workflow: after every tool call, the agent first checks whether the returned evidence is sufficient and consistent, then decides whether to keep searching or start answering.'
      ]],
      ['2  Method', [
        'Each answer is split into three stages: gathering evidence, comparing claims and writing conclusions with sources. Every conclusion links to its passage in the original text, so readers can verify it in one click.',
        'In preliminary runs, the checking step reduced unsupported answers at the cost of about one extra tool call per question. How to express uncertainty when sources conflict remains an open question.'
      ]]
    ],
    footer: 'Demo page with synthetic text.'
  }
};

// Passages the recording highlights, with the color and note for each.
export const articleHighlights = {
  zh: [
    { text: '先检查返回的证据是否足够、是否相互矛盾，再决定继续检索还是开始作答', color: 'green', note: '和组会讨论的思路一致：核验放在作答之前。' },
    { text: '每条结论都附上原文位置', color: 'yellow' },
    { text: '每个问题平均多一次工具调用', color: 'red', note: '多一次调用值不值？要看任务难度。' },
    { text: '证据相互冲突时该如何表达不确定性', color: 'purple', note: '可以对照 When Retrieved Evidence Disagrees 的做法。' }
  ],
  en: [
    { text: 'checks whether the returned evidence is sufficient and consistent, then decides whether to keep searching or start answering', color: 'green', note: 'Matches our reading-group idea: verify before answering.' },
    { text: 'Every conclusion links to its passage in the original text', color: 'yellow' },
    { text: 'about one extra tool call per question', color: 'red', note: 'Is the extra call worth it? Depends on task difficulty.' },
    { text: 'How to express uncertainty when sources conflict', color: 'purple', note: 'Compare with When Retrieved Evidence Disagrees.' }
  ]
};

const escape = value => String(value).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);

export function articleHtml(language) {
  const c = copy[language === 'en' ? 'en' : 'zh'];
  const serif = language === 'en' ? 'Charter, "Iowan Old Style", Georgia, serif' : '"PingFang SC", -apple-system, sans-serif';
  const sections = c.sections.map(([heading, paragraphs]) => `<h2>${escape(heading)}</h2>${paragraphs.map(p => `<p>${escape(p)}</p>`).join('')}`).join('');
  return `<!doctype html><html lang="${c.lang}"><head><meta charset="utf-8"><title>Reading Papers with Evidence-Aware Agents</title>
<link rel="canonical" href="https://example.org${ARTICLE_PATH}">
<style>
*{box-sizing:border-box}html{background:#fbfaf7}body{margin:0;color:#23292f;font:18px/1.8 ${serif}}
.site{position:sticky;top:0;z-index:2;height:44px;display:flex;align-items:center;gap:12px;padding:0 28px;background:#fffdfa;border-bottom:1px solid #ebe6dc;font:13px/1 -apple-system,"PingFang SC",sans-serif;color:#7a7368;letter-spacing:.3px}
.site b{width:10px;height:10px;border-radius:50%;background:#b8a37c;display:inline-block}
main{max-width:760px;margin:0 auto;padding:34px 0 220px}
.kicker{font:13px/1.4 -apple-system,"PingFang SC",sans-serif;letter-spacing:1.6px;color:#9a8a6a;text-transform:uppercase;margin:0 0 10px}
h1{font-size:36px;line-height:1.22;margin:0 0 8px;letter-spacing:-.5px;color:#1c232a}
.subtitle{font-size:20px;color:#5d646c;margin:0 0 14px}
.authors{font:15px/1.5 -apple-system,"PingFang SC",sans-serif;color:#4f5962;margin:0 0 24px}.authors span{color:#9aa1a8}
.abstract{background:#f3efe6;border-radius:10px;padding:16px 22px;margin:0 0 26px;font-size:17px}
.abstract strong{font:600 13px/1 -apple-system,"PingFang SC",sans-serif;letter-spacing:1px;color:#8c7a57;margin-right:10px}
h2{font-size:22px;margin:30px 0 10px;color:#1c232a}p{margin:0 0 16px}
::selection{background:#bcd8ff}
footer{max-width:760px;margin:0 auto;font:12px/1.5 -apple-system,"PingFang SC",sans-serif;color:#a29b8f;padding-bottom:40px}
</style></head><body>
<div class="site"><b></b>${escape(c.site)}</div>
<main><p class="kicker">${escape(c.venue)}</p><h1>Reading Papers with Evidence-Aware Agents</h1><p class="subtitle">${escape(c.subtitle)}</p>
<p class="authors">Alex Chen <span>·</span> Morgan Lee <span>·</span> 2026</p>
<div class="abstract"><strong>${escape(c.abstractLabel)}</strong>${escape(c.abstract)}</div>
<article>${sections}</article></main><footer>${escape(c.footer)}</footer></body></html>`;
}
