import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read = file => readFileSync(file,'utf8')
const {onRequest} = await import('data:text/javascript;base64,'+Buffer.from(read('functions/_middleware.js')).toString('base64'))
const base = 'https://www.devharbour.in'
const html = read('public/index.html')
const get = path => onRequest({request:new Request(base+path),next:async()=>new Response(html,{headers:{'Content-Type':'text/html'}})})
const titles = new Set()
for(const path of ['/learn','/practice','/hack','/comm','/projects']){
  const body = await (await get(path+'?utm_source=test')).text()
  assert.equal(body.match(/rel="canonical"/g)?.length,1)
  assert.ok(body.includes('rel="canonical" href="'+base+path+'"'))
  assert.equal(body.match(/name="description"/g)?.length,1)
  assert.ok(read('public/sitemap.xml').includes('<loc>'+base+path+'</loc>'))
  titles.add(body.match(/<title>(.*?)<\/title>/)[1])
}
assert.equal(titles.size,5)
assert.equal((await get('/settings')).headers.get('X-Robots-Tag'),'noindex, follow')
assert.equal((await get('/certificate/verify')).status,404)
assert.equal(await (await get('/')).text(),html)
console.log('Public SEO checks passed')
