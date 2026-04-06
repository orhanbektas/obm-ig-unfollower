function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function now() {
  return Date.now();
}

function normalizeUsername(value = '') {
  return String(value || '').trim().toLowerCase().replace(/^@+/, '').replace(/\/$/, '');
}

function isReservedSegment(segment = '') {
  return new Set([
    'accounts', 'explore', 'reels', 'direct', 'stories', 'p', 'reel', 'tv', 'about', 'developer'
  ]).has(String(segment || '').toLowerCase());
}

function parsePathSegments(href = '') {
  try {
    const path = new URL(href, window.location.origin).pathname;
    return path.split('/').filter(Boolean).map(s => normalizeUsername(s));
  } catch {
    return [];
  }
}

function parseProfileFromHref(href = '') {
  const segments = parsePathSegments(href);
  if (segments.length !== 1) return '';
  const candidate = segments[0];
  if (!candidate || isReservedSegment(candidate)) return '';
  return candidate;
}

function getProfileHandleFromLocation() {
  const path = window.location.pathname || '';
  const segments = path.split('/').filter(Boolean).map(s => normalizeUsername(s));
  if (!segments.length) return '';
  const first = segments[0];
  if (!first || isReservedSegment(first)) return '';
  return first;
}

function getFollowersFollowingLinks() {
  const profile = getProfileHandleFromLocation();
  const links = Array.from(document.querySelectorAll('a[href]'));

  const followersLink = links.find((a) => {
    const segments = parsePathSegments(a.getAttribute('href') || '');
    return segments.length === 2
      && segments[1] === 'followers'
      && (!profile || segments[0] === profile);
  });

  const followingLink = links.find((a) => {
    const segments = parsePathSegments(a.getAttribute('href') || '');
    return segments.length === 2
      && segments[1] === 'following'
      && (!profile || segments[0] === profile);
  });

  return { followersLink, followingLink, profile };
}

function findDialog() {
  const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
  return dialogs[0] || null;
}

function detectDialogMode(dialog) {
  if (!dialog) return '';
  const text = (dialog.textContent || '').toLowerCase();
  if (text.includes('followers') || text.includes('takipçi')) return 'followers';
  if (text.includes('following') || text.includes('takip edilen')) return 'following';
  return '';
}

function closeDialogIfOpen() {
  if (!findDialog()) return;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

async function waitDialogOpen(maxRounds = 40) {
  for (let i = 0; i < maxRounds; i++) {
    await sleep(180);
    const dialog = findDialog();
    if (dialog) return dialog;
  }
  return null;
}

async function waitDialogClose(maxRounds = 20) {
  for (let i = 0; i < maxRounds; i++) {
    await sleep(120);
    if (!findDialog()) return true;
  }
  return false;
}

function findScrollableContainer(dialog) {
  if (!dialog) return null;

  const candidates = Array.from(dialog.querySelectorAll('div, ul'));
  const scored = candidates
    .map((el) => {
      const style = window.getComputedStyle(el);
      const overflowY = style.overflowY;
      const scrollable = el.scrollHeight - el.clientHeight;
      const hasScroll = scrollable > 40;
      const overflowOk = overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';
      const anchorCount = el.querySelectorAll('a[href^="/"]').length;
      const score = (hasScroll ? 1000 : 0)
        + (overflowOk ? 500 : 0)
        + Math.min(300, scrollable)
        + Math.min(200, anchorCount * 4)
        + Math.min(80, el.clientHeight);
      return { el, score, hasScroll, overflowOk };
    })
    .filter((x) => x.hasScroll || x.overflowOk)
    .sort((a, b) => b.score - a.score);

  return scored[0]?.el || null;
}

function extractUsernamesFromDialog(dialog) {
  if (!dialog) return [];
  const anchors = Array.from(dialog.querySelectorAll('a[href]'));
  const seen = new Set();

  for (const a of anchors) {
    const username = parseProfileFromHref(a.getAttribute('href') || '');
    if (username) seen.add(username);
  }

  return Array.from(seen);
}

async function ensureOnProfileContext() {
  const handle = getProfileHandleFromLocation();
  const { followersLink, followingLink } = getFollowersFollowingLinks();
  if (!handle && !(followersLink && followingLink)) {
    throw new Error('Profil sayfası tespit edilemedi. Profil ana sayfasını açıp tekrar dene.');
  }
}

function getCookie(name) {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : '';
}

async function fetchWithInstagramSession(url, options = {}) {
  const headers = {
    accept: '*/*',
    'x-requested-with': 'XMLHttpRequest',
    'x-ig-app-id': '936619743392459',
    ...(options.headers || {})
  };

  const csrf = getCookie('csrftoken');
  if (csrf) headers['x-csrftoken'] = csrf;

  const res = await fetch(url, {
    method: options.method || 'GET',
    credentials: 'include',
    headers,
    body: options.body
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${body.slice(0, 220)}`);
  }

  return res;
}

async function resolveProfileUserId(handle) {
  const safe = encodeURIComponent(handle);

  try {
    const r = await fetchWithInstagramSession(`https://www.instagram.com/${safe}/?__a=1&__d=dis`);
    const j = await r.json();
    const id = j?.graphql?.user?.id || j?.data?.user?.id;
    if (id) return String(id);
  } catch {
    // Fallback below.
  }

  const htmlRes = await fetchWithInstagramSession(`https://www.instagram.com/${safe}/`);
  const html = await htmlRes.text();

  const idFromProfilePage = html.match(/profilePage_(\d+)/)?.[1];
  if (idFromProfilePage) return idFromProfilePage;

  const idFromJson = html.match(/"id"\s*:\s*"(\d{5,})"/)?.[1];
  if (idFromJson) return idFromJson;

  throw new Error('Profil kimliği çözülemedi.');
}

async function resolveUserIdByUsername(username) {
  const clean = normalizeUsername(username);
  if (!clean) throw new Error('Geçersiz kullanıcı adı.');
  return resolveProfileUserId(clean);
}

async function unfollowByRequest(username) {
  const userId = await resolveUserIdByUsername(username);
  const body = new URLSearchParams();
  body.set('user_id', userId);

  const res = await fetchWithInstagramSession(`https://www.instagram.com/api/v1/friendships/destroy/${encodeURIComponent(userId)}/`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded; charset=UTF-8'
    },
    body
  });

  const json = await res.json().catch(() => ({}));
  const status = String(json?.friendship_status?.following || '').toLowerCase();

  if (status === 'false' || status === 'none') {
    return { ok: true, via: 'request', detail: 'Takip bırakıldı.' };
  }

  const outgoing = String(json?.friendship_status?.outgoing_request || '').toLowerCase();
  if (outgoing === 'false' && (status === '' || status === 'null' || status === 'undefined')) {
    return { ok: true, via: 'request', detail: 'Takip durumu güncellendi.' };
  }

  if (json?.status === 'ok') {
    return { ok: true, via: 'request', detail: 'İstek başarılı döndü.' };
  }

  throw new Error('Request unfollow sonucu doğrulanamadı.');
}

async function collectByRequest(mode, onProgress) {
  const handle = getProfileHandleFromLocation();
  if (!handle) {
    throw new Error('Request tabanlı tarama için profil ana sayfasında olmalısın.');
  }

  const userId = await resolveProfileUserId(handle);
  const route = mode === 'followers' ? 'followers' : 'following';

  let maxId = '';
  let page = 0;
  const seen = new Set();

  while (page < 2000) {
    page += 1;

    const q = new URLSearchParams();
    q.set('count', '200');
    if (maxId) q.set('max_id', maxId);

    const url = `https://www.instagram.com/api/v1/friendships/${userId}/${route}/?${q.toString()}`;
    const res = await fetchWithInstagramSession(url);
    const json = await res.json();

    const users = Array.isArray(json?.users) ? json.users : [];
    for (const u of users) {
      const username = normalizeUsername(u?.username || '');
      if (username) seen.add(username);
    }

    onProgress({
      count: seen.size,
      page,
      text: `${seen.size} kullanıcı toplandı (request tabanlı, sayfa ${page})...`
    });

    const nextMaxId = json?.next_max_id || '';
    const hasMore = Boolean(nextMaxId) || Boolean(json?.big_list);

    if (!hasMore || !nextMaxId) {
      break;
    }

    maxId = String(nextMaxId);

    await sleep(350 + Math.floor(Math.random() * 350));
  }

  return {
    users: Array.from(seen),
    pages: page,
    source: 'request'
  };
}

async function openListModal(mode) {
  await ensureOnProfileContext();

  const { followersLink, followingLink } = getFollowersFollowingLinks();
  const trigger = mode === 'followers' ? followersLink : followingLink;

  if (!trigger) {
    throw new Error('Takipçi/Takip edilen bağlantısı bulunamadı. Sayfayı yenileyip tekrar dene.');
  }

  const existing = findDialog();
  if (existing) {
    const currentMode = detectDialogMode(existing);
    if (currentMode === mode) return existing;
    closeDialogIfOpen();
    await waitDialogClose();
  }

  trigger.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  const dialog = await waitDialogOpen();
  if (!dialog) throw new Error('Liste modalı açılamadı.');

  return dialog;
}

async function collectWithAdaptiveLoop(dialog, onProgress) {
  let scroller = findScrollableContainer(dialog);
  if (!scroller) throw new Error('Kaydırılabilir liste alanı bulunamadı.');

  const users = new Set();
  let loops = 0;
  let sameCountRounds = 0;
  let lastCount = 0;
  let lastHeight = scroller.scrollHeight;
  let lastMutationAt = now();
  let rebindAttempts = 0;

  const readUsers = () => {
    const current = extractUsernamesFromDialog(dialog);
    current.forEach((u) => users.add(u));
  };

  const observer = new MutationObserver(() => {
    lastMutationAt = now();
    readUsers();
  });

  observer.observe(scroller, { childList: true, subtree: true });
  readUsers();

  try {
    while (loops < 2500) {
      loops += 1;

      const step = Math.max(240, Math.floor(scroller.clientHeight * 0.9));
      scroller.scrollTop = Math.min(scroller.scrollTop + step, scroller.scrollHeight);
      scroller.dispatchEvent(new WheelEvent('wheel', { deltaY: step, bubbles: true }));

      const waitMs = Math.min(2400, 350 + sameCountRounds * 90);
      await sleep(waitMs);
      readUsers();

      const count = users.size;
      if (count === lastCount) {
        sameCountRounds += 1;
      } else {
        sameCountRounds = 0;
        lastCount = count;
      }

      const currentHeight = scroller.scrollHeight;
      const heightStable = Math.abs(currentHeight - lastHeight) < 4;
      lastHeight = currentHeight;

      const idleMs = now() - lastMutationAt;
      const nearBottom = (scroller.scrollTop + scroller.clientHeight) >= (scroller.scrollHeight - 6);

      onProgress({
        loops,
        count,
        text: `${count} kullanıcı toplandı, DOM taraması devam ediyor...`
      });

      const minimumWorkDone = loops > 40;
      const stabilized = sameCountRounds >= 20 && idleMs > 4200 && nearBottom && heightStable;
      if (minimumWorkDone && stabilized) break;

      if (!document.body.contains(scroller) || !document.body.contains(dialog)) {
        if (rebindAttempts >= 3) break;
        rebindAttempts += 1;
        const reboundDialog = findDialog();
        if (!reboundDialog) break;
        dialog = reboundDialog;
        const reboundScroller = findScrollableContainer(dialog);
        if (!reboundScroller) break;
        observer.disconnect();
        scroller = reboundScroller;
        observer.observe(scroller, { childList: true, subtree: true });
        lastHeight = scroller.scrollHeight;
      }
    }
  } finally {
    observer.disconnect();
  }

  return {
    users: Array.from(users),
    loops,
    source: 'dom'
  };
}

async function collectByDom(mode, onProgress) {
  const dialog = await openListModal(mode);
  return collectWithAdaptiveLoop(dialog, onProgress);
}

async function scanList(mode) {
  if (!['followers', 'following'].includes(mode)) {
    throw new Error('Geçersiz tarama modu.');
  }

  const startedAt = now();

  // 1) Öncelik: request tabanlı toplama (sekmede bekleme ihtiyacını azaltır)
  try {
    const requestResult = await collectByRequest(mode, ({ count, page, text }) => {
      const percent = Math.min(96, 8 + Math.floor(page * 2));
      chrome.runtime.sendMessage({ type: 'SCAN_PROGRESS', percent, text, count }).catch(() => {});
    });

    if (!requestResult.users.length) {
      throw new Error('Request taraması boş döndü.');
    }

    const durationMs = now() - startedAt;
    chrome.runtime.sendMessage({
      type: 'SCAN_PROGRESS',
      percent: 100,
      text: `${requestResult.users.length} kullanıcı request ile toplandı.`,
      count: requestResult.users.length
    }).catch(() => {});

    return {
      users: requestResult.users,
      meta: {
        loops: requestResult.pages,
        durationMs,
        completenessScore: 0.98,
        source: 'request'
      }
    };
  } catch (_requestError) {
    // 2) Fallback: DOM taraması
  }

  const domResult = await collectByDom(mode, ({ loops, count, text }) => {
    const percent = Math.min(96, 6 + Math.floor((loops / 2500) * 90));
    chrome.runtime.sendMessage({ type: 'SCAN_PROGRESS', percent, text, count }).catch(() => {});
  });

  if (!domResult.users.length) {
    throw new Error('Hiç kullanıcı toplanamadı. Profil sayfasını yenileyip tekrar dene.');
  }

  const durationMs = now() - startedAt;
  chrome.runtime.sendMessage({
    type: 'SCAN_PROGRESS',
    percent: 100,
    text: `${domResult.users.length} kullanıcı DOM ile toplandı.`,
    count: domResult.users.length
  }).catch(() => {});

  return {
    users: domResult.users,
    meta: {
      loops: domResult.loops,
      durationMs,
      completenessScore: Math.max(0.75, Math.min(0.95, 0.75 + Math.min(0.2, domResult.users.length / 3000))),
      source: 'dom'
    }
  };
}

async function unfollowByDom(username) {
  window.location.href = `https://www.instagram.com/${username}/`;
  await sleep(2000 + Math.floor(Math.random() * 1500));

  const buttons = Array.from(document.querySelectorAll('button'));
  const followingBtn = buttons.find((b) => {
    const t = (b.textContent || '').trim().toLowerCase();
    return ['following', 'takip ediliyor', 'requested', 'istek gönderildi', 'takiptesin', 'takip'].includes(t);
  });

  if (!followingBtn) {
    throw new Error('Takip butonu bulunamadı');
  }

  followingBtn.click();
  await sleep(900 + Math.floor(Math.random() * 900));

  const confirmBtn = Array.from(document.querySelectorAll('button')).find((b) => {
    const t = (b.textContent || '').trim().toLowerCase();
    return ['unfollow', 'takibi bırak', 'takibi birak'].includes(t);
  });

  if (!confirmBtn) {
    throw new Error('Onay butonu bulunamadı');
  }

  confirmBtn.click();
  return { ok: true, via: 'dom' };
}

async function runUnfollowQueue(items = []) {
  const queue = items.map(v => normalizeUsername(v)).filter(Boolean);
  const results = [];

  for (let i = 0; i < queue.length; i++) {
    const username = queue[i];
    const delay = 1400 + Math.floor(Math.random() * 1700);

    chrome.runtime.sendMessage({
      type: 'UNFOLLOW_PROGRESS',
      percent: Math.floor(((i + 1) / queue.length) * 100),
      text: `İşleniyor: @${username}`,
      username,
      index: i + 1,
      total: queue.length
    }).catch(() => {});

    try {
      try {
        const req = await unfollowByRequest(username);
        results.push({ username, status: 'success', via: req.via, reason: req.detail || '' });
        await sleep(delay);
        continue;
      } catch (requestError) {
        const dom = await unfollowByDom(username);
        results.push({ username, status: 'success', via: dom.via, reason: 'Request başarısız, DOM fallback ile tamamlandı' });
        await sleep(delay);
        continue;
      }
    } catch (error) {
      results.push({ username, status: 'failed', reason: error.message || 'Bilinmeyen hata' });
    }
  }

  return results;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'START_SCAN') {
    scanList(message.mode)
      .then(payload => sendResponse({ ok: true, ...payload }))
      .catch(error => sendResponse({ ok: false, error: error.message || 'Tarama hatası' }));
    return true;
  }

  if (message?.type === 'START_UNFOLLOW_QUEUE') {
    runUnfollowQueue(message.items || [])
      .then(results => sendResponse({ ok: true, results }))
      .catch(error => sendResponse({ ok: false, error: error.message || 'Unfollow hatası' }));
    return true;
  }

  return false;
});
