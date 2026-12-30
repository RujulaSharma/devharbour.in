const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { check, expiry } = require('./store');
const day = 86400000;
const digest = (value) => createHash('sha256').update(value).digest('hex');

// Private entry kinds follow the Academy's storage model. Public profile
// editing and export endpoints only accept their own enumerated kinds.
function createAccess(db, preview = null) {
  async function all(sql, ...args) {
    if (!db.isPostgres() && !process.env.VERCEL)
      return db.db.prepare(sql).all(...args);
    let i = 0;
    return (
      await db.pool.query(
        sql.replace(/\?/g, () => '$' + ++i),
        args,
      )
    ).rows;
  }
  async function one(...args) {
    return (await all(...args))[0];
  }
  const key = (user, item) => 'plus-' + digest(JSON.stringify([user, item]));
  async function read(user, item, kind) {
    const row = await one(
      'SELECT CAST(data AS TEXT) AS payload FROM profile_entries WHERE id=? AND user_id=? AND kind=?',
      key(user, item),
      user,
      kind,
    );
    return row ? JSON.parse(row.payload) : null;
  }
  // Optimistic concurrency across replicas. Never overwrite a trial start,
  // redemption or draft based on an outdated read.
  async function save(user, item, kind, record, previous) {
    const id = key(user, item);
    const result =
      previous == null
        ? await one(
            'INSERT INTO profile_entries(id,user_id,kind,data,updated_at) VALUES (?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(id) DO NOTHING RETURNING id',
            id,
            user,
            kind,
            JSON.stringify(record),
          )
        : await one(
            "UPDATE profile_entries SET data=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND kind=? AND CAST(data->>'revision' AS TEXT)=? RETURNING id",
            JSON.stringify(record),
            id,
            user,
            kind,
            String(previous),
          );
    return !!result;
  }
  const get = (user) => read(user, 'access', 'plus-access');
  async function change(user, mutate) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const state = (await get(user)) || { orders: [] };
      const previous = state.revision;
      if (!mutate(state)) return state;
      state.revision = (previous || 0) + 1;
      if (await save(user, 'access', 'plus-access', state, previous))
        return state;
    }
    check(false, 'Account changed. Please retry.', 409);
  }
  async function status(user, begin = false) {
    const orders = preview ? preview.history(user) : null;
    const state = begin
      ? await change(user, (s) => {
          if (s.started || (orders || s.orders).some((o) => o.activated))
            return false;
          s.started = Date.now();
          return true;
        })
      : (await get(user)) || { orders: [] };
    const history = orders || state.orders;
    const now = Date.now();
    const membership = history.find(
      (o) => ['paid', 'complimentary'].includes(o.status) && o.expires > now,
    );
    const used = history.some((o) => o.activated);
    const trial =
      state.started && !used
        ? { started: state.started, expires: state.started + day }
        : null;
    return {
      now,
      orders: history,
      membership: membership || null,
      trial,
      canStart: !used && !trial,
      until:
        membership?.expires || (trial?.expires > now ? trial.expires : null),
    };
  }
  async function invite({ email }) {
    check(
      typeof email === 'string' && email.length < 255,
      'Enter an account email.',
    );
    const user = await db.getUserByEmail(email.trim().toLowerCase());
    check(user, 'Account not found.', 404);
    const code = randomBytes(20).toString('hex');
    const expires = Date.now() + 7 * day;
    await change(user.id, (s) => {
      check(
        !s.orders.some((o) => o.expires > Date.now()),
        'This account already has Plus.',
        409,
      );
      s.invite = { hash: digest(code), expires };
      return true;
    });
    return { code, expires };
  }
  async function redeem(user, code) {
    check(
      typeof code === 'string' && code.length === 40,
      'Invalid or expired access code.',
    );
    const state = await change(user, (s) => {
      const now = Date.now();
      check(
        s.invite?.expires > now && s.invite.hash === digest(code),
        'Invalid or expired access code.',
      );
      check(
        !s.orders.some((o) => o.expires > now),
        'Plus is already active.',
        409,
      );
      s.orders.unshift({
        id: randomUUID(),
        amount: 0,
        status: 'complimentary',
        created: now,
        activated: now,
        expires: expiry(now),
      });
      delete s.invite;
      return true;
    });
    return state.orders[0];
  }
  async function gate(req, res, next) {
    res.set('Cache-Control', 'private, no-store');
    try {
      if (!(await status(req.user.id)).until)
        return res
          .status(403)
          .json({
            error: 'Start your 24-hour trial or activate Dev Harbour Plus.',
            requiresPlus: true,
          });
      next();
    } catch (err) {
      next(err);
    }
  }
  return {
    one,
    all,
    status,
    gate,
    invite,
    redeem,
    async entries(user) {
      const rows = await all(
        "SELECT CAST(data AS TEXT) AS payload FROM profile_entries WHERE user_id=? AND kind='plus-draft'",
        user,
      );
      return rows
        .map((row) => JSON.parse(row.payload))
        .map(({ item, updated }) => ({ item, updated }))
        .sort((a, b) => b.updated - a.updated);
    },
    draft: (user, item) => read(user, item, 'plus-draft'),
    saveDraft: (user, item, content, updated, previous) =>
      save(
        user,
        item,
        'plus-draft',
        { item, content, updated, revision: updated },
        previous,
      ),
  };
}
module.exports = { createAccess };
