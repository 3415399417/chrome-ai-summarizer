// ============================================================
//  popup.js — v1.4.1   UI i18n (跟浏览器) + AI 语言独立切换
// ============================================================

document.addEventListener('DOMContentLoaded', async () => {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = chrome.i18n.getMessage(el.dataset.i18n) || el.textContent;
  });
  await updateQuota();
  bindEvents();
});

async function updateQuota() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'QUOTA_CHECK' }, (quota) => {
      const el = document.getElementById('quotaDisplay');
      if (el && quota) {
        el.textContent = chrome.i18n.getMessage('popupQuota', [quota.remaining.toString(), quota.limit.toString()]);
      }
      resolve(quota);
    });
  });
}

function openPanel() {
  if (chrome.sidePanel && chrome.sidePanel.open) {
    chrome.sidePanel.open({}, () => {
      if (chrome.runtime.lastError) {
        chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel/sidepanel.html'), active: true });
      }
    });
  } else {
    chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel/sidepanel.html'), active: true });
  }
}

function bindEvents() {
  document.getElementById('summarizePageBtn').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.storage.local.set({
      pendingTask: { type: 'page', source: tab.title || '', url: tab.url || '' }
    });
    openPanel(); window.close();
  });

  document.getElementById('openSidePanelBtn').addEventListener('click', async () => {
    await chrome.storage.local.remove('pendingTask');
    openPanel(); window.close();
  });

  document.getElementById('settingsLink').addEventListener('click', (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
    window.close();
  });
}
