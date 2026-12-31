import { apply, enabled } from './tabs.js';
import { api, session, paymentRequest } from './client.js';

const dialog = document.createElement('dialog');
dialog.id = 'dh-plus-access';
dialog.setAttribute('aria-labelledby', 'dh-plus-title');
dialog.innerHTML = `
<button type="button" class="dh-plus-close" aria-label="Close">×</button>
<div class="dh-plus-brand"><img src="/assets/devharbour-logo.png" alt="" width="32" height="32">DEV HARBOUR</div>
<h2 id="dh-plus-title">Unlock Dev Harbour <span>Plus</span></h2>
<div class="dh-plus-offer">
  <p class="dh-plus-cost"><strong>$100</strong> USD total</p>
  <p>3 months · One payment · No auto-renewal</p>
  <button type="button" class="dh-plus-buy">Pay $100</button>
  <form>
    <label for="dh-plus-code">Redeem access code</label>
    <div><input type="password" id="dh-plus-code" placeholder="Enter access code" autocomplete="off" spellcheck="false" minlength="7" maxlength="64" required>
      <button type="submit">Redeem</button></div>
  </form>
</div>
<div class="dh-plus-checkout" hidden>
  <p>Local test checkout · $100 USD total</p>
  <p>No real charge will be made.</p>
  <button type="button" class="dh-plus-pay">Simulate payment</button>
  <button type="button" class="dh-plus-back">Back to redemption</button>
</div>
<p role="status"></p>
<a class="dh-plus-continue" hidden>Continue →</a>`;
document.body.append(dialog);
const find = (selector) => dialog.querySelector(selector);
const input = find('input');
const status = find('[role="status"]');
const offer = find('.dh-plus-offer');
const checkout = find('.dh-plus-checkout');
const next = find('a');
const title = find('h2');
const heading = title.innerHTML;
let revision = 0;
let busy = false;

async function refresh() {
  const current = ++revision;
  try {
    const account = await api('account');
    if (current === revision) apply(account);
    return account;
  } catch {
    if (current === revision) apply(null, true);
    return null;
  }
}
window.addEventListener('dh-refresh-access', refresh);
let signedInAs;
window.addEventListener('dh-account-change', () => {
  const id = typeof currentUser === 'undefined' ? null : currentUser?.id;
  if (id !== signedInAs) apply(null);
  signedInAs = id;
  refresh();
});
refresh();
window.addEventListener('pageshow', (event) => {
  if (event.persisted) refresh();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh();
});
function showOffer() {
  offer.hidden = false;
  checkout.hidden = true;
  next.hidden = true;
  title.innerHTML = heading;
  status.textContent = '';
}
function showDialog(link) {
  showOffer();
  next.href = link.hash === '#redeem' ? '/plus/#account' : link.href;
  next.textContent =
    'Open ' +
    (link.hash === '#redeem' ? 'membership' : link.textContent.trim()) +
    ' →';
  dialog.showModal();
  if (link.hash === '#redeem') input.focus();
}
document.addEventListener(
  'click',
  async (event) => {
    const link = event.target.closest(
      'a.dh-plus-tool,a[href="/plus/#dashboard"]',
    );
    if (
      !link ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    )
      return;
    event.preventDefault();
    const account = await refresh();
    if (account?.membership || (enabled() && link.hash !== '#redeem'))
      location.assign(link.href);
    else if (!dialog.open) showDialog(link);
  },
  true,
);

find('.dh-plus-close').onclick = () => dialog.close();
dialog.onclose = () => {
  input.value = '';
};
find('.dh-plus-buy').onclick = () => {
  if(!dialog.open){showOffer();next.href='/plus/#account';next.textContent='View membership';dialog.showModal();}
  if(location.hostname!=='127.0.0.1'){
    title.textContent='Pay $100 USD';
    checkout.innerHTML=paymentRequest+'<button type="button" class="dh-plus-back">Back to redemption</button>';
    find('.dh-plus-back').onclick=()=>{showOffer();input.focus()};
  }
  offer.hidden = true;
  checkout.hidden = false;
  status.textContent = '';
  checkout.querySelector('a,button').focus();
};
find('.dh-plus-back').onclick = () => {
  showOffer();
  input.focus();
};
async function unlock(code) {
  if (busy) return;
  busy = true;
  const buttons = dialog.querySelectorAll('button:not(.dh-plus-close)');
  buttons.forEach((button) => (button.disabled = true));
  status.textContent = code ? 'Checking your code…' : 'Checking your order…';
  try {
    const account = await api('account');
    if (!account) {
      if (location.hostname !== '127.0.0.1')
        throw Error('Sign in to Dev Harbour to continue.');
      await session('learner');
    }
    if (!account?.membership) {
      if (code) {
        await api('redeem', { code });
      } else {
        const order = await api('orders', {});
        await api('orders/' + order.id + '/simulate', { outcome: 'paid' });
      }
    }
    const updated = await refresh();
    if (!updated?.membership)
      throw Error('Please refresh to check your membership.');
    offer.hidden = true;
    checkout.hidden = true;
    title.textContent = 'Dev Harbour Plus is active';
    status.textContent = account?.membership
      ? 'Your account already has access.'
      : code
        ? 'Code redeemed. Total paid $0.'
        : 'Test payment complete. No charge was made.';
    next.hidden = false;
    if (dialog.open) next.focus();
  } catch (error) {
    status.textContent = error.message;
    if (code) input.focus();
  } finally {
    busy = false;
    buttons.forEach((button) => (button.disabled = false));
  }
}
find('form').onsubmit = (event) => {
  event.preventDefault();
  const code = input.value.trim();
  input.value = '';
  if (!code) {
    status.textContent = 'Enter your access code.';
    return;
  }
  unlock(code);
};
find('.dh-plus-pay').onclick = () => unlock(null);
