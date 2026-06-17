// ============================================================
//  sidepanel.js — v1.4.0  i18n 支持
// ============================================================

const FREE_LIMIT = 10;

// ---- i18n ----
function applyI18n() {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = chrome.i18n.getMessage(el.dataset.i18n) || el.textContent;
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    el.placeholder = chrome.i18n.getMessage(el.dataset.i18nPlaceholder) || el.placeholder;
  });
}
// UI 文案 → chrome.i18n (跟浏览器); AI 输出语言 → outputLang toggle
const _m = (key, subs) => chrome.i18n.getMessage(key, subs) || key;

// ---- State ----
let state = {
  apiKey: '',
  sourceText: '',
  sourceType: '',
  sourceTitle: '',
  sourceUrl: '',
  summaryMode: 'brief',
  outputLang: 'zh',
  isStreaming: false,
  finalResult: '',
  bgPort: null
};

// ---- DOM ----
const $ = (s) => document.querySelector(s);
const els = {
  quotaBadge: $('#quotaBadge'),
  sourceInfo: $('#sourceInfo'), sourceType: $('#sourceType'), sourceText: $('#sourceText'), sourceChars: $('#sourceChars'),
  manualInput: $('#manualInput'), textInput: $('#textInput'),
  previewArea: $('#previewArea'), previewContent: $('#previewContent'),
  apiKeyWarning: $('#apiKeyWarning'),
  summarizeBtn: $('#summarizeBtn'),
  loadingArea: $('#loadingArea'), loadingText: $('#loadingText'), loadingSub: $('#loadingSub'),
  resultArea: $('#resultArea'), resultModel: $('.result-model'),
  cacheBadge: $('#cacheBadge'),
  resultCard: $('#resultCard'), resultContent: $('#resultContent'), cursorBlink: $('#cursorBlink'),
  copyBtn: $('#copyBtn'), exportBtn: $('#exportBtn'), newSummaryBtn: $('#newSummaryBtn'),
  errorArea: $('#errorArea'), errorMessage: $('#errorMessage')
};

// ---- Init ----
document.addEventListener('DOMContentLoaded', async () => {
  applyI18n();
  await loadLang();
  await loadApiKey();
  await updateQuotaDisplay();
  await checkPendingTask();
  bindEvents();
  bindManualInput();
  bindModeSelector();
  bindLangToggle();
});

async function loadApiKey() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'GET_API_KEY' }, (res) => {
      state.apiKey = res?.apiKey || '';
      if (!state.apiKey) els.apiKeyWarning.classList.remove('hidden');
      resolve();
    });
  });
}

async function updateQuotaDisplay() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'QUOTA_CHECK' }, (q) => {
      const rem = q?.remaining ?? FREE_LIMIT;
      els.quotaBadge.textContent = `${rem}/${FREE_LIMIT}`;
      els.quotaBadge.classList.toggle('low', rem <= 1);
      resolve(q);
    });
  });
}

async function checkPendingTask() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'GET_PENDING_TASK' }, async (res) => {
      if (!res?.task) { showManualMode(); return resolve(); }
      await processTask(res.task);
      resolve();
    });
  });
}

async function processTask(task) {
  state.sourceType = task.type;
  state.sourceTitle = task.source || '';
  state.sourceUrl = task.url || '';

  if (task.type === 'selection') {
    state.sourceText = task.text;
    showSourcePreview(task.text, task.source, _m('sourceTypeSelection'));
    enableSummarize();
  } else if (task.type === 'page') {
    els.loadingArea.classList.remove('hidden');
    els.loadingText.textContent = _m('extractingContent');

    chrome.runtime.sendMessage({ type: 'GET_PAGE_CONTENT' }, (cr) => {
      els.loadingArea.classList.add('hidden');
      if (cr?.text) {
        state.sourceText = cr.text;
        state.sourceTitle = cr.source || task.source;
        state.sourceUrl = task.url;
        showSourcePreview(cr.text, state.sourceTitle, _m('sourceTypePage'));
        enableSummarize();
      } else {
        showError(_m('contentExtractFailed'));
        showManualMode();
      }
    });
  }
}

chrome.storage.onChanged.addListener((changes) => {
  if (changes.pendingTask && changes.pendingTask.newValue) {
    processTask(changes.pendingTask.newValue);
  }
});

function showManualMode() {
  els.manualInput.classList.remove('hidden');
}

function bindManualInput() {
  els.textInput.addEventListener('input', () => {
    const t = els.textInput.value.trim();
    state.sourceText = t;
    state.sourceType = 'manual';
    state.sourceTitle = 'manual';
    state.sourceUrl = '';
    els.summarizeBtn.disabled = t.length < 10;
  });
}

function showSourcePreview(text, source, label) {
  els.sourceInfo.classList.remove('hidden');
  els.sourceType.textContent = label;
  els.sourceText.textContent = source || '-';
  els.sourceChars.textContent = _m('sourceChars', [text.length.toString()]);
  els.previewArea.classList.remove('hidden');
  els.previewContent.textContent = text.slice(0, 500) + (text.length > 500 ? '\n\n' + _m('sourcePreviewMore', [text.length.toString()]) : '');
  els.manualInput.classList.add('hidden');
}

function enableSummarize() { els.summarizeBtn.disabled = false; }

function bindModeSelector() {
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.summaryMode = btn.dataset.mode;
    });
  });
}

async function loadLang() {
  const r = await chrome.storage.local.get(['outputLang']);
  state.outputLang = r.outputLang || 'zh';
  updateLangUI();
}

function bindLangToggle() {
  const btn = document.getElementById('langToggle');
  btn.addEventListener('click', async () => {
    state.outputLang = state.outputLang === 'zh' ? 'en' : 'zh';
    await chrome.storage.local.set({ outputLang: state.outputLang });
    updateLangUI();
  });
}

function updateLangUI() {
  const btn = document.getElementById('langToggle');
  btn.textContent = state.outputLang === 'zh' ? '中' : 'EN';
  btn.title = state.outputLang === 'zh' ? '切换 AI 输出为英文' : 'Switch AI output to Chinese';
  btn.classList.toggle('en', state.outputLang === 'en');
}

function bindEvents() {
  els.summarizeBtn.addEventListener('click', handleSummarize);
  els.copyBtn.addEventListener('click', handleCopy);
  els.exportBtn.addEventListener('click', handleExport);
  els.newSummaryBtn.addEventListener('click', handleNewSummary);
  $('#goSettings')?.addEventListener('click', (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });
}

// ---- Summarize ----
async function handleSummarize() {
  if (state.isStreaming) return;
  if (!state.sourceText || state.sourceText.trim().length < 10) { showError(_m('textTooShort')); return; }
  if (!state.apiKey) { showError(_m('noApiKey')); return; }

  const quota = await new Promise(r => chrome.runtime.sendMessage({ type: 'QUOTA_CHECK' }, r));
  if (quota.remaining <= 0) { showError(_m('quotaExceeded')); return; }

  const textHash = hashString(state.sourceText);
  const cacheResult = await new Promise(r => chrome.runtime.sendMessage({
    type: 'CHECK_CACHE', url: state.sourceUrl, textHash, mode: state.summaryMode + '_' + state.outputLang
  }, r));

  if (cacheResult?.hit) {
    state.finalResult = cacheResult.summary;
    els.resultContent.innerHTML = renderText(state.finalResult);
    els.cacheBadge.classList.remove('hidden');
    setUIState('done');
    return;
  }

  els.cacheBadge.classList.add('hidden');
  startStreaming();
}

function startStreaming() {
  setUIState('loading');
  els.loadingText.textContent = _m('aiAnalyzing');
  els.loadingSub.textContent = '';

  state.isStreaming = true;
  state.finalResult = '';

  const port = chrome.runtime.connect({ name: 'summarize' });
  state.bgPort = port;

  port.onMessage.addListener((msg) => {
    if (msg.type === 'CHUNK') {
      if (!state.isStreaming) return;
      if (els.loadingArea.classList.contains('hidden') === false) {
        setUIState('streaming');
        els.cursorBlink.classList.remove('hidden');
      }
      state.finalResult += msg.content;
      els.resultContent.innerHTML = renderText(state.finalResult);
      els.resultCard.scrollTop = els.resultCard.scrollHeight;
    } else if (msg.type === 'RETRY') {
      els.loadingText.textContent = _m('retrying', [msg.attempt.toString(), msg.max.toString()]);
    } else if (msg.type === 'CACHED') {
      state.finalResult = msg.summary;
      els.resultContent.innerHTML = renderText(state.finalResult);
      els.cacheBadge.classList.remove('hidden');
      finishStreaming();
    } else if (msg.type === 'DONE') {
      if (msg.fullResult) state.finalResult = msg.fullResult;
      finishStreaming();
    } else if (msg.type === 'ERROR') {
      showError(msg.message);
      finishStreaming(true);
    }
  });

  port.onDisconnect.addListener(() => {
    if (state.isStreaming) {
      showError(_m('connectionLost'));
      finishStreaming(true);
    }
  });

  port.postMessage({
    type: 'START_SUMMARIZE',
    text: state.sourceText, mode: state.summaryMode,
    sourceType: state.sourceType, sourceTitle: state.sourceTitle, url: state.sourceUrl,
    lang: state.outputLang
  });
}

// ---- Render ----
function renderText(text) {
  let html = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  html = html.replace(/^#{1,3}\s+/gm, '');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const paras = html.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  html = paras.map(p => {
    const lines = p.split('\n');
    const isList = lines.every(l => /^[-*•]\s|^\d+[\.\)、]\s/.test(l.trim()));
    if (isList && lines.length > 1) {
      return `<ul>${lines.map(l => `<li>${l.replace(/^[-*•]\s+|^\d+[\.\)、]\s+/, '')}</li>`).join('')}</ul>`;
    }
    return `<p>${p.replace(/\n/g, '<br>')}</p>`;
  }).join('\n');
  return html || '<p>&nbsp;</p>';
}

function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) { hash = ((hash << 5) - hash) + str.charCodeAt(i); hash |= 0; }
  return Math.abs(hash).toString(16);
}

function handleCopy() {
  if (!state.finalResult) return;
  navigator.clipboard.writeText(state.finalResult).then(() => {
    const orig = _m('copyBtn');
    els.copyBtn.innerHTML = _m('copied');
    setTimeout(() => { els.copyBtn.textContent = orig; }, 2000);
  });
}

function handleExport() {
  if (!state.finalResult) return;
  const date = new Date().toISOString().slice(0, 10);
  const title = state.sourceTitle || 'summary';
  const md = `# ${title}\n\n> ${date} · ${state.sourceUrl || ''}\n\n${state.finalResult}`;
  const blob = new Blob([md], { type: 'text/markdown' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `summary_${date}_${title.slice(0, 30).replace(/[<>:"/\\|?*]/g,'_')}.md`;
  a.click();
  URL.revokeObjectURL(a.href);
  const orig = _m('exportBtn');
  els.exportBtn.textContent = _m('downloaded');
  setTimeout(() => { els.exportBtn.textContent = orig; }, 2000);
}

function handleNewSummary() {
  finishStreaming(true);
  state.sourceText = ''; state.sourceType = ''; state.sourceTitle = ''; state.sourceUrl = '';
  state.finalResult = '';
  setUIState('idle');
  els.sourceInfo.classList.add('hidden');
  els.previewArea.classList.add('hidden');
  els.resultArea.classList.add('hidden');
  els.errorArea.classList.add('hidden');
  els.cacheBadge.classList.add('hidden');
  els.textInput.value = '';
  showManualMode();
  els.summarizeBtn.disabled = true;
}

function finishStreaming(isError) {
  if (state.bgPort) { try { state.bgPort.disconnect(); } catch {} state.bgPort = null; }
  state.isStreaming = false;
  els.cursorBlink.classList.add('hidden');
  if (!isError) { setUIState('done'); updateQuotaDisplay(); }
}

function setUIState(st) {
  els.loadingArea.classList.add('hidden');
  els.resultArea.classList.add('hidden');
  els.errorArea.classList.add('hidden');
  switch (st) {
    case 'loading': els.loadingArea.classList.remove('hidden'); els.summarizeBtn.disabled = true; break;
    case 'streaming': els.resultArea.classList.remove('hidden'); els.copyBtn.disabled = true; els.exportBtn.disabled = true; els.newSummaryBtn.classList.add('hidden'); break;
    case 'done': els.resultArea.classList.remove('hidden'); els.copyBtn.disabled = false; els.exportBtn.disabled = false; els.newSummaryBtn.classList.remove('hidden'); break;
    case 'idle': break;
  }
}

function showError(msg) { els.errorArea.classList.remove('hidden'); els.errorMessage.textContent = msg; }
