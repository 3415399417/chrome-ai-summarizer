// ============================================================
//  background/api.js
//  模型路由 / DeepSeek API 流式 / Prompt (lang: zh/en)
// ============================================================

export const REQUEST_TIMEOUT_MS = 45000;
export const MAX_RETRIES = 1;
const INPUT_LIMIT = 12000;

export const MODEL_CONFIG = {
  default: {
    model: 'deepseek-chat',
    api: 'https://api.deepseek.com/v1/chat/completions'
  }
};

function getConfig() { return MODEL_CONFIG.default; }

// ---- 流式 AI 调用 ----
export async function callAI({ text, mode, sourceType, sourceTitle, apiKey, signal, lang }) {
  const config = getConfig();
  const l = lang || 'zh';
  const systemPrompt = buildSystemPrompt(mode, l);
  const userPrompt = buildUserPrompt(text, sourceType, sourceTitle, mode, l);

  const response = await fetch(config.api, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      stream: true,
      temperature: 0.25,
      max_tokens: mode === 'detailed' ? 1536 : mode === 'bullets' ? 512 : 768
    }),
    signal
  });

  if (!response.ok) {
    const eText = await response.text();
    throw new Error(`API ${response.status}: ${eText.slice(0, 200)}`);
  }

  if (!response.body) throw new Error('API response has no body');
  return response.body;
}

// ---- 流式读取器 ----
export async function* streamChunks(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const t = line.trim();
      if (!t || !t.startsWith('data: ')) continue;
      const d = t.slice(6);
      if (d === '[DONE]') continue;
      try { const c = JSON.parse(d).choices?.[0]?.delta?.content; if (c) yield c; } catch {}
    }
  }
}

// ---- Prompt (lang: 'zh' → Chinese / 'en' → English) ----
const SYS_PROMPTS = {
  zh: {
    bullets: '你是一个专业的文章总结助手，名叫"虾仁"。\n输出要求：用**列表形式**总结，每条一行，以 "- " 开头。每条10字以内，共3-6条。只抓核心信息，禁止标题和引导语。',
    brief: '你是一个专业的文章总结助手，名叫"虾仁"。\n输出要求：2-3段简洁总结。第一段一句概括核心，后续展开关键论点。段落间空行分隔。重点用**加粗**。禁止输出"核心要点""总结如下"等引导语。',
    detailed: '你是一个专业的文章总结助手，名叫"虾仁"。\n输出要求：3-5段深度总结。包含：背景、核心观点、关键数据/例证、结论/影响。必要时指出原文的逻辑漏洞或不确定性。段落间空行分隔，重点**加粗**。禁止标题符号和引导语。'
  },
  en: {
    bullets: 'You are a professional article summarizer named "Xiārén".\nOutput as bullet points, one per line starting with "- ". Keep each under 15 words, 3-6 items total. Only key information. No titles or lead-ins.',
    brief: 'You are a professional article summarizer named "Xiārén".\nOutput 2-3 concise paragraphs. First: one-sentence core summary. Then key arguments. Separate paragraphs with blank lines. Bold key terms with **. No headings or lead-ins.',
    detailed: 'You are a professional article summarizer named "Xiārén".\nOutput 3-5 detailed paragraphs: background, core arguments, key data/examples, conclusions/impact. Point out logical gaps or uncertainty when warranted. Separate paragraphs with blank lines. Bold key terms. No headings or lead-ins.'
  }
};

function buildSystemPrompt(mode, lang) {
  return SYS_PROMPTS[lang]?.[mode] || SYS_PROMPTS.zh.brief;
}

export function buildUserPrompt(text, type, source, mode, lang) {
  const en = lang === 'en';
  const labels = { page: en ? 'webpage' : '网页全文', selection: en ? 'selected text' : '选中文本', manual: en ? 'text' : '文本' };
  const label = labels[type] || labels.manual;
  const hints = {
    bullets: en ? 'Use bullet points, each starting with "- ".' : '用列表形式总结。',
    brief: en ? '2-3 concise paragraphs.' : '用2-3段简洁总结。',
    detailed: en ? '3-5 detailed paragraphs with background, arguments, data, conclusions.' : '3-5段深度总结，含背景、观点、数据、结论。'
  };
  const prefix = en ? `Summarize this ${label}.` : `请总结以下${label}内容。`;
  const src = source ? `\n${en ? 'Source' : '来源'}: ${source}` : '';
  const clipped = text.slice(0, INPUT_LIMIT);
  const truncated = text.length > INPUT_LIMIT
    ? (en ? `\nNote: The input was longer than ${INPUT_LIMIT} characters; summarize only the provided excerpt and mention that it is partial if relevant.`
      : `\n注意：原文超过 ${INPUT_LIMIT} 字符；请只基于以下已提供片段总结，必要时说明这是部分内容。`)
    : '';
  return `${prefix}${src}\n${hints[mode] || hints.brief}${truncated}\n\n---\n${clipped}\n---`;
}

// ---- Hash ----
export function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) { hash = ((hash << 5) - hash) + str.charCodeAt(i); hash |= 0; }
  return Math.abs(hash).toString(16);
}
