// This is an isolated development entry point. Do not mount preview logins in server/index.js.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
if (
  process.env.NODE_ENV === 'production' ||
  process.env.VERCEL ||
  process.env.RENDER
)
  throw Error('Local preview only.');
const dir = path.resolve(
  __dirname,
  process.env.PLUS_UI_TEST === '1' ? '../.local/ui-test' : '../.local',
);
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const port = Number(process.env.PLUS_PORT || 4189);
const origin = 'http://127.0.0.1:' + port;
Object.assign(process.env, {
  DB_PATH: path.join(dir, 'plus-usd.sqlite'),
  DB_PROVIDER: 'sqlite',
  APP_BASE_URL: origin,
  NODE_ENV: 'development',
  ACADEMY_AUTO_ISSUE: 'false',
  DOTENV_CONFIG_QUIET: 'true',
});
for (const key of [
  'DATABASE_URL',
  'DIRECT_URL',
  'POSTGRES_URL',
  'POSTGRES_PRISMA_URL',
  'POSTGRES_URL_NON_POOLING',
  'SUPABASE_DATABASE_URL',
  'REDIS_URL',
  'RESEND_API_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
])
  process.env[key] = '';
const db = require('../server/db');
const { authMiddleware, setSessionCookie } = require('../server/auth');
const { createStore } = require('../server/plus/store');
const { createRouter } = require('../server/plus/router');
const keyPath = path.join(dir, 'pepper');
if (!fs.existsSync(keyPath))
  fs.writeFileSync(keyPath, crypto.randomBytes(32), {
    flag: 'wx',
    mode: 0o600,
  });
const store = createStore(
  db.db,
  fs.readFileSync(keyPath),
  crypto.randomBytes(32),
);
const students = ['learner', 'checkout'];
async function start() {
  for (const id of [...students, 'owner']) {
    store.run(
      `INSERT OR IGNORE INTO users(id,username,full_name,email,password_hash,salt)
      VALUES (?,?,?,?,?,?)`,
      id,
      'preview_' + id,
      'Preview ' + id,
      id + '@example.test',
      crypto.randomBytes(32).toString('hex'),
      'preview',
    );
    await db.markEmailVerified(id);
  }
  if (process.argv.includes('--invite')) {
    const code = fs.readFileSync(0, 'utf8').trim();
    store.invite({
      code,
      users: ['learner'],
      limit: 1,
      expires: Date.now() + 7 * 86400000,
    });
    console.log('Private learner invite configured for seven days.');
    return;
  }
  const app = express();
  app.use((req, res, next) => {
    if (
      req.get('host') !== '127.0.0.1:' + port ||
      (req.get('origin') && req.get('origin') !== origin)
    )
      return res.sendStatus(403);
    next();
  });
  const ticket = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(
    path.join(dir, 'owner.html'),
    `<!doctype html><title>Preview owner</title><a href="${origin}/plus/#owner=${ticket}">Open private Plus administration</a>`,
    { mode: 0o600 },
  );
  app.post('/api/preview/session', express.json(), async (req, res) => {
    const { id, key } = req.body;
    if (
      req.get('origin') !== origin ||
      !(students.includes(id) || (id === 'owner' && key === ticket))
    )
      return res.sendStatus(403);
    const session = await db.createSession(id);
    setSessionCookie(req, res, session.token, session.expiresAt);
    res.json({ ok: true });
  });
  app.use(
    '/api/plus',
    authMiddleware,
    createRouter(
      store,
      (user) => user.id === 'owner' && user.emailVerified === true,
    ),
  );
  const previewAccess = require('../server/plus/access').createAccess(db, store);
  app.use((req,res,next)=>{req.previewAccess=previewAccess;next();});
  app.use(require('../server/index'));
  app.listen(port, '127.0.0.1', () =>
    console.log('Local Plus preview at ' + origin + '/home'),
  );
}
start().catch(() => {
  console.error(
    'Preview failed. Check private configuration and local database.',
  );
  process.exitCode = 1;
});
