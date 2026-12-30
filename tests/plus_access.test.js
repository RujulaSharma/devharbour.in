const { test } = require('node:test');
const assert = require('node:assert/strict');
process.env.DB_PATH = ':memory:';
process.env.NODE_ENV = 'test';
const app = require('../server/index');
const db = require('../server/db');
const { createAccess } = require('../server/plus/access');
const { expiry } = require('../server/plus/store');
const day = 86400000;
test('real Express routes with synthetic sessions and no checkout', async (t) => {
  const sessions = {};
  for (const id of ['owner', 'first', 'second']) {
    const email =
      id === 'owner' ? 'parthvijaygidde@gmail.com' : id + '@example.test';
    db.db
      .prepare(
        "INSERT INTO users (id,email,username,full_name,password_hash,salt) VALUES (?,?,?,?,'','')",
      )
      .run(id, email, id, id);
    await db.markEmailVerified(id);
    sessions[id] = (await db.createSession(id)).token;
  }
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function request(
    path,
    body,
    status = 200,
    id = 'first',
    method = body ? 'POST' : 'GET',
  ) {
    const response = await fetch(origin + '/api/' + path, {
      method,
      headers: {
        origin,
        'Content-Type': 'application/json',
        ...(id ? { cookie: 'dh_session=' + sessions[id] } : {}),
      },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, status, path);
    return response.json().catch(() => null);
  }
  const account = () => request('plus/account');
  await request('plus/trial', {}, 401, null);
  await request('plus/orders', {}, 404);
  await request('plus/orders/x/simulate', { outcome: 'paid' }, 404);
  await request('plus/admin/codes', {}, 403);
  await request('plus/catalog', undefined, 200, null);
  assert.equal((await account()).canStart, true);
  async function locked() {
    for (const path of [
      'workspace',
      'plus/member/dashboard',
      'plus/member/items/focus',
      'study/state',
    ])
      await request(path, undefined, 403);
    for (const path of [
      'workspace/focus/start',
      'workspace/focus/complete',
      'workspace/notes',
      'study/timer',
      'study/group',
      'projects',
      'courses/lesson/1/complete',
      'challenges/1/submit',
    ])
      await request(path, {}, 403);
  }
  await locked();
  const [a, b] = await Promise.all([
    request('plus/trial', {}),
    request('plus/trial', {}),
  ]);
  assert.equal(a.until, b.until);
  assert.equal(a.until - a.trial.started, day);
  assert.equal(a.membership, null);
  assert.equal((await account()).until, a.until);
  await request('workspace');
  await request('plus/member/dashboard');
  await request('plus/member/queue/focus', {});
  const saved = await request(
    'plus/member/items/focus',
    { content: 'hello' },
    200,
    'first',
    'PUT',
  );
  await request(
    'plus/member/items/focus',
    { content: 'stale' },
    409,
    'first',
    'PUT',
  );
  await request(
    'plus/member/items/focus',
    { content: 'new', revision: saved.updated },
    200,
    'first',
    'PUT',
  );
  await request('workspace', undefined, 403, 'second');
  db.db
    .prepare(
      "UPDATE profile_entries SET data=json_set(data,'$.started',?) WHERE kind='plus-access' AND user_id='first'",
    )
    .run(Date.now() - day);
  assert.equal((await request('plus/trial', {})).until, null);
  await locked();
  const { code } = await request(
    'plus/admin/codes',
    { email: 'first@example.test' },
    200,
    'owner',
  );
  assert(!JSON.stringify(await account()).includes(code));
  await request('plus/redeem', { code }, 400, 'second');
  const activated = await request('plus/redeem', { code });
  assert.equal(activated.expires, expiry(activated.activated));
  await request('plus/redeem', { code }, 400);
  assert.equal((await account()).until, activated.expires);
  assert.equal((await request('plus/member/items/focus')).entry.content, 'new');
  db.db.exec(
    "UPDATE profile_entries SET data=json_set(data,'$.orders[0].expires',1) WHERE kind='plus-access' AND user_id='first'",
  );
  await locked();
  assert.equal((await request('plus/trial', {})).until, null);
});
test('Postgres JSON storage and account isolation', async (t) => {
  const { PGlite } = require('@electric-sql/pglite');
  const pool = new PGlite();
  t.after(() => pool.close());
  await pool.exec(
    'CREATE TABLE profile_entries(id text primary key,user_id text,kind text,data jsonb,updated_at timestamp not null)',
  );
  const access = createAccess({
    pool,
    isPostgres: () => true,
    getUserByEmail: async () => ({ id: 'u' }),
  });
  const [a, b] = await Promise.all([
    access.status('u', true),
    access.status('u', true),
  ]);
  assert.equal(a.until, b.until);
  assert.equal((await access.status('v')).until, null);
  const { code } = await access.invite({ email: 'u@example.test' });
  const result = await Promise.allSettled([
    access.redeem('u', code),
    access.redeem('u', code),
  ]);
  assert.equal(result.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await access.status('u')).orders.length, 1);
  assert(await access.saveDraft('u', 'focus', 'test', 1, null));
  assert(await access.saveDraft('u', 'focus', 'updated', 2, 1));
  assert.equal((await access.draft('u', 'focus')).content, 'updated');
  assert.equal((await access.entries('v')).length, 0);
});
