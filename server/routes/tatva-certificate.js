const express = require('express');
const { createHash } = require('node:crypto');
const { requireAuth } = require('../auth');
const { rateLimit } = require('../rate-limiter');
const { csrf } = require('../profile/policy');
const { pool } = require('../db-postgres');
const { generateTatvaCertificatePdf } = require('../certificate_generator');

const router = express.Router();
const EVENT = 'tatva-2026';
const ISSUE_DATE = 'December 6, 2026';

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

async function getOwnedCertificate(user) {
  if (!pool) throw fail(503, 'The certificate registry is temporarily unavailable.');
  if (!user?.id || user.emailVerified !== true) {
    throw fail(403, 'Sign in with your verified TATVA registration email.');
  }

  const email = user.email.trim().toLowerCase();
  const hash = createHash('sha256').update(EVENT + ':' + user.id).digest('hex').slice(0, 24);
  const id = 'TA-26-' + hash.toUpperCase();

  const { rows: [participant] } = await pool.query(`
    SELECT id, candidate_name, candidate_organisation FROM event_participants
    WHERE event_slug = $1 AND lower(candidate_email) = $2 AND is_eligible::text IN ('1', 'true')
    ORDER BY id
    LIMIT 1
  `, [EVENT, email]);
  if (!participant) throw fail(403, 'Your verified email is not on the TATVA participant list.');

  const { rows: [certificate] } = await pool.query(`
    SELECT * FROM issued_certificates
    WHERE credential_id = $1 AND event_slug = $2 AND recipient_email = $3
  `, [id, EVENT, email]);
  if (certificate && String(certificate.status).toLowerCase() !== 'valid') {
    throw fail(403, 'This TATVA certificate is no longer active.');
  }
  return { id, email, participant, certificate };
}

router.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
}, requireAuth, csrf, rateLimit({ windowMs: 60000, max: 20 }));

router.get('/', async (req, res, next) => {
  try {
    const { id, participant, certificate } = await getOwnedCertificate(req.user);
    res.json({
      id: certificate ? id : '',
      name: certificate?.recipient_name ?? participant.candidate_name,
      event: 'TATVA ’26',
      date: ISSUE_DATE,
      nameLocked: Boolean(certificate),
      verificationUrl: certificate ? '/verify-certificate?id=' + encodeURIComponent(id) : null,
    });
  } catch (error) { next(error); }
});

router.patch('/name', async (req, res, next) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().normalize('NFC') : '';
    if (name.length < 2 || name.length > 100 || /[\x00-\x1f<>]/.test(name)) {
      return res.status(400).json({ error: 'Enter a name between 2 and 100 characters.' });
    }
    const { id, email, certificate, participant } = await getOwnedCertificate(req.user);
    if (certificate) throw fail(409, 'Your certificate name is already locked.');

    // Validate that the chosen name can render before committing the final name.
    await generateTatvaCertificatePdf({ recipientName: name, credentialId: id });
    const { rowCount } = await pool.query(`
      INSERT INTO issued_certificates (
        credential_id, event_slug, participant_id, recipient_name, recipient_email,
        recipient_organisation, certificate_type, issue_date, status
      )
      SELECT $1, p.event_slug, p.id, $2, $3, p.candidate_organisation,
        'Participation', $4, 'Valid'
      FROM event_participants p
      WHERE p.id = $5 AND p.event_slug = $6 AND lower(p.candidate_email) = $3 AND p.is_eligible::text IN ('1', 'true')
      ON CONFLICT DO NOTHING
    `, [id, name, email, ISSUE_DATE, participant.id, EVENT]);
    if (!rowCount) {
      const current = await getOwnedCertificate(req.user);
      if (current.certificate) throw fail(409, 'Your certificate name is already locked.');
      throw fail(409, 'This registration already has a credential or is no longer available. Contact support.');
    }
    res.json({ name, id, nameLocked: true });
  } catch (error) { next(error); }
});

router.get('/pdf', async (req, res, next) => {
  try {
    const { certificate: c } = await getOwnedCertificate(req.user);
    if (!c) throw fail(409, 'Save your final name before downloading the certificate.');
    const pdf = await generateTatvaCertificatePdf({ recipientName: c.recipient_name, credentialId: c.credential_id });
    res.type('pdf').attachment('TATVA-2026-Participation.pdf').send(Buffer.from(pdf));
  } catch (error) { next(error); }
});

router.use((error, req, res, next) => {
  if (error.code === 'CERTIFICATE_FONT_COVERAGE') return res.status(422).json({ error: error.message });
  if (!error.status) console.error('[TATVA CERTIFICATE]', error.code || error.name);
  res.status(error.status || 503).json({ error: error.status ? error.message : 'The TATVA certificate service is temporarily unavailable.' });
});

module.exports = router;
