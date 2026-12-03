// Bilingual feature-overview videos. UI stays local; only public narration goes to TTS.
// Pages are served from the reserved documentation domain example.org inside the
// browser context. Every other request is blocked, and model requests to the demo
// endpoint are answered with prewritten examples (scripts/demo/ai.mjs).
import { chromium, expect } from '@playwright/test';
import { readFile, mkdir, writeFile, copyFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { installDemo } from './demo/fixture.mjs';
import { story } from './demo/story.mjs';
import { prepareSpeech } from './demo/speech.mjs';
import { FRAME_RATE, shotTiming, locateShotFrames } from './demo/timing.mjs';
import { ARTICLE_PATH, articleHtml, articleHighlights } from './demo/article.mjs';
import { demoModelReply } from './demo/ai.mjs';

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scratch = path.join(root, 'dist/demo-v4');
const output = path.join(root, 'assets/videos');
const shots = path.join(root, 'assets/screenshots');
const checkOnly = process.env.DEMO_CHECK === '1';
const encodeOnly = process.env.DEMO_ENCODE_ONLY === '1';
if (checkOnly && encodeOnly) throw new Error('Choose either DEMO_CHECK or DEMO_ENCODE_ONLY');
const languages = process.env.DEMO_LANG ? [process.env.DEMO_LANG] : ['zh', 'en'];
if (languages.some(lang => !['zh','en'].includes(lang))) throw new Error('DEMO_LANG must be zh or en');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const timestamp = seconds => {
  const ms = Math.round(seconds * 1000);
  return `${String(Math.floor(ms / 3600000)).padStart(2,'0')}:${String(Math.floor(ms / 60000) % 60).padStart(2,'0')}:${String(Math.floor(ms / 1000) % 60).padStart(2,'0')},${String(ms % 1000).padStart(3,'0')}`;
};
const chapterTime = seconds => `${String(Math.floor(seconds / 60)).padStart(2,'0')}:${String(Math.floor(seconds % 60)).padStart(2,'0')}`;
await mkdir(output, {recursive:true});
await mkdir(shots, {recursive:true});
const version = JSON.parse(await readFile(path.join(root,'extension/manifest.json'),'utf8')).version;
const origin = 'https://example.org';
const MODEL_ENDPOINT = 'https://api.example.com/';
const mime = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript', '.mjs':'text/javascript', '.json':'application/json', '.png':'image/png', '.svg':'image/svg+xml' };
const highlighterSource = (await readFile(path.join(root,'extension/highlighter.js'),'utf8'));
// The highlighter only runs in a top-level page. The recording shows the page
// inside a scaled frame, so the one top-frame check is skipped; nothing else changes.
const FRAME_CHECK = 'if (window.__paperMindHighlighter || window.top !== window) return;';
if (highlighterSource.split(FRAME_CHECK).length !== 2) throw new Error('highlighter.js frame check changed; update make-demo.mjs');
const framedHighlighter = highlighterSource.replace(FRAME_CHECK, 'if (window.__paperMindHighlighter) return;');

async function serve(route, language) {
  const pathname = decodeURIComponent(new URL(route.request().url()).pathname);
  if (pathname === ARTICLE_PATH) return route.fulfill({ status: 200, contentType: mime['.html'], body: articleHtml(language) });
  const base = pathname.startsWith('/assets/') ? root : path.join(root,'extension');
  const file = pathname === '/__demo' ? path.join(root,'scripts/demo/stage.html') : path.resolve(base,'.'+pathname);
  if (pathname !== '/__demo' && !file.startsWith(base+path.sep)) return route.fulfill({ status: 403, body: '' });
  try { return route.fulfill({ status: 200, contentType: mime[path.extname(file)] || 'application/octet-stream', body: await readFile(file) }); }
  catch { return route.fulfill({ status: 404, body: '' }); }
}
function answerModel(route, language, calls) {
  let input = null;
  try { input = JSON.parse(route.request().postDataJSON().messages.find(message => message.role === 'user').content); } catch { input = null; }
  const reply = input && demoModelReply(input, language);
  calls.push(input?.task || 'unknown');
  if (!reply) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: { message: `Unexpected demo request: ${input?.task}` } }) });
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'demo', model: 'demo-model', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(reply) } }] }) });
}
async function isolate(context, language, calls = []) {
  await context.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(origin + '/')) return serve(route, language);
    if (url.startsWith(MODEL_ENDPOINT)) return answerModel(route, language, calls);
    return route.abort();
  });
}

// Earlier highlights in the demo library: a commentary clip, two PDF passages, a
// synced alphaXiv note and an unsaved blog post. They are sample data.
function sampleAnnotations(language) {
  const zh = language === 'zh', t = (cn, en) => zh ? cn : en;
  const reader = 'chrome-extension://acafiedlcaibhilacmadmiklkfhmlhjo/reader/reader.html';
  return [
    { surface: 'web', docKeys: ['url:example.org/commentary/evidence'], url: 'https://example.org/commentary/evidence', title: t('方法解读：证据如何支撑回答', 'Commentary: how evidence supports answers'), paperId: 'paper-0', clipId: 'demo-reading', quote: { exact: t('将检索过程与生成过程分开评估', 'Evaluate retrieval and generation separately'), prefix: '', suffix: '' }, color: 'green', note: t('组会上可以用这个思路讲评估设计。', 'A good way to explain evaluation design at the reading group.') },
    { surface: 'web', docKeys: ['url:example.org/commentary/evidence'], url: 'https://example.org/commentary/evidence', title: t('方法解读：证据如何支撑回答', 'Commentary: how evidence supports answers'), paperId: 'paper-0', clipId: 'demo-reading', quote: { exact: t('比较结论的一致性', 'Compare consistency'), prefix: '', suffix: '' }, color: 'yellow', note: '' },
    { surface: 'pdf', docKeys: ['pdf:fp:demo-evidence-disagrees'], url: `${reader}?url=${encodeURIComponent('https://example.org/papers/evidence-disagrees.pdf')}`, title: 'When Retrieved Evidence Disagrees', paperId: 'paper-1', quote: { exact: 'When two retrieved passages disagree, the answer should name both and say which one it relies on.', prefix: '', suffix: '' }, pdf: { page: 3, rects: [{ p: 3, x: 0.12, y: 0.31, w: 0.62, h: 0.018 }] }, color: 'red', note: t('和“先核验再回答”那篇对照着读。', 'Read alongside the check-then-answer paper.') },
    { surface: 'pdf', docKeys: ['pdf:fp:demo-evidence-disagrees'], url: `${reader}?url=${encodeURIComponent('https://example.org/papers/evidence-disagrees.pdf')}`, title: 'When Retrieved Evidence Disagrees', paperId: 'paper-1', quote: { exact: 'Each claim in the answer links to the passage it came from.', prefix: '', suffix: '' }, pdf: { page: 5, rects: [{ p: 5, x: 0.12, y: 0.42, w: 0.55, h: 0.018 }] }, color: 'green', note: '' },
    { surface: 'pdf', docKeys: ['pdf:arxiv:2612.99999'], url: `${reader}?id=2612.99999`, arxivId: '2612.99999', title: 'Memory for Long-Horizon Research Agents (demo)', quote: { exact: 'Agents forget which sources they already checked after a few dozen steps.', prefix: '', suffix: '' }, color: 'purple', note: t('和工具反馈结合，也许能少走回头路。', 'Combined with tool feedback, this could avoid repeated work.'), external: { source: 'alphaxiv', id: 'demo-note-1', url: 'https://www.alphaxiv.org/abs/2612.99999', color: '#8F00FF40' } },
    { surface: 'web', docKeys: ['url:example.org/blog/agent-evaluation-notes'], url: 'https://example.org/blog/agent-evaluation-notes', title: t('智能体评测随笔（示例博客）', 'Notes on evaluating agents (demo blog)'), quote: { exact: t('只看最终得分，很难知道是哪一步出了错。', 'A final score rarely tells you which step went wrong.'), prefix: '', suffix: '' }, color: 'yellow', note: t('评测要能定位到步骤。', 'Evaluation should point to the failing step.') }
  ];
}

let browser;
try {
  browser = await chromium.launch({channel:process.env.PW_CHANNEL || undefined});
  for (const language of languages) {
    if (encodeOnly) {
      const metadata=JSON.parse(await readFile(path.join(scratch,`${language}-timeline.json`),'utf8'));
      await encode(metadata);await makePoster(language,metadata.duration);await exportText(metadata);continue;
    }
    const en = language === 'en';
    const qa = path.join(scratch,'qa',language);
    await mkdir(qa,{recursive:true});
    const speech = checkOnly ? { scenes:structuredClone(story), voice:null } : await prepareSpeech(story,language,path.join(scratch,'audio',language));
    const scenes = speech.scenes;
    const context = await browser.newContext({ viewport:{width:1920,height:1080}, deviceScaleFactor:1,
      ...(!checkOnly ? {recordVideo:{dir:scratch,size:{width:1920,height:1080}}} : {}),
      colorScheme:'light', locale:en?'en-US':'zh-CN', timezoneId:'Asia/Shanghai' });
    const modelCalls=[];
    await isolate(context,language,modelCalls);
    await installDemo(context,language,origin,{overview:true});
    const page = await context.newPage();
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto(origin+'/__demo');
    await page.evaluate(text=>{document.getElementById('stamp').textContent=text;},`PAPER_MIND ${version}`);
    const app = page.frameLocator('#app');
    const pop = page.frameLocator('#popoverFrame');
    const appFrame = async () => (await page.$('#app')).contentFrame();
    await expect(app.locator('#titleInput')).toHaveValue('Reading Papers with Evidence-Aware Agents');
    // Earlier sample highlights exist before this session starts.
    await app.locator('body').evaluate(async(_body,rows)=>{const S=await import('/storage.js');await S.handleApi('/api/state');for(const row of rows)await S.createAnnotation(row);},sampleAnnotations(language));
    // Real UI states are prepared before each narrated shot; navigation is cut out.
    const memory = en ? 'Verify tool evidence before an agent answers questions about a paper.' : '先验证工具返回的证据，再让智能体回答论文问题。';
    const note=en?'Reading group: verify tool evidence, compare sources, and check whether the conclusion can be traced back.':'组会讨论：验证工具返回的证据，比较来源，并检查结论是否可追溯。';
    await page.evaluate(({scene,language,total})=>window.cue(scene,0,total,language),{scene:scenes[0],language,total:scenes.length});
    await page.evaluate(()=>document.fonts.ready);
    await pause(400);
    let savedId;
    const wait = ms => pause(checkOnly ? Math.min(ms, 180) : ms);
    // Ring and pointer around one or more elements, clipped to the browser view.
    // point: a locator to place the pointer on, or {x,y} as fractions of the ring.
    // clipTo: a scroll area whose visible part bounds the ring.
    const ring = async (locators, {scroll=true,point=null,clipTo=null}={}) => {
      const list = Array.isArray(locators) ? locators : [locators];
      if(scroll){await list[0].evaluate(el=>el.scrollIntoView({block:'center',behavior:'smooth'}));await wait(380);}
      const boxes=[];
      for(const locator of list){const box=await locator.boundingBox();if(!box)throw new Error('Hidden feature in recording');boxes.push(box);}
      const box={x:Math.min(...boxes.map(b=>b.x)),y:Math.min(...boxes.map(b=>b.y))};
      box.width=Math.max(...boxes.map(b=>b.x+b.width))-box.x;box.height=Math.max(...boxes.map(b=>b.y+b.height))-box.y;
      const clip=clipTo?await clipTo.boundingBox():null;
      const target=point&&typeof point.boundingBox==='function'?await point.boundingBox():null;
      await page.evaluate(({box,clip,target,fraction})=>{
        const viewer=document.getElementById('viewer').getBoundingClientRect();
        const bounds={left:viewer.left+9,top:viewer.top+42,right:viewer.right-9,bottom:viewer.bottom-9};
        if(clip){bounds.left=Math.max(bounds.left,clip.x+2);bounds.top=Math.max(bounds.top,clip.y+2);bounds.right=Math.min(bounds.right,clip.x+clip.width-2);bounds.bottom=Math.min(bounds.bottom,clip.y+clip.height-2);}
        const x=Math.max(box.x,bounds.left),y=Math.max(box.y,bounds.top);
        const visible={x,y,width:Math.min(box.x+box.width,bounds.right)-x,height:Math.min(box.y+box.height,bounds.bottom)-y};
        window.highlight(visible);
        if(target)window.point(target.x+target.width/2,target.y+target.height/2);
        else if(fraction)window.point(visible.x+visible.width*fraction.x,visible.y+visible.height*fraction.y);
        else window.point(x+Math.min(visible.width/2,100),y+Math.min(visible.height/2,60));
      },{box,clip,target,fraction:point&&!target?point:null});
      await wait(300);
    };
    const toastGone = () => expect(app.locator('#toast')).not.toHaveClass(/show/,{timeout:6000});
    const focus = locator => ring(locator);
    const click = async locator => {await locator.click();await wait(220);};
    const library = async () => {
      await click(app.locator('[data-view="papers"]'));
      if(await app.locator('#clearLibraryFilters').isVisible())await click(app.locator('#clearLibraryFilters'));
    };
    const openPaper = async id => {await library();await click(app.locator(`#paperLibraryList [data-open-paper-id="${id}"]`));};
    const loadApp = async url => {
      await page.evaluate(url=>{document.getElementById('app').src=url;},url);
      await page.waitForFunction(url=>{const frame=document.getElementById('app');return frame.contentWindow?.location.href===url&&frame.contentDocument?.readyState==='complete';},url);
    };
    // Real highlighter UI in the demo article (inside the #app frame).
    const hl = selector => app.locator(`#paper-mind-annotator ${selector}`);
    const selectText = async text => {
      await app.locator('body').evaluate((body,needle)=>{
        const walker=document.createTreeWalker(document.querySelector('article'),NodeFilter.SHOW_TEXT);
        for(let node=walker.nextNode();node;node=walker.nextNode()){
          const at=node.data.indexOf(needle);
          if(at<0)continue;
          const range=document.createRange();range.setStart(node,at);range.setEnd(node,at+needle.length);
          const selection=getSelection();selection.removeAllRanges();selection.addRange(range);return;
        }
        throw new Error(`Text not found: ${needle}`);
      },text);
      await hl('.pm-icon').waitFor({state:'visible'});
    };
    const openToolbar = async () => {await hl('.pm-icon').dispatchEvent('mouseenter');await hl('.pm-toolbar').waitFor({state:'visible'});};
    const highlightCount = () => app.locator('body').evaluate(()=>[...CSS.highlights.entries()].filter(([name])=>/^pm-hl-(yellow|green|blue|red|purple)/.test(name)).reduce((sum,[,set])=>sum+set.size,0));
    const addHighlight = async ({text,color,note}) => {
      const before=await highlightCount();
      await selectText(text);await openToolbar();
      if(note){
        await click(hl('.pm-toolbar [data-act="note"]'));
        await hl('.pm-editor textarea').fill(note);
        await click(hl(`.pm-editor [data-color="${color}"]`));
        await click(hl('.pm-editor [data-act="save"]'));
      } else await click(hl(`.pm-toolbar [data-color="${color}"]`));
      await expect.poll(highlightCount).toBe(before+1);
    };
    // README images of the new features: the browser view without overlays.
    const capture = async name => {
      await page.evaluate(()=>{for(const id of ['ring','cursor'])document.getElementById(id).style.visibility='hidden';});
      await page.locator('#viewer').screenshot({path:path.join(shots,`${name}-${language}.png`)});
      await page.evaluate(()=>{for(const id of ['ring','cursor'])document.getElementById(id).style.visibility='';});
    };
    const highlights = articleHighlights[language];
    const analysisStep = () => app.locator('body').evaluate(async()=>{const {handleApi}=await import('/storage.js');await handleApi('/api/paper-analyses/update-next',{method:'POST'});const {analysis}=await handleApi('/api/tags/eval/paper-analysis');window.__pmEmit({type:'paper-analyses-updated'});return {status:analysis.status,error:analysis.error||''};});
    const actions = {
      intro:[async()=>{},async()=>{}],
      recall:[async()=>{}],
      overview:[async()=>{}],
      capture:[async()=>{
        // The page highlighted in part 1 is saved now; the popup counts its highlights.
        await loadApp(origin+'/popup.html');
        await expect(app.locator('#titleInput')).toHaveValue('Reading Papers with Evidence-Aware Agents');
        await expect(app.locator('#annotationNote')).toContainText('4');
        await app.locator('#captureMemory').fill(memory);
        await app.locator('#conversationInput').fill(`${await app.locator('#conversationInput').inputValue()}\n\n${note}`);
        await app.locator('#captureReadingStatus').selectOption('reading');
        await app.locator('#valueScoreInput').fill('4.5');
        for(const alias of ['agent','evaluation']) {
          await app.locator('#tagInput').fill(alias);
          await app.locator('#tagSuggestions .tag-suggestion:not(.create)').click();
        }
        await app.locator('body').evaluate(()=>window.scrollTo(0,0));
        await expect(app.locator('#captureBibliography [data-bib-field="authors"]')).toHaveValue('Alex Chen; Morgan Lee');
        await expect(app.locator('#captureBibliography [data-bib-field="year"]')).toHaveValue('2026');
        await focus(app.locator('#captureBibliography'));
      },async()=>{
        await expect(app.locator('#tagBox .chip')).toHaveCount(2);
        await focus(app.locator('#tagBox'));
      },async()=>{
        await ring([app.locator('#captureMemory'),app.locator('#annotationNote')]);
      }],
      search:[async()=>{
        await library();await app.locator('#conceptQuery').fill(en?'agent optimization':'智能体优化');
        await expect(app.locator('#conceptResults [data-concept-tag-id]')).toHaveCount(1);await focus(app.locator('.concept-search'));
      },async()=>{
        await click(app.locator('#conceptResults [data-concept-tag-id="agent"]'));
        await expect(app.locator('#paperLibraryList .paper-card')).toHaveCount(3);
        const refinement=app.locator('#libraryRefinement [data-library-tag-id="eval"]');
        await expect(refinement).toContainText(en?'2 left':'剩 2 篇');
        await focus(app.locator('#libraryRefinement'));
      },async()=>{
        await click(app.locator('#libraryRefinement [data-library-tag-id="eval"]'));
        await expect(app.locator('#paperLibraryList .paper-card')).toHaveCount(2);
        await expect(app.locator('#activeLibraryFilters [data-library-tag-id]')).toHaveCount(2);
        await expect(app.locator('#libraryMatchMode')).toHaveValue('all');
        await focus(app.locator('#activeLibraryFilters'));
      },async()=>{
        await app.locator('#paperLibraryFilter').fill(en?'"verify tool"':'验证工具');
        await expect(app.locator('#paperLibraryList .paper-card')).toHaveCount(1);
        const card=app.locator(`#paperLibraryList [data-open-paper-id="${savedId}"]`);
        await expect(card.locator('.recall-memory')).toContainText(memory);
        await expect(card.locator('.paper-memory mark')).toHaveCount(1);
        await expect(card.locator('.search-evidence')).toContainText(en?'Your notes':'你的笔记');
        await expect(card.locator('.bibliography-line')).toContainText('2026');
        await focus(card);
      }],
      highlight:[async()=>{
        // The saved paper's own page, with the extension's highlighter script.
        await loadApp(origin+ARTICLE_PATH);
        const frame=await appFrame();
        await frame.addStyleTag({url:origin+'/highlighter.css'});
        await frame.addScriptTag({url:origin+'/annotation-core.js'});
        await frame.addScriptTag({content:framedHighlighter});
        await frame.waitForFunction(()=>window.__paperMindHighlighter===true);
        await page.evaluate(()=>{document.getElementById('popoverFrame').src='/popup.html';document.body.dataset.popover='on';});
        await expect(pop.locator('#titleInput')).toHaveValue('Reading Papers with Evidence-Aware Agents');
        await expect(pop.locator('#notesSwitch')).toBeVisible();
        await expect(pop.locator('#notesSwitchInput')).not.toBeChecked();
        await pop.locator('#notesSwitch .switch').click();
        await expect(pop.locator('#notesSwitchInput')).toBeChecked();
        await expect(pop.locator('#notesSwitchHint')).toContainText(en?'On':'已开启');
        await ring(pop.locator('#notesSwitch'),{scroll:false,point:pop.locator('#notesSwitch .switch')});
      },async()=>{
        await page.evaluate(()=>{document.body.dataset.popover='';document.getElementById('popoverFrame').src='about:blank';});
        await app.locator('article p').nth(1).evaluate(el=>window.scrollTo(0,el.getBoundingClientRect().top+scrollY-150));
        await wait(250);
        await selectText(highlights[0].text);await openToolbar();
        await expect(hl('.pm-toolbar [data-color]')).toHaveCount(5);
        await ring(hl('.pm-toolbar'),{scroll:false,point:{x:0.5,y:1.45}});
      },async()=>{
        await addHighlightFromOpenToolbar(highlights[0]);
        for(const item of highlights.slice(1))await addHighlight(item);
        await app.locator('body').evaluate(()=>getSelection().removeAllRanges());
        await click(hl('.pm-margin-toggle'));
        await expect(hl('.pm-margin .pm-mcard')).toHaveCount(highlights.filter(item=>item.note).length);
        await app.locator('article p').nth(1).evaluate(el=>window.scrollTo(0,el.getBoundingClientRect().top+scrollY-70));
        await hl('.pm-toast').waitFor({state:'hidden',timeout:6000});
        await wait(300);
        await capture('highlights');
        await ring(hl('.pm-margin .pm-mcard').first(),{scroll:false,point:{x:-0.1,y:0.55}});
      },async()=>{
        await loadApp(origin+'/manager.html');
        await expect(app.locator('#paperCount')).toHaveText('8');
        await click(app.locator('[data-view="notes"]'));
        const group=app.locator('#notesList .annot-paper-group').filter({hasText:'Reading Papers with Evidence-Aware Agents'});
        await expect(group).toHaveCount(1);
        await expect(app.locator('#notesList .annot-paper-group')).toHaveCount(5);
        if((await group.getAttribute('class')).includes('open'))await click(group.locator('.annot-group-toggle'));
        await expect(app.locator('#notesList .annot-paper-group.open')).toHaveCount(0);
        await expect(app.locator('#notesList')).toContainText('PDF');
        await expect(app.locator('#notesList')).toContainText('alphaXiv');
        await app.locator('#view-notes').evaluate(el=>el.scrollIntoView({block:'start'}));
        await wait(300);
        await capture('notes-page');
        await ring(app.locator('#notesList'),{scroll:false});
      }],
      organize:[async()=>{
        await click(app.locator('#saveButton'));
        await expect(app.locator('#message')).toHaveClass(/success/);
        const saved=await app.locator('body').evaluate(async()=>{const {handleApi}=await import('/storage.js');return(await handleApi('/api/state')).papers.find(p=>p.title==='Reading Papers with Evidence-Aware Agents');});
        expect(saved.memory).toBe(memory);expect(saved.valueScore).toBe(4.5);expect(saved.readingStatus).toBe('reading');expect(saved.tagIds.slice().sort()).toEqual(['agent','eval']);
        expect(saved.authors).toEqual(['Alex Chen','Morgan Lee']);expect(saved.year).toBe('2026');expect(saved.venue).toContain(en?'Workshop':'研讨会');savedId=saved.id;
        expect(saved.sourceUrl).toBe(origin+ARTICLE_PATH);
        // The highlights made before saving now belong to the new paper.
        const attached=await app.locator('body').evaluate(async(_body,id)=>{const {handleApi}=await import('/storage.js');return(await handleApi(`/api/annotations?paperId=${encodeURIComponent(id)}`)).annotations.length;},savedId);
        expect(attached).toBe(highlights.length);
        await click(app.locator('#openManagerButton'));await expect(app.locator('#paperCount')).toHaveText('9');
        await openPaper('paper-0');
        await expect(app.locator('#paperDetailClips .clip-section')).toHaveCount(2);
        await expect(app.locator('#paperDetailAnnotations')).toContainText(en?'Highlights':'高亮');
        await ring([app.locator('#paperDetailClips'),app.locator('#paperDetailAnnotations')]);
      }],
      discovery:[async()=>{
        await library();await click(app.locator('[data-paper-library-mode="map"]'));await focus(app.locator('#paperMapShell'));
        await expect(app.locator('#paperMapTags [data-map-tag-id]').first()).toBeVisible();
        await click(app.locator('#paperMapTags [data-map-tag-id="agent"]'));
        await focus(app.locator('#paperMapShell'));
      }],
      topics:[async()=>{
        await library();await click(app.locator('[data-paper-library-mode="list"]'));
        await click(app.locator('[data-view="topics"]'));
        await click(app.locator('[data-open-topic-pack-id="pack-rag"]'));await focus(app.locator('#topicPaperList'));await expect(app.locator('#topicPaperList .paper-card')).toHaveCount(2);
      }],
      aisearch:[async()=>{
        await library();
        await app.locator('#paperLibraryFilter').fill(en?'methods that check evidence before answering':'回答问题之前，先核对证据来源的方法');
        await click(app.locator('#paperLibraryLlmSearchButton'));
        await expect(app.locator('#paperLibraryListMode')).toContainText(en?'Its memory sentence says':'记忆句写着');
        await expect(app.locator('#paperLibraryList .paper-card')).toHaveCount(3);
        await toastGone();
        // Keep the query in view and bring the first candidate's reason up from the bottom edge.
        const reason=app.locator('#paperLibraryList .llm-search-reason').first();
        await app.locator('#paperLibraryListMode').evaluate(el=>el.scrollIntoView({block:'start'}));
        await reason.evaluate(el=>{const r=el.getBoundingClientRect(),input=document.getElementById('paperLibraryFilter').getBoundingClientRect();const gap=r.bottom-(innerHeight-12);if(gap>0)window.scrollBy(0,Math.min(gap,input.top-6));});
        await wait(300);
        await capture('ai-search');
        await ring([app.locator('#paperLibraryFilter'),reason],{scroll:false,point:reason});
      }],
      analysis:[async()=>{
        await click(app.locator('[data-view="tags"]'));
        await click(app.locator('#tagTree [data-tag-id="eval"]'));
        await expect(app.locator('#tagPaperAnalysis')).toBeVisible();
        await click(app.locator('[data-analysis-generate]'));
        let state={status:''};
        for(let step=0;step<8&&state.status!=='ready';step++){state=await analysisStep();if(state.status==='error')throw new Error(`Topic analysis failed: ${state.error}`);}
        expect(state.status).toBe('ready');
        await expect(app.locator('.analysis-status')).toHaveText(en?'Analysis up to date':'分析已更新');
        await expect(app.locator('.design-scatter-wrap')).toBeVisible();
        await toastGone();
        await app.locator('.design-scatter-wrap').evaluate(el=>el.scrollIntoView({block:'center'}));
        await wait(400);
        await capture('topic-analysis');
        await ring(app.locator('.design-scatter-wrap'),{scroll:false,point:{x:0.93,y:0.36}});
      },async()=>{
        await click(app.locator('[data-analysis-tab="matrix"]'));
        await expect(app.locator('.analysis-matrix-scroll')).toBeVisible();
        await app.locator('.analysis-tabs').evaluate(el=>el.scrollIntoView({block:'start'}));
        await wait(400);
        await capture('design-matrix');
        await ring(app.locator('.analysis-matrix-scroll'),{scroll:false,point:{x:0.62,y:0.92}});
      }],
      explore:[async()=>{
        await click(app.locator('[data-view="research"]'));
        for(const button of await app.locator('[data-fusion-tag]').all()){
          const id=await button.getAttribute('data-fusion-tag'),pressed=await button.getAttribute('aria-pressed')==='true';
          if(pressed!==['agent','rag'].includes(id))await click(button);
        }
        await app.locator('#researchQuestion').fill(en?'How could checking evidence change the way an agent plans?':'把检索增强的证据把关，用到智能体规划上，会产生什么新方法？');
        await click(app.locator('#researchGenerate'));
        await expect(app.locator('.fusion-map .fusion-idea')).toHaveCount(2);
        await expect(app.locator('.fusion-map .fusion-principle')).toHaveCount(4);
        await app.locator('.fusion-map').evaluate(el=>{window.scrollTo(0,0);const area=document.getElementById('researchConversation');area.scrollTop+=el.getBoundingClientRect().top-area.getBoundingClientRect().top-6;});
        await wait(600);
        await capture('deep-exploration');
        await ring(app.locator('.fusion-map'),{scroll:false,clipTo:app.locator('#researchConversation'),point:{x:0.5,y:0.16}});
      },async()=>{
        await app.locator('#research-idea-0').evaluate(el=>{window.scrollTo(0,0);const area=document.getElementById('researchConversation');area.scrollTop+=el.getBoundingClientRect().top-area.getBoundingClientRect().top-6;});
        await wait(500);
        await ring(app.locator('#research-idea-0'),{scroll:false,clipTo:app.locator('#researchConversation'),point:app.locator('#research-idea-0 .fusion-mechanism small')});
      }],
      models:[async()=>{
        await click(app.locator('[data-view="settings"]'));await app.locator('[name="provider"][value="claude"]').check();
        await app.locator('#claudeModelSelect').selectOption('sonnet');await app.locator('#claudeEffort').selectOption('medium');
        await app.locator('.provider-settings').evaluate(el=>el.scrollIntoView({block:'start'}));await wait(300);
        await ring([app.locator('.provider-settings'),app.locator('#localBackendSettings .local-model-group').first()],{scroll:false,point:app.locator('[name="provider"][value="custom"]')});expect(await app.locator('#bridgeToken').inputValue()).toBe('');
      }],
      data:[async()=>{
        await page.emulateMedia({colorScheme:'dark'});
        await focus(app.locator('.data-actions'));
        const exported=await app.locator('body').evaluate(async()=>{const {handleApi}=await import('/storage.js');return await handleApi('/api/export');});
        expect(exported.store.papers).toHaveLength(9);expect(JSON.stringify(exported)).not.toContain('bridgeToken');
        expect(exported.store.papers.find(p=>p.id===savedId).authors).toEqual(['Alex Chen','Morgan Lee']);
      }],
      outro:[async()=>{await page.emulateMedia({colorScheme:'light'});}]
    };
    async function addHighlightFromOpenToolbar(item) {
      const before=await highlightCount();
      await click(hl('.pm-toolbar [data-act="note"]'));
      await hl('.pm-editor textarea').fill(item.note);
      await click(hl(`.pm-editor [data-color="${item.color}"]`));
      await click(hl('.pm-editor [data-act="save"]'));
      await expect.poll(highlightCount).toBe(before+1);
    }
    // Pre-roll: keep the screencast delivering frames before the first ready
    // marker. A stalled start would otherwise drop the first take; it is cut out.
    for(let tick=0;tick<8&&!checkOnly;tick++){await page.evaluate(tick=>document.getElementById('marker').style.background=tick%2?'#df00df':'#de00de',tick);await pause(200);}
    const timeline=[];
    let outputFrames=0;
    for(let i=0;i<scenes.length;i++) {
      const scene=scenes[i];
      await page.evaluate(({scene,i,total,language})=>window.cue(scene,i,total,language),{scene,i,total:scenes.length,language});
      for(let j=0;j<scene.beats.length;j++) {
        const beat=scene.beats[j];
        await page.evaluate(()=>document.getElementById('marker').style.background='#df00df');
        await page.evaluate(({beat,language})=>window.subtitles(beat,language),{beat,language});
        await actions[scene.id][j]();
        await pause(550); // Finish scrolling, highlighting and title transitions first.
        const fits=await page.locator('#captionWrap').evaluate(el=>{
          const box=el.getBoundingClientRect();return box.bottom<=innerHeight && Array.from(el.children).every(c=>{const r=c.getBoundingClientRect();return r.left>=20&&r.right<=innerWidth-20&&r.top>=box.top&&r.bottom<=box.bottom;});
        });
        expect(fits,'Bilingual subtitles fit inside the frame').toBe(true);
        if(['memory','recall','pillars'].includes(scene.mode)) {
          const visualFits=await page.locator({memory:'#memoryStage',recall:'#recallStage',pillars:'#pillarStage'}[scene.mode]).evaluate(el=>[el,...el.querySelectorAll('*')].every(c=>{const r=c.getBoundingClientRect();return r.left>=30&&r.right<=innerWidth-30&&r.bottom<=885;}));
          expect(visualFits,'Opening illustration fits above the bilingual subtitles').toBe(true);
        }
        await page.screenshot({path:path.join(qa,`${String(i).padStart(2,'0')}-${scene.id}-${j}.png`)});
        const timing=shotTiming(beat.duration || 1,timeline.length,outputFrames);
        // This unique color marks only ready footage. Encoding cuts out all
        // preceding navigation, so it cannot consume the next sentence's time.
        await page.evaluate(color=>document.getElementById('marker').style.background=`rgb(${color.join(',')})`,timing.marker);
        await pause(checkOnly?80:(timing.frameCount/FRAME_RATE+.45)*1000);
        await page.evaluate(()=>document.getElementById('marker').style.background='#df00df');
        timeline.push({...beat,scene:scene.id,beatIndex:j,section:scene.section,title:scene.title,...timing});
        outputFrames+=timing.frameCount;
      }
      console.log(`${language} ${scene.id}: ${(outputFrames/FRAME_RATE).toFixed(1)}s on the edited timeline`);
    }
    const videoLength=outputFrames/FRAME_RATE;
    const raw=checkOnly?null:await page.video().path();
    await context.close();
    if(errors.length)throw new Error(errors.join('\n'));
    const expectedCalls=['search_relevant_papers','profile_saved_paper_method','synthesize_tag_method_analysis','generate_cross_tag_ideas'];
    if(modelCalls.some(task=>!expectedCalls.includes(task)))throw new Error(`Unexpected model requests: ${modelCalls.join(', ')}`);
    console.log(`${language}: model requests answered with prewritten examples: ${modelCalls.join(', ')}`);
    if(checkOnly){console.log(`${language}: all feature views and bilingual subtitles verified.`);continue;}
    const metadata={syncVersion:3,frameRate:FRAME_RATE,language,voice:speech.voice,duration:videoLength,raw,timeline};
    await writeFile(path.join(scratch,`${language}-timeline.json`),JSON.stringify(metadata,null,2));
    await encode(metadata);
    await makePoster(language,videoLength);
    await exportText(metadata);
  }
} finally {await browser?.close();}

async function encode(metadata) {
  const {language,duration,raw,syncVersion}=metadata;
  if(syncVersion!==3)throw new Error('Record new footage with per-shot synchronization first.');
  const pixels=(await run('ffmpeg',['-v','error','-i',raw,'-vf','crop=16:16:8:8,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{encoding:'buffer',maxBuffer:1024*1024})).stdout;
  const fpsText=(await run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=r_frame_rate','-of','default=nw=1:nk=1',raw])).stdout.trim();
  const [num,den=1]=fpsText.split('/').map(Number);
  if(num/den!==FRAME_RATE)throw new Error(`Unexpected recording frame rate: ${fpsText}`);
  const timeline=locateShotFrames(pixels,metadata.timeline);
  metadata.timeline=timeline;
  await writeFile(path.join(scratch,`${language}-timeline.json`),JSON.stringify(metadata,null,2));
  const args=['-y','-v','error','-i',raw];
  for(const beat of timeline)args.push('-i',beat.audio);
  const audioInputs=timeline.flatMap(beat=>['-i',beat.audio]);
  const delayed=base=>timeline.map((beat,i)=>`[${i+base}:a]adelay=${Math.round(beat.speechStart*1000)}:all=1[a${i}]`).join(';');
  // Gentle presence/warmth shaping; the natural neural voice provides the timbre.
  const mix=`${timeline.map((_,i)=>`[a${i}]`).join('')}amix=inputs=${timeline.length}:normalize=0,highpass=f=65,equalizer=f=145:t=q:w=0.8:g=1.2,acompressor=threshold=0.18:ratio=1.6:attack=15:release=180,apad,atrim=duration=${duration}`;
  // Measure the entire narration before normalization, leaving headroom for AAC.
  const measured=await run('ffmpeg',['-hide_banner','-nostats',...audioInputs,'-filter_complex',`${delayed(0)};${mix},loudnorm=I=-16:TP=-2:LRA=10:print_format=json[a]`,'-map','[a]','-f','null','-'],{maxBuffer:2*1024*1024});
  const stats=JSON.parse(measured.stderr.match(/\{\s*"input_i"[\s\S]*?\}/)?.[0]||'null');
  if(!stats || !Number.isFinite(Number(stats.input_i)))throw new Error('Unable to measure narration loudness');
  const normalize=`loudnorm=I=-16:TP=-2:LRA=10:measured_I=${stats.input_i}:measured_TP=${stats.input_tp}:measured_LRA=${stats.input_lra}:measured_thresh=${stats.input_thresh}:offset=${stats.target_offset}:linear=true`;
  // Limit after resampling too: AAC reconstruction can otherwise overshoot peaks.
  const videoFilters=[`[0:v]split=${timeline.length}${timeline.map((_,i)=>`[raw${i}]`).join('')}`,
    ...timeline.map((beat,i)=>`[raw${i}]trim=start_frame=${beat.sourceStartFrame}:end_frame=${beat.sourceEndFrame},setpts=PTS-STARTPTS[shot${i}]`),
    `${timeline.map((_,i)=>`[shot${i}]`).join('')}concat=n=${timeline.length}:v=1:a=0,fps=${FRAME_RATE},drawbox=x=0:y=0:w=32:h=32:color=0xf1f5f2:t=fill,format=yuv420p[v]`];
  const filters=[...videoFilters,delayed(1),`${mix},${normalize},aresample=48000,alimiter=limit=0.63:level=false:latency=true[a]`];
  // Mostly still interface footage: a slow preset keeps small text sharp under 10 MB,
  // the size GitHub video attachments and upload tools accept. Narration is mono.
  args.push('-filter_complex',filters.join(';'),'-map','[v]','-map','[a]','-c:v','libx264','-preset','veryslow','-tune','stillimage','-crf','24','-c:a','aac','-b:a','64k','-ac','1','-ar','48000','-metadata:s:a:0',`language=${language==='zh'?'zho':'eng'}`,'-movflags','+faststart','-t',String(duration),path.join(output,`paper-mind-intro-${language}.mp4`));
  console.log(`${language}: encoding final video…`);await run('ffmpeg',args,{maxBuffer:4*1024*1024});
}
async function makePoster(language,duration) {
  const en=language==='en';
  const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  await isolate(context,language);
  const page=await context.newPage();await page.goto(origin+'/__demo');
  await page.evaluate(({scene,language,duration,version})=>{
    const en=language==='en';window.cue(scene,0,1,language);
    document.getElementById('stamp').textContent=`PAPER_MIND ${version}`;
    document.getElementById('section').textContent=en?'FEATURE TOUR · FOUR PARTS':'功能全景 · 四块功能';
    document.getElementById('coverButton').textContent=en?'▶  Watch the tour':'▶　观看功能介绍';
    document.getElementById('coverButton').style.display='block';document.getElementById('coverButton').style.left='50%';document.getElementById('coverButton').style.transform='translateX(-50%)';
    document.getElementById('marker').style.display='none';
    window.subtitles({zh:'任意网页划线笔记 · 按标签收藏 · 按标签回顾 · 智能化检索',en:'Highlight any page · Save by tags · Review by tags · AI search'},language);
    document.getElementById('note').textContent=`${Math.floor(duration/60)}:${String(Math.round(duration%60)).padStart(2,'0')} · 1080p · ${en?'English narration with Chinese and English subtitles':'中文配音 · 中英双语字幕'}`;
  },{scene:story.find(s=>s.id==='overview'),language,duration,version});
  await page.evaluate(()=>document.fonts.ready);
  await pause(350);
  const file=path.join(output,`paper-mind-intro-poster-${language}.png`);
  await page.screenshot({path:file});
  await page.evaluate(({scene,language})=>{window.cue(scene,0,1,language);document.body.dataset.visual='papers';document.getElementById('coverButton').style.display='none';},{scene:story.find(s=>s.id==='recall'),language});
  await pause(350);
  await page.screenshot({path:path.join(root,`assets/screenshots/concept-recall-${language}.png`),clip:{x:65,y:105,width:1790,height:740}});
  await context.close();
  if(!en)await copyFile(file,path.join(output,'paper-mind-intro-poster.png'));
}
async function exportText({language,voice,duration,timeline}) {
  const other=language==='zh'?'en':'zh';
  const srt=timeline.map((b,i)=>`${i+1}\n${timestamp(b.speechStart)} --> ${timestamp(b.speechStart+b.duration)}\n${b[language]}\n${b[other]}\n`).join('\n');
  await writeFile(path.join(output,`paper-mind-intro-${language}.srt`),srt);
  const title=language==='zh'?'功能全景 · 中文配音 / 中英双语字幕':'Feature overview · English narration / bilingual subtitles';
  const chapters=[];
  for(const scene of story){
    const label=scene.section[language==='zh'?0:1],beats=timeline.filter(b=>b.scene===scene.id),last=chapters.at(-1);
    if(last&&last.label===label)last.beats.push(...beats);else chapters.push({label,beats:[...beats]});
  }
  const sections=chapters.map(chapter=>`## ${chapterTime(chapter.beats[0].start)} · ${chapter.label}\n\n${chapter.beats.map(b=>`${b[language]}\n\n${b[other]}`).join('\n\n')}\n`);
  await writeFile(path.join(output,language==='zh'?'transcript.zh-CN.md':'transcript.en.md'),`# ${title}\n\n${sections.join('\n')}`);
  await writeFile(path.join(output,`production-${language}.json`),JSON.stringify({language,voice,duration:Math.round(duration*100)/100,resolution:'1920x1080',subtitles:['zh','en'],sync:'ready-frame-cuts',frameRate:FRAME_RATE,scenes:story.map(s=>({id:s.id,start:timeline.find(b=>b.scene===s.id).start})),shots:timeline.map(b=>({scene:b.scene,beat:b.beatIndex,start:b.start,end:b.end,speechStart:b.speechStart,speechEnd:b.speechStart+b.duration,sourceStartFrame:b.sourceStartFrame,frames:b.frameCount}))},null,2)+'\n');
  console.log(`${language}: complete, ${duration.toFixed(1)} seconds.`);
}
