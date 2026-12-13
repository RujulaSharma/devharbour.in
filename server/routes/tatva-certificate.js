const express = require('express');
const { createHash } = require('node:crypto');
const { requireAuth } = require('../auth');
const { rateLimit } = require('../rate-limiter');
const { csrf } = require('../profile/policy');
const { pool } = require('../db-postgres');
const { generateTatvaCertificatePdf } = require('../certificate_generator');

const { EVENT: RANK_EVENT, titleFor, renderRankingPdf } = require('../tatva-ranking');
const router = express.Router();
const EVENT = 'tatva-2026';
const ISSUE_DATE = 'December 6, 2026';

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

const eventFor = req => req.path.startsWith('/ranking') ? RANK_EVENT : EVENT;

async function getOwnedCertificate(user, event) {
  if (!pool) throw fail(503, 'The certificate registry is temporarily unavailable.');
  if (!user?.id || user.emailVerified !== true) {
    throw fail(403, 'Sign in with your verified TATVA registration email.');
  }

  const email = user.email.trim().toLowerCase();
  if (event === RANK_EVENT && !email.endsWith('@gmail.com')) throw fail(403, 'Use the verified Gmail address from your TATVA submission.');
  const hash = createHash('sha256').update(event + ':' + user.id).digest('hex').slice(0, 24);
  const id = (event === RANK_EVENT ? 'DH-TATVA-2026-' : 'TA-26-') + hash.toUpperCase();

  const { rows: [participant] } = await pool.query(`
    SELECT id, candidate_name, candidate_organisation, team_id, team_name FROM event_participants
    WHERE event_slug = $1 AND lower(candidate_email) = $2 AND is_eligible::text IN ('1', 'true')
    ORDER BY id
    LIMIT 1
  `, [event, email]);
  if (!participant) throw fail(403, event === RANK_EVENT ? 'No TATVA rank is registered for this verified Gmail address.' : 'Your verified email is not on the TATVA participant list.');

  const { rows: [certificate] } = await pool.query(`
    SELECT * FROM issued_certificates
    WHERE credential_id = $1 AND event_slug = $2 AND recipient_email = $3
  `, [id, event, email]);
  if (certificate && String(certificate.status).toLowerCase() !== 'valid') {
    throw fail(403, 'This TATVA certificate is no longer active.');
  }
  const rank = event === RANK_EVENT ? Number(participant.team_id) : null;
  if (event === RANK_EVENT && (!Number.isSafeInteger(rank) || rank < 1)) throw fail(403, 'This registration has no confirmed TATVA rank.');
  return { id, email, participant, certificate, rank, event };
}

router.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
}, requireAuth, csrf, rateLimit({ windowMs: 60000, max: 20 }));

router.get(['/', '/ranking'], async (req, res, next) => {
  try {
    const { id, participant, certificate, rank } = await getOwnedCertificate(req.user, eventFor(req));
    res.json({
      id: certificate ? id : '',
      name: certificate?.recipient_name ?? participant.candidate_name,
      ...(rank && { rank, title: titleFor(rank), team: participant.team_name }),
      event: 'TATVA ’26',
      date: ISSUE_DATE,
      nameLocked: Boolean(certificate),
      verificationUrl: certificate ? '/verify-certificate?id=' + encodeURIComponent(id) : null,
    });
  } catch (error) { next(error); }
});

router.patch(['/name', '/ranking/name'], async (req, res, next) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().normalize('NFC') : '';
    if (name.length < 2 || name.length > 100 || /[\x00-\x1f<>]/.test(name)) {
      return res.status(400).json({ error: 'Enter a name between 2 and 100 characters.' });
    }
    const { id, email, certificate, participant, rank, event } = await getOwnedCertificate(req.user, eventFor(req));
    if (certificate) throw fail(409, 'Your certificate name is already locked.');

    // Validate that the chosen name can render before committing the final name.
    if (rank) await renderRankingPdf({ name, team: participant.team_name, rank, id });
    else await generateTatvaCertificatePdf({ recipientName: name, credentialId: id });
    const { rowCount } = await pool.query(`
      INSERT INTO issued_certificates (
        credential_id, event_slug, participant_id, recipient_name, recipient_email,
        recipient_organisation, certificate_type, issue_date, status
      )
      SELECT $1, p.event_slug, p.id, $2, $3, p.candidate_organisation,
        $7, $4, 'Valid'
      FROM event_participants p
      WHERE p.id = $5 AND p.event_slug = $6 AND lower(p.candidate_email) = $3 AND p.is_eligible::text IN ('1', 'true')
      ON CONFLICT DO NOTHING
    `, [id, name, email, ISSUE_DATE, participant.id, event, rank ? titleFor(rank) : 'Participation']);
    if (!rowCount) {
      const current = await getOwnedCertificate(req.user, eventFor(req));
      if (current.certificate) throw fail(409, 'Your certificate name is already locked.');
      throw fail(409, 'This registration already has a credential or is no longer available. Contact support.');
    }
    res.json({ name, id, nameLocked: true });
  } catch (error) { next(error); }
});

router.get('/ranking/preview', async (req, res, next) => {
  try {
    const { participant, certificate, rank } = await getOwnedCertificate(req.user, RANK_EVENT);
    const pdf = await renderRankingPdf({
      name: certificate?.recipient_name ?? participant.candidate_name,
      team: participant.team_name,
      rank,
      id: certificate?.credential_id ?? 'Draft - issued after saving your name',
    });
    res.type('pdf').send(Buffer.from(pdf));
  } catch (error) { next(error); }
});

router.get(['/pdf', '/ranking/pdf'], async (req, res, next) => {
  try {
    const { certificate: c, rank, participant } = await getOwnedCertificate(req.user, eventFor(req));
    if (!c) throw fail(409, 'Save your final name before downloading the certificate.');
    const pdf = rank
      ? await renderRankingPdf({ name: c.recipient_name, team: participant.team_name, rank, id: c.credential_id })
      : await generateTatvaCertificatePdf({ recipientName: c.recipient_name, credentialId: c.credential_id });
    res.type('pdf').attachment(rank ? 'TATVA-2026-Achievement.pdf' : 'TATVA-2026-Participation.pdf').send(Buffer.from(pdf));
  } catch (error) { next(error); }
});

router.use((error, req, res, next) => {
  if (error.code === 'CERTIFICATE_FONT_COVERAGE') return res.status(422).json({ error: error.message });
  if (!error.status) console.error('[TATVA CERTIFICATE]', error.code || error.name);
  res.status(error.status || 503).json({ error: error.status ? error.message : 'The TATVA certificate service is temporarily unavailable.' });
});

module.exports = router;
