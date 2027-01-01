// Search directives are separate from authentication: never grant access here.
export async function onRequest({request,next}) {
 const url=new URL(request.url),path=url.pathname.replace(/\/+$/,'')||'/';
 if(path.startsWith('/api/')) return next();
 const missing=path==='/guides/choose-a-course'||path==='/certificate/verify';
 const privatePage=/^\/(dashboard|workspace|work|home|profile|settings|theme|my-certificate|orcathon-certificate|innovative-certificate|tatva-certificate)(\/|$)/.test(path);
 const page={
   '/projects':['Developer Project Gallery','Explore student-built developer projects in the Dev Harbour project gallery.'],
   '/learn':['Coding Courses for Students','Browse coding courses, explore learning paths and start a 30-day programming course in the Student Academy.'],
   '/practice':['Coding Challenges and Practice Problems','Solve programming challenges, test your code and earn XP as you practice problem solving with Dev Harbour.'],
   '/hack':['Student Hackathons and Coding Events','Explore Dev Harbour hackathons, check event details and find coding competitions for student developers.'],
   '/comm':['Dev Harbour and Orca Coders Student Community','Join the student developer WhatsApp group to find hackathon teammates, ask for code reviews and share your latest project.']
 }[path];
 if(!missing&&!privatePage&&!page)return next();
 const response=await next();
 if(!response.headers.get('content-type')?.includes('text/html'))return response;
 const headers=new Headers(response.headers);
 if(!page) headers.set('X-Robots-Tag','noindex, follow');
 headers.delete('content-length');
 headers.delete('etag');
 if(privatePage)headers.set('Cache-Control','private, no-store');
 let html=await response.text();
 html=html.replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi,'');
 html=html.replace(/<meta\b[^>]*name=["']robots["'][^>]*>/gi,'');
 if(page){
   html=html.replace(/<title>[\s\S]*?<\/title>/i,`<title>${page[0]} | Dev Harbour</title>`);
   html=html.replace(/<meta\b[^>]*name=["']description["'][^>]*>/gi,'');
   html=html.replace('</head>',`<link rel="canonical" href="https://www.devharbour.in${path}"><meta name="description" content="${page[1]}"></head>`);
 } else if(missing){html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found | Dev Harbour</title><meta name="robots" content="noindex,follow"><h1>Page not found</h1><p>This guide or certificate verification link is incomplete or unavailable.</p><a href="/guides/">Browse developer guides</a> · <a href="/">Dev Harbour home</a></html>';}
 else html=html.replace('</head>','<meta name="robots" content="noindex,follow"></head>');
 return new Response(html,{status:missing?404:response.status,headers});
}
