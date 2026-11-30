export async function onRequest({ request, env }) {
  const requestId = crypto.randomUUID();
  const started = Date.now();
  const privateHeaders = {
    'Cache-Control': 'private, no-store',
    'X-Request-ID': requestId,
    'X-Content-Type-Options': 'nosniff',
  };
  const failure = (error, category, status = 503, upstream) => {
    console.warn(JSON.stringify({ requestId, operation: request.method, category, elapsedMs: Date.now() - started }));
    const headers = new Headers(privateHeaders);
    for (const name of ['Retry-After', 'X-Render-Routing', 'Cf-Mitigated', 'Cf-Ray']) {
      const value = upstream?.headers.get(name);
      if (value) headers.set(name, value);
    }
    return Response.json({ error, category, requestId }, { status, headers });
  };

  let backend;
  try {
    backend = new URL(env.RENDER_ORIGIN);
  } catch {
    return failure('Backend not configured', 'configuration');
  }
  if (backend.protocol !== 'https:' || backend.username || backend.password) {
    return failure('Backend not configured', 'configuration');
  }

  const incoming = new URL(request.url);
  backend.pathname = incoming.pathname;
  backend.search = incoming.search;
  backend.hash = '';

  try {
    const upstream = new Request(backend, request);
    // Retain the public host on same-origin GETs, which omit the Origin header.
    // Overwrite caller-supplied forwarding metadata at this trusted proxy.
    upstream.headers.set('X-Forwarded-Host', incoming.host);
    upstream.headers.set('X-Forwarded-Proto', incoming.protocol.slice(0, -1));
    upstream.headers.set('X-Request-ID', requestId);
    // Keep credentials on the configured upstream if it returns a redirect.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 65000);
    let response;
    try {
      response = await fetch(upstream, { redirect: 'manual', signal: controller.signal });
    } finally {
      // Bound connection setup without terminating PDF downloads or event streams later.
      clearTimeout(timer);
    }
    const type = (response.headers.get('Content-Type') || '').toLowerCase();
    if (response.headers.get('cf-mitigated') === 'challenge') {
      return failure('The service is temporarily blocked by an upstream verification check. Please try again shortly.', 'upstream_challenge', 503, response);
    }
    if (type.includes('text/html') && response.status >= 400) {
      return failure('The service is temporarily unavailable or waking up. Please try again shortly.', 'upstream_html', 503, response);
    }
    if (type.includes('text/plain') && response.status === 429) {
      return failure('Too many requests. Please wait a moment and try again.', 'upstream_rate_limit', 429, response);
    }
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(privateHeaders)) headers.set(name, value);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  } catch (error) {
    return failure(
      'The backend service did not respond. Please try again shortly.',
      error.name === 'TimeoutError' || error.name === 'AbortError' ? 'upstream_timeout' : 'upstream_connection'
    );
  }
}
