// ============================================================
//  options.js — v1.4.1   UI i18n (跟浏览器)
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = chrome.i18n.getMessage(el.dataset.i18n) || el.textContent;
  });
  document.title = chrome.i18n.getMessage('optionsTitle') || document.title;
  loadSettings();
  bindEvents();
});

function loadSettings() {
  chrome.storage.local.get(['apiKey'], (result) => {
    const input = document.getElementById('apiKey');
    if (result.apiKey) input.value = result.apiKey;
  });
}

function bindEvents() {
  document.getElementById('toggleVisibility').addEventListener('click', () => {
    const input = document.getElementById('apiKey');
    const btn = document.getElementById('toggleVisibility');
    if (input.type === 'password') { input.type = 'text'; btn.textContent = '🙈'; }
    else { input.type = 'password'; btn.textContent = '👁️'; }
  });

  document.getElementById('saveBtn').addEventListener('click', () => {
    const apiKey = document.getElementById('apiKey').value.trim();
    if (!apiKey) { showStatus(chrome.i18n.getMessage('optionsEnterKey'), 'error'); return; }
    if (!apiKey.startsWith('sk-')) { showStatus(chrome.i18n.getMessage('optionsBadFormat'), 'error'); return; }

    chrome.storage.local.set({ apiKey }, () => {
      if (chrome.runtime.lastError) {
        showStatus(chrome.i18n.getMessage('optionsSaveFailed', [chrome.runtime.lastError.message]), 'error');
      } else {
        showStatus(chrome.i18n.getMessage('optionsSaved'), 'success');
      }
    });
  });

  document.getElementById('apiKey').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') document.getElementById('saveBtn').click();
  });
}

function showStatus(msg, type) {
  const el = document.getElementById('saveStatus');
  el.textContent = msg;
  el.style.color = type === 'error' ? '#ef4444' : '#10b981';
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 3000);
}
