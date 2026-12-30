const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const express = require('express');
process.env.DB_PATH = ':memory:';
process.env.NODE_ENV = 'test';
const db = require('../server/db');
const { authMiddleware } = require('../server/auth');
const { createStore, expiry } = require('../server/plus/store');
const { createRouter } = require('../server/plus/router');
const { courses } = require('../server/academy-reader');

test('Plus lifecycle in a synthetic SQLite database', async (t) => {
  const secret = crypto.randomBytes(32);
  const store = createStore(db.db, crypto.randomBytes(32), secret);
  const sessions = {};
  for (const id of ['student', 'second', 'owner', 'unverified', 'limited']) {
    store.run(
      "INSERT INTO users (id,email,username,full_name,password_hash,salt) VALUES (?,?,?,?,'','')",
      id,
      id + '@example.test',
      id,
      id,
    );
    if (id !== 'unverified') await db.markEmailVerified(id);
    sessions[id] = (await db.createSession(id)).token;
  }
  const app = express();
  app.use(
    '/api/plus',
    authMiddleware,
    createRouter(store, (user) => user.id === 'owner'),
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function call(
    user,
    path,
    body,
    status = 200,
    method = body ? 'POST' : 'GET',
    headers = {},
  ) {
    const res = await fetch(origin + '/api/plus/' + path, {
      method,
      headers: {
        origin,
        'Content-Type': 'application/json',
        ...(user ? { cookie: 'dh_session=' + sessions[user] } : {}),
        ...headers,
      },
      body: method === 'GET' ? undefined : JSON.stringify(body),
    });
    if (Array.isArray(status)) {
      assert(status.includes(res.status));
      return res.status;
    }
    assert.equal(res.status, status, path + ' returned ' + res.status);
    return res.json();
  }
  const code = () => crypto.randomBytes(12).toString('hex');
  const invite = (code, users = ['student'], limit = 1) =>
    call('owner', 'admin/codes', {
      code,
      users,
      limit,
      expires: Date.now() + 3600000,
    });
  const redeem = (user, code, status) => call(user, 'redeem', { code }, status);
  const items = [
    ...courses.map((c) => 'course:' + c.id + ':1'),
    'paths',
    'practice',
    'code',
    'workspace',
    'focus',
    'projects',
  ];
  await t.test(
    'auth, CSRF, admin-only routes, previews and locks',
    async () => {
      assert.equal((await call(null, 'catalog')).courses.length, 12);
      await call(null, 'account', null, 401);
      await call('unverified', 'account', null, 403);
      await call('student', 'admin', null, 403);
      for (const path of [
        'admin/codes',
        'admin/finance',
        'admin/orders/1/refund',
        'admin/codes/1/disable',
      ])
        await call('student', path, {}, 403);
      await call('owner', 'admin/codes', {}, 401, 'POST', {
        origin: 'https://example.invalid',
      });
      await call('owner', 'admin/codes', {}, 403, 'POST', {
        origin: 'https://example.invalid',
        authorization: 'Bearer ' + sessions.owner,
      });
      await call('student', 'member/dashboard', null, 403);
      await call('student', 'member/queue/practice', {}, 403);
      for (const item of items) {
        await call('student', 'member/items/' + item, null, 403);
        await call(
          'student',
          'member/items/' + item,
          { content: 'sample' },
          403,
          'PUT',
        );
      }
    },
  );
  await t.test(
    'invalid, expired, disabled, unapproved and rate-limited',
    async () => {
      await redeem('student', code(), 403);
      const expired = code(),
        disabled = code();
      const a = await invite(expired);
      store.run('UPDATE plus_codes SET expires=1 WHERE id=?', a.id);
      await redeem('student', expired, 403);
      const b = await invite(disabled);
      await call('owner', 'admin/codes/' + b.id + '/disable', {});
      await redeem('student', disabled, 403);
      for (let i = 0; i < 5; i++) await redeem('limited', code(), 403);
      await redeem('limited', code(), 429);
    },
  );
  await t.test(
    'single-use, account binding, free redemption and duplicate prevention',
    async () => {
      const privateCode = code();
      await invite(privateCode);
      await redeem('second', privateCode, 403);
      const results = await Promise.all([
        redeem('student', privateCode, [200, 403]),
        redeem('student', privateCode, [200, 403]),
      ]);
      // Assert final state independently of the order of concurrent requests.
      assert.deepEqual(results.sort(), [200, 403]);
      const account = await call('student', 'account');
      assert.equal(account.orders.length, 1);
      assert.equal(account.orders[0].amount, 0);
      assert.equal(account.membership.status, 'complimentary');
      const admin = JSON.stringify(await call('owner', 'admin'));
      assert(!admin.includes(privateCode) && !admin.includes('verifier'));
      await call('student', 'orders', {}, 409);
    },
  );
  await t.test(
    'all workbooks and tools, scoped drafts, stale update and lesson limits',
    async () => {
      for (const item of items) {
        const result = await call('student', 'member/items/' + item);
        assert(result.title);
        assert(!('correct' in result));
        if (result.options)
          for (const opt of result.options)
            await call('student', 'member/items/' + item + ':' + opt.id);
        await call(
          'student',
          'member/items/' + item,
          { content: 'first draft' },
          200,
          'PUT',
        );
        await call(
          'student',
          'member/items/' + item,
          { content: 'second draft' },
          409,
          'PUT',
        );
      }
      await call('student', 'member/items/course:python:31', null, 404);
      assert.equal(
        (await call('student', 'member/queue/course:python:1', {})).added,
        true,
      );
      assert.equal(
        (await call('student', 'member/queue/course:python:1', {})).added,
        false,
      );
      assert.equal((await call('student', 'member/dashboard')).queue.length, 1);
      assert.equal(
        (await call('student', 'member/dashboard')).entries.length,
        items.length,
      );
      assert.equal(
        store.one(
          'SELECT COUNT(*) AS n FROM xp_ledger WHERE user_id=?',
          'student',
        ).n,
        0,
      );
      assert.equal(
        store.one(
          'SELECT COUNT(*) AS n FROM profile_entries WHERE user_id=?',
          'student',
        ).n,
        0,
      );
    },
  );
  await t.test(
    'signed events, amount validation, failure recovery, idempotency and refund',
    async () => {
      const order = await call('second', 'orders', { amount: 1 });
      assert.equal(order.amount, 10000);
      assert.equal((await call('second', 'orders', {})).id, order.id);
      const simulate = 'orders/' + order.id + '/simulate';
      await call('student', simulate, { outcome: 'paid' }, 404);
      await call('second', simulate, { outcome: 'failed' });
      await call('second', simulate, { outcome: 'paid' }, 409);
      const retry = await call('second', 'orders', {});
      assert.notEqual(retry.id, order.id);
      const event = {
        id: crypto.randomUUID(),
        orderId: retry.id,
        outcome: 'paid',
        timestamp: Date.now(),
        amount: 10000,
        currency: 'USD',
      };
      const send = (payload, status = 200) =>
        call(null, 'webhook', payload, status, 'POST', {
          'x-plus-signature': crypto
            .createHmac('sha256', secret)
            .update(JSON.stringify(payload))
            .digest('hex'),
        });
      await call(null, 'webhook', event, 401);
      await send({ ...event, amount: 1 }, 400);
      await send({ ...event, currency: 'INR' }, 400);
      await send({ ...event, timestamp: 1 }, 400);
      await send(event);
      assert((await send(event)).duplicate);
      assert.equal(
        (await call('second', 'member/dashboard')).entries.length,
        0,
      );
      await call(
        'owner',
        'admin/finance',
        { percentage: 25, costs: 900, fees: 1000 },
        400,
      );
      const finance = await call('owner', 'admin/finance', {
        percentage: 25,
        costs: 900,
        fees: 1000,
        approved: true,
      });
      assert.equal(finance.net, 8100);
      assert.equal(finance.reserve, 2025);
      assert.equal(finance.secured, 0);
      const refund = 'admin/orders/' + retry.id + '/refund';
      await call('owner', refund, {});
      await call('owner', refund, {});
      await send(event);
      await call('second', 'member/dashboard', null, 403);
      assert.equal((await call('owner', 'admin')).refunds, 10000);
      assert.equal((await call('owner', 'admin')).reserve, 0);
      assert.equal((await call('second', 'account')).membership, null);
    },
  );
  await t.test('expiry, use limits across users and rollback', async () => {
    assert.equal(expiry(Date.UTC(2024, 1, 29)), Date.UTC(2024, 4, 29));
    assert.equal(expiry(Date.UTC(2023, 10, 30, 13)), Date.UTC(2024, 1, 29, 13));
    assert.equal(expiry(Date.UTC(2026, 10, 30)), Date.UTC(2027, 1, 28));
    assert.equal(expiry(Date.UTC(2026, 0, 31)), Date.UTC(2026, 3, 30));
    store.run("UPDATE plus_orders SET expires=1 WHERE user_id='student'");
    await call('student', 'member/dashboard', null, 403);
    const limited = code();
    await invite(limited, ['student', 'second']);
    store.redeem('student', limited);
    assert.throws(() => store.redeem('second', limited), /unavailable/);
    assert.throws(
      () =>
        store.invite({
          code: limited,
          limit: 1,
          users: ['student'],
          expires: Date.now() + 60000,
        }),
      /another code/,
    );
    db.db.exec(
      fs.readFileSync(require.resolve('../server/plus/down.sql'), 'utf8'),
    );
    assert(store.one("SELECT id FROM users WHERE id='student'"));
    assert.equal(
      store.one("SELECT name FROM sqlite_master WHERE name LIKE 'plus_%'"),
      undefined,
    );
  });
});
