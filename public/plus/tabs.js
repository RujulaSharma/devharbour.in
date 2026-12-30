import { api, session } from './client.js';
const root = document.documentElement;
const areas = {
  learn: [
    'Learning paths',
    'Track your progress through developer courses and plan the next lesson.',
    'Browse free resources',
  ],
  practice: [
    'Coding practice',
    'Solve daily challenges in the practice studio and keep your solutions.',
    'Browse challenges',
  ],
  timer: [
    'Study timer',
    'Use the countdown, stopwatch and Study Together sessions.',
  ],
  projects: [
    'Project studio',
    'Publish a project and plan your next release.',
    'Browse public projects',
  ],
  work: [
    'Live Workspace',
    'Organise tasks, notes and assignments, or write code in CodeSpace.',
  ],
};
const panels = [];
let state,
  deadline = 0,
  timeout,
  failed = false;
const fmt = (n) =>
  new Date(n).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
const preview = location.hostname === '127.0.0.1';
export const enabled = () => deadline > performance.now();
window.dhHasAccess = enabled;
window.dhPlusAccount = () => (enabled() ? state?.accountId : null);
for (const [id, [name, description, free]] of Object.entries(areas)) {
  const view = document.getElementById('v-' + id);
  if (!view) continue;
  view.classList.add('dh-gated');
  const panel = document.createElement('div');
  panel.className = 'dh-gate';
  panel.innerHTML = `<div class="dh-gate-mark">Dev Harbour Plus</div><h2>${name}</h2>
    <p>${description}</p><strong></strong>
    <div class="dh-gate-actions"><button type="button" data-trial disabled>Checking access…</button>
    <a href="/plus/#redeem" class="dh-plus-tool">Redeem access code</a></div>
    <small>$100 total · 3 months · No auto-renewal</small>
    ${free ? '<button type="button" class="dh-browse">' + free + ' →</button>' : ''}
    <p role="status"></p>`;
  view.prepend(panel);
  panel.querySelector('[data-trial]').onclick = (event) =>
    start(event.currentTarget, panel.querySelector('[role=status]'));
  const browse = panel.querySelector('.dh-browse');
  if (browse) browse.onclick = () => view.classList.add('dh-reading');
  panels.push(panel);
}
const banner = document.createElement('a');
banner.className = 'dh-access-banner';
banner.href = '/plus/#account';
banner.hidden = true;
document.querySelector('main #v-home')?.before(banner);
function render() {
  const open = enabled();
  root.classList.toggle('dh-plus-active', open);
  const paid = !!state?.membership;
  const eligible = !state || state.canStart;
  const label = failed
    ? 'Retry access check'
    : !state && !preview
      ? 'Sign in to start'
      : eligible
        ? 'Start free 24 hours'
        : 'Get Dev Harbour Plus';
  const note = failed
    ? 'Access is temporarily unavailable.'
    : eligible
      ? 'One 24-hour trial across all tools. Starts when you choose.'
      : state.trial
        ? 'Your free day has ended.'
        : 'Your Plus access has ended.';
  panels.forEach((panel) => {
    const button = panel.querySelector('[data-trial]');
    button.disabled = false;
    button.textContent = label;
    panel.querySelector('strong').textContent = note;
    if (open) panel.parentElement.classList.remove('dh-reading');
  });
  banner.hidden = !open;
  if (open)
    banner.textContent =
      (paid ? 'Plus' : 'Free trial') + ' · Ends ' + fmt(state.until) + '  →';
  const price = document.querySelector('[data-plus-price]');
  if (price)
    price.textContent = open
      ? banner.textContent
      : '$100 total · 3 months · No auto-renewal';
  for (const a of document.querySelectorAll(
    'a.dh-plus-tool[href="/plus/#redeem"]',
  ))
    a.hidden = paid && open;
  const trial = document.querySelector('#dh-plus-access [data-trial]');
  if (trial) {
    trial.hidden = open || !eligible;
    trial.textContent = label;
  }
}
export function apply(account, error = false) {
  const wasOpen = root.classList.contains('dh-plus-active');
  const previous = state?.accountId;
  state = account;
  failed = error;
  clearTimeout(timeout);
  const ms = state?.until ? Math.max(0, state.until - state.now) : 0;
  deadline = ms ? performance.now() + ms : 0;
  render();
  if (ms)
    timeout = setTimeout(
      () => {
        if (!enabled()) apply(null);
        window.dispatchEvent(new Event('dh-refresh-access'));
      },
      Math.min(ms, 2147483647),
    );
  if (wasOpen && enabled() && previous !== state.accountId)
    window.dispatchEvent(new Event('dh-access-ended'));
  if (wasOpen !== enabled() || (enabled() && previous !== state.accountId))
    window.dispatchEvent(
      new Event(enabled() ? 'dh-access-granted' : 'dh-access-ended'),
    );
}
export async function start(button, status) {
  if (failed) {
    window.dispatchEvent(new Event('dh-refresh-access'));
    return;
  }
  if (!state && !preview) {
    document.getElementById('dh-plus-access')?.close();
    if (window.openAuthModal) window.openAuthModal('login');
    else location.assign('/home');
    return;
  }
  if (state && !state.canStart) {
    location.assign('/plus/#pricing');
    return;
  }
  button.disabled = true;
  status.textContent = '';
  try {
    if (!state) await session('learner');
    const result = await api('trial', {});
    apply(result);
    if (!enabled()) throw Error('This account has already used its free day.');
    const dialog = document.getElementById('dh-plus-access');
    if (dialog?.open) {
      dialog.close();
      const href = dialog.querySelector('.dh-plus-continue').href;
      if (href) location.assign(href);
    }
    window.dispatchEvent(new Event('dh-refresh-access'));
  } catch (e) {
    status.textContent = e.message;
  } finally {
    button.disabled = false;
  }
}
window.dhRequireAccess = (id) => {
  if (enabled()) return true;
  document.getElementById('v-' + id)?.classList.remove('dh-reading');
  window.show(id, true);
  return false;
};
window.addEventListener('dh-view-change', () =>
  document
    .querySelectorAll('.dh-reading:not(.on)')
    .forEach((view) => view.classList.remove('dh-reading')),
);
