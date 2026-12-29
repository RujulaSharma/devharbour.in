const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

test('TATVA claim page requires an explicit matching email and resumes a submitted claim after sign-in', async () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const start = html.indexOf('let tatvaWindow;');
  const end = html.indexOf('async function loadMyCertificateView(', start);
  const elements = new Map();
  const button = { disabled: false };
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: '', listeners: {}, attributes: {},
      addEventListener(name, callback) { this.listeners[name] = callback; },
      setAttribute(name, value) { this.attributes[name] = value; },
      removeAttribute(name) { delete this.attributes[name]; },
      querySelector() { return button; } });
    return elements.get(id);
  };
  let checks = 0, signIns = 0, options;
  const context = vm.createContext({
    currentUser: { id: 'owner', email: 'owner@example.com' },
    openAuthModal() { signIns++; },
    document: { getElementById: element, querySelector: () => element('login-email') },
    window: { DevHarbourCertificateWorkspace: { async mount(config) {
      options = config;
      return { async refresh() { checks++; }, reset() { element('tatva-status').textContent = config.initialMessage; } };
    } } },
  });
  vm.runInContext(html.slice(start, end), context);
  await context.loadTatvaCertificateWindow(true);
  assert.equal(options.autoLoad, false);
  assert.match(options.initialMessage, /Enter your registration email/);
  assert.equal(checks, 0);
  const submit = () => element('tatva-claim').listeners.submit({ preventDefault() {} });
  element('tatva-email').value = 'other@example.com';
  await submit();
  assert.equal(checks, 0, 'A different signed-in email cannot be used for a claim');
  element('tatva-email').value = ' OWNER@example.com ';
  await submit();
  assert.equal(checks, 1);
  assert.equal(button.disabled, false);
  await context.loadTatvaCertificateWindow();
  assert.equal(checks, 1, 'Session UI refreshes must not repeat the check');
  await context.loadTatvaCertificateWindow(true);
  assert.equal(element('tatva-email').value, '');
  assert.equal(element('tatva-status').textContent, options.initialMessage);
  context.currentUser = null;
  await context.loadTatvaCertificateWindow();
  element('tatva-email').value = 'guest@example.com';
  await submit();
  assert.equal(signIns, 1);
  assert.equal(checks, 1);
  context.currentUser = { id: 'guest', email: 'guest@example.com' };
  await context.loadTatvaCertificateWindow();
  assert.equal(checks, 2, 'Explicitly submitted email can resume after sign-in');
  await context.loadTatvaCertificateWindow();
  assert.equal(checks, 2);
  assert.equal(options.messages['Your verified email is not on the TATVA participant list.'], 'We couldn’t find an eligible TATVA registration for this email. Event registration is closed.');
  assert.ok(!html.includes('Apply as a new participant'));
});

test('Terms, Privacy, Contact, About pages and Pro Footer Integrity', () => {
  const publicHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const rootHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

  // 1. Root index.html must be identical to public/index.html
  assert.equal(rootHtml.length, publicHtml.length, 'Root index.html and public/index.html length must match');
  assert.equal(rootHtml, publicHtml, 'Root index.html must be strictly identical to public/index.html');

  // 2. All 4 views must exist
  assert.ok(publicHtml.includes('id="v-about"'), 'v-about view must exist');
  assert.ok(publicHtml.includes('id="v-contact"'), 'v-contact view must exist');
  assert.ok(publicHtml.includes('id="v-terms"'), 'v-terms view must exist');
  assert.ok(publicHtml.includes('id="v-privacy"'), 'v-privacy view must exist');

  // 3. Professional footer must exist
  assert.ok(publicHtml.includes('class="dh-pro-footer"'), 'dh-pro-footer must exist');
  assert.ok(publicHtml.includes('All Systems Operational'), 'Status indicator must exist');
  const footer = publicHtml.match(/<footer\b[\s\S]*?<\/footer>/)?.[0] || '';
  for (const route of ['about', 'contact', 'terms', 'privacy']) {
    assert.ok(footer.includes(`href="/${route}/"`), `${route} link in footer must exist`);
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', route, 'index.html')), `${route} public page must exist`);
  }

  // 4. Contact form must exist
  assert.ok(publicHtml.includes('id="dh-contact-form"'), 'dh-contact-form must exist');
  assert.ok(publicHtml.includes('submitContactForm'), 'submitContactForm handler must exist');

  // 5. URL and Routing handlers must exist
  assert.ok(publicHtml.includes('initAppRouting'), 'initAppRouting route handler must exist');

  // 6. Passcode patterns must remain completely eradicated
  assert.ok(!publicHtml.includes('dh-cert-lock-modal'), 'No passcode modal allowed');
  assert.ok(!publicHtml.includes('verifyCertPasscode'), 'No passcode verify function allowed');
  assert.ok(!publicHtml.includes('dh_cert_unlocked'), 'No passcode storage allowed');

  // 7. TATVA certificate claims remain available without reopening closed registration.
  const tatvaStart = publicHtml.indexOf('id="tatva-certificate-window"');
  const tatvaEnd = publicHtml.indexOf('</figure>', tatvaStart);
  assert.ok(tatvaStart !== -1 && tatvaEnd > tatvaStart, 'TATVA certificate window must exist');
  const tatvaSection = publicHtml.slice(tatvaStart, tatvaEnd);
  assert.ok(!tatvaSection.includes('8591250390'), 'Support phone number must be removed from /my-certificate');
  assert.ok(!tatvaSection.includes('Contact support'), 'Contact support link must be removed from TATVA /my-certificate');
  assert.ok(!tatvaSection.includes('participation fee'), 'TATVA fee notice must be removed from /my-certificate');
  assert.ok(!tatvaSection.includes('Apply as a new participant'), 'Closed registration must not advertise a new participant request');
  assert.ok(tatvaSection.includes('106 eligible participants'), 'Eligibility badge is not a registration counter');
  assert.ok(tatvaSection.includes('Get my certificate'), 'Existing participant claim remains available');
  assert.ok(!publicHtml.includes('2,600 registrations'), 'Registration count is not displayed');
});

test('certificate claims can be retried after a stalled or rate-limited response', { timeout: 1000 }, async () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const start = html.indexOf('async function loadMyCertificateView(');
  const end = html.indexOf('\nfunction ', start);
  const button = { disabled: false };
  const attributes = new Map();
  const form = {
    querySelector: () => button,
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: name => attributes.delete(name)
  };
  const elements = new Map([['mycert-claim', form]]);
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, { removeAttribute() {} });
      return elements.get(id);
    }
  };
  let expire;
  let attempts = 0;
  const bodyRead = Promise.withResolvers();
  const context = vm.createContext({
    AbortController,
    URLSearchParams,
    document,
    location: { protocol: 'https:', search: '?event=innovative-india' },
    certificateClaimEmail: 'participant@example.com',
    currentUser: { email: 'participant@example.com' },
    getAuthHeaders: () => ({ Authorization: 'Bearer test-session' }),
    myCertificateRequest: undefined,
    setTimeout(callback, delay) {
      assert.equal(delay, 15000);
      expire = callback;
    },
    clearTimeout() { expire = undefined; },
    async fetch(_url, { signal }) {
      attempts += 1;
      if (attempts === 1) {
        return { json: () => new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
          bodyRead.resolve();
        }) };
      }
      if (attempts === 2) return { status: 429 };
      return { ok: true, json: async () => ({ eligible: false, message: 'No eligible registration.' }) };
    }
  });
  const checkRegistration = vm.runInContext(html.slice(start, end) + '\nloadMyCertificateView', context);
  const firstClaim = checkRegistration();
  await bodyRead.promise;
  assert.equal(attributes.get('aria-busy'), 'true');
  assert.equal(button.disabled, true);
  expire();
  await firstClaim;
  assert.match(elements.get('mycert-message').textContent, /took too long.*try again/i);
  assert.equal(attributes.has('aria-busy'), false);
  assert.equal(button.disabled, false);

  await checkRegistration();
  assert.match(elements.get('mycert-message').textContent, /service is busy.*try again/i);
  assert.equal(button.disabled, false);

  await checkRegistration();
  assert.equal(elements.get('mycert-message').textContent, 'No eligible registration.');
  assert.equal(button.disabled, false);
  assert.equal(expire, undefined);
});

test('verification accepts a TATVA rank ID and presents its runner-up title', async () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const start = html.indexOf('async function showVerificationResult(');
  const end = html.indexOf('</script>', start);
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, {});
    return elements.get(id);
  };
  const credential = 'DH-TATVA-2026-0123456789ABCDEF01234567';
  const context = vm.createContext({
    document: { getElementById: get },
    async fetch(url) {
      assert.equal(url, '/api/certificates/verify/' + credential);
      return { ok: true, async json() { return { verified: true, credential: { credential_id: credential, certificate_type: '1st Runner-Up' } }; } };
    }
  });
  vm.runInContext(html.slice(start, end), context);
  await context.showVerificationResult(credential.toLowerCase());
  assert.equal(get('verify-result-box').hidden, false);
  assert.equal(get('verify-card-type').textContent, '1st Runner-Up');
  assert.equal(get('verify-card-type').className, 'tatva-silver-title');
});
