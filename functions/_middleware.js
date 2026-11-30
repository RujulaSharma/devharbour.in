// Search directives are separate from authentication: never grant access here.
export async function onRequest({request,next}) {
 const url=new URL(request.url),path=url.pathname.replace(/\/+$/,'')||'/';
 if(path.startsWith('/api/')) return next();
 const missing=path==='/guides/choose-a-course'||path==='/certificate/verify';
 const privatePage=/^\/(dashboard|workspace|work|home|profile|settings|theme|my-certificate)(\/|$)/.test(path);
 if(!missing&&!privatePage)return next();
 const response=await next();
 if(!response.headers.get('content-type')?.includes('text/html'))return response;
 const headers=new Headers(response.headers);
 headers.set('X-Robots-Tag','noindex, follow');
 if(privatePage)headers.set('Cache-Control','private, no-store');
 let html=await response.text();
 html=html.replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi,'');
 html=html.replace(/<meta\b[^>]*name=["']robots["'][^>]*>/gi,'');
 if(missing){html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found | Dev Harbour</title><meta name="robots" content="noindex,follow"><h1>Page not found</h1><p>This guide or certificate verification link is incomplete or unavailable.</p><a href="/guides/">Browse developer guides</a> · <a href="/">Dev Harbour home</a></html>';}
 else html=html.replace('</head>','<meta name="robots" content="noindex,follow"></head>');
 return new Response(html,{status:missing?404:response.status,headers});
}
