// ============================================================
//  background/index.js — 入口/编排层
//  v1.3.0  只做消息路由 + 流程编排, 业务在 services/api
// ============================================================

import { callAI, streamChunks, hashString, REQUEST_TIMEOUT_MS, MAX_RETRIES } from './api.js';
import {
  FREE_DAILY_LIMIT, openPanel, openPanelShortcut,
  injectContent, extractContent, checkQuota, incrementQuota,
  checkCache, checkCacheRaw, saveCacheRaw, getCurrentTab
} from './services.js';

console.log('[AI总结] SW 启动 (modular v1.3.0)');

// ---- 菜单 ----
function setupMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'summarize-selection', title: chrome.i18n.getMessage('contextMenuSelection'), contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'summarize-page', title: chrome.i18n.getMessage('contextMenuPage'), contexts: ['page'] });
  });
}
setupMenus();

chrome.runtime.onInstalled.addListener((details) => {
  console.log('[AI总结] onInstalled:', details.reason);
  setupMenus();
});

// ---- 右键菜单 ----
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'summarize-selection') {
    if (!info.selectionText) return;
    chrome.storage.local.set({
      pendingTask: { type: 'selection', text: info.selectionText, source: tab?.title || '', url: tab?.url || '' }
    }, () => openPanel(tab));
  }
  if (info.menuItemId === 'summarize-page') {
    chrome.storage.local.set({
      pendingTask: { type: 'page', source: tab?.title || '', url: tab?.url || '' }
    }, () => openPanel(tab));
  }
});

// ---- 快捷键 ----
chrome.commands.onCommand.addListener((command) => {
  if (command === 'summarize-page') {
    getCurrentTab().then((tab) => {
      if (!tab) return;
      chrome.storage.local.set({
        pendingTask: { type: 'page', source: tab.title || '', url: tab.url || '' }
      }, () => openPanelShortcut(tab));
    });
  }
});

// ---- 简单消息路由 ----
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'GET_PAGE_CONTENT') {
    getCurrentTab().then(async (tab) => {
      if (!tab?.id) return sendResponse({ error: '无标签页' });
      const ok = await injectContent(tab.id);
      if (!ok) return sendResponse({ error: '无法注入脚本' });
      setTimeout(async () => sendResponse(await extractContent(tab.id)), 200);
    });
    return true;
  }

  if (message.type === 'CHECK_CACHE') {
    checkCache(message.url, message.textHash + '_' + (message.mode || '')).then(sendResponse);
    return true;
  }

  if (message.type === 'QUOTA_CHECK') { checkQuota().then(sendResponse); return true; }

  if (message.type === 'GET_API_KEY') {
    chrome.storage.local.get(['apiKey'], r => sendResponse({ apiKey: r.apiKey || '' }));
    return true;
  }

  if (message.type === 'GET_PENDING_TASK') {
    chrome.storage.local.get(['pendingTask'], r => {
      if (r.pendingTask) chrome.storage.local.remove('pendingTask');
      sendResponse({ task: r.pendingTask || null });
    });
    return true;
  }

  return false;
});

// ---- 总结流程编排 (端口流式) ----
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'summarize') return;

  let aborted = false;
  let activeController = null;

  port.onDisconnect.addListener(() => {
    aborted = true;
    if (activeController) activeController.abort();
  });

  port.onMessage.addListener(async (msg) => {
    if (msg.type !== 'START_SUMMARIZE' || aborted) return;

    const { text, mode, sourceType, sourceTitle, url, lang } = msg;
    if (!text || text.trim().length < 10) {
      port.postMessage({ type: 'ERROR', message: '文本太短' });
      return;
    }

    // 1) API Key
    const { apiKey } = await chrome.storage.local.get(['apiKey']);
    if (!apiKey) {
      port.postMessage({ type: 'ERROR', message: '请先设置 API Key' });
      return;
    }

    // 2) 配额
    const quota = await checkQuota();
    if (quota.remaining <= 0) {
      port.postMessage({ type: 'ERROR', message: '今日免费次数已用完' });
      return;
    }

    // 3) 缓存
    const cacheKey = hashString(text) + '_' + mode + '_' + (lang || 'zh');
    const cached = await checkCacheRaw(url, cacheKey);
    if (cached) {
      port.postMessage({ type: 'CACHED', summary: cached.summary });
      return;
    }

    // 4) 调用 API (带重试)
    let retries = 0;
    while (retries <= MAX_RETRIES) {
      if (aborted) return;
      let timeoutId = null;
      try {
        activeController = new AbortController();
        timeoutId = setTimeout(() => activeController.abort(), REQUEST_TIMEOUT_MS);
        if (retries > 0) port.postMessage({ type: 'RETRY', attempt: retries, max: MAX_RETRIES });

        const body = await callAI({ text, mode, sourceType, sourceTitle, apiKey, signal: activeController.signal, lang });

        // 流式推送
        let fullResult = '';
        for await (const chunk of streamChunks(body)) {
          if (aborted) break;
          fullResult += chunk;
          port.postMessage({ type: 'CHUNK', content: chunk });
        }

        // 成功 → 存缓存 + 扣配额
        if (!aborted) {
          await saveCacheRaw(url, cacheKey, fullResult);
          await incrementQuota();
          port.postMessage({ type: 'DONE', fullResult });
        }
        clearTimeout(timeoutId);
        activeController = null;
        return;

      } catch (err) {
        if (timeoutId) clearTimeout(timeoutId);
        activeController = null;
        if (aborted) return;
        if (err.name === 'AbortError' && retries < MAX_RETRIES) { retries++; continue; }
    const msg = err.name === 'AbortError'
          ? chrome.i18n.getMessage('timeoutError', [retries.toString()])
          : `${chrome.i18n.getMessage('apiError')}: ${err.message}`;
        port.postMessage({ type: 'ERROR', message: msg });
        return;
      }
    }
  });
});

console.log('[AI总结] SW 就绪');
