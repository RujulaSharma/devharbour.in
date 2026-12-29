const express = require('express');
const crypto = require('node:crypto');
const db = require('../db');
const { requireAuth } = require('../auth');
const { csrf } = require('../profile/policy');
const { renderAcademyCertificate } = require('../academy-certificate');
const { applicationBaseUrl } = require('../site-origin');
const { courses, lesson } = require('../academy-reader');
const recordedReferral = (record) => record.referral?.url === referralUrl;
const referralUrl =
  'https://spaces.geekroom.co.in/hackathons/graft-hacks?ref=parth';
const owner = 'parthvijaygidde@gmail.com';
const isAdmin = (user) =>
  user.emailVerified === true && user.email?.toLowerCase() === owner;
// Use the private profile store. Ordinary profile routes only manage public-facing entry kinds.
const academyRows =
  "SELECT user_id AS student, CAST(data AS TEXT) AS record FROM profile_entries WHERE kind='academy-course'";
async function query(sql, ...params) {
  const pg = db.isPostgres() || process.env.VERCEL;
  if (pg && !db.pool) throw Error('Academy storage unavailable');
  if (!pg) return db.db.prepare(sql).all(...params);
  let n = 0;
  return (
    await db.pool.query(
      sql.replace(/\?/g, () => '$' + ++n),
      params,
    )
  ).rows;
}
function check(ok, error = 'Invalid request', status = 400) {
  if (!ok) throw Object.assign(Error(error), { status });
}
function clean(s, min = 0, max = 8000) {
  check(
    typeof s === 'string' && s.trim().length >= min && s.length <= max,
    `Enter ${min}–${max} characters.`,
  );
  return s.trim();
}
const courseFor = (id) => courses.find((c) => c.id === id);
const publicRecord = (r) => ({
  ...r,
  mail: undefined,
});
function testFor(c, day) {
  const numbers = day === 30 ? [4, 9, 13, 15, 21, 23, 25, 27, 29, 30] : [day];
  return numbers.map((n) => lesson(c, n));
}
function gradeAnswers(quiz, answers = []) {
  return quiz.map((question, index) =>
    answers[index] == null || answers[index] === -1
      ? null
      : answers[index] === question.correct,
  );
}
function route(fn) {
  return (req, res, next) =>
    fn(req, res).catch((e) =>
      e.status ? res.status(e.status).json({ error: e.message }) : next(e),
    );
}
async function update(r) {
  const revision = r.revision++;
  const result = await query(
    "UPDATE profile_entries SET data=?,updated_at=CURRENT_TIMESTAMP WHERE kind='academy-course' AND id=? AND CAST(data->>'revision' AS INTEGER)=? RETURNING id",
    JSON.stringify(r),
    r.id,
    revision,
  );
  check(
    result.length,
    'This course changed in another tab. Reload to continue.',
    409,
  );
}
const academyId = /^DH-ACA-[a-f0-9]{32}$/i;
async function verifyAcademyCredential(req, res, id) {
  res.setHeader('Cache-Control', 'private, no-store');
  const [row] = await query(
    academyRows + " AND data->'cert'->>'id'=?",
    id.toUpperCase(),
  );
  if (!row)
    return res
      .status(404)
      .json({ verified: false, error: 'Credential not found' });
  const { cert, status, course } = JSON.parse(row.record);
  if (status !== 'issued')
    return res
      .status(410)
      .json({ verified: false, error: 'This credential has been revoked.' });
  res.json({
    verified: true,
    credential: {
      credential_id: cert.id,
      event_name: 'DevHarbour Student Academy',
      certificate_type: '30 Days ' + courseFor(course).name + ' Course',
      issue_date: new Date(cert.issued + 19800000).toISOString().slice(0, 10),
    },
  });
}
function eligible(record, course) {
  return (
    record.days.length === 30 &&
    Array.from({ length: 30 }, (_, i) => i + 1).every((day) => {
      const entry = record.days.find((item) => item.day === day);
      if (
        !entry ||
        typeof entry.work !== 'string' ||
        entry.work.trim().length < 12
      )
        return false;
      const quiz = testFor(course, day);
      if (
        !Array.isArray(entry.answers) ||
        entry.answers.length !== quiz.length ||
        !entry.answers.every(
          (answer) => Number.isInteger(answer) && answer >= 0 && answer <= 2,
        )
      )
        return false;
      const score =
        (gradeAnswers(quiz, entry.answers).filter(Boolean).length * 100) /
        quiz.length;
      return score >= (day === 30 ? 75 : 70);
    })
  );
}
async function issueCertificate(r, c, req, name, now) {
  r.cert = {
    id: 'DH-ACA-' + crypto.randomBytes(16).toString('hex').toUpperCase(),
    name: clean(name, 1, 150),
    issued: now,
  };
  // Check that the exact template and the recipient's name are renderable before committing.
  await renderAcademyCertificate(r.cert, c.name, applicationBaseUrl(req));
}
function createRouter({
  issuanceEnabled = process.env.ACADEMY_AUTO_ISSUE !== 'false',
} = {}) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });
  router.get(
    '/verify/:id',
    route(async (req, res) => verifyAcademyCredential(req, res, req.params.id)),
  );
  router.use(
    requireAuth,
    (req, res, next) => {
      if (req.headers['sec-fetch-site'] === 'cross-site')
        return res.sendStatus(403);
      res.removeHeader('Access-Control-Allow-Origin');
      next();
    },
    csrf,
  );
  const teamRows =
    "SELECT CAST(data AS TEXT) AS record FROM profile_entries WHERE kind='team-application'";
  const applicationId = (user) => 'team-application-' + String(user.id);
  const phone = (value) => {
    const input = clean(value, 6, 24);
    const digits = input.replace(/\D/g, '');
    check(
      /^[+0-9(). -]+$/.test(input) && digits.length >= 7 && digits.length <= 15,
      'Enter a valid phone number.',
    );
    return input;
  };
  router.get(
    '/team/me',
    route(async (req, res) => {
      const [application] = await query(
        teamRows + ' AND id=? AND user_id=?',
        applicationId(req.user),
        String(req.user.id),
      );
      res.json({
        name: req.user.full_name,
        email: req.user.email,
        admin: isAdmin(req.user),
        applied: Boolean(application),
      });
    }),
  );
  router.post(
    '/team/apply',
    route(async (req, res) => {
      check(
        req.user.emailVerified === true,
        'Verify your account email before applying.',
        403,
      );
      const name = clean(req.body.name, 2, 100);
      const college = clean(req.body.college, 2, 150);
      const applicantPhone = phone(req.body.phone);
      const crName = clean(req.body.crName ?? '', 0, 100);
      const enteredCrPhone = clean(req.body.crPhone ?? '', 0, 24);
      if (crName || enteredCrPhone)
        check(
          crName.length >= 2 && enteredCrPhone && req.body.permission === true,
          'Enter both CR details and confirm permission, or leave both blank.',
        );
      const record = {
        name,
        email: req.user.email,
        phone: applicantPhone,
        college,
        crName,
        crPhone: enteredCrPhone ? phone(enteredCrPhone) : '',
        crPermission: Boolean(crName),
        submittedAt: new Date().toISOString(),
      };
      await query(
        "INSERT INTO profile_entries (id,user_id,kind,data,updated_at) VALUES (?,?,'team-application',?,CURRENT_TIMESTAMP) ON CONFLICT(id) DO NOTHING",
        applicationId(req.user),
        String(req.user.id),
        JSON.stringify(record),
      );
      res.json({ applied: true });
    }),
  );
  router.get(
    '/team/admin',
    route(async (req, res) => {
      check(
        isAdmin(req.user),
        'Only the verified Dev Harbour administrator can view applications.',
        403,
      );
      const rows = await query(teamRows + ' ORDER BY created_at DESC');
      res.json(rows.map((row) => JSON.parse(row.record)));
    }),
  );
  router.use('/admin', (req, res, next) =>
    isAdmin(req.user)
      ? next()
      : res.status(403).json({
          error:
            'Only the verified Academy administrator can access this page.',
        }),
  );
  router.get(
    '/credential/:id',
    route(async (req, res) => {
      const record = await read(req, isAdmin(req.user));
      check(
        record.status === 'issued' && record.cert,
        'Certificate unavailable',
        404,
      );
      const pdf = await renderAcademyCertificate(
        record.cert,
        courseFor(record.course).name,
        applicationBaseUrl(req),
      );
      res
        .type('pdf')
        .set(
          'Content-Disposition',
          (req.query.download === '1' ? 'attachment' : 'inline') +
            '; filename="Course Completion - ' +
            record.cert.id +
            '.pdf"',
        )
        .send(Buffer.from(pdf));
    }),
  );
  router.post(
    '/notices/:id/read',
    route(async (req, res) => {
      const record = await read(req);
      check(
        record.status === 'issued' && record.cert,
        'Certificate unavailable',
        404,
      );
      if (!record.cert.noticeRead) {
        record.cert.noticeRead = true;
        await update(record);
      }
      res.json({ ok: true });
    }),
  );
  router.get(
    '/notices',
    route(async (req, res) => {
      const rows = await query(
        academyRows + " AND user_id=? AND data->>'status'='issued'",
        String(req.user.id),
      );
      res.json(
        rows
          .map((row) => JSON.parse(row.record))
          .filter((r) => r.cert && !r.cert.noticeRead)
          .map((r) => ({
            id: r.id,
            revision: r.revision,
            course: courseFor(r.course).name,
            claim:
              '/academy/?claim=' + encodeURIComponent(r.id) + '#certificates',
          })),
      );
    }),
  );
  router.post(
    '/referral/:id',
    route(async (req, res) => {
      const record = await read(req);
      check(
        eligible(record, courseFor(record.course)) &&
          ['learning', 'corrections'].includes(record.status),
        'Finish the course to continue.',
        409,
      );
      if (record.referral?.url !== referralUrl) {
        record.referral = { url: referralUrl, at: Date.now() };
        await update(record);
      }
      res.json({ record: publicRecord(record), url: referralUrl });
    }),
  );
  router.post(
    '/credential/:id/name',
    route(async (req, res) => {
      const record = await read(req);
      check(
        record.status === 'issued' && record.cert && !record.cert.renamedAt,
        'This certificate name can only be changed once.',
        409,
      );
      const name = clean(req.body.name, 2, 100);
      check(
        /^\p{L}[\p{L}\p{M} .'’\-\u200c\u200d]*$/u.test(name),
        'Enter your name without student numbers.',
      );
      const certificate = { ...record.cert, name, renamedAt: Date.now() };
      await renderAcademyCertificate(
        certificate,
        courseFor(record.course).name,
        applicationBaseUrl(req),
      );
      record.cert = certificate;
      await update(record);
      res.json(publicRecord(record));
    }),
  );
  router.get(
    '/me',
    route(async (req, res) => {
      const rows = await query(
        academyRows + ' AND user_id=?',
        String(req.user.id),
      );
      res.json({
        name: req.user.full_name || req.user.username,
        admin: isAdmin(req.user),
        records: rows.map((x) => publicRecord(JSON.parse(x.record))),
        courses: courses.map(({ examples, ...course }) => course),
      });
    }),
  );
  router.get(
    '/admin',
    route(async (req, res) => {
      const rows = await query(academyRows);
      res.json(
        rows
          .map((x) => publicRecord(JSON.parse(x.record)))
          .sort((a, b) => b.updated - a.updated),
      );
    }),
  );
  router.post(
    '/enroll/:course',
    route(async (req, res) => {
      const course = req.params.course;
      check(courseFor(course), 'Unknown course', 404);
      const student = String(req.user.id),
        now = Date.now();
      const record = {
        id:
          'academy-' +
          crypto
            .createHash('sha256')
            .update(JSON.stringify([student, course]))
            .digest('hex'),
        course,
        student,
        name: req.user.full_name || req.user.username,
        email: req.user.email,
        revision: 0,
        start: now,
        updated: now,
        days: [],
        draft: {},
        history: [],
        mail: [],
        status: 'learning',
      };
      await query(
        "INSERT INTO profile_entries (id,user_id,kind,data,updated_at) VALUES (?,?,'academy-course',?,CURRENT_TIMESTAMP) ON CONFLICT(id) DO NOTHING",
        record.id,
        student,
        JSON.stringify(record),
      );
      res.json({ ok: true });
    }),
  );
  async function read(req, admin = false) {
    const [row] = await query(academyRows + ' AND id=?', req.params.id);
    check(
      row && (admin || row.student === String(req.user.id)),
      'Course not found',
      404,
    );
    const r = JSON.parse(row.record);
    r.drafts ??= { [r.days.length + 1]: r.draft || {} };
    if (req.method === 'POST')
      check(
        req.body.revision === r.revision,
        'Saved data changed. Reload the page to continue.',
        409,
      );
    return r;
  }
  function validDay(day) {
    check(
      Number.isInteger(day) && day >= 1 && day <= 30,
      'Choose a lesson from 1 to 30.',
      403,
    );
  }
  router.get(
    '/lesson/:id/:day',
    route(async (req, res) => {
      const r = await read(req),
        day = Number(req.params.day),
        c = courseFor(r.course);
      validDay(day);
      const { correct, ...content } = lesson(c, day);
      res.json({
        ...content,
        feedback: gradeAnswers(
          testFor(c, day),
          (r.days.find((item) => item.day === day) || r.drafts[day])?.answers,
        ),
        questions: testFor(c, day).map(({ question, options }) => ({
          question,
          options,
        })),
      });
    }),
  );
  router.post(
    '/work/:id',
    route(async (req, res) => {
      const r = await read(req),
        c = courseFor(r.course);
      const { action, day, answers, work, position } = req.body;
      const now = Date.now();
      if (action === 'submit' || action === 'project') {
        check(
          eligible(r, c) && ['learning', 'corrections'].includes(r.status),
          'Finish all lessons before submitting. A pending submission cannot be edited.',
          409,
        );
        const submit = action === 'submit';
        const url = clean(req.body.url, submit ? 10 : 0, 1000);
        const summary = clean(req.body.summary, submit ? 30 : 0, 4000);
        r.project = { url, summary };
        if (submit) {
          check(
            recordedReferral(r),
            'Open the Graft Hacks registration link before claiming your certificate.',
            409,
          );
          check(
            /^https:\/\/(github\.com|gitlab\.com|bitbucket\.org)\/[\w.-]+\/[\w.-]+\/?$/i.test(
              url,
            ),
            'Use a full HTTPS GitHub, GitLab or Bitbucket repository link.',
          );
          r.status = issuanceEnabled ? 'issued' : 'submitted';
          r.history.push({ status: r.status, at: now, url, summary });
          if (issuanceEnabled) {
            await issueCertificate(
              r,
              c,
              req,
              req.user.full_name || req.user.username,
              now,
            );
          }
        }
      } else {
        validDay(day);
        check(
          r.status === 'learning' &&
            !r.days.some((item) => item.day === day) &&
            ['draft', 'complete'].includes(action),
        );
        const quiz = testFor(c, day);
        check(
          Array.isArray(answers) &&
            answers.length === quiz.length &&
            answers.every((a) => [-1, 0, 1, 2].includes(a)),
        );
        const feedback = gradeAnswers(quiz, answers);
        const previous = r.drafts[day] || {};
        const answerLog = previous.answerLog || [];
        answers.forEach((answer, index) => {
          if (answer === -1 || answer === previous.answers?.[index]) return;
          answerLog.push({
            at: now,
            question: quiz[index].question,
            answer: quiz[index].options[answer],
            correct: feedback[index],
          });
        });
        const draft = {
          work: clean(work, action === 'complete' ? 12 : 0),
          answers,
          feedback,
          answerLog,
          position: Math.max(0, Math.min(Number(position) || 0, 100000)),
          attempts: previous.attempts || [],
        };
        r.drafts[day] = draft;
        if (action === 'complete') {
          check(!answers.includes(-1), 'Answer every question.');
          const score =
            (100 * answers.filter((a, i) => a === quiz[i].correct).length) /
            quiz.length;
          draft.attempts = [
            ...draft.attempts,
            { score, at: now, answers },
          ].slice(-30);
          if (score >= (day === 30 ? 75 : 70)) {
            r.days.push({
              ...draft,
              at: now,
              score,
              day,
              title: lesson(c, day).title,
            });
            delete r.drafts[day];
            r.days.sort((a, b) => a.day - b.day);
          }
        }
      }
      r.updated = now;
      await update(r);
      res.json(publicRecord(r));
    }),
  );
  router.post(
    '/admin/:id',
    route(async (req, res) => {
      const r = await read(req, true),
        { action } = req.body;

      const transitions = {
        submitted: [
          'reviewing',
          'corrections',
          'rejected',
          'approved',
          'issue',
        ],
        reviewing: ['corrections', 'rejected', 'approved', 'issue'],
        issued: ['revoked'],
      };
      check(
        transitions[r.status]?.includes(action) && r.days.length === 30,
        'Review status has changed.',
        409,
      );
      const note = clean(
        req.body.note || '',
        ['corrections', 'rejected', 'revoked'].includes(action) ? 5 : 0,
        2000,
      );
      r.updated = Date.now();
      if (action === 'issue') {
        const course = courseFor(r.course);
        check(
          !r.cert &&
            eligible(r, course) &&
            r.project?.url &&
            r.project?.summary &&
            r.history.some(
              (entry) =>
                entry.status === 'submitted' &&
                entry.url === r.project.url &&
                entry.summary === r.project.summary,
            ),
          'The application does not meet certificate requirements.',
          409,
        );
        await issueCertificate(r, course, req, r.name, r.updated);
      }
      r.status = action === 'issue' ? 'issued' : action;
      r.history.push({ status: r.status, note, at: r.updated });
      await update(r);
      res.json(publicRecord(r));
    }),
  );
  return router;
}
module.exports = { createRouter, academyId, verifyAcademyCredential };
