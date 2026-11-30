process.env.NODE_ENV = 'test';
process.env.DB_PROVIDER = 'sqlite';
process.env.DB_PATH = ':memory:';
process.env.REDIS_URL = '';
const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../server/db');
const pg = require('../server/db-postgres');
const originalPool = pg.pool;

// Exercise the real TATVA routes against this test's isolated database only.
// Reject unrelated SQL so a test can never fall through to a configured server.
pg.pool = {
  async query(sql, params) {
    const normalized = sql.trim().replace(/\s+/g, ' ');
    assert.match(normalized, /^(SELECT id, candidate_name, candidate_organisation FROM event_participants|SELECT \* FROM issued_certificates|INSERT INTO issued_certificates)\b/);
    const bindings = [];
    const sqlite = sql.replace(/([\w.]+)::text/g, 'CAST($1 AS TEXT)')
      .replace(/\$(\d+)/g, (_, index) => { bindings.push(params[Number(index) - 1]); return '?'; });
    const statement = db.db.prepare(sqlite);
    if (/^SELECT/.test(normalized)) return { rows: statement.all(...bindings) };
    return { rows: [], rowCount: statement.run(...bindings).changes };
  },
};
const app = require('../server/index');
const progress = require('../server/profile/progress');
const EVENT = 'tatva-2026';

test('TATVA profiles require a listed email and an actual My Certificate claim', async t => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    pg.pool = originalPool;
    await originalPool?.end();
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  async function account(username, { listed = false, verified = true } = {}) {
    const user = await db.createUser({ email: username + '@example.test', username,
      fullName: 'Original Account Name', passwordHash: 'fixture', salt: 'fixture' });
    if (verified) await db.markEmailVerified(user.id);
    if (listed) await db.insertParticipant({ eventSlug: EVENT, candidateEmail: user.email, candidateName: 'Roster Name' });
    return { ...user, token: (await db.createSession(user.id)).token };
  }
  const listed = await account('tatva_listed', { listed: true });
  const outsider = await account('tatva_outsider');
  const unverified = await account('tatva_unverified', { listed: true, verified: false });
  const request = (user, path, options = {}) => fetch(base + path, { ...options,
    headers: { Authorization: 'Bearer ' + user.token, 'Content-Type': 'application/json' } });
  const profile = async user => {
    const response = await request(user, '/api/profile/me/progress/certificates');
    assert.equal(response.status, 200);
    return (await response.json()).data;
  };
  const issued = () => db.db.prepare('SELECT * FROM issued_certificates WHERE event_slug=?').all(EVENT);
  let id;

  await t.test('registration, profile reads and opening the preview do not issue a certificate', async () => {
    assert.deepEqual(await profile(listed), []);
    const overview = await request(listed, '/api/profile/me/progress/overview');
    assert.equal(overview.status, 200);
    assert.equal((await progress.overview(listed)).certificates, 0);
    const preview = await request(listed, '/api/tatva-certificate');
    assert.equal(preview.status, 200);
    const data = await preview.json();
    assert.equal(data.id, '');
    assert.equal(data.nameLocked, false);
    assert.equal((await request(listed, '/api/tatva-certificate/pdf')).status, 409);
    assert.deepEqual(issued(), []);
  });

  await t.test('other-event registrations and forged email parameters cannot claim TATVA', async () => {
    await db.insertParticipant({ eventSlug: 'innovative-india-2026', candidateEmail: outsider.email, candidateName: 'Roster Name' });
    assert.equal((await request(outsider, '/api/tatva-certificate?email=' + encodeURIComponent(listed.email))).status, 403);
    assert.equal((await request(outsider, '/api/tatva-certificate/name', { method: 'PATCH',
      body: JSON.stringify({ name: 'Forged Name', email: listed.email, userId: listed.id }) })).status, 403);
    assert.equal((await request(outsider, '/api/tatva-certificate/pdf')).status, 403);
    assert.equal((await request(unverified, '/api/tatva-certificate')).status, 403);
    assert.deepEqual(issued(), []);
  });

  await t.test('the first final-name save generates one stable ID and then adds the profile card', async () => {
    const response = await request(listed, '/api/tatva-certificate/name', { method: 'PATCH',
      body: JSON.stringify({ name: 'Final Participant Name', id: 'FORGED-ID', email: outsider.email }) });
    assert.equal(response.status, 200);
    const claim = await response.json();
    id = claim.id;
    assert.match(id, /^TA-26-[A-F0-9]{24}$/);
    assert.equal(claim.nameLocked, true);
    assert.equal(issued().length, 1);
    assert.equal(issued()[0].recipient_email, listed.email);
    assert.equal(issued()[0].recipient_name, 'Final Participant Name');
    const cards = await profile(listed);
    assert.equal(cards.length, 1);
    assert.equal(cards[0].id, id);
    assert.equal(cards[0].title, 'TATVA ’26 — Participation');
    assert.equal(cards[0].verificationUrl, '/verify-certificate?id=' + id);
    assert.equal(cards[0].downloadUrl, '/my-certificate');
    assert.equal((await progress.overview(listed)).certificates, 1);
    assert.equal((await request(listed, '/api/tatva-certificate/name', { method: 'PATCH',
      body: JSON.stringify({ name: 'Cannot Replace Final Name' }) })).status, 409);
    const pdf = await request(listed, '/api/tatva-certificate/pdf');
    assert.equal(pdf.status, 200);
    assert.match(pdf.headers.get('content-type'), /application\/pdf/);
    assert.equal((await (await request(listed, '/api/tatva-certificate')).json()).id, id);
    assert.equal(issued().length, 1);
    assert.equal(issued()[0].credential_id, id);
  });

  await t.test('withdrawal hides the card and counter without deleting the issued ID', async () => {
    db.db.prepare('UPDATE event_participants SET is_eligible=0 WHERE event_slug=? AND candidate_email=?').run(EVENT, listed.email);
    assert.deepEqual(await profile(listed), []);
    assert.equal((await progress.overview(listed)).certificates, 0);
    assert.equal((await request(listed, '/api/tatva-certificate/pdf')).status, 403);
    assert.equal(issued()[0].credential_id, id);
    db.db.prepare('UPDATE event_participants SET is_eligible=1 WHERE event_slug=? AND candidate_email=?').run(EVENT, listed.email);
    assert.equal((await profile(listed))[0].id, id);
  });

  await t.test('revoked and conflicting-owner records stay out of profiles', async () => {
    db.db.prepare("UPDATE issued_certificates SET status='Revoked' WHERE credential_id=?").run(id);
    assert.deepEqual(await profile(listed), []);
    assert.equal((await progress.overview(listed)).certificates, 0);
    db.db.prepare("UPDATE issued_certificates SET status='Valid', owner_user_id=? WHERE credential_id=?").run(outsider.id, id);
    assert.deepEqual(await profile(listed), []);
    assert.equal((await progress.overview(listed)).certificates, 0);
    db.db.prepare('UPDATE issued_certificates SET owner_user_id=NULL WHERE credential_id=?').run(id);
    assert.equal((await profile(listed))[0].id, id);
  });
});
