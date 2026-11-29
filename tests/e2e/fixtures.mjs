// 端到端测试用的假网页：普通博客、公众号（短链 + 长链两种地址）、严格 CSP 的页面
export const BLOG_URL = 'https://blog.example.test/posts/world-models';
export const WX_SHORT = 'https://mp.weixin.qq.com/s/AbCdEf123';
export const WX_LONG = 'https://mp.weixin.qq.com/s?__biz=MzA3MzI4MjgzMw==&mid=2650900001&idx=1&sn=abc123&chksm=zz#rd';
export const CSP_URL = 'https://strict.example.test/article';

export function blogHtml({ edited = false } = {}) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>World models for robots</title>
  <link rel="canonical" href="${BLOG_URL}"></head><body style="font:18px/1.6 Georgia;max-width:720px;margin:40px auto">
  <nav><a href="/">Home</a> · <a href="/about">About</a></nav>
  <article>
    <h1>World models for robots</h1>
    ${edited ? '<p>Update: we added an introduction paragraph to this post after publishing it.</p>' : ''}
    <p>Robots need to predict what happens next. A <em>world model</em> learns the dynamics of the
       environment so that the robot can plan    without trying every action in reality.</p>
    <p>Our key finding is that video pretraining improves long-horizon success by 18 percent on the kitchen benchmark.</p>
    <p>However, the evaluation only used simulated scenes, so real-world transfer is still an open question.</p>
    <p>Links like <a href="https://example.com/x">this reference</a> should still open normally.</p>
  </article></body></html>`;
}

export function weixinHtml() {
  return `<!doctype html><html><head><meta charset="utf-8"><title>具身智能新进展</title>
  <meta property="og:url" content="http://mp.weixin.qq.com/s?__biz=MzA3MzI4MjgzMw==&amp;mid=2650900001&amp;idx=1&amp;sn=abc123&amp;chksm=zz#rd">
  <script>var biz = "MzA3MzI4MjgzMw==" || ""; var mid = "2650900001" || ""; var idx = "1" || "";</script></head>
  <body><div id="page-content"><h1 id="activity-name">具身智能新进展</h1>
  <div id="js_content" style="visibility: hidden; opacity: 0;">
    <section><p><span leaf="">这篇工作提出了统一的世界模型，</span><span leaf="">把感知、推理和动作放进同一个网络。</span></p>
    <p><span leaf="">在真实厨房里，</span><strong>长程任务成功率提升了 23%</strong><span leaf="">，比上一代模型更稳定。</span></p>
    <p><span leaf="">作者也承认数据采集成本仍然很高。</span></p></section>
  </div><div id="js_pc_qr_code">推荐阅读：另一篇文章</div></div>
  <script>setTimeout(function(){var c=document.getElementById('js_content');c.style.visibility='visible';c.style.opacity='1';}, 300);</script>
  </body></html>`;
}

export function strictHtml() {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Strict CSP page</title></head>
  <body><p>This page forbids inline styles and scripts, but highlighting must still work here.</p></body></html>`;
}

// 长文章，三种滚法：window = 普通网页整页滚；div = 窗口不动、正文在页面里一个框里滚（顶上有固定标题栏）；
// body = html 设了 overflow:hidden、body 自己滚。很多网站（文档站、单页应用）是后两种
export const APP_URL = (mode) => `https://app.example.test/${mode}`;
export function appHtml(mode) {
  const paragraphs = Array.from({ length: 30 }, (_, i) => `<p>Paragraph ${i + 1} talks about robot learning in some detail so that the article is long enough to scroll.</p>`);
  paragraphs[1] = '<p>The first claim is that simulation data alone transfers poorly to real kitchens.</p>';
  paragraphs[9] = '<p>The second claim is that tactile sensing halves the number of failed grasps.</p>';
  const article = `<article style="max-width:640px;margin:0 auto;font:17px/1.7 Georgia">${paragraphs.join('')}</article>`;
  const header = '<header style="position:fixed;top:0;left:0;right:0;height:56px;background:#223;color:#fff;z-index:5">Docs</header>';
  if (mode === 'div') {
    return `<!doctype html><html><head><meta charset="utf-8"><title>Docs app</title></head><body style="margin:0">${header}
      <main id="scroller" style="position:fixed;top:56px;left:0;right:0;bottom:0;overflow:auto">${article}</main></body></html>`;
  }
  if (mode === 'body') {
    return `<!doctype html><html style="height:100%;overflow:hidden"><head><meta charset="utf-8"><title>Body scroller</title></head>
      <body id="scroller" style="margin:0;height:100%;overflow:auto"><div style="height:56px"></div>${article}</body></html>`;
  }
  return `<!doctype html><html><head><meta charset="utf-8"><title>Long post</title></head><body style="margin:0"><div style="height:56px"></div>${article}</body></html>`;
}
