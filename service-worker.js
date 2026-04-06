chrome.runtime.onInstalled.addListener(() => {
  console.log('IG Unfollower Pro yüklendi.');
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'PING_BACKGROUND') {
    sendResponse({ ok: true, from: 'service-worker', tabId: sender?.tab?.id || null });
    return true;
  }
  return false;
});
