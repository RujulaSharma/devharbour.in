let tatvaRankingRequest;
let tatvaProjectList;
async function loadTatvaRankingWindow() {
  tatvaRankingRequest?.abort();
  const request = tatvaRankingRequest = new AbortController();
  const get = key => document.getElementById('tatva-rank-' + key);
  const status = get('status'), auth = get('auth'), form = get('form'), download = get('download'), verify = get('verify');
  const lock = get('lock');
  const art = lock.parentElement;
  const frame = get('preview'), openPreview = get('open-preview'), previewId = get('preview-id');
  frame.hidden = openPreview.hidden = previewId.hidden = true;
  previewId.textContent = '';
  art.removeAttribute('data-unlocked');
  lock.removeAttribute('aria-hidden');
  lock.querySelector('span:last-child').textContent = 'Certificate preview locked';
  form.hidden = download.hidden = verify.hidden = true;
  get('caption').textContent = 'Rank certificate preview';
  get('caption').classList.remove('tatva-silver-title');
  auth.hidden = Boolean(currentUser);
  status.textContent = currentUser ? 'Checking your TATVA rank…' : 'Sign up or sign in with the Gmail used on your TATVA submission.';
  if (!currentUser) return;
  async function call(path, options = {}) {
    const response = await fetch('/api/tatva-certificate/ranking' + path, {
      ...options, headers: { ...getAuthHeaders(), ...options.headers }, signal: request.signal, cache: 'no-store',
    });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'Could not load the rank certificate. Please try again.');
    return response;
  }
  const report = error => { if (!request.signal.aborted) status.textContent = error.message; };
  try {
    const result = await (await call('')).json();
    if (request.signal.aborted) return;
    get('caption').textContent = result.title + ' · Rank ' + result.rank;
    get('caption').classList.toggle('tatva-silver-title', [1, 2, 3].includes(result.rank));
    get('name').value = result.name;
    status.textContent = result.nameLocked ? 'Issued to ' + result.name + '. Your name is locked.' : 'Rank ' + result.rank + ' · ' + result.title + '. Check your name before saving. You can save it only once.';
    form.hidden = result.nameLocked;
    download.hidden = verify.hidden = !result.nameLocked;
    if (result.nameLocked) verify.href = result.verificationUrl;
    form.onsubmit = async event => {
      event.preventDefault();
      const button = form.querySelector('button');
      button.disabled = true;
      try {
        await call('/name', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: get('name').value }) });
        if (!request.signal.aborted) await loadTatvaRankingWindow();
      } catch (error) { report(error); }
      finally { button.disabled = false; }
    };
    download.onclick = async () => {
      download.disabled = true;
      try {
        const url = URL.createObjectURL(await (await call('/pdf')).blob());
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = 'TATVA-2026-Achievement.pdf';
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (error) { report(error); }
      finally { download.disabled = false; }
    };
    try {
      const pdf = await (await call('/preview')).blob();
      if (request.signal.aborted) return;
      const previewUrl = URL.createObjectURL(pdf);
      request.signal.addEventListener('abort', () => {
        frame.hidden = openPreview.hidden = previewId.hidden = true;
        frame.removeAttribute('src');
        openPreview.removeAttribute('href');
        previewId.textContent = '';
        URL.revokeObjectURL(previewUrl);
      }, { once: true });
      frame.src = previewUrl + '#toolbar=0&navpanes=0&view=Fit';
      openPreview.href = previewUrl;
      frame.hidden = openPreview.hidden = previewId.hidden = false;
      previewId.textContent = result.nameLocked ? 'Credential ID: ' + result.id : 'Draft preview. The credential ID is issued after you save your name.';
      art.setAttribute('data-unlocked', '');
      lock.setAttribute('aria-hidden', 'true');
    } catch (error) {
      if (!request.signal.aborted) lock.querySelector('span:last-child').textContent = 'Preview unavailable. Try reopening this tab.';
    }
  } catch (error) { report(error); }
}
let tatvaProjectSearchBound = false;
const tatvaProjectTitles = new Set();
function projectTitleKey(value) {
  return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}
async function loadTatvaProjects() {
  const list = document.getElementById('tatva-ranked-project-list');
  const search = document.getElementById('project-search');
  if (tatvaProjectList) return;
  tatvaProjectList = fetch('/assets/tatva-ranked-projects.json?v=project-gallery-1').then(response => {
    if (!response.ok) throw new Error();
    return response.json();
  }).then(projects => {
    const cards = [];
    for (const project of projects) {
      const key = projectTitleKey(project.title);
      if (tatvaProjectTitles.has(key) || /cascad(?:e|ing)/.test(key)) continue;
      tatvaProjectTitles.add(key);
      const card = document.createElement('article');
      card.className = 'tatva-project-card';
      const thumbnail = document.createElement('img');
      thumbnail.src = project.thumbnail;
      thumbnail.alt = '';
      thumbnail.loading = 'lazy';
      thumbnail.decoding = 'async';
      thumbnail.width = 512;
      thumbnail.height = 288;
      const body = document.createElement('div');
      const rank = document.createElement('p');
      rank.className = 'tatva-project-rank';
      rank.textContent = 'Rank ' + project.rank;
      const title = document.createElement('h3');
      title.textContent = project.title;
      body.append(rank, title);
      const links = document.createElement('div');
      links.className = 'tatva-project-links';
      for (const [label, url] of [['Live project', project.live], ['GitHub', project.repo]]) {
        if (!url || !url.startsWith('https://')) continue;
        const link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = label + ' ↗';
        links.append(link);
      }
      if (links.childElementCount) body.append(links);
      card.append(thumbnail, body);
      cards.push({ key, card });
    }
    const empty = document.createElement('p');
    empty.textContent = 'No TATVA projects match your search.';
    function filterProjects() {
      const query = projectTitleKey(search.value);
      let matches = 0;
      for (const { key, card } of cards) {
        card.hidden = !key.includes(query);
        if (!card.hidden) matches++;
      }
      empty.hidden = matches !== 0;
    }
    list.replaceChildren(...cards.map(({ card }) => card), empty);
    filterProjects();
    if (!tatvaProjectSearchBound) {
      search.addEventListener('input', filterProjects);
      tatvaProjectSearchBound = true;
    }
    if (typeof rp === 'function') rp();
  }).catch(() => {
    list.textContent = 'Projects could not load. Reopen the gallery to retry.';
    tatvaProjectTitles.clear();
    tatvaProjectList = null;
  });
}
