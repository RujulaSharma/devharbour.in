export async function onRequest({ request, env }) {
  const requestId = crypto.randomUUID();
  const started = Date.now();
  const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Request-ID': requestId, 'X-Content-Type-Options': 'nosniff' };
  const failure = (error, category, status=503) => {
    console.warn(JSON.stringify({requestId, operation:request.method, category, elapsedMs:Date.now()-started}));
    return Response.json({error, category, requestId}, {status,headers:privateHeaders});
  };
  let backend;
  try { backend = new URL(env.RENDER_ORIGIN); } catch { return failure('Backend not configured','configuration'); }
  if (backend.protocol !== 'https:' || backend.username || backend.password) return failure('Backend not configured','configuration');
  const incoming = new URL(request.url);
  backend.pathname = incoming.pathname; backend.search = incoming.search; backend.hash = '';
  try {
    const upstream = new Request(backend,request);
    upstream.headers.set('X-Forwarded-Host',incoming.host);
    upstream.headers.set('X-Forwarded-Proto',incoming.protocol.slice(0,-1));
    upstream.headers.set('X-Request-ID',requestId);
    const response = await fetch(upstream,{redirect:'manual',signal:AbortSignal.timeout(65000)});
    const type = response.headers.get('Content-Type') || '';
    if (response.headers.get('cf-mitigated') === 'challenge') return failure('Sign-in service is temporarily blocked by an upstream verification check. Please try again later.','upstream_challenge');
    if (type.includes('text/html') && response.status >= 400) return failure('The sign-in service is temporarily unavailable. Please try again shortly.','upstream_html');
    const headers = new Headers(response.headers);
    for (const [name,value] of Object.entries(privateHeaders)) headers.set(name,value);
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  } catch (error) {
    return failure('The sign-in service did not respond. Please try again shortly.', error.name==='TimeoutError'||error.name==='AbortError'?'upstream_timeout':'upstream_connection');
  }
}
