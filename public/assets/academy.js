const el = (id) => document.getElementById(id);
const screenRoot = el('screen');
const escapeText = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (ch) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        ch
      ],
  );
const date = (t) =>
  new Date(t).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const admin = location.pathname.startsWith('/admin/');
const verify = new URLSearchParams(location.search).get('verify');
let user,
  records,
  courses,
  active,
  timer,
  saveTimer,
  serial = Promise.resolve(),
  dirty = false;
const courseName = (c) => '30 Days ' + c.name + ' Course';
const courseOf = (r) => courses.find((c) => c.id === r.course);
const art =
  '<div class="art" aria-hidden="true"><b></b><b></b><b>&lt;/&gt;</b></div>';
const icons = {
  python: 'Py',
  java: 'J',
  cpp: 'C++',
  javascript: 'JS',
  typescript: 'TS',
  rust: 'Rs',
  go: 'Go',
  php: 'PHP',
  kotlin: 'Kt',
  swift: 'Sw',
  sql: 'SQL',
  c: 'C',
};
function notify(msg) {
  clearTimeout(timer);
  el('notice').textContent = msg;
  timer = setTimeout(() => (el('notice').textContent = ''), 5000);
}
async function api(path, body) {
  const headers = { 'Content-Type': 'application/json' };
  const token =
    localStorage.getItem('dh_token') || localStorage.getItem('dh-auth-token');
  if (token && !verify) headers.Authorization = 'Bearer ' + token;
  const options = { headers, cache: 'no-store' };
  if (body)
    Object.assign(options, {
      method: 'POST',
      body: JSON.stringify(body),
      keepalive: true,
    });
  let res = await fetch('/api/academy/' + path, options);
  if (res.status === 401 && token) {
    delete headers.Authorization;
    res = await fetch('/api/academy/' + path, options);
  }
  const data = await res
    .json()
    .catch(() => ({ error: 'Academy is unavailable. Please retry.' }));
  if (!res.ok)
    throw Error(
      res.status === 401
        ? 'Sign in to Dev Harbour to open Academy.'
        : data.error,
    );
  return data;
}
function button(action, text, primary = false) {
  return (
    '<button type="button" data-action="' +
    action +
    '" class="' +
    (primary ? 'primary' : '') +
    '">' +
    text +
    '</button>'
  );
}
function certificateLink(r) {
  if (r.status !== 'issued' && !(admin && r.status === 'revoked' && r.cert))
    return '';
  if (admin)
    return (
      '<a class="link" href="/certificate/verify/' +
      encodeURIComponent(r.cert.id) +
      '">' +
      escapeText(r.cert.id) +
      '</a>' +
      (r.status === 'issued' ? button('download:' + r.id, 'Download PDF') : '')
    );
  return (
    '<div class="actions">' +
    button('view:' + r.id, 'View certificate', true) +
    button('download:' + r.id, 'Download PDF') +
    (r.cert.renamedAt ? '' : button('rename:' + r.id, 'Edit name once')) +
    '</div><small>' +
    escapeText(r.cert.id) +
    '</small>'
  );
}
async function openCredential(id, download) {
  const token =
    localStorage.getItem('dh_token') || localStorage.getItem('dh-auth-token');
  const headers = token ? { Authorization: 'Bearer ' + token } : {};
  const url =
    '/api/academy/credential/' +
    encodeURIComponent(id) +
    '?download=' +
    Number(download);
  let response = await fetch(url, { headers });
  if (response.status === 401 && token) response = await fetch(url);
  if (!response.ok) throw Error('Certificate is unavailable.');
  const objectUrl = URL.createObjectURL(await response.blob());
  if (download) {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download =
      'Course Completion - ' +
      records.find((r) => r.id === id).cert.id +
      '.pdf';
    link.click();
  } else {
    const frame = document.createElement('iframe');
    frame.title = 'Course certificate';
    frame.src = objectUrl;
    frame.style.cssText = 'width:100%;height:70vh;border:0';
    const dialog = document.createElement('dialog');
    const close = document.createElement('button');
    close.textContent = 'Close';
    close.onclick = () => dialog.close();
    dialog.append(close, frame);
    dialog.style.width = 'min(980px,95vw)';
    dialog.addEventListener(
      'close',
      () => {
        dialog.remove();
        URL.revokeObjectURL(objectUrl);
      },
      { once: true },
    );
    document.body.append(dialog);
    dialog.showModal();
    return;
  }
  setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
}
function catalog() {
  const certs = location.hash === '#certificates';
  const current = records.find(
    (r) => r.status === 'learning' && r.days.length < 30,
  );
  screenRoot.innerHTML = `<section class="hero">${art}<div class="tag">Dev Harbour / Student Academy</div>
 <h1>30 days of <em>code.</em></h1>
 <p>Read a lesson, solve a problem and build a project you can share. Submit your project for feedback.</p>
 ${current ? button('open:' + current.course, 'Continue ' + courseOf(current).name + ' →', true) : '<a class="btn primary" href="#courses">Browse courses ↓</a>'}</section>
 <div class="row" id="courses"><h2>${certs ? 'My certificates' : 'Language courses'}</h2><input id="search" type="search" placeholder="Search courses" aria-label="Search courses"></div><div class="grid" id="cards"></div>`;
  const notices = records.filter(
    (r) => r.status === 'issued' && !r.cert.noticeRead,
  );
  for (const record of notices) {
    const notice = document.createElement('p');
    notice.className = 'panel';
    const link = document.createElement('a');
    link.className = 'link';
    link.href =
      '/academy/?claim=' + encodeURIComponent(record.id) + '#certificates';
    link.textContent =
      'Congratulations! Your certificate is ready. Visit DevHarbour to claim it.';
    notice.append(courseName(courseOf(record)) + ' · ', link);
    screenRoot.prepend(notice);
  }
  function filter() {
    el('cards').innerHTML =
      courses
        .map((c) => {
          const r = records.find((item) => item.course === c.id);
          if (
            (certs && r?.status !== 'issued') ||
            !c.name.toLowerCase().includes(el('search').value.toLowerCase())
          )
            return '';
          return `<article class="tile"><div class="row"><span class="symbol">${icons[c.id]}</span><span class="pill">${r ? r.status : '30 lessons'}</span></div><h3>${courseName(c)}</h3><p>${c.brief}</p>
 <small>${r ? r.days.length + ' of 30 lessons complete' : 'Final project · ' + c.project}</small>
 ${certs ? '' : '<a class="dh-plus-tool" href="/plus/#course/' + c.id + '/1">Plus workbook</a>'}
 ${r ? '<progress max="30" value="' + r.days.length + '"></progress>' : ''}
 ${certificateLink(r || {}) || button((r ? 'open:' : 'join:') + c.id, r ? 'Open course →' : 'Enrol →', !!r)}</article>`;
        })
        .join('') ||
      '<p>' +
        (certs
          ? 'Your course certificates will appear here when issued.'
          : 'No courses match your search.') +
        '</p>';
  }
  el('search').oninput = filter;
  filter();
}
function sidebar(r, day) {
  const days = Array.from(
    { length: 30 },
    (_, i) =>
      `<button class="${i + 1 === day ? 'primary' : r.days.some((item) => item.day === i + 1) ? 'done' : ''}" data-action="day:${i + 1}" aria-label="Lesson ${i + 1}" aria-current="${i + 1 === day ? 'step' : 'false'}">${i + 1}</button>`,
  ).join('');
  return `<aside class="panel"><a href="/academy/" class="link">← All courses</a><h3 style="margin-top:20px">${courseName(courseOf(r))}</h3>
 <progress value="${r.days.length}" max="30"></progress><small>${r.days.length}/30 complete</small><div class="days">${days}</div>
 ${r.days.length === 30 ? button('project', 'Certificate application →', true) : '<small>Choose any lesson. Your work saves separately for each one.</small>'}</aside>`;
}
async function reader(day) {
  const r = active;
  const available =
    Array.from({ length: 30 }, (_, i) => i + 1).find(
      (n) => !r.days.some((item) => item.day === n),
    ) || 30;
  if (!day && r.days.length === 30) return project();
  day = day || available;
  const lesson = await api('lesson/' + r.id + '/' + day);
  const done = r.days.find((item) => item.day === day),
    draft =
      done ||
      (r.drafts
        ? r.drafts[day] || {}
        : day === r.days.length + 1
          ? r.draft
          : {});
  const quiz = lesson.questions
    .map(
      (q, i) =>
        `<fieldset class="question"><legend>${escapeText(q.question)}</legend>${q.options.map((answer, j) => `<label><input type="radio" name="q${i}" value="${j}" ${draft.answers?.[i] === j ? 'checked' : ''} ${done ? 'disabled' : ''}> ${escapeText(answer)}</label>`).join('')}<small class="answer-result" role="status"></small></fieldset>`,
    )
    .join('');
  screenRoot.innerHTML = `<div class="reader">${sidebar(r, day)}<article class="panel read"><div class="row"><span class="tag">Lesson ${day} / 30 · ${courseOf(r).name}</span><small id="saved">${done ? 'Completed · ' + done.score + '%' : 'Your progress saves automatically'}</small></div>
 <h1>${lesson.title}</h1><p>${escapeText(lesson.reading)}</p>
 ${
   lesson.example
     ? `<details ${day === 1 ? 'open' : ''}><summary>How to run this snippet</summary><p>${escapeText(lesson.setup)}</p></details>
 <div class="row"><h3>Worked example</h3>${button('copy', 'Copy code')}</div><pre id="code">${escapeText(lesson.example)}</pre>`
     : `<h3>${lesson.project}</h3><p>${lesson.brief}</p>`
 }
 <details><summary>Walk through the example</summary><p>${escapeText(lesson.walkthrough)}</p></details>
 <form id="lesson" data-day="${day}"><h3>${day === 30 ? 'Final assessment · 75% to pass' : 'Knowledge check'}</h3>${quiz}<details ${done ? '' : 'open'}><summary>Practice task</summary><label for="work">${escapeText(lesson.task)}</label>
 <textarea id="work" maxlength="8000" ${done ? 'readonly' : ''} placeholder="Write your solution or paste your code here…">${escapeText(draft.work)}</textarea>
 </details>
 ${done ? (day < 30 ? button('day:' + (day + 1), 'Next lesson →', true) : '') : button('complete', 'Save & continue · Lesson ' + day, true)}
 </form></article></div>`;
  scrollTo(0, done ? 0 : draft.position || 0);
  showAnswerFeedback(lesson.feedback);
  if (!done) {
    el('lesson').oninput = (event) => {
      if (event.target.type === 'radio') {
        dirty = true;
        const field = event.target.closest('fieldset');
        field.classList.remove('answer-correct', 'answer-incorrect');
        field.querySelector('.answer-result').textContent = 'Checking…';
        save().catch((error) => notify(error.message));
      } else schedule();
    };
  }
}
function history(r) {
  return r.history
    .slice()
    .reverse()
    .map(
      (h) =>
        `<div class="panel"><b>${h.status} · ${date(h.at)}</b><p>${escapeText(h.note || h.summary)}</p>${h.url ? '<a class="link" target="_blank" rel="noopener noreferrer" href="' + escapeText(h.url) + '">Review repository ↗</a>' : ''}</div>`,
    )
    .join('');
}
function project() {
  const r = active,
    c = courseOf(r);
  screenRoot.innerHTML = `<div class="reader">${sidebar(r, 0)}<section class="panel read"><div class="tag">${r.status}</div><h1>${c.project}</h1><p>${c.brief}</p>
 ${certificateLink(r)}${history(r)}
 ${
   ['learning', 'corrections'].includes(r.status)
     ? `<form id="project"><label>Repository URL<input id="url" type="url" maxlength="1000" placeholder="https://github.com/username/project" value="${escapeText(r.project?.url)}"></label>
 <small>Use GitHub, GitLab or Bitbucket. Give the reviewer read access.</small>
 <label>How to run and test your project<textarea maxlength="4000" id="summary">${escapeText(r.project?.summary)}</textarea></label>
 <section class="panel" aria-label="Required referral step"><h3>Required step · Graft Hacks</h3>
 <p>${r.referral ? 'Registration link opened. Submit your project details to generate your certificate.' : 'Open the Graft Hacks registration page below, then return here to generate your certificate.'}</p>
 <div class="actions">${r.referral ? button('submit', 'Generate certificate', true) : button('referral', 'Register for Graft Hacks ↗', true) + '<button type="button" disabled>Generate certificate</button>'}</div></section> <small id="saved"></small></form>`
     : ''
 }</section></div>`;
  if (el('project')) el('project').oninput = schedule;
  scrollTo(0, 0);
}
function showAnswerFeedback(feedback = []) {
  el('lesson')
    ?.querySelectorAll('fieldset')
    .forEach((field, index) => {
      const result = field.querySelector('.answer-result');
      const correct = feedback[index];
      field.classList.toggle('answer-correct', correct === true);
      field.classList.toggle('answer-incorrect', correct === false);
      result.textContent =
        correct == null ? '' : correct ? 'Correct' : 'Incorrect';
    });
}
function schedule() {
  dirty = true;
  clearTimeout(saveTimer);
  el('saved').textContent = 'Saving…';
  saveTimer = setTimeout(() => save().catch((e) => notify(e.message)), 550);
}
function save(action) {
  clearTimeout(saveTimer);
  if (!dirty && !action) return serial;
  const r = active;
  const form = el('lesson');
  const body = form
    ? {
        action: action || 'draft',
        work: el('work').value,
        position: scrollY,
        day: Number(form.dataset.day),
        answers: Array.from(form.querySelectorAll('fieldset'), (f) =>
          Number(f.querySelector(':checked')?.value ?? -1),
        ),
      }
    : {
        action: action || 'project',
        url: el('url').value,
        summary: el('summary').value,
      };
  dirty = false;
  const task = serial
    .then(async () => {
      const result = await api('work/' + r.id, {
        ...body,
        revision: r.revision,
      });
      Object.assign(r, result);
      if (el('lesson') === form && form && !dirty) {
        const current = Array.from(form.querySelectorAll('fieldset'), (field) =>
          Number(field.querySelector(':checked')?.value ?? -1),
        );
        if (current.every((value, index) => value === body.answers[index])) {
          showAnswerFeedback(
            (
              result.days.find((item) => item.day === body.day) ||
              result.drafts[body.day]
            )?.feedback,
          );
        }
      }
      if (el('saved') && !dirty)
        el('saved').textContent = 'Saved to your account';
    })
    .catch((e) => {
      dirty = true;
      if (el('saved')) el('saved').textContent = 'Unsaved · ' + e.message;
      throw e;
    });
  serial = task.catch(() => {});
  return task;
}
addEventListener(
  'scroll',
  () => {
    if (el('work') && !el('work').readOnly && !busy) schedule();
  },
  { passive: true },
);
addEventListener('pagehide', () => {
  if (dirty) save().catch(() => {});
});
addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
function adminList() {
  const counts = [
    ['Enrolments', records.length],
    ['Students', new Set(records.map((r) => r.student)).size],
    [
      'Applications to review',
      records.filter((r) => ['submitted', 'reviewing'].includes(r.status))
        .length,
    ],
    [
      'Issued certificates',
      records.filter((r) => r.status === 'issued').length,
    ],
  ];
  screenRoot.innerHTML = `<div class="tag">Academy / Administration</div><h1>Student progress</h1><p>Eligible new submissions receive a certificate when automatic issuance is enabled.</p>
 <div class="stats">${counts.map(([title, count]) => '<div>' + title + '<strong>' + count + '</strong></div>').join('')}</div>
 <div class="actions"><a class="btn" href="/admin/academy/">All enrolments</a><a class="btn primary" href="/admin/academy/?status=issued">Issued certificates →</a></div>
 <div class="row"><input type="search" id="search" placeholder="Name, email, course or credential ID" aria-label="Search students"><select id="filter" aria-label="Status"><option value="">All statuses</option>${['learning', 'submitted', 'reviewing', 'corrections', 'approved', 'issued', 'rejected', 'revoked'].map((s) => '<option>' + s + '</option>').join('')}</select>${button('export', 'Export CSV')}</div><div id="list"></div>`;
  if (new URLSearchParams(location.search).get('status') === 'issued')
    el('filter').value = 'issued';
  function filter() {
    el('list').innerHTML =
      records
        .filter(
          (r) =>
            (!el('filter').value || r.status === el('filter').value) &&
            [r.name, r.email, courseOf(r).name, r.cert?.name, r.cert?.id]
              .join(' ')
              .toLowerCase()
              .includes(el('search').value.toLowerCase()),
        )
        .map(
          (r) =>
            `<article class="panel row"><div><b>${escapeText(r.name)}</b><br><small>${escapeText(r.email)}</small></div><div>${courseOf(r).name} · ${r.days.length}/30<br><small>${r.cert ? 'Issued ' + date(r.cert.issued) : date(r.updated)}</small></div>${r.cert ? '<div><b>' + escapeText(r.cert.name.replace(/\s+\d{5,}$/u, '')) + '</b><br>' + certificateLink(r) + '</div>' : ''}<span class="pill">${r.status}</span>${button('detail:' + r.id, 'View work →')}</article>`,
        )
        .join('') || '<p>No matching enrolments.</p>';
  }
  el('search').oninput = el('filter').onchange = filter;
  filter();
}
function answerLog(entries = []) {
  return entries
    .map(
      (entry) =>
        `<li class="${entry.correct ? 'answer-correct' : 'answer-incorrect'}">${escapeText(entry.question)} — ${escapeText(entry.answer)} · ${entry.correct ? 'Correct' : 'Incorrect'} · ${new Date(entry.at).toLocaleString()}</li>`,
    )
    .join('');
}
function detail(r) {
  active = r;
  const review = ['submitted', 'reviewing'].includes(r.status);
  screenRoot.innerHTML = `<a class="link" href="/admin/academy/">← All students</a><section class="panel"><div class="tag">${courseName(courseOf(r))} · ${r.status}</div><h2>${escapeText(r.name)}</h2>
 <p>${escapeText(r.email)} · Enrolled ${date(r.start)} · ${r.days.length}/30 complete</p>${history(r)}
 ${review || r.status === 'issued' ? '<label>Review feedback<textarea id="note" maxlength="2000"></textarea></label>' : ''}
 <div class="actions">${r.status === 'submitted' ? button('review:reviewing', 'Start review') : ''}
 ${review ? button('review:corrections', 'Request corrections') + button('review:rejected', 'Reject') + button('review:approved', 'Approve work') + button('review:issue', 'Issue certificate', true) : ''}
 ${certificateLink(r)}${r.status === 'issued' ? button('review:revoked', 'Revoke') : ''}
 </div></section>
 <section class="panel"><h2>Lesson work and answer history</h2>${Object.entries(
   r.drafts || { [r.days.length + 1]: r.draft },
 )
   .filter(([, d]) => d?.answerLog?.length || d?.work)
   .map(
     ([n, d]) =>
       '<details><summary>Lesson ' +
       n +
       ' · draft</summary><pre>' +
       escapeText(d.work) +
       '</pre><ul>' +
       answerLog(d.answerLog) +
       '</ul></details>',
   )
   .join(
     '',
   )}${r.days.map((d) => `<details><summary>Lesson ${d.day} · ${d.title} · ${d.score}%</summary><small>${date(d.at)} · Scores by attempt: ${d.attempts.map((a) => a.score + '%').join(', ')}</small><pre>${escapeText(d.work)}</pre><ul>${answerLog(d.answerLog)}</ul></details>`).join('')}</section>`;
  scrollTo(0, 0);
}
function exportCsv() {
  const rows = [
    ['Name', 'Email', 'Course', 'Days', 'Status', 'Last activity'],
    ...records.map((r) => [
      r.name,
      r.email,
      courseOf(r).name,
      r.days.length,
      r.status,
      date(r.updated),
    ]),
  ];
  const csv = rows
    .map((row) =>
      row
        .map(
          (v) =>
            '"' +
            String(v)
              .replace(/^([\s]*[=+@-])/, "'$1")
              .replaceAll('"', '""') +
            '"',
        )
        .join(','),
    )
    .join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'academy.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
screenRoot.addEventListener('submit', (e) => e.preventDefault());
let busy = false;
screenRoot.addEventListener('click', async (e) => {
  const target = e.target.closest('[data-action]');
  if (!target || busy) return;
  const [action, arg] = target.dataset.action.split(':');
  busy = true;
  target.disabled = true;
  try {
    if (action === 'join') {
      await api('enroll/' + arg, {});
      records = (await api('me')).records;
    }
    if (action === 'join' || action === 'open') {
      active = records.find((r) => r.course === arg);
      await reader();
    }
    if (action === 'day' || action === 'project') {
      await save();
      if (action === 'day') await reader(Number(arg));
      else project();
    }
    if (action === 'view' || action === 'download')
      await openCredential(arg, action === 'download');
    if (action === 'copy') {
      await navigator.clipboard.writeText(el('code').textContent);
      notify('Code copied');
    }
    if (action === 'complete') {
      const day = Number(el('lesson').dataset.day);
      await save('complete');
      if (!active.days.some((item) => item.day === day))
        notify(
          'Review your answers and try again. Score ' +
            active.drafts[day].attempts.at(-1).score +
            '%',
        );
      else if (active.days.length === 30) project();
      else {
        await reader(day < 30 ? day + 1 : undefined);
        notify('Lesson ' + day + ' saved');
      }
    }
    if (action === 'referral') {
      const registrationTab = window.open('about:blank', '_blank');
      if (registrationTab) registrationTab.opener = null;
      try {
        await save();
        const result = await api('referral/' + active.id, {
          revision: active.revision,
        });
        Object.assign(active, result.record);
        project();
        if (registrationTab) registrationTab.location = result.url;
        else location.assign(result.url);
      } catch (error) {
        registrationTab?.close();
        throw error;
      }
    }
    if (action === 'rename') {
      const record = records.find((item) => item.id === arg);
      const name = prompt(
        'Enter the name to print. You can change it once.',
        record.cert.name.replace(/\s+\d{5,}$/u, ''),
      );
      if (name && confirm('Print “' + name.trim() + '” on this certificate?')) {
        Object.assign(
          record,
          await api('credential/' + record.id + '/name', {
            revision: record.revision,
            name,
          }),
        );
        catalog();
        notify('Certificate name updated');
      }
    }
    if (action === 'submit') {
      await save('submit');
      project();
      if (active.status === 'issued') location.href = '/academy/#certificates';
      else notify('Certificate application saved');
    }
    if (action === 'detail') detail(records.find((r) => r.id === arg));
    if (action === 'review') {
      if (
        ['issue', 'approved', 'revoked', 'rejected'].includes(arg) &&
        !confirm(
          arg === 'issue'
            ? 'Issue this certificate to ' + active.name + '?'
            : 'Confirm ' + arg + ' status for ' + active.name + '?',
        )
      )
        return;
      Object.assign(
        active,
        await api('admin/' + active.id, {
          revision: active.revision,
          action: arg,
          note: el('note')?.value,
        }),
      );
      detail(active);
      notify('Saved');
    }
    if (action === 'export') exportCsv();
  } catch (e) {
    notify(e.message);
  } finally {
    busy = false;
    target.disabled = false;
  }
});
async function init() {
  if (verify) {
    location.replace('/certificate/verify/' + encodeURIComponent(verify));
    return;
  }
  user = await api('me');
  courses = user.courses;
  el('navigation').innerHTML =
    '<a href="/home">Dashboard</a><a href="/academy/">Student Academy</a><a href="/academy/#certificates">My Certificates</a>' +
    (user.admin ? '<a href="/admin/academy/">Admin portal</a>' : '');
  records = admin ? await api('admin') : user.records;
  if (admin) adminList();
  else {
    const claim = new URLSearchParams(location.search).get('claim');
    const record = records.find((r) => r.id === claim && r.status === 'issued');
    if (record && !record.cert.noticeRead) {
      try {
        await api('notices/' + record.id + '/read', {
          revision: record.revision,
        });
        record.cert.noticeRead = true;
      } catch (e) {
        notify(e.message);
      }
    }
    const params = new URLSearchParams(location.search);
    const requested = records.find(r => r.course === params.get('course'));
    const day = Number(params.get('lesson'));
    if (requested && Number.isInteger(day) && day >= 1 && day <= 30) {
      active = requested;
      await reader(day);
    } else {
      catalog();
    }
  }
}
addEventListener('hashchange', () => {
  if (!admin && !verify && location.hash !== '#courses') location.reload();
});
init().catch((e) => {
  screenRoot.innerHTML =
    '<section class="panel"><h2>Student Academy</h2><p>' +
    escapeText(e.message) +
    '</p><a class="btn primary" href="/learn">Return to Dev Harbour to sign in</a></section>';
});
