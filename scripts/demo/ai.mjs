// Prewritten model replies for the feature video. The recording answers the
// extension's real model requests with these examples, so topic analysis and
// deep exploration run through the application's own validation and rendering.
// Every quote is looked up in the request's saved source text, never invented.

const TITLES = {
  grounded: 'Grounded Answers with Retrieval-Augmented Generation',
  conflict: 'When Retrieved Evidence Disagrees',
  tools: 'Tool Selection for Research Agents',
  reading: 'Reading Papers with Evidence-Aware Agents',
  planning: 'Planning with Feedback from Tools'
};
const keyOf = title => Object.keys(TITLES).find(key => TITLES[key] === title);

// Phrases worth quoting, tried in order against the paper's saved text.
const QUOTES = {
  grounded: ['先单独衡量检索命中，再看回答是否忠实于证据', 'measure retrieval hits on their own, then check whether answers stay faithful to the evidence', '检索质量与回答可信度，需要分开评估', 'Evaluate retrieval quality separately from answer reliability', 'separating retrieval quality from generation reliability'],
  conflict: ['证据冲突时，模型应标出分歧并降低把握', 'flag the disagreement and lower its confidence instead of silently picking one', 'express uncertainty and produce traceable answers'],
  tools: ['每次工具调用后记录执行反馈，规划失败时按反馈改计划', 'log execution feedback after every tool call and revise the plan when a step fails', 'with evaluation of planning and execution feedback', '评估研究任务中的规划质量和执行反馈'],
  reading: ['先验证工具返回的证据，再让智能体回答论文问题', 'Verify tool evidence before an agent answers questions about a paper', '将每一步结论关联到可追溯的来源', 'connect each conclusion to a traceable source'],
  planning: ['把工具执行结果反馈给模型，分析多步任务中的失败恢复与计划修正', 'Use tool feedback to study failure recovery and plan revision in multi-step tasks', '把工具报错原样交回模型', 'handing the raw tool error back to the model']
};

function findQuotes(key, texts, limit = 2) {
  const found = [];
  for (const phrase of QUOTES[key] || []) if (texts.some(text => text.includes(phrase)) && !found.includes(phrase)) found.push(phrase);
  if (!found.length) {
    const first = texts.find(text => text && text.replace(/[^\p{L}\p{N}]/gu, '').length >= 8) || '';
    if (first) found.push(first.slice(0, Math.min(first.length, 90)));
  }
  return found.slice(0, limit);
}

const PROFILES = {
  zh: {
    grounded: { researchQuestion: '检索做得好，回答就一定可信吗？如何把检索质量与回答可信度分开衡量。', approach: '比较多种检索策略，分别评估检索命中与回答的事实一致性。', mechanism: '先单独衡量检索命中，再检查回答是否忠实于检索到的证据，两步各自给出结果。', distinctiveChoice: '把“检索质量”和“生成可信度”拆成两个独立的评估维度。', tradeoffs: '分开评估更容易定位问题，但需要两套评测；材料未提供具体数据集和指标。', personalTake: '笔记认为两者混在一起会掩盖问题；记忆句同样强调需要分开评估。', card: { label: '分开评估检索与回答', focus: '检索好，回答就可信吗？', method: '检索命中与回答忠实度分别评估', tradeoff: '定位清楚；评测成本更高', note: '混在一起会掩盖问题' }, diagram: ['检索策略', '检索命中评估', '回答忠实度评估'] },
    conflict: { researchQuestion: '检索到的证据相互冲突时，模型应该怎样作答。', approach: '研究模型识别证据差异、表达不确定性，并给出可追溯回答的方式。', mechanism: '先识别来源之间的分歧，再在回答中标出分歧并降低把握，让每个结论都能追溯到来源。', distinctiveChoice: '把冲突当作需要明确呈现的信息，而不是在来源之间二选一。', tradeoffs: '显式表达不确定性更诚实，但回答可能不够果断；材料未提供评测结果。', personalTake: '笔记强调证据冲突时应标出分歧并降低把握，而不是挑一个来源直接回答。', card: { label: '呈现证据冲突', focus: '来源冲突时怎么回答？', method: '标出分歧，降低把握', tradeoff: '更诚实；不够果断', note: '别只挑一个来源' }, diagram: ['多来源证据', '分歧识别', '带不确定性的回答'] },
    tools: { researchQuestion: '研究型智能体如何选择和串联工具，以及怎样评价规划质量。', approach: '把研究任务拆成检索、阅读与归纳等工具步骤，评估规划质量与执行反馈。', mechanism: '每一步调用一个工具，执行后记录反馈；规划失败时依据反馈修改后续计划。', distinctiveChoice: '在流程层面评估：关注规划与执行反馈，而不只看最终答案。', tradeoffs: '流程评估更细，但需要记录每一步；材料未说明如何核验工具返回的内容。', personalTake: '笔记强调每次工具调用后记录执行反馈，规划失败时按反馈改计划。', card: { label: '工具步骤与反馈', focus: '规划好不好，怎么评？', method: '按步骤调用工具并记录反馈', tradeoff: '评估更细；记录成本高', note: '失败时按反馈改计划' }, diagram: ['任务拆解', '工具调用', '执行反馈'] },
    reading: { researchQuestion: '智能体回答论文问题之前，如何确认工具返回的证据可靠。', approach: '让研究型智能体收集证据、比较观点，并把每一步结论关联到可追溯的来源。', mechanism: '工具调用之后先核验返回的证据，再比较不同来源的观点，最后生成带出处的结论。', distinctiveChoice: '把核验放在作答之前：没有核验的证据不进入回答。', tradeoffs: '先核验能减少无依据的回答，但会增加工具调用；材料未提供完整实验。', personalTake: '记忆句是“先验证工具返回的证据，再回答”；组会笔记关注来源比较与结论可追溯。', card: { label: '先核验，再回答', focus: '工具返回的证据可信吗？', method: '核验 → 比较 → 带出处作答', tradeoff: '更可靠；调用更多', note: '先验证工具返回的证据' }, diagram: ['工具返回证据', '证据核验', '带出处的结论'] }
  },
  en: {
    grounded: { researchQuestion: 'Does good retrieval guarantee a reliable answer? How can retrieval quality and answer reliability be measured separately?', approach: 'Compares retrieval strategies and evaluates retrieval hits and answer faithfulness separately.', mechanism: 'Retrieval hits are measured on their own; answers are then checked for faithfulness to the retrieved evidence, each with its own result.', distinctiveChoice: 'Treats retrieval quality and generation reliability as two independent evaluation axes.', tradeoffs: 'Separate scores make failures easier to locate but need two evaluations; datasets and metrics are not in the saved material.', personalTake: 'The note warns that mixing the two hides failures; the memory sentence also stresses evaluating them separately.', card: { label: 'Retrieval vs. answer', focus: 'Good retrieval, reliable answer?', method: 'Score retrieval and faithfulness apart', tradeoff: 'Clear diagnosis; two evaluations', note: 'Mixing them hides failures' }, diagram: ['Retrieval strategy', 'Retrieval scoring', 'Faithfulness check'] },
    conflict: { researchQuestion: 'How should a model answer when retrieved evidence conflicts?', approach: 'Studies how models notice disagreements, express uncertainty and keep answers traceable.', mechanism: 'Disagreements between sources are detected first; the answer then flags them and lowers its confidence, keeping each claim traceable.', distinctiveChoice: 'Treats conflict as information to surface rather than picking one source.', tradeoffs: 'Stated uncertainty is more honest but less decisive; no evaluation results are in the saved material.', personalTake: 'The note says to flag the disagreement and lower confidence instead of silently picking one source.', card: { label: 'Surfacing conflict', focus: 'Sources disagree — now what?', method: 'Flag conflict, lower confidence', tradeoff: 'More honest; less decisive', note: 'Don’t silently pick one source' }, diagram: ['Multiple sources', 'Conflict detection', 'Hedged answer'] },
    tools: { researchQuestion: 'How should a research agent choose and chain tools, and how is its planning evaluated?', approach: 'Splits research into tool steps for retrieval, reading and synthesis, and evaluates planning and execution feedback.', mechanism: 'Each step calls one tool and records feedback; when planning fails, later steps are revised using that feedback.', distinctiveChoice: 'Evaluates the process, planning and execution feedback, not only the final answer.', tradeoffs: 'Process-level evaluation is finer but requires logging every step; how tool output is verified is not described.', personalTake: 'The note stresses logging feedback after every tool call and revising the plan when a step fails.', card: { label: 'Tool steps & feedback', focus: 'How good is the plan?', method: 'One tool per step, feedback logged', tradeoff: 'Finer evaluation; more logging', note: 'Revise the plan on failure' }, diagram: ['Task breakdown', 'Tool calls', 'Execution feedback'] },
    reading: { researchQuestion: 'Before an agent answers questions about a paper, how can it confirm that tool evidence is reliable?', approach: 'A research agent gathers evidence, compares claims and connects each conclusion to a traceable source.', mechanism: 'Tool output is checked first, claims from different sources are compared, and conclusions are written with their sources.', distinctiveChoice: 'Puts verification before answering: unchecked evidence never enters the answer.', tradeoffs: 'Checking first reduces unsupported answers but adds tool calls; full experiments are not in the saved material.', personalTake: 'The memory sentence says to verify tool evidence before answering; the reading-group note focuses on comparing sources.', card: { label: 'Check, then answer', focus: 'Can tool evidence be trusted?', method: 'Verify → compare → cite', tradeoff: 'More reliable; extra calls', note: 'Verify tool evidence first' }, diagram: ['Tool evidence', 'Evidence check', 'Cited conclusion'] }
  }
};

function profileReply(paper, language) {
  const key = keyOf(paper.title), profile = PROFILES[language][key];
  if (!profile) return null;
  const texts = [paper.notes, paper.memory, paper.abstract, ...(paper.clips || [])].filter(Boolean);
  const evidence = findQuotes(key, texts).map(quote => ({ paperId: paper.paperId, quote }));
  const [input, step, output] = profile.diagram;
  const { diagram, ...fields } = profile;
  return { ...fields, evidence, methodDiagram: { kind: 'structure', nodes: [{ id: 'n1', label: input, role: 'input' }, { id: 'n2', label: step, role: 'component' }, { id: 'n3', label: output, role: 'output' }], edges: [{ from: 'n1', to: 'n2', relation: 'related', evidenceIds: ['e1'] }, { from: 'n2', to: 'n3', relation: 'related', evidenceIds: ['e1'] }] } };
}

function synthesisReply(input, language) {
  const ids = {}, refs = {};
  for (const profile of input.profiles || []) {
    const key = keyOf(profile.title);
    if (key && profile.evidence?.length) { ids[key] = profile.paperId; refs[key] = profile.evidence[0].id; }
  }
  if (!['grounded', 'conflict', 'tools', 'reading'].every(key => ids[key])) return null;
  const { grounded: A, conflict: B, tools: C, reading: D } = ids;
  const ev = (...keys) => keys.map(key => refs[key]);
  const zh = language === 'zh';
  const t = (cn, en) => zh ? cn : en;
  return {
    headline: t('核验放在哪一步，决定了可靠性从哪里来', 'Where verification happens decides where reliability comes from'),
    overview: t('这组论文都在回答“怎样的输出才值得信赖”，但核验的对象和时机不同：两篇关注检索证据本身（分开评估、呈现冲突），两篇关注智能体使用工具的过程（步骤反馈、先核验再回答）。你的笔记更看重“作答之前先核验”。',
      'All four papers ask what makes an output trustworthy, but they check different things at different moments: two examine retrieved evidence itself (separate scoring, surfacing conflict) and two examine how an agent uses tools (step feedback, checking before answering). Your notes lean toward verifying before the answer is written.'),
    commonalities: [{ title: t('把证据质量当作单独的问题', 'Evidence quality is treated as its own problem'), summary: t('证据质量单独把关', 'Evidence checked on its own'), finding: t('四篇都不把“答对”当作唯一目标，而是单独检查支撑答案的证据：分开评估检索、标出冲突、记录工具反馈，或作答前核验。', 'None of the papers treats a correct answer as the only goal; each examines the evidence behind it, by scoring retrieval separately, flagging conflict, logging tool feedback or verifying before answering.'), paperIds: [A, B, C, D], evidenceIds: ev('grounded', 'conflict', 'tools', 'reading') }],
    differences: [
      { dimension: t('核验发生在何时', 'When verification happens'), summary: t('事后评估 vs 事前核验', 'After the fact vs. before answering'), finding: t('有的在结果出来后再评估，有的在作答前就把关证据；时机决定了错误能否在进入答案前被拦下。', 'Some evaluate once results exist; others gate the evidence before answering. Timing decides whether an error can be stopped before it reaches the answer.'), groups: [
        { label: t('事后评估', 'Evaluate afterwards'), paperIds: [A, C], approach: t('答案或步骤完成后，再分别评估检索命中与执行反馈。', 'Retrieval hits and execution feedback are assessed after an answer or step is complete.'), tradeoff: t('便于诊断问题，但错误已经进入结果。', 'Easy to diagnose, but the error has already reached the result.'), methodSummary: t('完成后分项评估', 'Score after completion'), tradeoffSummary: t('好诊断；拦不住错误', 'Diagnoses; cannot block errors') },
        { label: t('事前核验', 'Verify beforehand'), paperIds: [B, D], approach: t('作答前识别冲突或核验工具证据，再决定怎样回答。', 'Conflicts are identified or tool evidence is checked before deciding how to answer.'), tradeoff: t('减少无依据的回答，但增加调用与等待。', 'Fewer unsupported answers, at the cost of extra calls and latency.'), methodSummary: t('作答前把关证据', 'Gate evidence first'), tradeoffSummary: t('更可靠；更多调用', 'More reliable; more calls') }
      ], evidenceIds: ev('grounded', 'tools', 'conflict', 'reading') },
      { dimension: t('证据从哪里来', 'Where the evidence comes from'), summary: t('检索文档 vs 工具结果', 'Retrieved documents vs. tool output'), finding: t('检索增强的两篇核验的是检索到的文档，智能体的两篇核验的是工具执行返回的内容。', 'The retrieval papers verify retrieved documents; the agent papers verify what tool calls return.'), groups: [
        { label: t('检索文档', 'Retrieved documents'), paperIds: [A, B], approach: t('检查检索命中，以及文档之间是否一致。', 'Check retrieval hits and whether documents agree.'), tradeoff: t('聚焦知识来源，较少涉及多步执行。', 'Focused on knowledge sources; little multi-step execution.'), methodSummary: t('核验检索到的文档', 'Check retrieved documents'), tradeoffSummary: t('聚焦来源；单步为主', 'Source-focused; mostly one step') },
        { label: t('工具执行结果', 'Tool output'), paperIds: [C, D], approach: t('检查每次工具调用的返回内容与反馈。', 'Check what each tool call returns and the feedback it produces.'), tradeoff: t('覆盖多步流程，但需要记录每一步。', 'Covers multi-step work but requires logging every step.'), methodSummary: t('核验工具返回内容', 'Check tool returns'), tradeoffSummary: t('覆盖流程；记录成本高', 'Covers the process; more logging') }
      ], evidenceIds: ev('grounded', 'conflict', 'tools', 'reading') },
      { dimension: t('发现问题之后', 'After a problem is found'), summary: t('呈现、修正或继续检索', 'Surface, revise or keep searching'), finding: t('发现证据问题后，有的把分歧写进回答，有的修改计划，有的暂不作答、继续检索。', 'Once evidence looks wrong, one paper writes the disagreement into the answer, one revises the plan, and one keeps searching before answering.'), groups: [
        { label: t('写进回答', 'Write it into the answer'), paperIds: [B], approach: t('标出分歧并降低把握。', 'Flag the disagreement and lower confidence.'), tradeoff: t('诚实，但不够果断。', 'Honest, but less decisive.'), methodSummary: t('标出分歧', 'Flag the conflict'), tradeoffSummary: t('诚实；不够果断', 'Honest; less decisive') },
        { label: t('修改计划', 'Revise the plan'), paperIds: [C], approach: t('按执行反馈改写后续步骤。', 'Rewrite later steps from execution feedback.'), tradeoff: t('能从失败中恢复，但流程变长。', 'Recovers from failures, but runs longer.'), methodSummary: t('按反馈改计划', 'Replan from feedback'), tradeoffSummary: t('能恢复；流程变长', 'Recovers; runs longer') },
        { label: t('核验后再作答', 'Answer after checking'), paperIds: [D], approach: t('证据不足就继续检索，足够之后再回答。', 'Keep searching until the evidence suffices, then answer.'), tradeoff: t('更可靠，但多一次调用。', 'More reliable, but one more call.'), methodSummary: t('不足就继续检索', 'Search until sufficient'), tradeoffSummary: t('更可靠；多一次调用', 'Reliable; one more call') }
      ], evidenceIds: ev('conflict', 'tools', 'reading') }
    ],
    inspirations: [{ title: t('把冲突检测接到工具核验之后', 'Add conflict detection to tool verification'), hypothesis: t('如果智能体在核验工具证据时同时检测来源冲突，并把冲突当作重新检索的信号，可能进一步减少无依据的回答。', 'If an agent also checks tool evidence for conflicting sources and treats conflict as a signal to search again, it may give fewer unsupported answers.'), hypothesisSummary: t('冲突即重查的信号', 'Conflict as a re-search signal'), testSummary: t('固定调用预算，对照有无冲突检测', 'Same call budget, with vs. without conflict checks'), rationale: t('一篇论文呈现冲突，另一篇在作答前核验；你的笔记关注作答前核验，两者可以组合。', 'One paper surfaces conflict and another verifies before answering; your notes favor verifying first, so the two can combine.'), nextStep: t('在同一组论文问题上固定总调用次数，比较“只核验”与“核验 + 冲突检测”的无依据回答比例。', 'On one set of paper questions with a fixed call budget, compare unsupported answers for verification alone versus verification plus conflict detection.'), caveat: t('这是待验证的假设：没有查新，也没有运行实验。', 'A hypothesis to test: no literature search or experiment was run.'), paperIds: [B, D], evidenceIds: ev('conflict', 'reading') }],
    readingPath: [
      { paperId: D, reason: t('先读你收藏的这篇，理解“先核验再回答”。', 'Start with your saved paper to see check-then-answer.') },
      { paperId: A, reason: t('再看如何把检索质量与回答可信度分开衡量。', 'Then see how retrieval and answer reliability are measured apart.') },
      { paperId: B, reason: t('了解证据冲突时如何呈现不确定性。', 'Learn how uncertainty is shown when evidence conflicts.') },
      { paperId: C, reason: t('最后对照流程层面的评估与执行反馈。', 'Finish with process-level evaluation and execution feedback.') }
    ],
    openQuestions: [t('在相同调用预算下，事前核验比事后评估能少多少错误？', 'Under the same call budget, how many errors does verifying first prevent compared with evaluating afterwards?'), t('工具结果之间相互冲突时，应该相信哪一个？', 'When tool outputs disagree, which one should be trusted?')],
    paperStances: [
      { paperId: A, stance: t('检索与回答分开打分', 'Score retrieval and answers apart') },
      { paperId: B, stance: t('冲突要写进回答里', 'Put the conflict in the answer') },
      { paperId: C, stance: t('评的是过程，不只是结果', 'Judge the process, not just the result') },
      { paperId: D, stance: t('没核验的证据不进答案', 'No unchecked evidence in the answer') }
    ],
    designAxes: [
      { axis: t('核验发生在何时', 'When verification happens'), low: t('作答之后', 'After answering'), high: t('作答之前', 'Before answering'), positions: [{ paperId: A, value: -2, reason: t('结果出来后分项评估', 'Scores after the result') }, { paperId: B, value: 1, reason: t('作答时标出冲突', 'Flags conflict while answering') }, { paperId: C, value: -1, reason: t('执行后记录反馈', 'Logs feedback after each step') }, { paperId: D, value: 2, reason: t('先核验再回答', 'Verifies before answering') }], evidenceIds: ev('grounded', 'conflict', 'tools', 'reading') },
      { axis: t('证据从哪里来', 'Where evidence comes from'), low: t('检索文档', 'Retrieved documents'), high: t('工具结果', 'Tool output'), positions: [{ paperId: A, value: -2 }, { paperId: B, value: -1 }, { paperId: C, value: 2 }, { paperId: D, value: 1 }], evidenceIds: ev('grounded', 'conflict', 'tools', 'reading') },
      { axis: t('发现问题之后', 'After a problem is found'), low: t('如实呈现', 'Surface it'), high: t('主动修正', 'Fix it'), positions: [{ paperId: B, value: -2 }, { paperId: A, value: -1 }, { paperId: D, value: 1 }, { paperId: C, value: 2 }], evidenceIds: ev('grounded', 'conflict', 'tools', 'reading') }
    ],
    updateSummary: ''
  };
}

function fusionReply(input, language) {
  const byKey = {};
  for (const paper of input.papers || []) { const key = keyOf(paper.title); if (key) byKey[key] = paper; }
  const tagIds = (input.tags || []).map(tag => tag.id);
  if (!['grounded', 'conflict', 'tools', 'reading', 'planning'].every(key => byKey[key]) || !tagIds.includes('agent') || !tagIds.includes('rag')) return null;
  const quote = (key, index = 0) => ({ paperId: byKey[key].paperId, quote: findQuotes(key, [byKey[key].evidence], 3)[index] || findQuotes(key, [byKey[key].evidence], 3)[0] });
  const zh = language === 'zh';
  const t = (cn, en) => zh ? cn : en;
  return {
    title: t('证据核验 × 执行反馈：两个方向的融合', 'Evidence checks × execution feedback'),
    principles: [
      { id: 'p1', tagId: 'agent', name: t('工具结果先核验再采用', 'Verify tool output before use'), summary: t('先查证工具结果，再决定下一步。', 'Check tool output before the next step.'), paperIds: [byKey.reading.paperId], evidence: [quote('reading')] },
      { id: 'p2', tagId: 'agent', name: t('按执行反馈修订计划', 'Replan from execution feedback'), summary: t('把结果和报错交回模型，失败就改计划。', 'Feed errors back and replan on failure.'), paperIds: [byKey.planning.paperId, byKey.tools.paperId], evidence: [quote('planning'), quote('tools')] },
      { id: 'p3', tagId: 'rag', name: t('检索与回答分开把关', 'Gate retrieval and answers apart'), summary: t('先衡量检索证据，再判断回答是否忠实。', 'Score evidence first, then faithfulness.'), paperIds: [byKey.grounded.paperId], evidence: [quote('grounded')] },
      { id: 'p4', tagId: 'rag', name: t('把证据冲突摆上台面', 'Bring conflicts into the open'), summary: t('来源冲突时标出分歧，不只挑一个。', 'Flag conflicts instead of picking one.'), paperIds: [byKey.conflict.paperId], evidence: [quote('conflict')] }
    ],
    ideas: [
      { title: t('冲突触发重规划的研究智能体', 'A research agent that replans on conflict'), principleIds: ['p2', 'p4'], fusion: t('把“证据冲突”当作一次执行失败：检测到来源分歧时先不作答，而是按反馈修订计划，换检索词或调用另一个工具补证。', 'Treat conflicting evidence as a failed step: when sources disagree, the agent holds the answer and replans, rewording the search or calling another tool for more evidence.'), hypothesis: t('把冲突检测接入执行反馈回路，可能比只标注冲突更少出现自相矛盾的回答。', 'Feeding conflict detection into the execution-feedback loop may produce fewer self-contradictory answers than flagging conflict alone.'), rationale: t('检索增强的论文会标出冲突，但不再行动；智能体论文会按反馈改计划，但不专门检测冲突。两者结合，冲突就成了补证的触发器。', 'The retrieval paper flags conflict but stops there; the agent papers replan from feedback but do not look for conflict. Combined, conflict becomes a trigger for gathering more evidence.'), evidence: [quote('conflict'), quote('planning')], assumptions: [t('冲突可以被可靠地检测出来', 'Conflict can be detected reliably'), t('补证工具能找到起决定作用的来源', 'Extra tools can find a deciding source')], experiment: { setup: t('在一组含冲突证据的论文问答上运行两种智能体。', 'Run two agents on paper questions that contain conflicting evidence.'), baseline: t('只标注冲突、不重新规划的同一智能体。', 'The same agent that flags conflict but does not replan.'), metric: t('自相矛盾回答的比例，以及平均工具调用次数。', 'Share of self-contradictory answers and average tool calls.'), successCriterion: t('拟定：矛盾回答减少，且平均调用增加不超过一次。', 'Proposed: fewer contradictions with at most one extra call on average.') }, risks: [t('补证可能陷入循环', 'Evidence gathering may loop'), t('冲突误报会浪费调用', 'False conflict alarms waste calls')] },
      { title: t('给工具证据单独打“检索分”', 'A separate retrieval score for tool evidence'), principleIds: ['p1', 'p3'], fusion: t('借用“检索与回答分开把关”：智能体每次调用工具后，先给返回的证据打一个独立的质量分，低于阈值就不进入回答。', 'Borrow the separate gate for retrieval: after every tool call, the agent scores the returned evidence on its own and keeps low-scoring evidence out of the answer.'), hypothesis: t('独立的证据评分，可能比只评估最终答案更早拦下没有依据的回答。', 'Scoring evidence on its own may stop unsupported answers earlier than evaluating only the final answer.'), rationale: t('“先核验再回答”需要一个判断标准，分开评估检索的做法正好提供了这个标准。', 'Check-then-answer needs a criterion; scoring retrieval separately supplies one.'), evidence: [quote('reading'), quote('grounded')], assumptions: [t('证据质量可以在单步内估计', 'Evidence quality can be estimated within one step')], experiment: { setup: t('对比有、无单步证据评分的两个智能体。', 'Compare agents with and without per-step evidence scores.'), baseline: t('只在最终答案上评估的同一智能体。', 'The same agent evaluated only on its final answer.'), metric: t('无依据回答的比例，以及被拦下的错误步骤数。', 'Unsupported-answer rate and number of blocked faulty steps.'), successCriterion: t('拟定：无依据回答下降，端到端耗时增加不超过 20%。', 'Proposed: fewer unsupported answers with at most 20% more latency.') }, risks: [t('阈值难以跨任务迁移', 'Thresholds may not transfer across tasks')] }
    ]
  };
}

function paperSearchReply(input, language) {
  const ids = {};
  for (const paper of input.paperCatalog || []) { const key = keyOf(paper.title); if (key) ids[key] = paper.id; }
  if (!ids.reading || !ids.conflict || !ids.grounded) return null;
  const zh = language === 'zh', t = (cn, en) => zh ? cn : en;
  return { matches: [
    { paperId: ids.reading, confidence: 0.93, reason: t('记忆句写着“先验证工具返回的证据，再回答”，正是在回答前核对证据来源。', 'Its memory sentence says to verify tool evidence before answering, which is exactly checking sources first.') },
    { paperId: ids.conflict, confidence: 0.81, reason: t('研究证据相互冲突时如何作答，笔记强调先标出分歧再回答。', 'It studies answering when evidence conflicts; the note says to flag disagreement before answering.') },
    { paperId: ids.grounded, confidence: 0.74, reason: t('把检索质量与回答可信度分开评估，可以判断证据是否支撑回答。', 'It scores retrieval separately from answer reliability, showing whether evidence supports the answer.') }
  ] };
}

export function demoModelReply(input, language) {
  if (input?.task === 'search_relevant_papers') return paperSearchReply(input, language);
  if (input?.task === 'profile_saved_paper_method') return profileReply(input.paper || {}, language);
  if (input?.task === 'synthesize_tag_method_analysis') return synthesisReply(input, language);
  if (input?.task === 'generate_cross_tag_ideas') return fusionReply(input, language);
  return null;
}
