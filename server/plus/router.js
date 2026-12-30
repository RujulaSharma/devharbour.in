const express = require('express');
const { requireAuth } = require('../auth');
const { csrf } = require('../profile/policy');
const { rateLimit } = require('../rate-limiter');
const { courses, lesson } = require('../academy-reader');
const { check } = require('./store');
const { createHash } = require('node:crypto');

function createRouter(store, isAdmin) {
  const router = express.Router();
  const { createAccess } = require('./access');
  const preview = !!store.simulate;
  const access = preview ? createAccess(require('../db'), store) : store;
  const { one, all, run } = store;
  const route = (fn) => (req, res, next) => fn(req, res, next).catch(next);
  const catalog = courses.map(({ id, name, project, brief }) => ({
    id,
    name,
    project,
    brief,
  }));
  const sections = {
    paths: {
      title: 'Learning paths',
      url: '/learn',
      prompt: 'Plan your next milestone and the resources you need.',
    },
    practice: {
      title: 'DSA practice',
      url: '/practice',
      prompt: 'Write a solution and record its time and space complexity.',
    },
    code: {
      title: 'CodeSpace',
      url: '/work#ws-panel-scratchpad',
      prompt: 'Save a code draft to try in CodeSpace.',
    },
    workspace: {
      title: 'Live Workspace',
      url: '/work#ws-panel-overview',
      prompt: 'Pick the most important task or assignment to finish next.',
    },
    focus: {
      title: 'Study Together',
      url: '/timer',
      prompt: 'Set a goal for your next focus session.',
    },
    projects: {
      title: 'Project portfolio',
      url: '/projects',
      prompt: 'Draft a release checklist, demo link and portfolio summary.',
    },
  };
  async function profile(user) {
    const records = (
      await all(
        "SELECT data FROM profile_entries WHERE user_id=? AND kind='academy-course'",
        user,
      )
    )
      .map((row) =>
        typeof row.data === 'string' ? JSON.parse(row.data) : row.data,
      )
      .map(({ course, days }) => ({ course, completed: days.length }));
    const counts = {};
    for (const key of [
      'tasks',
      'notes',
      'assignments',
      'snippets',
      'bookmarks',
    ]) {
      counts[key] = Number(
        (
          await one(
            'SELECT COUNT(*) AS n FROM workspace_' + key + ' WHERE user_id=?',
            user,
          )
        ).n,
      );
    }
    const projects = await all(
      'SELECT title,status FROM projects WHERE user_id=?',
      user,
    );
    const entries = preview
      ? all(
          'SELECT item,updated FROM plus_entries WHERE user_id=? ORDER BY updated DESC',
          user,
        )
      : await access.entries(user);
    const queue = await all(
      "SELECT title,status FROM workspace_tasks WHERE user_id=? AND id LIKE 'plus-%' ORDER BY created_at DESC",
      user,
    );
    return { records, counts, projects, entries, queue };
  }
  async function itemFor(key) {
    if (Object.hasOwn(sections, key)) return sections[key];
    const [type, id, number] = key.split(':');
    if (type === 'course') {
      const course = courses.find((c) => c.id === id);
      const day = Number(number);
      check(
        course &&
          Number.isInteger(day) &&
          day >= 1 &&
          day <= 30 &&
          key === `course:${id}:${day}`,
        'Unknown lesson.',
        404,
      );
      const {
        title,
        reading,
        task,
        walkthrough,
        setup,
        example,
        project,
        brief,
      } = lesson(course, day);
      return {
        title,
        reading,
        task,
        walkthrough,
        setup,
        example,
        project,
        brief,
        day,
        language: course.name,
      };
    }
    if (type === 'practice' && key === 'practice:' + id) {
      const challenge = await one(
        'SELECT title,description,starter_code_js AS example FROM challenges WHERE id=?',
        id,
      );
      check(challenge, 'Unknown challenge.', 404);
      return { ...sections.practice, ...challenge };
    }
    if (type === 'paths' && key === 'paths:' + id) {
      const course = await one(
        'SELECT title,description FROM courses WHERE id=?',
        id,
      );
      check(course, 'Unknown path.', 404);
      return { ...sections.paths, ...course };
    }
    check(false, 'Unknown workspace.', 404);
  }
  router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    res.removeHeader('Access-Control-Allow-Origin');
    if (req.headers['sec-fetch-site'] === 'cross-site')
      return res.sendStatus(403);
    next();
  });
  if (preview)
    router.post(
      '/webhook',
      express.raw({ type: 'application/json', limit: '8kb' }),
      (req, res) => {
        res.json(store.receive(req.body, req.get('x-plus-signature')));
      },
    );
  router.use(express.json({ limit: '24kb' }));
  router.get('/catalog', (req, res) =>
    res.json({ courses: catalog, sections }),
  );
  router.use(requireAuth, csrf);
  const account = (begin) =>
    route(async (req, res) =>
      res.json({
        accountId: req.user.id,
        name: req.user.full_name,
        admin: isAdmin(req.user),
        preview,
        ...(await access.status(req.user.id, begin)),
      }),
    );
  router.get('/account', account(false));
  router.post('/trial', rateLimit({ max: 20 }), account(true));
  // Limit by authenticated account as well as the network address.
  const attempts = new Map();
  router.post(
    '/redeem',
    rateLimit({ max: 25, windowMs: 600000 }),
    route(async (req, res) => {
      const user = req.user.id;
      const now = Date.now();
      for (const [id, bucket] of attempts)
        if (bucket.until <= now) attempts.delete(id);
      const bucket = attempts.get(user) || { count: 0, until: now + 600000 };
      attempts.set(user, bucket);
      check(
        ++bucket.count <= 5,
        'Too many attempts. Try again in ten minutes.',
        429,
      );
      res.json(await store.redeem(user, req.body.code));
    }),
  );
  if (preview) {
    router.post('/orders', rateLimit({ max: 15 }), (req, res) =>
      res.json(store.order(req.user.id)),
    );
    router.post('/orders/:id/simulate', (req, res) => {
      check(
        ['paid', 'failed'].includes(req.body.outcome),
        'Choose a test result.',
      );
      res.json(store.simulate(req.params.id, req.body.outcome, req.user.id));
    });
  }
  router.use('/member', access.gate);
  router.get(
    '/member/dashboard',
    route(async (req, res) => res.json(await profile(req.user.id))),
  );
  // A stable task ID makes repeat clicks safe. The normal Workspace owns completion and deletion.
  router.post(
    '/member/queue/:item',
    route(async (req, res) => {
      const key = req.params.item;
      const item = await itemFor(key);
      const id =
        'plus-' +
        createHash('sha256')
          .update(JSON.stringify([req.user.id, key]))
          .digest('hex');
      const title = item.language
        ? item.language + ' · Lesson ' + item.day + ' · ' + item.title
        : item.title;
      const result = await one(
        'INSERT INTO workspace_tasks(id,user_id,title) VALUES (?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id',
        id,
        req.user.id,
        title,
      );
      res.json({ added: !!result });
    }),
  );
  router.get(
    '/member/items/:item',
    route(async (req, res) => {
      const key = req.params.item;
      const item = { ...(await itemFor(key)) };
      if (key === 'practice')
        item.options = await all('SELECT id,title FROM challenges ORDER BY id');
      if (key === 'paths')
        item.options = await all('SELECT id,title FROM courses ORDER BY title');
      if (key === 'workspace' || key === 'projects')
        item.summary = await profile(req.user.id);
      const entry = preview
        ? one(
            'SELECT content,updated FROM plus_entries WHERE user_id=? AND item=?',
            req.user.id,
            key,
          )
        : await access.draft(req.user.id, key);
      res.json({ ...item, entry });
    }),
  );
  router.put(
    '/member/items/:item',
    route(async (req, res) => {
      const key = req.params.item;
      await itemFor(key);
      const { content, revision } = req.body;
      check(
        typeof content === 'string' && content.trim() && content.length <= 5000,
        'Write between 1 and 5,000 characters.',
      );
      check(
        revision == null ||
          (Number.isSafeInteger(revision) &&
            revision > 0 &&
            revision <= Date.now()),
        'Invalid revision.',
      );
      const now = Math.max(Date.now(), (revision || 0) + 1);
      const result = !preview
        ? {
            changes: await access.saveDraft(
              req.user.id,
              key,
              content,
              now,
              revision,
            ),
          }
        : revision == null
          ? run(
              'INSERT OR IGNORE INTO plus_entries VALUES (?,?,?,?)',
              req.user.id,
              key,
              content,
              now,
            )
          : run(
              'UPDATE plus_entries SET content=?,updated=? WHERE user_id=? AND item=? AND updated=?',
              content,
              now,
              req.user.id,
              key,
              revision,
            );
      check(result.changes, 'This draft changed. Reload before saving.', 409);
      res.json({ updated: now });
    }),
  );
  router.use('/admin', (req, res, next) => {
    check(isAdmin(req.user), 'Administrator access required.', 403);
    next();
  });
  if (!preview) {
    router.post(
      '/admin/codes',
      rateLimit({ max: 25 }),
      route(async (req, res) => res.json(await access.invite(req.body))),
    );
  } else {
    router.get('/admin', (req, res) => res.json(store.report()));
    router.post('/admin/codes', (req, res) => res.json(store.invite(req.body)));
    router.post('/admin/codes/:id/disable', (req, res) => {
      check(
        run('UPDATE plus_codes SET disabled=1 WHERE id=?', req.params.id)
          .changes,
        'Code unavailable.',
        404,
      );
      res.json({ ok: true });
    });
    router.post('/admin/orders/:id/refund', (req, res) => {
      const order = one(
        'SELECT user_id FROM plus_orders WHERE id=?',
        req.params.id,
      );
      check(order, 'Order unavailable.', 404);
      res.json(store.simulate(req.params.id, 'refunded', order.user_id));
    });
    router.post('/admin/finance', (req, res) => {
      const { costs, fees, percentage, approved } = req.body;
      check(
        approved === true &&
          [costs, fees, percentage].every(
            (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1e10,
          ) &&
          percentage <= 100,
        'Confirm a valid allocation.',
      );
      run(
        'UPDATE plus_finance SET costs=?,fees=?,percentage=? WHERE id=1',
        costs,
        fees,
        percentage,
      );
      res.json(store.report());
    });
  }
  router.use((err, req, res, next) => {
    const known = err.status && err.status < 500 && !err.type;
    res
      .status(err.status || 500)
      .json({ error: known ? err.message : 'Unable to process this request.' });
  });
  return router;
}
module.exports = { createRouter };
