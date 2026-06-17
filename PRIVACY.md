# AI Summarizer — Chrome Extension

## 📊 What data is sent to DeepSeek
When you use the "AI Summarize" feature, the text content from the webpage you are viewing is sent to the DeepSeek Chat API (`api.deepseek.com`) for the sole purpose of generating a summary. This text is used only for the API request and is not stored on any server we control.

## 🔑 API Key
Your DeepSeek API Key is stored **locally** in your browser using Chrome extension storage (`chrome.storage.local`). It is used only to authenticate requests to DeepSeek's API endpoint and is not sent to any server controlled by this extension developer.

## ❌ What we DON'T collect
- We do **not** collect personal information
- We do **not** track your browsing history
- We do **not** use analytics or any third-party tracking
- We do **not** sell or share any data
- We do **not** store full webpage content after summarization

## 💾 Local Storage
The extension stores only:
- Your API Key in Chrome extension storage
- A local cache of recent generated summaries (24h TTL, stored only on your device)
- Your language/UI preferences

All data stays on your device and is never uploaded anywhere except during the DeepSeek API request for summarization.

## 🔄 Data Processing
The extension processes page text only after you explicitly choose a summarize action, such as:
- clicking "Summarize This Page"
- using the right-click summarize command
- pasting text into the side panel and clicking summarize

The extension requests temporary access to the active tab only to extract readable text for the summary you asked for. It does not continuously monitor pages or browsing history.

## 🗑️ Data Deletion
You can remove all stored data by:
1. Opening the extension settings and clearing your API Key
2. Removing the extension from Chrome

## 📧 Contact
For questions regarding this privacy policy, open an issue at the extension's support page.

---

_Last updated: 2026-06-16_
