const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');

const workspaceScript = fs.readFileSync(
  path.join(__dirname, '..', 'public', 'assets', 'certificate-workspace.js'),
  'utf8'
);

function createElementStub(id = '') {
  const attrs = {};
  const listeners = {};
  return {
    id,
    value: '',
    textContent: '',
    hidden: false,
    disabled: false,
    children: [],
    setAttribute(name, value) {
      attrs[name] = String(value);
    },
    getAttribute(name) {
      return attrs[name];
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    addEventListener(type, fn) {
      listeners[type] = fn;
    },
    getComputedTextLength() {
      return (this.textContent || '').length * 10;
    },
    listeners,
  };
}

function createWorkspaceSandbox(fetchImpl) {
  const delays = [];
  const elements = {};
  for (const suffix of ['status', 'certificate-preview', 'name', 'name-form', 'save', 'download', 'share']) {
    const fullId = 'tatva-' + suffix;
    elements[fullId] = createElementStub(fullId);
  }
  const windowObj = {
    confirm: () => true,
  };
  const context = {
    window: windowObj,
    document: {
      fonts: {
        ready: Promise.resolve(),
        load: async () => [],
      },
      getElementById: id => elements[id] || null,
      createElementNS: (_ns, tag) => {
        const node = createElementStub(tag);
        const origSetAttr = node.setAttribute.bind(node);
        node.setAttribute = (name, value) => {
          origSetAttr(name, value);
          if (name === 'id') elements[String(value)] = node;
        };
        return node;
      },
      createElement: tag => createElementStub(tag),
    },
    location: { search: '', origin: 'https://devharbour.in' },
    localStorage: { getItem: () => null },
    URLSearchParams,
    URL,
    navigator: { clipboard: { writeText: async () => {} } },
    AbortSignal: { timeout: () => undefined },
    fetch: fetchImpl,
    setTimeout: (fn, ms) => {
      delays.push(ms);
      queueMicrotask(fn);
      return 0;
    },
    clearTimeout: () => {},
  };
  vm.runInNewContext(workspaceScript, context);
  return { elements, delays, workspace: context.window.DevHarbourCertificateWorkspace };
}

const sampleLayouts = {
  tatva: {
    width: 1000,
    height: 700,
    template: '/assets/certificates/tatva.png',
    name: { x: 500, baseline: 350, color: '#191524', font: 'serif', size: 48, maxWidth: 700 },
    credential: { x: 500, baseline: 480, color: '#191524', font: 'sans', size: 24, maxWidth: 500 },
  },
};

const mountOptions = {
  event: 'tatva',
  prefix: 'tatva-',
  endpoint: '/api/tatva-certificate',
  verify: '/api/tatva-certificate/verify/',
  idPattern: /^TATVA-\d+$/,
  page: '/tatva-certificate/',
  filename: 'TATVA-26-Certificate.pdf',
};

test('Pages API proxy converts HTML, Cloudflare challenge, and plain-text 429 responses into uncached JSON', async () => {
  const { onRequest } = await import(pathToFileURL(path.join(__dirname, '..', 'functions', 'api', '[[path]].js')).href);
  const originalFetch = global.fetch;
  try {
    // 1. Cloudflare challenge HTML on 429
    global.fetch = async () => new Response('<!DOCTYPE html><html><title>Just a moment...</title></html>', {
      status: 429,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'cf-mitigated': 'challenge', 'Retry-After': '120' },
    });
    const challengeRes = await onRequest({
      env: { RENDER_ORIGIN: 'https://backend.example.test' },
      request: new Request('https://devharbour.in/api/tatva-certificate'),
    });
    assert.equal(challengeRes.status, 503);
    assert.match(challengeRes.headers.get('content-type') || '', /application\/json/);
    assert.equal(challengeRes.headers.get('cache-control'), 'private, no-store');
    assert.equal(challengeRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(challengeRes.headers.get('cf-mitigated'), 'challenge');
    assert.equal(challengeRes.headers.get('retry-after'), '120');
    const challengeBody = await challengeRes.json();
    assert.equal(challengeBody.category, 'upstream_challenge');
    assert.equal(challengeBody.requestId, challengeRes.headers.get('x-request-id'));
    assert.doesNotMatch(challengeBody.error, /<!DOCTYPE/i);

    // 2. Plain HTML error page (>= 400) without cf-mitigated
    global.fetch = async () => new Response('<!DOCTYPE html><html><body>502 Bad Gateway</body></html>', {
      status: 502,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
    const htmlRes = await onRequest({
      env: { RENDER_ORIGIN: 'https://backend.example.test' },
      request: new Request('https://devharbour.in/api/tatva-certificate'),
    });
    assert.equal(htmlRes.status, 503);
    assert.equal(htmlRes.headers.get('cache-control'), 'private, no-store');
    const htmlBody = await htmlRes.json();
    assert.equal(htmlBody.category, 'upstream_html');
    assert.doesNotMatch(htmlBody.error, /<!DOCTYPE/i);

    // 3. Plain-text 429 rate-limit response
    global.fetch = async () => new Response('Too Many Requests\n', {
      status: 429,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Render-Routing': 'hibernate-rate-limited', 'Retry-After': '45' },
    });
    const rateRes = await onRequest({
      env: { RENDER_ORIGIN: 'https://backend.example.test' },
      request: new Request('https://devharbour.in/api/tatva-certificate'),
    });
    assert.equal(rateRes.status, 429);
    assert.equal(rateRes.headers.get('cache-control'), 'private, no-store');
    assert.equal(rateRes.headers.get('x-render-routing'), 'hibernate-rate-limited');
    assert.equal(rateRes.headers.get('retry-after'), '45');
    const rateBody = await rateRes.json();
    assert.equal(rateBody.category, 'upstream_rate_limit');

    // 4. Upstream PDF download preserves binary payload, Set-Cookie, and adds privateHeaders
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
    global.fetch = async () => new Response(pdfBytes, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Set-Cookie': 'dh_session=abc; Path=/; HttpOnly; Secure',
      },
    });
    const pdfRes = await onRequest({
      env: { RENDER_ORIGIN: 'https://backend.example.test' },
      request: new Request('https://devharbour.in/api/tatva-certificate/pdf'),
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    assert.equal(pdfRes.headers.get('cache-control'), 'private, no-store');
    assert.match(pdfRes.headers.get('set-cookie') || '', /dh_session=abc/);
    assert.deepEqual(new Uint8Array(await pdfRes.arrayBuffer()), pdfBytes);

    // 5. Upstream timeout converts to uncached JSON 503
    global.fetch = async () => {
      const err = new Error('Timed out');
      err.name = 'TimeoutError';
      throw err;
    };
    const timeoutRes = await onRequest({
      env: { RENDER_ORIGIN: 'https://backend.example.test' },
      request: new Request('https://devharbour.in/api/tatva-certificate'),
    });
    assert.equal(timeoutRes.status, 503);
    assert.equal((await timeoutRes.json()).category, 'upstream_timeout');
  } finally {
    global.fetch = originalFetch;
  }
});

test('Certificate workspace retries transient HTML 429 on GET and recovers without JSON syntax errors', async () => {
  let apiCalls = 0;
  const { elements, workspace } = createWorkspaceSandbox(async url => {
    if (String(url).includes('layouts.json')) {
      return new Response(JSON.stringify(sampleLayouts), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    apiCalls++;
    if (apiCalls === 1) {
      return new Response('<!DOCTYPE html><html><title>Just a moment...</title></html>', {
        status: 429,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
    return new Response(JSON.stringify({ id: 'TATVA-26-0001', name: 'Rujula Sharma', nameLocked: false }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  await workspace.mount(mountOptions);
  assert.equal(apiCalls, 2);
  assert.equal(elements['tatva-name'].value, 'Rujula Sharma');
  assert.equal(elements['tatva-recipient'].textContent, 'Rujula Sharma');
  assert.equal(elements['tatva-credential'].textContent, 'TATVA-26-0001');
  assert.doesNotMatch(elements['tatva-status'].textContent, /Unexpected token|<!DOCTYPE|not valid JSON/i);
});

test('Certificate workspace surfaces friendly errors for persistent challenge, HTML, 429 plain text, and soft-200 HTML', async () => {
  const cases = [
    {
      response: () => new Response('<!DOCTYPE html><html>Challenge</html>', {
        status: 429,
        headers: { 'Content-Type': 'text/html', 'cf-mitigated': 'challenge' },
      }),
      expected: 'The certificate service is temporarily blocked by a verification check. Please wait a few seconds and try again.',
    },
    {
      response: () => new Response('<!DOCTYPE html><html>Bad Gateway</html>', {
        status: 503,
        headers: { 'Content-Type': 'text/html' },
      }),
      expected: 'The certificate service is temporarily unavailable. Please wait a moment and try again.',
    },
    {
      response: () => new Response('Too Many Requests\n', {
        status: 429,
        headers: { 'Content-Type': 'text/plain' },
      }),
      expected: 'The certificate service is temporarily busy. Please wait a moment and try again.',
    },
    {
      response: () => new Response('<!DOCTYPE html><html>SPA fallback</html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      }),
      expected: 'The certificate service returned an unexpected response. Please wait a moment and try again.',
    },
  ];

  for (const scenario of cases) {
    const { elements, workspace } = createWorkspaceSandbox(async url => {
      if (String(url).includes('layouts.json')) {
        return new Response(JSON.stringify(sampleLayouts), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return scenario.response();
    });
    await workspace.mount(mountOptions);
    assert.equal(elements['tatva-status'].textContent, scenario.expected);
    assert.doesNotMatch(elements['tatva-status'].textContent, /Unexpected token|<!DOCTYPE|not valid JSON/i);
  }
});

test('Certificate workspace handles initial layouts.json HTML failure and still returns refresh() that recovers', async () => {
  let layoutCalls = 0;
  const { elements, workspace } = createWorkspaceSandbox(async url => {
    if (String(url).includes('layouts.json')) {
      layoutCalls++;
      if (layoutCalls === 1) {
        return new Response('<!DOCTYPE html><html>Unavailable</html>', {
          status: 502,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      return new Response(JSON.stringify(sampleLayouts), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ id: 'TATVA-26-0002', name: 'Test User', nameLocked: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  const handle = await workspace.mount(mountOptions);
  assert.equal(typeof handle?.refresh, 'function');
  assert.equal(elements['tatva-status'].textContent, 'The certificate template could not load. Please refresh.');
  assert.doesNotMatch(elements['tatva-status'].textContent, /Unexpected token|<!DOCTYPE|not valid JSON/i);

  await handle.refresh();
  assert.equal(elements['tatva-name'].value, 'Test User');
  assert.equal(elements['tatva-recipient'].textContent, 'Test User');
  assert.equal(elements['tatva-credential'].textContent, 'TATVA-26-0002');
  assert.equal(elements['tatva-status'].textContent, 'Your name is locked. Your certificate is ready to download.');
});

function layoutResponse() {
  return Response.json(sampleLayouts);
}

test('Pages proxy clears the connection deadline before returning an event stream', async () => {
  const { onRequest } = await import(pathToFileURL(path.join(__dirname, '..', 'functions', 'api', '[[path]].js')).href);
  const originalFetch = global.fetch, originalSet = global.setTimeout, originalClear = global.clearTimeout;
  const timers = new Map();
  let nextTimer = 0;
  try {
    global.setTimeout = callback => { timers.set(++nextTimer, callback); return nextTimer; };
    global.clearTimeout = id => timers.delete(id);
    global.fetch = async (_request, options) => {
      assert.equal(options.signal.aborted, false);
      return new Response('data: {"type":"connected"}\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
    };
    const response = await onRequest({ env: { RENDER_ORIGIN: 'https://backend.example.test' }, request: new Request('https://devharbour.in/api/events') });
    assert.equal(timers.size, 0);
    assert.equal(response.headers.get('content-type'), 'text/event-stream');
    assert.match(await response.text(), /"type":"connected"/);
  } finally {
    global.fetch = originalFetch; global.setTimeout = originalSet; global.clearTimeout = originalClear;
  }
});

test('Certificate workspace never retries verification challenges or long rate-limit cooldowns', async () => {
  for (const response of [
    () => new Response('<!DOCTYPE html>Challenge', { status: 429, headers: { 'Content-Type': 'text/html', 'cf-mitigated': 'challenge' } }),
    () => Response.json({ category: 'upstream_challenge' }, { status: 503 }),
    () => Response.json({ error: 'Please wait two minutes.' }, { status: 429, headers: { 'Retry-After': '120' } }),
  ]) {
    let apiCalls = 0;
    const { elements, workspace, delays } = createWorkspaceSandbox(async url => {
      if (String(url).includes('layouts.json')) return layoutResponse();
      apiCalls++;
      return response();
    });
    await workspace.mount(mountOptions);
    assert.equal(apiCalls, 1);
    assert.deepEqual(delays, []);
    assert.doesNotMatch(elements['tatva-status'].textContent, /Unexpected token|<!DOCTYPE|not valid JSON/i);
  }
});

test('Certificate workspace waits for the Render wake-up cooldown before one GET retry', async () => {
  let apiCalls = 0;
  const { elements, workspace, delays } = createWorkspaceSandbox(async url => {
    if (String(url).includes('layouts.json')) return layoutResponse();
    if (++apiCalls === 1) return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Content-Type': 'text/plain', 'X-Render-Routing': 'hibernate-rate-limited', 'Retry-After': '55' },
    });
    return Response.json({ id: 'TATVA-26-0003', name: 'Test User', nameLocked: true });
  });
  await workspace.mount(mountOptions);
  assert.equal(apiCalls, 2);
  assert.deepEqual(delays, [55000]);
  assert.equal(elements['tatva-credential'].textContent, 'TATVA-26-0003');
});

test('Certificate name mutations are never retried when rate-limited', async () => {
  let patches = 0;
  const { elements, workspace } = createWorkspaceSandbox(async (url, options) => {
    if (String(url).includes('layouts.json')) return layoutResponse();
    if (options?.method === 'PATCH') {
      patches++;
      return new Response('Too Many Requests', { status: 429, headers: { 'Content-Type': 'text/plain' } });
    }
    return Response.json({ id: 'TATVA-26-0004', name: 'Test User', nameLocked: false });
  });
  await workspace.mount(mountOptions);
  await elements['tatva-name-form'].listeners.submit({ preventDefault() {} });
  assert.equal(patches, 1);
  assert.match(elements['tatva-status'].textContent, /temporarily busy/);
});

test('Certificate download rejects a successful HTML response instead of saving it as PDF', async () => {
  const { elements, workspace } = createWorkspaceSandbox(async url => {
    if (String(url).includes('layouts.json')) return layoutResponse();
    if (String(url).endsWith('/pdf')) return new Response('<!DOCTYPE html>Unavailable', {
      status: 200, headers: { 'Content-Type': 'text/html' },
    });
    return Response.json({ id: 'TATVA-26-0005', name: 'Test User', nameLocked: true });
  });
  await workspace.mount(mountOptions);
  await elements['tatva-download'].listeners.click();
  assert.match(elements['tatva-status'].textContent, /unexpected response/);
  assert.doesNotMatch(elements['tatva-status'].textContent, /Unexpected token|<!DOCTYPE|not valid JSON/i);
});

test('Email-first workspace does not check eligibility until refresh and resets an issued preview', async () => {
  let calls = 0;
  const prompt = 'Enter your registration email to access your TATVA certificate.';
  const friendly = 'We couldn’t find an eligible TATVA registration for this email. Apply below to join the event.';
  const { elements, workspace } = createWorkspaceSandbox(async url => {
    if (String(url).includes('layouts.json')) return layoutResponse();
    if (++calls === 1) return Response.json({ error: 'Your verified email is not on the TATVA participant list.' }, { status: 403 });
    return Response.json({ id: 'TATVA-26-0006', name: 'Test User', nameLocked: true });
  });
  const handle = await workspace.mount({ ...mountOptions, autoLoad: false, initialMessage: prompt,
    messages: { 'Your verified email is not on the TATVA participant list.': friendly } });
  assert.equal(calls, 0);
  assert.equal(elements['tatva-status'].textContent, prompt);
  await handle.refresh();
  assert.equal(calls, 1);
  assert.equal(elements['tatva-status'].textContent, friendly);
  await handle.refresh();
  assert.equal(elements['tatva-download'].hidden, false);
  handle.reset();
  assert.equal(calls, 2);
  assert.equal(elements['tatva-status'].textContent, prompt);
  assert.equal(elements['tatva-name'].value, '');
  assert.equal(elements['tatva-download'].hidden, true);
  assert.equal(elements['tatva-share'].disabled, true);
});

test('Resetting the email step prevents an older account request from restoring certificate details', async () => {
  const arrived = Promise.withResolvers(), response = Promise.withResolvers();
  const { elements, workspace } = createWorkspaceSandbox(async url => {
    if (String(url).includes('layouts.json')) return layoutResponse();
    arrived.resolve();
    return response.promise;
  });
  const handle = await workspace.mount({ ...mountOptions, autoLoad: false, initialMessage: 'Enter your email first.' });
  const pending = handle.refresh();
  await arrived.promise;
  handle.reset();
  response.resolve(Response.json({ id: 'TATVA-26-0007', name: 'Previous Account', nameLocked: true }));
  await pending;
  assert.equal(elements['tatva-name'].value, '');
  assert.equal(elements['tatva-download'].hidden, true);
  assert.equal(elements['tatva-status'].textContent, 'Enter your email first.');
});
