const { test } = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
const express = require('express');
const { createRouter } = require('../server/routes/academy');
const { courses, lesson } = require('../server/academy-reader');
const db = require('../server/db').db;
for (const issuanceEnabled of [false, true])
  test('Academy flow, issuance ' + issuanceEnabled, async (t) => {
    db.exec('DELETE FROM profile_entries; DELETE FROM users');
    db.prepare(
      "INSERT INTO users (id,email,username,full_name,password_hash,salt) VALUES ('student','student@example.test','example','Example','','')",
    ).run();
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
      require('express')
        .Router()
        .use('/certificates', require('../server/routes/certificates'))
        .use(createRouter({ issuanceEnabled })),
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
    if (!issuanceEnabled) {
      const applicant = user;
      const form = {
        name: 'Example Student',
        email: 'untrusted@example.test',
        phone: '9876543210',
        college: 'Example College',
        crName: 'Example CR',
        crPhone: '9876501234',
      };
      await api('team/admin', null, 403);
      await api('team/apply', form, 400);
      await api('team/apply', { ...form, permission: true });
      await api('team/apply', { ...form, permission: true });
      assert.equal((await api('team/me')).applied, true);
      user = {
        id: 'admin',
        email: 'parthvijaygidde@gmail.com',
        emailVerified: true,
      };
      const applications = await api('team/admin');
      assert.equal(applications.length, 1);
      assert.equal(applications[0].email, applicant.email);
      assert.equal(applications[0].crName, form.crName);
      user = applicant;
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
    const stored = db
      .prepare('SELECT data FROM profile_entries WHERE id=?')
      .get(r.id).data;
    const corrupted = JSON.parse(stored);
    corrupted.days[0].work = '';
    db.prepare('UPDATE profile_entries SET data=? WHERE id=?').run(
      JSON.stringify(corrupted),
      r.id,
    );
    await api(path, submit, 409);
    db.prepare('UPDATE profile_entries SET data=? WHERE id=?').run(
      stored,
      r.id,
    );
    await api(path, submit, 409);
    const click = await api('referral/' + r.id, { revision: r.revision });
    assert.match(click.url, /ref=parth$/);
    submit.revision = click.record.revision;
    r = await api(path, submit);
    await api(path, submit, 409);
    const reviewer = {
      id: 'admin',
      email: 'parthvijaygidde@gmail.com',
      emailVerified: true,
    };
    if (issuanceEnabled) {
      assert.equal(r.status, 'issued');
      const verify = 'certificates/verify/' + r.cert.id;
      const renamed = await api('credential/' + r.id + '/name', {
        revision: r.revision,
        name: 'Example Student',
      });
      assert.equal(renamed.cert.id, r.cert.id);
      await api(
        'credential/' + r.id + '/name',
        { revision: renamed.revision, name: 'Second Name' },
        409,
      );
      r = renamed;
      const proof = await api(verify);
      assert.equal(proof.verified, true);
      assert.equal(proof.credential.certificate_type, '30 Days Python Course');
      assert.equal(JSON.stringify(proof).includes('Example'), false);
      let notices = await api('notices');
      assert.equal(notices.length, 1);
      assert.match(notices[0].claim, /claim=/);
      const url = origin + '/credential/' + r.id;
      const pdf = await fetch(url + '?download=1');
      assert.equal(pdf.status, 200);
      assert.match(pdf.headers.get('content-disposition'), /^attachment/);
      const bytes = Buffer.from(await pdf.arrayBuffer());
      assert.equal(bytes.subarray(0, 4).toString(), '%PDF');
      if (process.env.ACADEMY_TEST_PDF)
        require('node:fs').writeFileSync(process.env.ACADEMY_TEST_PDF, bytes);
      await api('notices/' + r.id + '/read', { revision: r.revision });
      assert.equal((await api('notices')).length, 0);
      r = (await api('me')).records[0];
      user = { id: 'other', emailVerified: true };
      assert.equal((await fetch(url)).status, 404);
      assert.equal((await api('notices')).length, 0);
      user = reviewer;
      assert.equal((await fetch(url)).status, 200);
      assert.equal((await api('admin'))[0].cert.id, r.cert.id);
      await api('admin/' + r.id, {
        revision: r.revision,
        action: 'revoked',
        note: 'Synthetic revocation test',
      });
      await api(verify, null, 410);
      user = { id: 'student', emailVerified: true };
      assert.equal((await fetch(url)).status, 404);
      return;
    }
    assert.equal((await api('notices')).length, 0);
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
    r = await api(review, { revision: r.revision, action: 'issue' });
    assert.equal(r.status, 'issued');
    await api(review, { revision: r.revision, action: 'issue' }, 409);
    return;
  });
