const express = require('express');
const { requireAuth } = require('../auth');
const { csrf } = require('../profile/policy');
const { rateLimit } = require('../rate-limiter');
const { courses, lesson } = require('../academy-reader');
const { check } = require('./store');
const { createHash } = require('node:crypto');

function createRouter(store, isAdmin) {
  const router = express.Router();
  const { one, all, run } = store;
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
  function profile(user) {
    const records = all(
      "SELECT data FROM profile_entries WHERE user_id=? AND kind='academy-course'",
      user,
    )
      .map((row) => JSON.parse(row.data))
      .map(({ course, days }) => ({ course, completed: days.length }));
    const counts = {};
    for (const key of [
      'tasks',
      'notes',
      'assignments',
      'snippets',
      'bookmarks',
    ]) {
      counts[key] = one(
        'SELECT COUNT(*) AS n FROM workspace_' + key + ' WHERE user_id=?',
        user,
      ).n;
    }
    const projects = all(
      'SELECT title,status FROM projects WHERE user_id=?',
      user,
    );
    const entries = all(
      'SELECT item,updated FROM plus_entries WHERE user_id=? ORDER BY updated DESC',
      user,
    );
    const queue = all(
      "SELECT title,status FROM workspace_tasks WHERE user_id=? AND subject='Dev Harbour Plus' ORDER BY created_at DESC",
      user,
    );
    return { records, counts, projects, entries, queue };
  }
  function itemFor(key) {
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
      const challenge = one(
        'SELECT title,description,starter_code_js AS example FROM challenges WHERE id=?',
        id,
      );
      check(challenge, 'Unknown challenge.', 404);
      return { ...sections.practice, ...challenge };
    }
    if (type === 'paths' && key === 'paths:' + id) {
      const course = one(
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
  router.get('/account', (req, res) =>
    res.json({
      name: req.user.full_name,
      admin: isAdmin(req.user),
      membership: store.active(req.user.id) || null,
      orders: store.history(req.user.id),
    }),
  );
  // Limit by authenticated account as well as the network address.
  const attempts = new Map();
  router.post(
    '/redeem',
    rateLimit({ max: 25, windowMs: 600000 }),
    (req, res) => {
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
      res.json(store.redeem(user, req.body.code));
    },
  );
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
  router.use('/member', (req, res, next) => {
    check(store.active(req.user.id), 'Activate Plus to use this tool.', 403);
    next();
  });
  router.get('/member/dashboard', (req, res) => res.json(profile(req.user.id)));
  // A stable task ID makes repeat clicks safe. The normal Workspace owns completion and deletion.
  router.post('/member/queue/:item', (req, res) => {
    const key = req.params.item;
    const item = itemFor(key);
    const id =
      'plus-' +
      createHash('sha256')
        .update(JSON.stringify([req.user.id, key]))
        .digest('hex');
    const title = item.language
      ? item.language + ' · Lesson ' + item.day + ' · ' + item.title
      : item.title;
    const result = run(
      "INSERT INTO workspace_tasks(id,user_id,title,subject) VALUES (?,?,?,'Dev Harbour Plus') ON CONFLICT(id) DO NOTHING",
      id,
      req.user.id,
      title,
    );
    res.json({ added: !!result.changes });
  });
  router.get('/member/items/:item', (req, res) => {
    const key = req.params.item;
    const item = { ...itemFor(key) };
    if (key === 'practice')
      item.options = all('SELECT id,title FROM challenges ORDER BY id');
    if (key === 'paths')
      item.options = all('SELECT id,title FROM courses ORDER BY title');
    if (key === 'workspace' || key === 'projects')
      item.summary = profile(req.user.id);
    const entry = one(
      'SELECT content,updated FROM plus_entries WHERE user_id=? AND item=?',
      req.user.id,
      key,
    );
    res.json({ ...item, entry });
  });
  router.put('/member/items/:item', (req, res) => {
    const key = req.params.item;
    itemFor(key);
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
    const result =
      revision == null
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
  });
  router.use('/admin', (req, res, next) => {
    check(isAdmin(req.user), 'Administrator access required.', 403);
    next();
  });
  router.get('/admin', (req, res) => res.json(store.report()));
  router.post('/admin/codes', (req, res) => res.json(store.invite(req.body)));
  router.post('/admin/codes/:id/disable', (req, res) => {
    check(
      run('UPDATE plus_codes SET disabled=1 WHERE id=?', req.params.id).changes,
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
  router.use((err, req, res, next) => {
    const known = err.status && err.status < 500 && !err.type;
    res
      .status(err.status || 500)
      .json({ error: known ? err.message : 'Unable to process this request.' });
  });
  return router;
}
module.exports = { createRouter };
