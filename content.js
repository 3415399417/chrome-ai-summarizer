// ============================================================
//  content.js — v1.2.0
//  P1: 智能正文提取 (去噪 + 块评分)
// ============================================================

if (!window.__AI_SUMMARIZER_CONTENT_LOADED__) {
  window.__AI_SUMMARIZER_CONTENT_LOADED__ = true;
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'EXTRACT_PAGE_CONTENT') {
      const content = extractMainContent();
      sendResponse({
        text: content.text,
        source: document.title,
        url: window.location.href
      });
    }
  });
}

// ---- 核心: 智能正文提取 ----
function extractMainContent() {
  // 1) 优先语义标签
  const article = document.querySelector('article');
  if (article && isWorthwhile(article)) return wrap(cleanText(article.textContent), 'article');

  const main = document.querySelector('main');
  if (main && isWorthwhile(main)) return wrap(cleanText(main.textContent), 'main');

  // 2) 常见正文容器
  const knownSelectors = [
    '#js_content',           // 微信公众号
    '.article-content',      // 通用博客
    '.post-content',         // WordPress/Medium
    '.entry-content',        // WordPress
    '.markdown-body',        // GitHub README
    '.article',              // 通用
    '[role="article"]',      // 语义化
    '.RichText',             // 知乎
    '.post-body',            // 简书
    '.content'               // 通用
  ];
  for (const sel of knownSelectors) {
    const el = document.querySelector(sel);
    if (el && isWorthwhile(el)) return wrap(cleanText(el.textContent), sel);
  }

  // 3) 块评分: 哪个 <div>/<section> 最像正文
  const scored = scoreBlocks();
  if (scored) return wrap(cleanText(scored.textContent), `block-score-${scored.score}`);

  // 4) 兜底: body 去噪
  const body = cleanBody();
  return wrap(cleanText(body), 'body-filtered');
}

// ---- 噪音移除 ----
const NOISE_SELECTORS = [
  'script', 'style', 'noscript', 'iframe', 'svg', 'canvas', 'video', 'audio',
  'nav', 'footer', 'header',
  '.nav', '.navbar', '.navigation', '.menu', '.sidebar', '.aside',
  '.footer', '.header', '.comment', '.comments', '#comments',
  '.advertisement', '.ad', '.ads', '.adsbygoogle', '[class*="ad-"]',
  '.social-share', '.share', '.related-posts', '.recommend',
  '.copyright', '.breadcrumb'
];

function cleanBody() {
  const clone = document.body.cloneNode(true);
  NOISE_SELECTORS.forEach(sel => {
    try { clone.querySelectorAll(sel).forEach(el => el.remove()); } catch {}
  });
  return clone.textContent || '';
}

function cleanText(text) {
  return text
    .replace(/[\t ]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[^\S\n]+/g, ' ')
    .trim()
    .slice(0, 12000);
}

function isWorthwhile(el) {
  const text = el.textContent.trim();
  if (text.length <= 100 || text.length >= 50000) return false;
  if (isNoise(el)) return false;
  const links = el.querySelectorAll('a');
  const linkTextLen = Array.from(links).reduce((sum, a) => sum + (a.textContent?.length || 0), 0);
  const linkDensity = text.length > 0 ? linkTextLen / text.length : 1;
  return linkDensity < 0.45;
}

// ---- 块评分引擎 ----
function scoreBlocks() {
  const candidates = [];
  const containers = document.querySelectorAll('div, section, main, article');

  for (const el of containers) {
    // 跳过明显噪音
    if (isNoise(el)) continue;

    const text = el.textContent.trim();
    if (text.length < 200 || text.length > 50000) continue;

    const links = el.querySelectorAll('a');
    const linkTextLen = Array.from(links).reduce((sum, a) => sum + (a.textContent?.length || 0), 0);
    const linkDensity = text.length > 0 ? linkTextLen / text.length : 1;

    // 链接密度 > 0.5 = 很可能是导航/目录/页脚
    if (linkDensity > 0.5) continue;

    // 评分: 文本越长越好，但 penalty 加在链接密度和标签过深上
    const depthPenalty = Math.max(0, (getDepth(el) - 5) * 0.05);
    const headingBonus = el.querySelectorAll('h1, h2, h3').length * 0.03;
    const score = Math.log10(text.length) * (1 - linkDensity) * (1 + headingBonus) * (1 - depthPenalty);

    candidates.push({ el, text, score, linkDensity });
  }

  if (candidates.length === 0) return null;

  // 按 score 降序
  candidates.sort((a, b) => b.score - a.score);

  // 去重: 如果 #1 包含 #2 的文本, 取 #1
  const best = candidates[0];
  return best.el;
}

function isNoise(el) {
  const tag = el.tagName.toLowerCase();
  const cls = (el.className || '').toString().toLowerCase();
  const id = (el.id || '').toLowerCase();

  const noiseWords = ['nav', 'menu', 'sidebar', 'footer', 'header', 'comment',
    'advertisement', 'ad-', 'share', 'related', 'recommend', 'breadcrumb', 'copyright'];
  return noiseWords.some(w => cls.includes(w) || id.includes(w)) ||
    ['nav', 'footer', 'header', 'aside'].includes(tag);
}

function getDepth(el) {
  let d = 0;
  while (el && el !== document.body) { d++; el = el.parentElement; }
  return d;
}

function wrap(text, method) {
  return { text, method };
}
