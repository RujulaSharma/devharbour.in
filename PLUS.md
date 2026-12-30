# Dev Harbour Plus · local review

Proposed terms for approval — $100 total for 12 calendar months from activation (UTC, clamped to the end of the month), paid once. No automatic renewal, stacking or card storage. A full refund ends the corresponding grant immediately. Complimentary access has the same duration. Personal work survives expiry. This preview uses simulated USD, no real settlement or prize funding.

| Area | Existing free access | Plus, enforced under /api/plus/member |
| --- | --- | --- |
| Academy | Enrolment, reading, assessment, projects, feedback and earned credentials | Guided workbook across the 12 language courses, lesson notes and project planning |
| Catalog and paths | Roadmaps, guides, links and third-party learning | Personal study queue with catalog milestones |
| DSA and CodeSpace | Challenges, daily practice, browser examples, editor | Practice queue and saved solution drafts |
| Live Workspace | Tasks, assignments, notes, bookmarks, snippets | Combined workload report and planning |
| Study Together | Group timer and focus sessions | Private focus plan |
| Projects and account | Gallery, publish, portfolio, dashboard, privacy and support | Portfolio planning and progress report |
| Community | Events, applications, standings, judging, certificates | No effect on eligibility or scoring |

The landing page explicitly promises free learning. All existing entry points stay free. Plus adds optional tools to those flows. The challenge submission API already disables server grading, and live study groups require PostgreSQL.

## Local review

Run `npm ci` with Node 24 and then `npm run preview:plus`. Open the [original dashboard](http://127.0.0.1:4189/home) and click a locked Plus option to buy or redeem in place. The preview wraps the existing Express app, binds to loopback and uses its account verification, sessions, workspace and Academy reader against `.local/plus-usd.sqlite`. Previous INR test data stays in `.local/plus.sqlite`. The regular production entry point has no Plus backend. Keep this branch local.

* The footer switches between two synthetic students. Guest checkout and redemption start a learner session. Use **Learner** for the private invitation and **Checkout tester** for the $100 simulation. The two sample sessions share the browser's cookie jar. Use separate profiles to review concurrently.
* The initial invitation is one use for learner over seven days. On a fresh machine, pipe a code from a private secret source to `node scripts/plus-preview.js --invite` on stdin before starting. Verifiers use HMAC with a random local key. No code recovery. Keep the ignored `.local` directory private.
* The local owner opens `.local/owner.html` and follows the launch link. It contains a private ticket regenerated at startup. Use the synthetic account IDs above to create new invites. Disable a code to stop future redemptions. A disabled invite does not revoke previous grants.
* Test checkout signs events locally. The webhook adapter authenticates the raw bytes and checks freshness, currency, amount, order and event ID. Only full refunds are supported. An approved percentage is applied to positive simulated net after refunds, operating costs and charges. Secured funds are zero.
* Before release, require owner approval for pricing, free access boundaries, duration, refund policy and prize allocation. Select a payment provider and verify organizational eligibility, onboarding, tax and consumer disclosures before accepting money. Production needs its own reviewed PostgreSQL migration and access policies, owner identity binding, secret management, shared throttling, payment provider sandbox and settlement reconciliation. Never ship the local session selector or simulator.

## Verification and rollback

Run `node --test tests/plus.test.js` for isolated entitlement, auth, webhook, refund, workspace and rollback tests. Run `npm test` for the full suite. Browser review used local Chrome with synthetic accounts, 1440/390/360 px layouts and automated axe checks. Free event windows were exercised with a simulated browser clock. The tests did not submit registrations to third parties.

To roll back, stop the preview and return to the original worktree. All preview data stays under `.local`. To remove the optional tables from a disposable copy, first back up the stopped database and key, then apply `server/plus/down.sql` to the copy only. That script deletes the Plus ledger, grants and drafts. The ordinary Workspace retains any tasks deliberately added to it. The next preview start applies `up.sql` automatically.
