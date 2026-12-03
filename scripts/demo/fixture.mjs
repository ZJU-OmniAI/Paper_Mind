// Isolated, synthetic data for documentation screenshots and the feature video.
// The adapter below stands in for the extension runtime: chrome.storage is an
// in-memory object, and messages the background service worker would handle
// (highlights from the page script, popup ↔ page script) call the same
// storage.js functions directly. Nothing leaves the browser context.
export async function installDemo(context, language, origin, { overview = false } = {}) {
  await context.addInitScript(({ language, origin, overview }) => {
    localStorage.setItem('paperTagLanguage', language);
    localStorage.setItem('tagLibraryView', 'flat');
    const text = (zh, en) => language === 'zh' ? zh : en;
    const date = '2026-09-09T08:00:00.000Z';
    const entries = [
      ['rag', '检索增强生成', 'Retrieval-augmented generation', ['RAG'], '研究如何将外部知识引入语言模型的生成过程。适用于检索、知识整合与回答溯源；纯检索排序或模型预训练不单独归入此标签。', 'How external knowledge supports language generation. Covers retrieval, knowledge integration and answer grounding; excludes standalone retrieval ranking and pretraining.'],
      ['eval', '评估与可靠性', 'Evaluation', ['evaluation', 'faithfulness'], '关注模型输出是否正确、可验证、值得信赖。包括事实一致性、幻觉检测与评估方法；区别于单纯提升任务得分的训练技术。', 'Whether model outputs are correct, verifiable and dependable. Covers factual consistency, hallucination detection and evaluation methods.'],
      ['agent', '智能体', 'Agents', ['agent', 'tool use'], '关注能调用工具、规划步骤并与环境交互的语言模型系统，适用于任务分解、工具选择和执行反馈。', 'Language model systems that plan, use tools and interact with an environment. Covers task decomposition, tool selection and execution feedback.'],
      ['multi', '多模态', 'Multimodal learning', ['multimodal'], '研究文本、图像等不同模态之间的理解和信息融合，用于跨模态表示、视觉问答与图文检索。', 'Understanding and combining text, images and other modalities, including cross-modal representations and visual question answering.'],
      ['long', '长上下文', 'Long context', ['long context'], '关注模型如何利用长文档中的信息，涉及上下文窗口、信息定位、跨段落推理与长文档问答。', 'How models use information in long documents, including context windows, information localization and reasoning across passages.'],
      ['efficient', '高效训练', 'Efficient training', ['PEFT', 'LoRA'], '在计算或参数预算有限时适配模型，关注参数高效微调、低秩适配和训练资源利用。', 'Adapting models under limited compute or parameter budgets, including parameter-efficient tuning and low-rank adaptation.']
    ];
    const tags = entries.map(([id, zh, en, aliases, descZh, descEn]) => ({ id, name: text(zh, en), aliases, description: text(descZh, descEn), descriptionStatus: 'ready', descriptionProvider: 'Preview', descriptionModel: text('示例说明', 'Demo text'), descriptionUpdatedAt: date, paperIds: [], createdAt: date, updatedAt: date }));
    const rows = [
      ['Grounded Answers with Retrieval-Augmented Generation', ['rag', 'eval'], '比较不同检索策略对回答事实一致性的影响，将检索命中率与生成可信度分开评估。', 'Compare retrieval strategies through answer faithfulness, separating retrieval quality from generation reliability.', 4.5],
      ['When Retrieved Evidence Disagrees', ['rag', 'eval'], '研究外部知识相互冲突时，模型如何识别证据差异、表达不确定性，并给出可追溯的回答。', 'Study how models handle conflicting retrieved evidence, express uncertainty and produce traceable answers.', 4],
      ['Tool Selection for Research Agents', ['agent', 'eval'], '将检索、阅读与归纳拆解为工具步骤，评估研究任务中的规划质量和执行反馈。', 'Break research into retrieval, reading and synthesis steps, with evaluation of planning and execution feedback.', 4],
      ['Visual Evidence in Scientific Question Answering', ['multi'], '结合论文图表与文本段落回答研究问题，分析视觉证据能否补充仅靠文字检索得到的信息。', 'Combine figures and passages to answer scientific questions using visual evidence alongside retrieved text.', 3.5],
      ['Finding Evidence in Long Documents', ['long'], '探索长文档中关键信息的定位与引用方式，比较完整上下文和分段检索的效果。', 'Explore evidence localization and citation in long documents, comparing full-context reading with passage retrieval.', 4],
      ['Adapting Language Models on a Small Budget', ['efficient'], '用少量可训练参数适配领域任务，记录效果、资源开销与可复现的训练设置。', 'Adapt models with a small number of trainable parameters and compare quality, compute cost and reproducibility.', 3.5],
      ['A Reading Note Worth Revisiting', [], '先保留一个值得继续追问的问题，下一次整理时再确定它属于哪个研究方向。', 'Save a question worth revisiting and decide where it belongs during the next review.', 3],
      ['Planning with Feedback from Tools', ['agent'], '把工具执行结果反馈给模型，分析多步任务中的失败恢复与计划修正。', 'Use tool feedback to study failure recovery and plan revision in multi-step tasks.', 4]
    ];
    const papers = rows.map(([title, tagIds, zh, en, valueScore], i) => ({ id: `paper-${i}`, title, abstract: text(zh, en), conversation: text('阅读笔记：关注适用场景、评估设计和下一步可验证的问题。', 'Reading note: focus on scope, evaluation design and the next question to test.'), tagIds, valueScore, citationCount: null, citationStatus: 'notfound', citationUpdatedAt: new Date().toISOString(), createdAt: date, updatedAt: date }));
    let config = { provider: 'qwen', autoDescribeTags: false };
    if (overview) {
      const agentTag=tags.find(tag=>tag.id==='agent');
      agentTag.name=text('智能体优化','Agent optimization');
      agentTag.aliases.push('agent optimization','智能体优化');
      agentTag.description=text('关注智能体的规划、工具使用和执行反馈如何改进，适用于任务分解、工具选择、证据检查和计划修正。','Improving agent planning, tool use and execution feedback. Covers task decomposition, tool selection, evidence checks and plan revision.');
      papers[0].abstract = 'Compare retrieval strategies through answer faithfulness, separating retrieval quality from generation reliability.';
      papers[0].abstractZh = '比较不同检索策略对回答事实一致性的影响，将检索质量与生成可信度分开评估。（示例译文）';
      papers[0].abstractZhModel = 'Demo translation';
      papers[1].abstract = 'Study how models handle conflicting retrieved evidence, express uncertainty and produce traceable answers.';
      papers[1].abstractZh = '研究模型如何处理相互冲突的检索证据、表达不确定性，并给出可追溯的回答。（示例译文）';
      papers[1].abstractZhModel = 'Demo translation';
      papers[0].memory = text('检索质量与回答可信度，需要分开评估。', 'Evaluate retrieval quality separately from answer reliability.');
      // Paper-specific reading notes give the topic analysis and the fusion
      // something concrete to quote. They avoid the phrase the recall demo searches for.
      papers[0].conversation = text('阅读笔记：先单独衡量检索命中，再看回答是否忠实于证据；两者混在一起会掩盖问题。', 'Reading note: measure retrieval hits on their own, then check whether answers stay faithful to the evidence; mixing the two hides failures.');
      papers[1].conversation = text('阅读笔记：证据冲突时，模型应标出分歧并降低把握，而不是挑一个来源直接回答。', 'Reading note: when sources conflict, the model should flag the disagreement and lower its confidence instead of silently picking one.');
      papers[2].conversation = text('阅读笔记：每次工具调用后记录执行反馈，规划失败时按反馈改计划。', 'Reading note: log execution feedback after every tool call and revise the plan when a step fails.');
      papers[7].conversation = text('阅读笔记：失败恢复靠把工具报错原样交回模型，再让它重写下一步。', 'Reading note: recovery works by handing the raw tool error back to the model and letting it rewrite the next step.');
      papers[0].links = [{id:'demo-resource',title:text('补充实验与阅读记录', 'Supplementary experiments and notes'),url:'https://example.org/research/grounded-answers/notes',createdAt:date}];
      papers[0].clips = [
        {id:'demo-reading',title:text('方法解读：证据如何支撑回答', 'Commentary: how evidence supports answers'),sourceUrl:'https://example.org/commentary/evidence',siteName:'Demo reading notes',markdown:text('## 方法概览\n\n将检索过程与生成过程分开评估，观察证据是否能够支撑回答。\n\n- 检查来源的相关性\n- 比较结论的一致性\n- 记录值得继续验证的问题', '## Method overview\n\nEvaluate retrieval and generation separately to see whether the evidence supports the answer.\n\n- Check source relevance\n- Compare consistency\n- Keep questions for the next reading'),imageCount:0,createdAt:date},
        {id:'demo-discussion',title:text('组会讨论：适用范围与局限', 'Reading group: scope and limitations'),sourceUrl:'https://example.org/discussion/evidence',siteName:'Demo reading group',markdown:text('## 讨论要点\n\n关注冲突证据、任务边界，以及下一次实验需要控制的变量。', '## Discussion notes\n\nConsider conflicting evidence, task boundaries, and variables to control in the next experiment.'),imageCount:0,createdAt:date}
      ];
      // A compatible-API backend pointed at a reserved demo host. Requests to it
      // are answered by the recording script with prewritten examples.
      config = { provider: 'custom', customBaseUrl: 'https://api.example.com/v1', customModel: 'demo-model', customKey: '', customJsonMode: false, autoDescribeTags: false, autoPaperGraphs: false };
    }
    const topicPacks = [
      { id: 'pack-rag', name: text('更可信的 RAG', 'Trustworthy RAG'), description: text('同时关注检索增强生成与可靠性评估，整理下一次组会要讨论的方法。', 'Retrieval-augmented generation and reliability evaluation for the next reading group.'), includeTagIds: ['rag', 'eval'], excludeTagIds: ['agent'], matchMode: 'all', createdAt: date, updatedAt: date },
      { id: 'pack-agent', name: text('能完成任务的智能体', 'Agents that finish tasks'), description: text('围绕工具调用与执行反馈积累可复用的方法。', 'Methods for tool use, planning and execution feedback.'), includeTagIds: ['agent'], excludeTagIds: [], matchMode: 'any', createdAt: date, updatedAt: date }
    ];

    // Pages of one recording share one extension storage, like a real extension.
    const isTop = window.top === window;
    let shared = null;
    try { if (!isTop) shared = window.top.__pmDemoValues || null; } catch { shared = null; }
    const values = shared || { paperTagStore: { papers, tags, topicPacks }, paperTagConfig: config };
    if (isTop) window.__pmDemoValues = values;
    const keyList = keys => keys == null ? Object.keys(values) : typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
    const changeListeners = [];
    const emitChanges = changes => { if (!Object.keys(changes).length) return; for (const listener of changeListeners) { try { listener(structuredClone(changes), 'local'); } catch {} } };
    const local = {
      async get(keys) {
        const defaults = keys && typeof keys === 'object' && !Array.isArray(keys) ? keys : {};
        return Object.fromEntries(keyList(keys).map(key => [key, structuredClone(values[key] ?? defaults[key])]));
      },
      async set(data) {
        const changes = {};
        for (const [key, value] of Object.entries(data || {})) changes[key] = { oldValue: values[key], newValue: structuredClone(value) };
        Object.assign(values, structuredClone(data));
        emitChanges(changes);
      },
      async remove(keys) {
        const changes = {};
        for (const key of keyList(keys)) { if (key in values) changes[key] = { oldValue: values[key] }; delete values[key]; }
        emitChanges(changes);
      }
    };

    // The page script of a demo article plays the content script's role.
    const contentPage = /^\/(research|commentary|blog)\//.test(location.pathname);
    if (contentPage) {
      try { window.top.__pmContentListeners = []; } catch {}
      window.addEventListener('pagehide', () => { try { window.top.__pmContentListeners = []; } catch {} });
    }
    const messageListeners = [];
    // Mirrors background.js handleAnnotationMessage for the web surface.
    async function annotationMessage(message) {
      const S = await import(`${origin}/storage.js`);
      const surface = 'web', action = message.action;
      if (action === 'ping') return { name: 'Paper_Mind', version: 'demo' };
      if (action === 'lookup') return { annotations: (await S.lookupAnnotations(message.docKeys)).filter(row => row.surface === surface), focusId: '' };
      if (action === 'create') return { annotation: await S.createAnnotation({ ...(message.annotation || {}), surface }) };
      if (action === 'update') return { annotation: await S.updateAnnotation(message.id, { note: message.note, color: message.color }, { surface }) };
      if (action === 'delete') return S.deleteAnnotation(message.id, { surface });
      if (action === 'page-status') return S.annotationPageStatus({ docKeys: message.docKeys, url: message.url, canonicalUrl: message.canonicalUrl, arxivId: message.arxivId, surface });
      if (action === 'settings') return { settings: await S.readAnnotationSettings() };
      if (action === 'set-note-display') return { settings: await S.setNoteDisplay(message.noteDisplay) };
      if (action === 'page-enabled') return { enabled: await S.pageNotesEnabled(message.docKeys) };
      if (action === 'set-page-notes') return S.setPageNotes(message.docKeys, Boolean(message.on));
      if (action === 'open-popup' || action === 'open-paper') return {};
      throw new Error(`Unknown action: ${action}`);
    }
    async function runtimeMessage(message) {
      if (message?.type === 'pm-annot') {
        try { return { ok: true, ...((await annotationMessage(message)) || {}) }; }
        catch (error) { return { ok: false, error: error?.message || String(error) }; }
      }
      return undefined;
    }
    window.__pmEmit = message => { for (const listener of messageListeners) { try { listener(message, { id: 'readme-demo' }, () => {}); } catch {} } };
    window.chrome = {
      i18n: { getUILanguage: () => language === 'en' ? 'en-US' : 'zh-CN', getMessage: () => '' },
      storage: { local, onChanged: { addListener: listener => changeListeners.push(listener), removeListener: listener => { const index = changeListeners.indexOf(listener); if (index >= 0) changeListeners.splice(index, 1); } } },
      runtime: {
        id: 'readme-demo', lastError: undefined, getURL: p => `${origin}/${p}`, getManifest: () => ({ version: 'demo' }),
        sendMessage(message, callback) {
          const reply = runtimeMessage(message);
          if (typeof callback === 'function') { reply.then(result => callback(result)); return undefined; }
          return reply;
        },
        onMessage: { addListener(listener) { messageListeners.push(listener); if (contentPage) { try { window.top.__pmContentListeners.push(listener); } catch {} } } },
        async getContexts() { return []; }
      },
      tabs: {
        async query() { return [{ id: 1, windowId: 1, title: 'Reading Papers with Evidence-Aware Agents', url: 'https://example.org/research/evidence-aware-agents' }]; },
        async create({ url }) { location.assign(url); },
        // Delivers popup → page-script messages to the demo article, if one is open.
        sendMessage(_tabId, message) {
          let listeners = [];
          try { listeners = window.top.__pmContentListeners || []; } catch { listeners = []; }
          if (!listeners.length) return Promise.reject(new Error('Could not establish connection. Receiving end does not exist.'));
          return new Promise(resolve => {
            let done = false, waiting = false;
            const respond = value => { if (!done) { done = true; resolve(value); } };
            for (const listener of listeners) { try { if (listener(message, { id: 'readme-demo', tab: { id: 1 } }, respond) === true) waiting = true; } catch {} }
            if (!waiting) setTimeout(() => respond(undefined), 0);
          });
        }
      },
      scripting: { async insertCSS() {}, async executeScript({ func }) { if (!func) return [{ result: undefined }]; return [{ result: func.name === 'pageClipExtractor' ? { ok: false } : { title: 'Reading Papers with Evidence-Aware Agents', description: text('探索研究型智能体如何收集证据、比较观点，并将每一步结论关联到可追溯的来源。', 'Explore how research agents gather evidence, compare claims and connect each conclusion to a traceable source.'), authors: ['Alex Chen', 'Morgan Lee'], year: '2026', venue: text('研究方法研讨会（示例）', 'Research Methods Workshop (demo)'), selectedText: text('值得关注：工具调用之后，如何验证收集到的证据？', 'Question to revisit: how should an agent verify evidence after using a tool?') } }]; } }
    };
  }, { language, origin, overview });
}
