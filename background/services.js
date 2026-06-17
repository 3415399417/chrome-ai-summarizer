// ============================================================
//  background/services.js
//  缓存 / 配额 / 内容注入 / 面板管理
// ============================================================

export const FREE_DAILY_LIMIT = 10;
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

// ---- sidePanel 可用性 ----
let _spOk = null;
export function spOk() {
  if (_spOk !== null) return _spOk;
  try { _spOk = !!(chrome.sidePanel?.open); } catch { _spOk = false; }
  return _spOk;
}

// ---- 面板 ----
export function openPanel(tab) {
  if (spOk()) {
    const wid = (tab && typeof tab.windowId === 'number') ? tab.windowId : undefined;
    chrome.sidePanel.open(typeof wid === 'number' ? { windowId: wid } : {}, () => {
      if (chrome.runtime.lastError) fallbackTab();
    });
  } else { fallbackTab(); }
}

export function openPanelShortcut(tab) {
  if (spOk()) {
    const wid = (tab && typeof tab.windowId === 'number') ? tab.windowId : undefined;
    chrome.sidePanel.open(typeof wid === 'number' ? { windowId: wid } : {}, () => {
      if (chrome.runtime.lastError) console.warn('[AI总结] 快捷键 sidePanel 失败');
    });
  }
}

export function fallbackTab() {
  chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel/sidepanel.html'), active: true });
}

// ---- 内容注入 ----
export async function injectContent(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    return true;
  } catch (e) { return false; }
}

export function extractContent(tabId) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, { type: 'EXTRACT_PAGE_CONTENT' }, (res) => {
      if (chrome.runtime.lastError || !res?.text) resolve({ error: '提取失败' });
      else resolve(res);
    });
  });
}

// ---- 配额 ----
export async function checkQuota() {
  const d = await chrome.storage.local.get(['usageCount', 'usageDate', 'quotaLimit']);
  const today = new Date().toISOString().slice(0, 10);
  if (d.quotaLimit !== FREE_DAILY_LIMIT || d.usageDate !== today) {
    await chrome.storage.local.set({ usageCount: 0, usageDate: today, quotaLimit: FREE_DAILY_LIMIT });
    return { used: 0, limit: FREE_DAILY_LIMIT, remaining: FREE_DAILY_LIMIT };
  }
  const used = d.usageCount || 0;
  return { used, limit: FREE_DAILY_LIMIT, remaining: Math.max(0, FREE_DAILY_LIMIT - used) };
}

export async function incrementQuota() {
  const q = await checkQuota();
  await chrome.storage.local.set({ usageCount: q.used + 1 });
}

// ---- 缓存 (raw: 内部用 / checkCache: 供 sidepanel 消息) ----
async function getCacheStore() {
  const r = await chrome.storage.local.get(['summaryCache']);
  return r.summaryCache || {};
}

async function setCacheStore(cache) {
  const entries = Object.entries(cache).sort((a, b) => b[1].ts - a[1].ts);
  await chrome.storage.local.set({ summaryCache: Object.fromEntries(entries.slice(0, 50)) });
}

export async function checkCacheRaw(url, key) {
  const cache = await getCacheStore();
  const entry = cache['url_' + url + '_' + key];
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL_MS) {
    delete cache['url_' + url + '_' + key];
    await setCacheStore(cache);
    return null;
  }
  return entry;
}

export async function checkCache(url, key) {
  const entry = await checkCacheRaw(url, key);
  return entry ? { hit: true, summary: entry.summary } : { hit: false };
}

export async function saveCacheRaw(url, key, summary) {
  const cache = await getCacheStore();
  cache['url_' + url + '_' + key] = { summary, ts: Date.now() };
  await setCacheStore(cache);
}

// ---- 工具 ----
export function getCurrentTab() {
  return chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => tab);
}
