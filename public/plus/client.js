export async function api(path, body, method = body ? 'POST' : 'GET') {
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

export async function session(id, key) {
  const res = await fetch('/api/preview/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, key }),
  });
  if (!res.ok) throw Error('Local session unavailable.');
  localStorage.removeItem('dh_token');
  localStorage.removeItem('dh-auth-token');
}

export const paymentRequest = '<p>Online checkout is unavailable. Email Dev Harbour to request a payment link for three months of Plus. No charge has been made.</p><a class="btn primary" href="mailto:admin@devharbour.in?subject=Dev%20Harbour%20Plus%20payment%20link&amp;body=Please%20send%20me%20a%20payment%20link%20for%20three%20months%20of%20Dev%20Harbour%20Plus%20at%20USD%20100.">Request payment link</a>';
