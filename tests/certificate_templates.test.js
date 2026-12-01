process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PDFDocument, PDFDict, PDFName } = require('pdf-lib');
const db = require('../server/db');
const pg = require('../server/db-postgres');
const originalPool = pg.pool;
// The name routes use the shared pg pool. Route these writes into this isolated
// in-memory database and reject every unexpected query, including production I/O.
pg.pool = {
  async query(sql, params) {
    assert.match(sql, /^UPDATE issued_certificates SET recipient_name=\$1 WHERE credential_id=\$2 AND lower\(recipient_email\)=\$3 AND event_slug=\$4$/);
    const result = db.db.prepare(sql.replace(/\$\d+/g, '?')).run(...params);
    return { rows: [], rowCount: result.changes };
  },
};
const app = require('../server/index');

test('TATVA retains its dedicated artwork, script font and credential ID', async () => {
  const id = 'TA-26-0123456789ABCDEF01234567';
  const pdf = await PDFDocument.load(await require('../server/certificate_generator').generateTatvaCertificatePdf({ recipientName: 'SAMPLE PARTICIPANT', credentialId: id }));
  const size = pdf.getPage(0).getSize();
  assert.ok(Math.abs(size.width - 841.89) < 0.01);
  assert.ok(Math.abs(size.height - 595.79) < 0.01);
  const fonts = pdf.getPage(0).node.Resources().lookup(PDFName.of('Font'), PDFDict).entries().map(([, ref]) => pdf.context.lookup(ref, PDFDict).get(PDFName.of('BaseFont')).toString());
  assert.ok(fonts.some(name => /Delafield/.test(name)));
  assert.equal(pdf.getSubject(), 'Certificate of Participation — ' + id);
});

test('both approved certificate templates regenerate only the owner display name', async t => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    pg.pool = originalPool;
    await originalPool?.end();
  });
  const user = await db.createUser({ email: 'certificate-template@example.test', username: 'certificate_template', fullName: 'Original Participant', passwordHash: 'fixture', salt: 'fixture' });
  await db.markEmailVerified(user.id);
  const token = (await db.createSession(user.id)).token;
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (path, options = {}) => fetch(base + path, { ...options, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } });
  for (const [event, endpoint, dimensions] of [
    ['orca-coders-orcathon-2026', '/api/orcathon-certificate', { width: 1024, height: 725 }],
    ['innovative-india-2026', '/api/innovative-certificate', { width: 1080, height: 720 }],
  ]) {
    await t.test(event, async () => {
      await db.insertParticipant({ eventSlug: event, candidateName: 'Original Participant', candidateEmail: user.email });
      const beforeResponse = await request(endpoint);
      assert.equal(beforeResponse.status, 200);
      const before = await beforeResponse.json();
      assert.equal((await request(endpoint + '/name', { method: 'PATCH', body: JSON.stringify({ name: '<invalid>' }) })).status, 400);
      const renamed = 'Élodie शर्मा';
      const update = await request(endpoint + '/name', { method: 'PATCH', body: JSON.stringify({ name: renamed, email: 'somebody-else@example.test', credentialId: 'FORGED-ID' }) });
      assert.equal(update.status, 200);
      const after = await (await request(endpoint)).json();
      assert.equal(after.id, before.id);
      assert.equal(after.name, renamed);
      const download = await request(endpoint + '/pdf');
      assert.equal(download.status, 200);
      assert.equal(download.headers.get('content-type'), 'application/pdf');
      const pdf = await PDFDocument.load(await download.arrayBuffer());
      assert.equal(pdf.getPageCount(), 1);
      assert.deepEqual(pdf.getPage(0).getSize(), dimensions);
      assert.equal(pdf.getTitle(), (event.startsWith('orca') ? 'Orcathon' : 'Innovative India') + ' Certificate — ' + renamed);
      const images = pdf.getPage(0).node.Resources().lookup(PDFName.of('XObject'), PDFDict).entries();
      assert.equal(images.length, event.startsWith('orca') ? 3 : 1);
      const resources = pdf.getPage(0).node.Resources();
      const fonts = resources.lookup(PDFName.of('Font'), PDFDict).entries().map(([, ref]) => pdf.context.lookup(ref, PDFDict).get(PDFName.of('BaseFont')).toString());
      assert.ok(fonts.some(name => /GreatVibes/.test(name)), 'PDF embeds the same calligraphy font as the preview');
      assert.equal(pdf.getSubject(), 'Certificate of Participation — ' + before.id);
      if (event === 'innovative-india-2026') {
        const image = pdf.context.lookup(resources.lookup(PDFName.of('XObject'), PDFDict).entries()[0][1]);
        assert.equal(image.dict.get(PDFName.of('Width')).asNumber(), 1536);
        assert.equal(image.dict.get(PDFName.of('Height')).asNumber(), 1024);
        assert.ok(fonts.some(name => /Helvetica-Bold/.test(name)), 'Credential IDs retain a readable separate font');
      } else {
        assert.ok(fonts.some(name => /Times-Bold/.test(name)), 'Orcathon credential IDs retain their original readable font');
        const signature = images.map(([, ref]) => pdf.context.lookup(ref)).find(image => image.dict.get(PDFName.of('Width')).asNumber() === 771);
        assert.ok(signature, 'PDF includes the original uploaded signature image');
        assert.equal(signature.dict.get(PDFName.of('Height')).asNumber(), 341);
        assert.ok(signature.dict.has(PDFName.of('SMask')), 'Signature keeps its transparent background');
      }
      const account = await db.getUserById(user.id);
      assert.equal(account.full_name, user.full_name);
      assert.equal(account.certificate_name, user.certificate_name);
      assert.equal(account.email, user.email);
      const participant = await db.findParticipantByEmail(user.email, event);
      assert.equal(participant.candidate_name, 'Original Participant');
      assert.equal(participant.is_eligible, 1);
      db.db.prepare("UPDATE issued_certificates SET status='Revoked' WHERE credential_id=?").run(before.id);
      assert.equal((await request(endpoint + '/pdf')).status, 403);
      assert.equal((await request(endpoint + '/name', { method: 'PATCH', body: JSON.stringify({ name: 'Cannot replace revoked' }) })).status, 403);
    });
  }
});
