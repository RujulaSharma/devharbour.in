const { randomUUID, createHmac, timingSafeEqual } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const total = 10000; // All amounts in US cents.
function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}

function expiry(now) {
  const end = new Date(now);
  const month = (end.getUTCMonth() + 3) % 12;
  end.setUTCMonth(end.getUTCMonth() + 3);
  if (end.getUTCMonth() !== month) end.setUTCDate(0);
  return end.getTime();
}

function createStore(db, pepper, webhookKey) {
  check(
    pepper?.length >= 32 && webhookKey?.length >= 32,
    'Missing preview keys',
  );
  db.exec(readFileSync(path.join(__dirname, 'up.sql'), 'utf8'));
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function active(user) {
    return one(
      `SELECT expires, status FROM plus_orders WHERE user_id=?
      AND status IN ('paid','complimentary') AND expires>?`,
      user,
      Date.now(),
    );
  }
  function history(user) {
    return all(
      'SELECT id,amount,status,created,activated,expires FROM plus_orders WHERE user_id=? ORDER BY created DESC',
      user,
    );
  }
  function verifier(code) {
    check(
      typeof code === 'string' && /^[a-zA-Z0-9_-]{7,64}$/.test(code),
      'Enter a valid access code.',
    );
    return createHmac('sha256', pepper).update(code).digest('hex');
  }
  function invite({ code, users, expires, limit }) {
    const digest = verifier(code);
    check(
      Number.isSafeInteger(expires) &&
        expires > Date.now() &&
        expires <= Date.now() + 365 * 86400000,
      'Choose an expiry within one year.',
    );
    check(
      Array.isArray(users) &&
        users.length &&
        users.length <= 100 &&
        users.every(
          (id) =>
            typeof id === 'string' && one('SELECT 1 FROM users WHERE id=?', id),
        ),
      'Select approved accounts.',
    );
    const approved = new Set(users);
    check(
      Number.isInteger(limit) && limit >= 1 && limit <= approved.size,
      'Limit must fit the approved accounts.',
    );
    return transaction(() => {
      check(
        !one('SELECT 1 FROM plus_codes WHERE verifier=?', digest),
        'Choose another code.',
        409,
      );
      const id = randomUUID();
      run(
        'INSERT INTO plus_codes(id,verifier,expires,max_uses) VALUES (?,?,?,?)',
        id,
        digest,
        expires,
        limit,
      );
      for (const user of approved)
        run('INSERT INTO plus_invites VALUES (?,?)', id, user);
      return { id };
    });
  }
  function redeem(user, code) {
    const digest = verifier(code);
    return transaction(() => {
      const row = one(
        `SELECT c.id FROM plus_codes c JOIN plus_invites i ON i.code_id=c.id
        WHERE i.user_id=? AND c.verifier=? AND c.disabled=0 AND c.expires>?
        AND (SELECT COUNT(*) FROM plus_orders WHERE code_id=c.id)<c.max_uses
        AND NOT EXISTS(SELECT 1 FROM plus_orders WHERE code_id=c.id AND user_id=?)`,
        user,
        digest,
        Date.now(),
        user,
      );
      check(row, 'This code is unavailable for this account.', 403);
      check(!active(user), 'Plus is already active.', 409);
      const now = Date.now();
      run(
        "UPDATE plus_orders SET status='failed' WHERE user_id=? AND status='pending'",
        user,
      );
      run(
        `INSERT INTO plus_orders VALUES (?,?,?,0,'complimentary',?,?,?)`,
        randomUUID(),
        user,
        row.id,
        now,
        now,
        expiry(now),
      );
      return active(user);
    });
  }
  function order(user) {
    return transaction(() => {
      check(!active(user), 'Plus is already active.', 409);
      run(
        `INSERT OR IGNORE INTO plus_orders(id,user_id,amount,status,created) VALUES (?,?,?,'pending',?)`,
        randomUUID(),
        user,
        total,
        Date.now(),
      );
      return one(
        "SELECT id,amount FROM plus_orders WHERE user_id=? AND status='pending'",
        user,
      );
    });
  }
  // Both the loopback simulator and HTTP adapter pass through the same signed event boundary.
  const signature = (bytes) =>
    createHmac('sha256', webhookKey).update(bytes).digest();
  function receive(bytes, header) {
    check(
      /^[a-f0-9]{64}$/.test(header || '') &&
        timingSafeEqual(signature(bytes), Buffer.from(header, 'hex')),
      'Invalid signature.',
      401,
    );
    const event = JSON.parse(bytes.toString());
    const { id, orderId, outcome, amount, currency, timestamp } = event;
    check(
      typeof id === 'string' &&
        id.length > 0 &&
        id.length <= 80 &&
        typeof orderId === 'string' &&
        Number.isSafeInteger(timestamp) &&
        Math.abs(Date.now() - timestamp) < 300000 &&
        amount === total &&
        currency === 'USD' &&
        ['paid', 'failed', 'refunded'].includes(outcome),
      'Invalid event.',
    );
    return transaction(() => {
      const prior = one('SELECT * FROM plus_events WHERE id=?', id);
      if (prior) {
        check(
          prior.order_id === orderId && prior.outcome === outcome,
          'Event mismatch.',
          409,
        );
        return { duplicate: true };
      }
      const row = one(
        'SELECT * FROM plus_orders WHERE id=? AND amount=?',
        orderId,
        total,
      );
      check(row, 'Unknown test order.', 404);
      const now = Date.now();
      if (row.status !== outcome) {
        if (outcome === 'refunded') {
          check(
            row.status === 'paid',
            'Only captured orders can be refunded.',
            409,
          );
          run("UPDATE plus_orders SET status='refunded' WHERE id=?", orderId);
        } else {
          check(
            row.status === 'pending' && !active(row.user_id),
            'Order already closed.',
            409,
          );
          if (outcome === 'paid')
            run(
              "UPDATE plus_orders SET status='paid',activated=?,expires=? WHERE id=?",
              now,
              expiry(now),
              orderId,
            );
          else
            run("UPDATE plus_orders SET status='failed' WHERE id=?", orderId);
        }
      }
      run(
        'INSERT INTO plus_events VALUES (?,?,?,?)',
        id,
        orderId,
        outcome,
        now,
      );
      return { status: outcome };
    });
  }
  function simulate(orderId, outcome, user) {
    check(
      one('SELECT 1 FROM plus_orders WHERE id=? AND user_id=?', orderId, user),
      'Order unavailable.',
      404,
    );
    const bytes = Buffer.from(
      JSON.stringify({
        id: randomUUID(),
        orderId,
        outcome,
        amount: total,
        currency: 'USD',
        timestamp: Date.now(),
      }),
    );
    return receive(bytes, signature(bytes).toString('hex'));
  }
  function report() {
    const finance = one('SELECT costs,fees,percentage FROM plus_finance');
    const orders = all(
      'SELECT id,status,created,amount FROM plus_orders ORDER BY created DESC',
    );
    const gross =
      orders.filter((x) => ['paid', 'refunded'].includes(x.status)).length *
      total;
    const refunds =
      orders.filter((x) => x.status === 'refunded').length * total;
    const net = gross - refunds - finance.costs - finance.fees;
    const reserve = Math.floor((Math.max(0, net) * finance.percentage) / 100);
    const codes = all(`SELECT id,expires,max_uses,disabled,
      (SELECT count(*) FROM plus_orders WHERE code_id=c.id) AS used,
      (SELECT group_concat(user_id) FROM plus_invites WHERE code_id=c.id) AS accounts FROM plus_codes c`);
    return {
      ...finance,
      gross,
      refunds,
      net,
      reserve,
      secured: 0,
      orders,
      codes,
    };
  }
  return {
    one,
    all,
    run,
    active,
    history,
    invite,
    redeem,
    order,
    receive,
    simulate,
    report,
  };
}
module.exports = { createStore, check, expiry };
