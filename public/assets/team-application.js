const form = document.getElementById('application');
const status = document.getElementById('status');
const adminStatus = document.getElementById('admin-status');
const adminView =
  new URLSearchParams(location.search).get('view') === 'applications';

async function request(path, body) {
  const token =
    localStorage.getItem('dh_token') || localStorage.getItem('dh-auth-token');
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const options = { headers, cache: 'no-store' };
  if (body)
    Object.assign(options, { method: 'POST', body: JSON.stringify(body) });
  let response = await fetch('/api/academy/team/' + path, options);
  if (response.status === 401 && token) {
    delete headers.Authorization;
    response = await fetch('/api/academy/team/' + path, options);
  }
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(data.error), { status: response.status });
  return data;
}

function showApplications(applications) {
  adminStatus.textContent = applications.length + ' applications';
  const results = document.getElementById('results');
  for (const item of applications) {
    const card = document.createElement('article');
    card.className = 'panel';
    const name = document.createElement('h2');
    name.textContent = item.name;
    const list = document.createElement('dl');
    const fields = [
      ['Email', item.email],
      ['Phone', item.phone],
      ['College', item.college],
      ['CR name', item.crName],
      ['CR phone', item.crPhone],
      [
        'Submitted',
        new Date(item.submittedAt).toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
        }) + ' IST',
      ],
    ];
    for (const [label, value] of fields) {
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = label;
      description.textContent = value || '—';
      list.append(term, description);
    }
    card.append(name, list);
    results.append(card);
  }
}

async function load() {
  if (adminView) {
    document.getElementById('apply').hidden = true;
    document.getElementById('admin').hidden = false;
    document.querySelector('.join-layout').style.display = 'none';
    showApplications(await request('admin'));
    return;
  }
  const data = await request('me');
  document.getElementById('admin-link').hidden = !data.admin;
  if (data.applied) {
    status.textContent =
      'Application received. The Dev Harbour team will review your details.';
    return;
  }
  form.elements.name.value = data.name || '';
  form.elements.email.value = data.email;
  status.textContent =
    'Your application goes to the Dev Harbour team for review.';
  form.hidden = false;
}

load().catch((error) => {
  if (adminView)
    adminStatus.textContent = error.message || 'Could not load applications.';
  else {
    status.textContent = error.message || 'Could not load the application.';
    document.getElementById('signin').hidden =
      error.status !== 401 && error.status !== 403;
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const fields = new FormData(form);
  const body = Object.fromEntries(fields);
  body.permission = fields.has('permission');
  const submit = form.querySelector('button[type=submit]');
  submit.disabled = true;
  status.textContent = 'Submitting your application…';
  try {
    await request('apply', body);
    form.hidden = true;
    status.textContent =
      'Application received. The Dev Harbour team will review your details.';
  } catch (error) {
    status.textContent = error.message || 'Could not submit. Please try again.';
  } finally {
    submit.disabled = false;
  }
});
