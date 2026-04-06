const statusEl = document.getElementById('status');

function setStatus(text) {
  statusEl.textContent = text || '';
}

async function getCurrentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function isInstagramProfileUrl(url = '') {
  if (!url.startsWith('https://www.instagram.com/')) return false;
  const match = url.match(/^https:\/\/www\.instagram\.com\/([^/?#]+)\/?(?:[?#].*)?$/);
  if (!match) return false;
  const handle = (match[1] || '').toLowerCase();
  const reserved = new Set(['accounts', 'explore', 'reels', 'direct', 'stories']);
  return Boolean(handle) && !reserved.has(handle);
}

async function openPanelPage() {
  const url = chrome.runtime.getURL('sidepanel.html');
  const tabs = await chrome.tabs.query({ currentWindow: true, url });
  if (tabs.length) {
    await chrome.tabs.update(tabs[0].id, { active: true });
  } else {
    await chrome.tabs.create({ url });
  }
}

async function openDashboard() {
  try {
    const tab = await getCurrentTab();
    if (!tab?.url?.startsWith('https://www.instagram.com/')) {
      setStatus('Önce Instagram aç, sonra tekrar dene. Kontrol paneli yine de açıldı.');
      await openPanelPage();
      return;
    }

    if (!isInstagramProfileUrl(tab.url)) {
      setStatus('Profil sayfasında değilsin. Kontrol paneli açıldı, profil sekmeni ayrıca açık tut.');
      await openPanelPage();
      return;
    }

    await openPanelPage();
    window.close();
  } catch (error) {
    console.error(error);
    setStatus(error.message || 'Dashboard açılamadı.');
  }
}

async function openInstagram() {
  await chrome.tabs.create({ url: 'https://www.instagram.com/' });
  window.close();
}

document.getElementById('openPanelBtn').addEventListener('click', openDashboard);
document.getElementById('openInstagramBtn').addEventListener('click', openInstagram);
