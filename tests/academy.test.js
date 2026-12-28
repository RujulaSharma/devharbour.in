const { test } = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
const express = require('express');
const { createRouter } = require('../server/routes/academy');
const { courses, lesson } = require('../server/academy-reader');
const db = require('../server/db').db;
test('Academy progression, isolation and review', async (t) => {
  db.prepare(
    "INSERT INTO users (id,email,username,full_name,password_hash,salt) VALUES ('student','student@example.test','example','Example','','')",
  ).run();
  const inbox = [];
  const app = express();
  let user = {
    id: 'student',
    email: 'student@example.test',
    full_name: 'Example',
    emailVerified: true,
  };
  app.use(
    express.json(),
    (req, res, next) => {
      req.user = user;
      next();
    },
    createRouter(async (m) => inbox.push(m)),
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function api(path, body, expected = 200) {
    const res = await fetch(origin + '/' + path, {
      headers: { origin, 'content-type': 'application/json' },
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    assert.equal(
      res.status,
      expected,
      path + ' ' + JSON.stringify(json).slice(0, 120),
    );
    return json;
  }
  assert.equal(courses.length, 12);
  for (const c of courses) {
    assert.equal(c.examples.length, 20);
    for (let day = 1; day <= 30; day++) assert.ok(lesson(c, day).task);
  }
  await api('admin', null, 403);
  await api('enroll/python', {});
  await api('enroll/python', {});
  assert.equal((await api('me')).records.length, 1);
  let r = (await api('me')).records[0];
  await assert.rejects(
    require('../server/profile/store').removeEntry('student', r.id),
    { status: 404 },
  );
  const path = 'work/' + r.id;
  await api(path, { action: 'submit', revision: 0 }, 409);
  const work = {
    action: 'draft',
    work: 'print(12) # sample',
    answers: [-1],
    day: 1,
    position: 250,
    revision: 0,
  };
  await api(path, work);
  r = (await api('me')).records[0];
  assert.equal(r.drafts[1].position, 250);
  await api(path, work, 409);
  user.id = 'other';
  await api('lesson/' + r.id + '/1', null, 404);
  user.id = 'student';
  await api('lesson/' + r.id + '/13');
  r = await api(path, {
    ...work,
    revision: r.revision,
    day: 13,
    work: 'Independent draft',
  });
  assert.equal(r.drafts[13].work, 'Independent draft');
  assert.equal(r.drafts[1].position, 250);
  const first = lesson(courses[0], 1);
  const wrong = (first.correct + 1) % 3;
  r = await api(path, { ...work, revision: r.revision, answers: [wrong] });
  assert.deepEqual(r.drafts[1].feedback, [false]);
  r = await api(path, {
    ...work,
    revision: r.revision,
    answers: [first.correct],
  });
  assert.deepEqual(r.drafts[1].feedback, [true]);
  assert.deepEqual(
    r.drafts[1].answerLog.map((a) => a.correct),
    [false, true],
  );
  assert.deepEqual((await api('lesson/' + r.id + '/1')).feedback, [true]);
  const all = Array.from({ length: 30 }, (_, i) => lesson(courses[0], i + 1));
  for (let day = 1; day <= 30; day++) {
    const data = await api('lesson/' + r.id + '/' + day);
    const answers = data.questions.map(
      (q) => all.find((l) => l.question === q.question).correct,
    );
    r = await api(path, {
      ...work,
      action: 'complete',
      revision: r.revision,
      day,
      answers,
    });
    if (day === 1) await api('lesson/' + r.id + '/2');
  }
  const submit = {
    revision: r.revision,
    action: 'submit',
    summary: 'Example project and instructions for a reviewer.',
    url: 'https://github.com/example/library-demo',
  };
  r = await api(path, submit);
  await api(path, submit, 409);
  assert.equal(inbox.length, 2);
  assert.equal(inbox[0].to, 'parthvijaygidde@gmail.com');
  assert.match(inbox[0].subject, /certificate application/);
  const reviewer = { id: 'admin', email: inbox[0].to, emailVerified: true };
  const student = user;
  const review = 'admin/' + r.id;
  await api(review, { revision: r.revision, action: 'issued' }, 403);
  user = reviewer;
  assert.deepEqual(
    (await api('admin'))[0].days[0].answerLog.map((a) => a.correct),
    [false, true],
  );
  r = await api(review, {
    revision: r.revision,
    action: 'corrections',
    note: 'Add tests.',
  });
  user = student;
  r = await api(path, { ...submit, revision: r.revision });
  user = reviewer;
  await api(review, { revision: r.revision, action: 'issued' }, 409);
  r = await api(review, { revision: r.revision, action: 'approved' });
  assert.equal(r.status, 'approved');
  assert.equal(r.cert, undefined);
  await api(review, { revision: r.revision, action: 'issued' }, 409);
  assert.equal(
    db
      .prepare(
        "SELECT json_extract(data, '$.cert') AS certificate FROM profile_entries",
      )
      .get().certificate,
    null,
  );
});
