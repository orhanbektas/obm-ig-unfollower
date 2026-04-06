const els = {
  scanFollowersBtn: document.getElementById('scanFollowersBtn'),
  scanFollowingBtn: document.getElementById('scanFollowingBtn'),
  analyzeBtn: document.getElementById('analyzeBtn'),
  resetBtn: document.getElementById('resetBtn'),
  exportCsvBtn: document.getElementById('exportCsvBtn'),
  copyBtn: document.getElementById('copyBtn'),
  copyLogsBtn: document.getElementById('copyLogsBtn'),
  clearLogsBtn: document.getElementById('clearLogsBtn'),
  searchInput: document.getElementById('searchInput'),
  resultTypeSelect: document.getElementById('resultTypeSelect'),
  resultsList: document.getElementById('resultsList'),
  resultsMeta: document.getElementById('resultsMeta'),
  status: document.getElementById('status'),
  progressBar: document.getElementById('progressBar'),
  progressText: document.getElementById('progressText'),
  scanMeta: document.getElementById('scanMeta'),
  unfollowStatus: document.getElementById('unfollowStatus'),
  startUnfollowBtn: document.getElementById('startUnfollowBtn'),
  pauseUnfollowBtn: document.getElementById('pauseUnfollowBtn'),
  resumeUnfollowBtn: document.getElementById('resumeUnfollowBtn'),
  unfollowBatchSize: document.getElementById('unfollowBatchSize'),
  followersCount: document.getElementById('followersCount'),
  followingCount: document.getElementById('followingCount'),
  notFollowingBackCount: document.getElementById('notFollowingBackCount'),
  fansCount: document.getElementById('fansCount'),
  mutualCount: document.getElementById('mutualCount'),
  ignoreCount: document.getElementById('ignoreCount'),
  logsList: document.getElementById('logsList'),
  template: document.getElementById('resultItemTemplate')
};

const STORAGE_KEYS = {
  followers: 'ig_followers',
  following: 'ig_following',
  analysis: 'ig_analysis',
  ignored: 'ig_ignored',
  logs: 'ig_logs',
  scanMeta: 'ig_scan_meta',
  unfollowHistory: 'ig_unfollow_history'
};

const state = {
  scanInProgress: false,
  unfollowPaused: false,
  unfollowRunning: false,
  logs: []
};

function nowIso() {
  return new Date().toISOString();
}

function isInstagramProfileUrl(url = '') {
  if (!url.startsWith('https://www.instagram.com/')) return false;
  const match = url.match(/^https:\/\/www\.instagram\.com\/([^/?#]+)\/?(?:[?#].*)?$/);
  if (!match) return false;
  const handle = (match[1] || '').toLowerCase();
  const reserved = new Set(['accounts', 'explore', 'reels', 'direct', 'stories']);
  return Boolean(handle) && !reserved.has(handle);
}

async function getStorage(keys) {
  return chrome.storage.local.get(keys);
}

async function setStorage(obj) {
  return chrome.storage.local.set(obj);
}

function log(level, event, details = '') {
  const entry = {
    ts: nowIso(),
    level,
    event,
    details
  };
  state.logs.unshift(entry);
  state.logs = state.logs.slice(0, 500);
  setStorage({ [STORAGE_KEYS.logs]: state.logs }).catch(() => {});
  renderLogs();
}

function renderLogs() {
  els.logsList.innerHTML = '';
  const items = state.logs.slice(0, 60);
  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'result-item muted';
    li.textContent = 'Henüz log yok.';
    els.logsList.appendChild(li);
    return;
  }

  for (const item of items) {
    const li = document.createElement('li');
    li.className = 'result-item';
    li.innerHTML = `<div class="row-main"><strong>[${item.level}] ${item.event}</strong></div><div class="row-sub muted small">${item.ts} — ${item.details || '-'}</div>`;
    els.logsList.appendChild(li);
  }
}

function setStatus(text) {
  els.status.textContent = text;
}

function setProgress(percent, text) {
  els.progressBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  els.progressText.textContent = text;
}

async function getBestInstagramProfileTab() {
  const tabs = await chrome.tabs.query({ url: ['https://www.instagram.com/*', 'https://instagram.com/*'] });
  if (!tabs.length) {
    throw new Error('Açık Instagram sekmesi bulunamadı. Önce Instagram açıp tekrar dene.');
  }

  const profileTabs = tabs.filter(t => isInstagramProfileUrl(t.url || ''));
  return profileTabs.find(t => t.active) || profileTabs[0] || tabs.find(t => t.active) || tabs[0];
}

function normalizeUsers(list = []) {
  return Array.from(new Set(list.map(v => String(v || '').trim().toLowerCase()).filter(Boolean))).sort();
}

function computeAnalysis(followers, following, ignored) {
  const followersSet = new Set(followers);
  const followingSet = new Set(following);
  const ignoredSet = new Set(ignored);

  const notFollowingBack = following.filter(u => !followersSet.has(u) && !ignoredSet.has(u));
  const fans = followers.filter(u => !followingSet.has(u) && !ignoredSet.has(u));
  const mutual = following.filter(u => followersSet.has(u) && !ignoredSet.has(u));

  return { followers, following, notFollowingBack, fans, mutual, ignored };
}

async function saveAnalysis() {
  const data = await getStorage([STORAGE_KEYS.followers, STORAGE_KEYS.following, STORAGE_KEYS.ignored]);
  const followers = normalizeUsers(data[STORAGE_KEYS.followers] || []);
  const following = normalizeUsers(data[STORAGE_KEYS.following] || []);
  const ignored = normalizeUsers(data[STORAGE_KEYS.ignored] || []);
  const analysis = computeAnalysis(followers, following, ignored);
  await setStorage({ [STORAGE_KEYS.analysis]: analysis });
  renderAnalysis(analysis);
  return analysis;
}

function renderAnalysis(analysis) {
  els.followersCount.textContent = analysis.followers.length;
  els.followingCount.textContent = analysis.following.length;
  els.notFollowingBackCount.textContent = analysis.notFollowingBack.length;
  els.fansCount.textContent = analysis.fans.length;
  els.mutualCount.textContent = analysis.mutual.length;
  els.ignoreCount.textContent = analysis.ignored.length;
  renderResults();
}

async function loadAnalysis() {
  const data = await getStorage([STORAGE_KEYS.analysis, STORAGE_KEYS.scanMeta, STORAGE_KEYS.logs]);
  if (data[STORAGE_KEYS.analysis]) {
    renderAnalysis(data[STORAGE_KEYS.analysis]);
  }
  if (data[STORAGE_KEYS.scanMeta]) {
    const m = data[STORAGE_KEYS.scanMeta];
    els.scanMeta.textContent = `Son tarama: ${m.mode || '-'} | ${m.count || 0} kullanıcı | kalite ${(Math.round((m.completenessScore || 0) * 100))}% | ${Math.round((m.durationMs || 0) / 1000)} sn`;
  }
  state.logs = data[STORAGE_KEYS.logs] || [];
  renderLogs();
}

function currentResultKey() {
  return els.resultTypeSelect.value;
}

async function renderResults() {
  const { ig_analysis } = await getStorage([STORAGE_KEYS.analysis]);
  const analysis = ig_analysis || { followers: [], following: [], notFollowingBack: [], fans: [], mutual: [], ignored: [] };
  const search = els.searchInput.value.trim().toLowerCase();
  const key = currentResultKey();
  const list = (analysis[key] || []).filter(u => !search || u.includes(search));

  els.resultsList.innerHTML = '';
  els.resultsMeta.textContent = `${labelForKey(key)}: ${list.length} kayıt`;

  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'result-item muted';
    li.textContent = 'Sonuç bulunamadı.';
    els.resultsList.appendChild(li);
    return;
  }

  for (const username of list) {
    const node = els.template.content.firstElementChild.cloneNode(true);
    const link = node.querySelector('.user-link');
    const sub = node.querySelector('.row-sub');
    const ignoreBtn = node.querySelector('.ignore-btn');
    link.textContent = `@${username}`;
    link.href = `https://www.instagram.com/${username}/`;
    sub.textContent = resultSubtext(key, username, analysis);

    if (key === 'notFollowingBack') {
      ignoreBtn.textContent = 'Takibi Bırak';
      ignoreBtn.addEventListener('click', async () => {
        await unfollowSingle(username);
      });
    } else {
      ignoreBtn.textContent = 'Yoksay';
      ignoreBtn.addEventListener('click', async () => {
        await addIgnored(username);
      });
    }

    els.resultsList.appendChild(node);
  }
}

function labelForKey(key) {
  const labels = {
    notFollowingBack: 'Beni takip etmeyenler',
    fans: 'Benim takip etmediklerim',
    mutual: 'Karşılıklı takip',
    followers: 'Tüm takipçiler',
    following: 'Tüm takip edilenler',
    ignored: 'Yoksay listesi'
  };
  return labels[key] || key;
}

function resultSubtext(key, username, analysis) {
  if (key === 'notFollowingBack') return 'Sen takip ediyorsun, o seni takip etmiyor.';
  if (key === 'fans') return 'O seni takip ediyor, sen onu takip etmiyorsun.';
  if (key === 'mutual') return 'Karşılıklı takip var.';
  if (key === 'ignored') return 'Analizlerden hariç tutuluyor.';
  const isFollower = analysis.followers.includes(username);
  const isFollowing = analysis.following.includes(username);
  if (isFollower && isFollowing) return 'Karşılıklı takip';
  if (isFollower) return 'Seni takip ediyor';
  if (isFollowing) return 'Sen takip ediyorsun';
  return 'Durum bilinmiyor';
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function withTimeout(promise, ms, msg) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(msg)), ms))
  ]);
}

async function ensureContentScript(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content.js']
  });
  await delay(150);
}

async function sendActionToContent(tabId, action, timeoutMs = 30000) {
  try {
    return await withTimeout(
      chrome.tabs.sendMessage(tabId, action),
      timeoutMs,
      'İçerik betiği yanıt vermedi. Sayfayı yenileyip tekrar dene.'
    );
  } catch (error) {
    const text = String(error?.message || error || '');
    const noReceiver = text.includes('Receiving end does not exist') || text.includes('Could not establish connection');

    if (!noReceiver) throw error;

    log('warn', 'content_missing', 'Content script yeniden enjekte ediliyor');
    await ensureContentScript(tabId);

    return withTimeout(
      chrome.tabs.sendMessage(tabId, action),
      timeoutMs,
      'İçerik betiği yeniden yüklendi ama yanıt vermedi. Instagram sekmesini yenileyip tekrar dene.'
    );
  }
}

async function runScan(mode) {
  if (state.scanInProgress) {
    setStatus('Tarama zaten çalışıyor.');
    return;
  }

  state.scanInProgress = true;
  els.scanFollowersBtn.disabled = true;
  els.scanFollowingBtn.disabled = true;

  setProgress(5, 'Tarama hazırlanıyor...');
  setStatus(mode === 'followers' ? 'Takipçiler taranıyor...' : 'Takip edilenler taranıyor...');
  log('info', 'scan_start', mode);

  try {
    const tab = await getBestInstagramProfileTab();
    const response = await sendActionToContent(tab.id, { type: 'START_SCAN', mode }, 120000);

    if (!response?.ok) {
      throw new Error(response?.error || 'Tarama başarısız.');
    }

    const users = normalizeUsers(response.users || []);
    const meta = response.meta || {};
    if (!users.length) {
      throw new Error('Tarama boş sonuç verdi.');
    }

    await setStorage({
      [mode === 'followers' ? STORAGE_KEYS.followers : STORAGE_KEYS.following]: users,
      [STORAGE_KEYS.scanMeta]: {
        mode,
        count: users.length,
        completenessScore: meta.completenessScore || 0,
        durationMs: meta.durationMs || 0,
        loops: meta.loops || 0,
        at: nowIso()
      }
    });

    await saveAnalysis();

    const score = Math.round((meta.completenessScore || 0) * 100);
    els.scanMeta.textContent = `Son tarama: ${mode} | ${users.length} kullanıcı | kalite ${score}% | ${Math.round((meta.durationMs || 0) / 1000)} sn`;

    setProgress(100, `${users.length} kullanıcı toplandı.`);
    setStatus('Tarama tamamlandı.');
    log('info', 'scan_success', `${mode} count=${users.length} score=${score}`);
  } catch (error) {
    console.error(error);
    setProgress(0, 'Hata');
    setStatus(error.message || 'Tarama sırasında hata oluştu.');
    log('error', 'scan_failed', error.message || 'unknown');
  } finally {
    state.scanInProgress = false;
    els.scanFollowersBtn.disabled = false;
    els.scanFollowingBtn.disabled = false;
  }
}

async function addIgnored(username) {
  const data = await getStorage([STORAGE_KEYS.ignored]);
  const ignored = normalizeUsers([...(data[STORAGE_KEYS.ignored] || []), username]);
  await setStorage({ [STORAGE_KEYS.ignored]: ignored });
  await saveAnalysis();
  setStatus(`@${username} yoksay listesine eklendi.`);
}

async function removeUsersFromFollowing(usernames = []) {
  const removeSet = new Set(normalizeUsers(usernames));
  if (!removeSet.size) return;

  const data = await getStorage([STORAGE_KEYS.following]);
  const currentFollowing = normalizeUsers(data[STORAGE_KEYS.following] || []);
  const nextFollowing = currentFollowing.filter((u) => !removeSet.has(u));

  if (nextFollowing.length === currentFollowing.length) return;

  await setStorage({ [STORAGE_KEYS.following]: nextFollowing });
  await saveAnalysis();
}

async function refreshAfterUnfollowSuccess(usernames = []) {
  await removeUsersFromFollowing(usernames);
  await renderResults();
}

async function unfollowSingle(username) {
  const clean = String(username || '').trim().toLowerCase();
  if (!clean) return;

  const onay = window.confirm(`@${clean} için takibi bırakma işlemi başlatılsın mı?`);
  if (!onay) return;

  try {
    const tab = await getBestInstagramProfileTab();
    const response = await sendActionToContent(tab.id, { type: 'START_UNFOLLOW_QUEUE', items: [clean] }, 1000 * 60 * 5);
    if (!response?.ok) {
      throw new Error(response?.error || 'Takibi bırakma işlemi başarısız.');
    }

    const result = (response.results || [])[0];
    if (!result) {
      setStatus(`@${clean} için sonuç alınamadı.`);
      return;
    }

    if (result.status === 'success') {
      const via = result.via === 'request' ? 'request' : (result.via === 'dom' ? 'DOM fallback' : 'bilinmiyor');
      await refreshAfterUnfollowSuccess([clean]);
      setStatus(`@${clean} için takibi bırakma tamamlandı (${via}). Listeden kaldırıldı.`);
      log('info', 'unfollow_single_success', `${clean} via=${result.via || 'unknown'}`);
      return;
    }

    setStatus(`@${clean} için işlem tamamlanamadı: ${result.reason || result.status}`);
    log('warn', 'unfollow_single_failed', `${clean} ${result.reason || result.status}`);
  } catch (error) {
    console.error(error);
    setStatus(error.message || 'Tekli takibi bırakma sırasında hata oluştu.');
    log('error', 'unfollow_single_error', error.message || 'unknown');
  }
}

async function resetAll() {
  await chrome.storage.local.remove(Object.values(STORAGE_KEYS));
  els.followersCount.textContent = '0';
  els.followingCount.textContent = '0';
  els.notFollowingBackCount.textContent = '0';
  els.fansCount.textContent = '0';
  els.mutualCount.textContent = '0';
  els.ignoreCount.textContent = '0';
  els.resultsList.innerHTML = '';
  els.resultsMeta.textContent = 'Temizlendi.';
  els.searchInput.value = '';
  setProgress(0, 'Hazır');
  setStatus('Veriler sıfırlandı.');
  els.scanMeta.textContent = 'Kalite metriği henüz yok.';
  state.logs = [];
  renderLogs();
}

async function exportCsv() {
  try {
    const { ig_analysis } = await getStorage([STORAGE_KEYS.analysis]);
    const analysis = ig_analysis || {};
    const key = currentResultKey();
    const list = analysis[key] || [];

    if (!list.length) {
      setStatus(`${labelForKey(key)} listesi boş.`);
      return;
    }

    const rows = ['username,type'];
    for (const username of list) rows.push(`${username},${key}`);

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ig-${key}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus('CSV indirildi.');
  } catch (error) {
    console.error(error);
    setStatus('CSV dışa aktarılamadı.');
    log('error', 'export_failed', error.message || 'unknown');
  }
}

async function copyList() {
  try {
    const { ig_analysis } = await getStorage([STORAGE_KEYS.analysis]);
    const analysis = ig_analysis || {};
    const key = currentResultKey();
    const text = (analysis[key] || []).map(u => `@${u}`).join('\n');

    if (!text) {
      setStatus('Kopyalanacak veri yok.');
      return;
    }

    await navigator.clipboard.writeText(text);
    setStatus('Liste panoya kopyalandı.');
  } catch (error) {
    console.error(error);
    setStatus('Panoya kopyalama başarısız.');
    log('error', 'copy_failed', error.message || 'unknown');
  }
}

async function startUnfollow() {
  if (state.unfollowRunning) {
    els.unfollowStatus.textContent = 'Unfollow zaten çalışıyor.';
    return;
  }

  const { ig_analysis } = await getStorage([STORAGE_KEYS.analysis]);
  const analysis = ig_analysis || {};
  const key = currentResultKey();
  const source = analysis[key] || [];
  const batch = Number(els.unfollowBatchSize.value || 10);
  const list = source.slice(0, Math.max(1, Math.min(50, batch)));

  if (!list.length) {
    els.unfollowStatus.textContent = 'Unfollow için uygun liste boş.';
    return;
  }

  const ok = window.confirm(`${list.length} kullanıcı için yarı otomatik unfollow başlatılsın mı?`);
  if (!ok) return;

  state.unfollowRunning = true;
  state.unfollowPaused = false;
  els.unfollowStatus.textContent = 'Unfollow kuyruğu başlatılıyor...';
  log('info', 'unfollow_start', `count=${list.length}`);

  try {
    const tab = await getBestInstagramProfileTab();
    const response = await sendActionToContent(tab.id, { type: 'START_UNFOLLOW_QUEUE', items: list }, 1000 * 60 * 30);
    if (!response?.ok) {
      throw new Error(response?.error || 'Unfollow kuyruğu başarısız.');
    }

    const results = response.results || [];
    const successUsers = results.filter(r => r.status === 'success').map(r => String(r.username || '').trim().toLowerCase()).filter(Boolean);
    const success = successUsers.length;
    const failed = results.filter(r => r.status !== 'success').length;

    if (successUsers.length) {
      await refreshAfterUnfollowSuccess(successUsers);
    }

    const data = await getStorage([STORAGE_KEYS.unfollowHistory]);
    const history = data[STORAGE_KEYS.unfollowHistory] || [];
    history.unshift({ at: nowIso(), key, total: list.length, success, failed, results });

    await setStorage({ [STORAGE_KEYS.unfollowHistory]: history.slice(0, 30) });
    els.unfollowStatus.textContent = `Unfollow tamamlandı. Başarılı: ${success}, Hata/Atlanan: ${failed}`;
    log('info', 'unfollow_done', `ok=${success} fail=${failed}`);
  } catch (error) {
    console.error(error);
    els.unfollowStatus.textContent = error.message || 'Unfollow sırasında hata oluştu.';
    log('error', 'unfollow_failed', error.message || 'unknown');
  } finally {
    state.unfollowRunning = false;
  }
}

function pauseUnfollow() {
  state.unfollowPaused = true;
  els.unfollowStatus.textContent = 'Duraklatma isteği kaydedildi. Sonraki sürümde canlı durdurma eklenecek.';
  log('warn', 'unfollow_pause_requested', 'manual');
}

function resumeUnfollow() {
  state.unfollowPaused = false;
  els.unfollowStatus.textContent = 'Devam isteği kaydedildi.';
  log('info', 'unfollow_resume_requested', 'manual');
}

function copyLogs() {
  const text = state.logs.map(l => `${l.ts}\t${l.level}\t${l.event}\t${l.details || ''}`).join('\n');
  navigator.clipboard.writeText(text || 'log yok').then(() => {
    setStatus('Loglar panoya kopyalandı.');
  }).catch(() => {
    setStatus('Loglar kopyalanamadı.');
  });
}

function clearLogs() {
  state.logs = [];
  setStorage({ [STORAGE_KEYS.logs]: [] }).catch(() => {});
  renderLogs();
  setStatus('Loglar temizlendi.');
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'SCAN_PROGRESS') {
    setProgress(message.percent || 0, message.text || 'Taranıyor...');
    if (message.text) setStatus(message.text);
  }

  if (message?.type === 'UNFOLLOW_PROGRESS') {
    els.unfollowStatus.textContent = `${message.index || 0}/${message.total || 0} - ${message.text || ''}`;
  }
});

async function runFullScan() {
  if (state.scanInProgress) {
    setStatus('Tarama zaten çalışıyor.');
    return;
  }

  await runScan('followers');
  if (!state.scanInProgress) {
    await runScan('following');
    await saveAnalysis();
    setStatus('Takipçi + takip edilen taraması tamamlandı, analiz güncellendi.');
  }
}

els.scanFollowersBtn.addEventListener('click', runFullScan);
els.scanFollowingBtn.addEventListener('click', () => runScan('following'));
els.analyzeBtn.addEventListener('click', async () => {
  await saveAnalysis();
  setStatus('Analiz güncellendi.');
});
els.resetBtn.addEventListener('click', resetAll);
els.exportCsvBtn.addEventListener('click', exportCsv);
els.copyBtn.addEventListener('click', copyList);
els.startUnfollowBtn.addEventListener('click', startUnfollow);
els.pauseUnfollowBtn.addEventListener('click', pauseUnfollow);
els.resumeUnfollowBtn.addEventListener('click', resumeUnfollow);
els.copyLogsBtn.addEventListener('click', copyLogs);
els.clearLogsBtn.addEventListener('click', clearLogs);
els.searchInput.addEventListener('input', renderResults);
els.resultTypeSelect.addEventListener('change', renderResults);

loadAnalysis();
