import { adminPage } from './finance.js';
const el = (id) => document.getElementById(id);
const main = el('main');
const dialog = document.querySelector('dialog');
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (ch) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        ch
      ],
  );
const money = (n) =>
  (n / 100).toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
  });
const date = (n) =>
  new Date(n).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const icon = (name) =>
  `<svg aria-hidden="true" class="icon" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="icons.svg#${name}"/></svg>`;
let account,
  catalog,
  notification,
  renderVersion = 0;
const preview = location.hostname === '127.0.0.1';
const active = () => !!account?.membership;
const action = (name, label, primary = false) =>
  `<button type="button" class="btn ${primary ? 'primary' : ''}" data-act="${name}">${label}</button>`;
const metric = (name, value) =>
  `<div class="metric"><small>${name}</small><strong>${value}</strong></div>`;
function notify(text) {
  clearTimeout(notification);
  el('notice').textContent = text;
  notification = setTimeout(() => (el('notice').textContent = ''), 5000);
}
async function api(path, body, method = body ? 'POST' : 'GET') {
  const headers = { 'Content-Type': 'application/json' };
  const token =
    localStorage.getItem('dh_token') || localStorage.getItem('dh-auth-token');
  if (token) headers.Authorization = 'Bearer ' + token;
  const options = {
    headers,
    method,
    cache: 'no-store',
    body: JSON.stringify(body),
  };
  const url = '/api/plus/' + path;
  let res = await fetch(url, options);
  if (res.status === 401 && token) {
    delete headers.Authorization;
    res = await fetch(url, options);
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path === 'account') return null;
  if (!res.ok)
    throw Error(data.error || 'Plus is temporarily unavailable. Please retry.');
  return data;
}
function modal(title, body) {
  el('modal').innerHTML = `<h2 id="modalTitle">${title}</h2>${body}`;
  el('error').textContent = '';
  if (!dialog.open) dialog.showModal();
  (
    dialog.querySelector('input') ||
    dialog.querySelector('.primary') ||
    dialog.querySelector('button')
  ).focus();
}
dialog.onclose = () => {
  if (!dialog.open) el('modal').replaceChildren();
};
const features = [
  [
    'courses',
    'book-open',
    'Student Academy',
    'Work through 30 lessons per language. Keep notes beside each exercise and final project.',
    'Courses, exercises and certificates',
    'Guided workbooks for all 12 languages',
  ],
  [
    'paths',
    'map',
    'Learning paths',
    'Turn a course or roadmap into a sequence of milestones you can revisit.',
    'Course catalog, guides and roadmaps',
    'Saved milestones by course',
  ],
  [
    'practice',
    'code-xml',
    'Coding practice',
    'Plan daily DSA practice and keep a solution draft for each challenge.',
    'Challenges and browser examples',
    'Personal practice queue and drafts',
  ],
  [
    'code',
    'terminal',
    'CodeSpace',
    'Keep a private working draft beside the online editor.',
    'Online coding tools',
    'Saved code scratchpad',
  ],
  [
    'workspace',
    'panels-top-left',
    'Live Workspace',
    'Review your tasks, assignments, notes and resources in one place.',
    'Tasks, notes, assignments and bookmarks',
    'Workload report and priority plan',
  ],
  [
    'focus',
    'timer',
    'Study Together',
    'Set a goal for your next focus session and revisit it after you study.',
    'Study groups and timer',
    'Private focus plan',
  ],
  [
    'projects',
    'folder-kanban',
    'Project portfolio',
    'Prepare a project for publishing and track your portfolio progress.',
    'Gallery, publishing and public profiles',
    'Release checklist and progress report',
  ],
];
function tiles() {
  return `<div class="grid">${features
    .map(
      ([key, symbol, title, description]) => `<a class="tile" href="#${key}">
   <div class="row"><span class="symbol">${icon(symbol)}</span>${active() ? icon('circle-check') : icon('lock-keyhole')}</div>
   <h3>${title}</h3><p>${description}</p><span class="line">${active() ? 'Open' : 'Preview'} ${icon('arrow-right')}</span></a>`,
    )
    .join('')}</div>`;
}
function purchase() {
  if (active())
    return `<div class="actions"><a class="btn primary" href="#dashboard">Open dashboard ${icon('arrow-right')}</a><a class="btn" href="#account">View membership</a></div>`;
  return `<div class="actions">${action('buy', 'Get Plus ' + icon('arrow-right'), true)}${action('redeem', icon('ticket') + ' Redeem access code')}</div>`;
}
const terms = '12 months from activation · No auto-renewal';
function pricing() {
  return `<section class="hero"><div>
  <div class="eyebrow">${icon('sparkles')} ${active() ? 'Membership active' : 'One membership'}</div>
  <h1>Dev Harbour <span>Plus</span></h1>
  <p>Plan your learning, practise code and take a project from the first lesson to your portfolio.</p>
  ${active() ? `<strong>Active until ${date(account.membership.expires)}</strong>` : `<div class="price">₹999 <small>total · one-time payment</small></div>`}
  ${purchase()}<small>${terms}</small></div>
  <div class="art" aria-hidden="true"><i>✦</i><div class="pass"><img src="/assets/devharbour-logo.png" alt=""><b>DEV HARBOUR</b><strong>Plus</strong></div><i>✦</i></div></section>
  <div class="row section"><h2>Inside Plus</h2><a href="#compare" class="link">Compare access ↓</a></div>${tiles()}
  <h2 class="section" id="compare">Free and Plus</h2>
  <div class="panel table"><table class="compare"><thead><tr><th scope="col">Feature</th><th scope="col">Free</th><th scope="col">Plus adds</th></tr></thead><tbody>
  ${features.map(([, , title, , free, plus]) => `<tr><th scope="row">${title}</th><td>${free}</td><td>${plus}</td></tr>`).join('')}</tbody></table></div>
  <p>External resources, free events and earned certificates stay accessible. Membership has no effect on rankings, judging or certificate requirements.</p>
  <p>After expiry or a full refund, Plus tools lock and your work stays saved. This local preview uses simulated payments only.</p>`;
}
function accountPage() {
  const orders = account?.orders || [];
  return `<section class="panel focus"><div class="eyebrow">${esc(account?.name || 'Account')}</div>
  <h2>${active() ? 'Dev Harbour Plus' : 'Free membership'}</h2>
  <p>${active() ? `Active until ${date(account.membership.expires)} · No auto-renewal` : `₹999 total · ${terms}`}</p>${purchase()}</section>
  <h2 class="section">Orders and receipts</h2><section class="panel">${
    orders
      .map(
        (
          o,
        ) => `<div class="row entry"><div><b>${money(o.amount)} · ${o.status}</b><small>${date(o.created)} · Test order ${o.id.slice(0, 8)}</small></div>
  ${['failed', 'pending'].includes(o.status) ? (!active() ? action('buy', 'Retry checkout') : '') : `<a class="link" href="#receipt/${o.id}">View receipt →</a>`}</div>`,
      )
      .join('') || '<p>No orders yet.</p>'
  }</section>`;
}
function receipt(id) {
  const o = account?.orders.find((order) => order.id === id && order.activated);
  if (!o) throw Error('Receipt unavailable.');
  return `<section class="panel"><div class="eyebrow">Test receipt · ${o.status}</div><h2>Dev Harbour Plus</h2><p>${o.id}</p><p>${date(o.activated)} – ${date(o.expires)} · 12 months</p><h3>${money(o.amount)} total</h3><p>${o.status === 'refunded' ? 'Refunded in full. ' : ''}Simulation only. No money collected.</p><div class="actions">${action('print', 'Print or save PDF')}<a href="#account">Back to account</a></div></section>`;
}
function coursesPage() {
  return `<div class="eyebrow">Student Academy</div><h2>Course workbooks</h2><p>Keep your work beside each lesson. Submit assessments in the <a class="link" href="/academy/">free Academy →</a></p>
  <div class="grid section">${catalog.courses.map((c) => `<a class="tile" href="#course/${c.id}/1"><div class="row"><span class="symbol">${esc(c.name.slice(0, 2))}</span>${icon(active() ? 'circle-check' : 'lock-keyhole')}</div><h3>${esc(c.name)}</h3><p>${esc(c.project)} · 30 lessons</p><span class="line">${active() ? 'Open' : 'Preview'} workbook →</span></a>`).join('')}</div>`;
}
function locked(course, tool) {
  const feature = features.find((f) => f[0] === (course ? 'courses' : tool));
  const link = course ? '/academy/' : catalog.sections[tool]?.url || '/home';
  return `<section class="panel focus"><div class="eyebrow">${icon('lock-keyhole')} Plus preview</div><h2>${course ? esc(course.name) + ' workbook' : feature?.[2] || 'Progress dashboard'}</h2>
  <p>${course ? esc(course.brief) : feature?.[3] || 'Review course progress, saved work and project activity together.'}</p>
  <strong>₹999 total · ${terms}</strong>${purchase()}</section>
  <div class="panel"><h3>${course ? '30 lessons · ' + esc(course.project) : 'Free access'}</h3><p>${course ? 'Use the workbook to save a draft for each lesson. Complete graded work in Student Academy.' : feature?.[4] || 'Your regular dashboard is free.'}</p>
  <a href="${link}" class="link">${course ? 'Open free Academy' : 'Continue for free'} →</a></div>`;
}
function titleFor(key) {
  const [type, id, day] = key.split(':');
  if (type === 'course')
    return catalog.courses.find((c) => c.id === id)?.name + ' · Lesson ' + day;
  return catalog.sections[type].title + (id ? ' · ' + id : '');
}
async function dashboard() {
  if (!active()) return locked();
  const d = await api('member/dashboard');
  const total = d.records.reduce((sum, x) => sum + x.completed, 0);
  return `<div class="eyebrow">Plus · Active until ${date(account.membership.expires)}</div><h2>Learning dashboard</h2>
  <div class="grid section">${metric('Academy lessons completed', total)}${metric('Saved drafts', d.entries.length)}${metric('Projects', d.projects.length)}</div>
  <section class="panel"><div class="row"><h3>Continue working</h3><a class="link" href="#courses">All workbooks →</a></div>
  ${d.entries.map((e) => `<a class="entry row" href="#${esc(e.item.replaceAll(':', '/'))}">${esc(titleFor(e.item))}<small>${date(e.updated)} →</small></a>`).join('') || '<p>Save a draft in any Plus tool to pick it up here.</p>'}
  ${d.records.map((r) => `<a class="entry row" href="/academy/">${esc(r.course)} · ${r.completed}/30 lessons <progress aria-label="Course progress" value="${r.completed}" max="30"></progress></a>`).join('')}</section>
  ${d.queue.length ? `<section class="panel"><div class="row"><h3>Study queue</h3><a class="link" href="/work#ws-panel-overview">Open Workspace →</a></div>${d.queue.map((task) => `<div class="entry row">${esc(task.title)}<small>${esc(task.status)}</small></div>`).join('')}</section>` : ''}
  <h2 class="section">Your tools</h2>${tiles()}`;
}
async function workbook(parts) {
  const [type, id] = parts;
  const course = catalog.courses.find((c) => type === 'course' && c.id === id);
  if (!active()) return locked(course, type);
  const key = parts.join(':');
  const item = await api('member/items/' + encodeURIComponent(key));
  let content = '';
  if (course) {
    const days = Array.from({ length: 30 }, (_, index) => index + 1);
    content = `<p>${esc(item.reading)}</p><p>${esc(item.walkthrough)}</p>${item.example ? `<pre>${esc(item.example)}</pre>` : ''}<h3>Exercise</h3><p>${esc(item.task)}</p><h3>Project · ${esc(item.project)}</h3><p>${esc(item.brief)}</p>
    <label>Jump to lesson<select id="lesson">${days.map((n) => `<option value="${n}" ${item.day === n ? 'selected' : ''}>Lesson ${n}</option>`).join('')}</select></label>`;
  } else {
    content = `<p>${esc(item.description || item.prompt)}</p>`;
    if (item.options)
      content += item.options
        .map(
          (o) =>
            `<a class="row entry link" href="#${type}/${esc(o.id)}">${esc(o.title)} →</a>`,
        )
        .join('');
    if (type === 'workspace')
      content += Object.entries(item.summary.counts)
        .map(([name, n]) => `<div class="entry row">${name}<b>${n}</b></div>`)
        .join('');
    if (type === 'projects')
      content +=
        item.summary.projects
          .map(
            (p) =>
              `<div class="entry">${esc(p.title)} · ${esc(p.status)}</div>`,
          )
          .join('') || '<small>No published projects yet.</small>';
  }
  return `<div class="row"><a class="link" href="${course ? '#courses' : '#dashboard'}">← ${course ? 'Workbooks' : 'Dashboard'}</a><span class="chip">Plus active</span></div>
    <div class="split section"><article class="panel lesson"><div class="eyebrow">${course ? esc(course.name) + ' · Lesson ' + item.day + ' of 30' : 'Plus tools'}</div>
    <h2>${esc(item.title)}</h2>${content}<div class="actions"><a class="btn" href="${item.url || '/academy/?course=' + course.id + '&amp;lesson=' + item.day}">Open ${course ? 'Student Academy' : esc(catalog.sections[type].title)} →</a></div></article>
    <form class="panel" id="draft" data-item="${esc(key)}" data-revision="${item.entry?.updated || ''}"><h3>Private draft</h3>
    <label>${esc(item.prompt || 'Exercise notes and solution')}<textarea name="content" rows="9" maxlength="5000" required>${esc(item.entry?.content ?? ((!course && item.example) || ''))}</textarea></label>
    <small>${course ? 'Save here for yourself. Submit graded work in Academy.' : 'Only you can see this draft.'}</small>
    <div class="actions"><button class="btn primary">Save draft</button>${action('queue', 'Add to Workspace')}</div></form></div>`;
}
function checkout() {
  modal(
    'Test checkout',
    `<p>Dev Harbour Plus · ₹999 total</p><p>${terms}. Full refunds end access immediately.</p><small>Choose a simulated outcome. No charge will be made.</small>${action('paid', 'Simulate payment · ₹999', true)}${action('failed', 'Simulate failure')}`,
  );
}
function promptCode() {
  modal(
    'Redeem access code',
    `<p>Approved accounts get the full 12 months at ₹0.</p><form id="redeem"><label>Access code<input name="code" type="password" required minlength="7" maxlength="64" autocomplete="off" spellcheck="false"></label><button class="btn primary">Activate Plus</button></form>`,
  );
}
async function session(id, key) {
  const res = await fetch('/api/preview/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, key }),
  });
  if (!res.ok) throw Error('Local session unavailable.');
  localStorage.removeItem('dh_token');
  localStorage.removeItem('dh-auth-token');
}
async function render() {
  const version = ++renderVersion;
  const [page, ...parts] = (location.hash.slice(1) || 'pricing').split('/');
  dialog.close();
  try {
    [catalog, account] = await Promise.all([
      catalog || api('catalog'),
      api('account'),
    ]);
    el('admin').hidden = !account?.admin;
    el('account').innerHTML =
      icon('user-round') + (active() ? 'Plus active' : 'Account');
    el('sandbox').innerHTML = preview
      ? 'Local preview · <button data-act="learner">Learner</button> / <button data-act="checkout">Checkout tester</button>'
      : '';
    document.querySelectorAll('header a').forEach((a) => {
      if (a.hash === '#' + page) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    let html;
    switch (page) {
      case 'admin':
        html = adminPage(await api('admin'), {
          money,
          metric,
          date,
          action,
          esc,
        });
        break;
      case 'receipt':
        html = receipt(parts[0]);
        break;
      case 'redeem':
      case 'account':
        html = accountPage();
        break;
      case 'dashboard':
        html = await dashboard();
        break;
      case 'courses':
        html = coursesPage();
        break;
      case 'pricing':
      case 'compare':
        html = pricing();
        break;
      default:
        html = await workbook([page, ...parts]);
    }
    if (version !== renderVersion) return;
    main.innerHTML = html;
    main.focus({ preventScroll: true });
    if (page === 'redeem') {
      history.replaceState(null, '', '#account');
      if (!active()) main.querySelector('[data-act="redeem"]').click();
    }
    if (page === 'compare') el('compare').scrollIntoView();
    else scrollTo(0, 0);
  } catch (error) {
    if (version === renderVersion)
      main.innerHTML = `<div class="panel"><h2>Unable to open this page</h2><p>${esc(error.message)}</p>${action('retry', 'Try again')} <a href="#pricing">Membership</a></div>`;
  }
}
async function activate(message) {
  dialog.close();
  await render();
  modal(
    'Plus is active',
    `<p>${message} Your membership runs until ${date(account.membership.expires)}.</p><a class="btn primary" href="#dashboard" data-act="close">Go to dashboard →</a><a class="btn" href="#account" data-act="close">View receipt</a>`,
  );
}
function handleError(error) {
  if (dialog.open) el('error').textContent = error.message;
  else notify(error.message);
}
document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-act]');
  if (!button) return;
  const [act, id] = button.dataset.act.split(':');
  if (act === 'close') return dialog.close();
  if (act === 'print') return window.print();
  button.disabled = true;
  try {
    if (['learner', 'checkout'].includes(act)) {
      await session(act);
      history.replaceState(null, '', '#account');
      return await render();
    }
    if (act === 'retry') return await render();
    if (act === 'queue') {
      const result = await api(
        'member/queue/' + encodeURIComponent(el('draft').dataset.item),
        {},
      );
      return notify(
        result.added
          ? 'Task added to your Workspace.'
          : 'Already in your Workspace.',
      );
    }
    if (!account) {
      if (!preview)
        return modal(
          'Sign in to continue',
          '<a href="/home" class="btn primary">Open Dev Harbour</a>',
        );
      await session('learner');
      await render();
      if (active()) return;
    }
    if (act === 'redeem') return promptCode();
    if (act === 'buy') return checkout();
    if (['failed', 'paid'].includes(act)) {
      const order = await api('orders', {});
      await api('orders/' + order.id + '/simulate', { outcome: act });
      if (act === 'failed')
        return modal(
          'Test payment failed',
          '<p>No charge was made. You can try again.</p>' +
            action('buy', 'Retry checkout', true),
        );
      return await activate('Simulated payment received.');
    }
    if (act === 'refund' || act === 'disable') {
      if (
        !confirm(
          act === 'refund'
            ? 'Refund this test order and end its membership?'
            : 'Disable this code for future use?',
        )
      )
        return;
      await api(
        act === 'refund'
          ? 'admin/orders/' + id + '/refund'
          : 'admin/codes/' + id + '/disable',
        {},
      );
      await render();
    }
  } catch (error) {
    handleError(error);
  } finally {
    button.disabled = false;
  }
});
document.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target,
    values = Object.fromEntries(new FormData(form));
  const submit = form.querySelector('button');
  submit.disabled = true;
  try {
    if (form.id === 'redeem') {
      form.reset();
      await api('redeem', { code: values.code });
      return await activate('Access code accepted. Total ₹0.');
    }
    if (form.id === 'draft') {
      const result = await api(
        'member/items/' + encodeURIComponent(form.dataset.item),
        {
          content: values.content,
          revision: Number(form.dataset.revision) || null,
        },
        'PUT',
      );
      form.dataset.revision = result.updated;
      return notify('Draft saved.');
    }
    if (form.id === 'codes') {
      form.elements.code.value = '';
      await api('admin/codes', {
        code: values.code,
        limit: Number(values.limit),
        expires: new Date(values.expires).getTime(),
        users: values.users.split(',').map((s) => s.trim()),
      });
    } else if (form.id === 'finance') {
      await api('admin/finance', {
        costs: Math.round(values.costs * 100),
        fees: Math.round(values.fees * 100),
        percentage: Number(values.percentage),
        approved: !!values.approved,
      });
    }
    await render();
    notify('Changes saved.');
  } catch (error) {
    handleError(error);
  } finally {
    submit.disabled = false;
  }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'lesson')
    location.hash = location.hash.replace(/\d+$/, e.target.value);
});
window.addEventListener('hashchange', render);
if (preview && location.hash.startsWith('#owner=')) {
  const key = location.hash.slice(7);
  history.replaceState(null, '', '#admin');
  await session('owner', key).catch(handleError);
}
await render();
