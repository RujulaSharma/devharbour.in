# Dev Harbour Plus

Each verified account can start one continuous 24-hour trial. The window covers all premium tools, even after signing out or switching devices. No automatic trial starts on page load. Plus costs $100 USD total for three calendar months from activation, clamped to the last valid day in UTC. There is no automatic renewal. Once activated, Plus supersedes any trial.

| Area | Always available | Trial or Plus |
| --- | --- | --- |
| Academy | Reading, exercises, project submissions, earned certificates | Guided workbooks and private notes |
| Learn | Resource catalog, free external links and guides | Path planning and module progress |
| Practice | Challenge previews | Studio, queue and solution drafts |
| Workspace | Account and privacy settings | Tasks, notes, assignments, bookmarks, snippets, CodeSpace and reports |
| Timer | Study guide | Timer, stopwatch, study groups and focus plan |
| Projects | Public gallery, votes and profiles | Publishing, portfolio planning and reports |
| Community | Events, applications, standings, judging, dashboard and certificates | No effect on eligibility or scoring |

## Release

Production uses the existing private profile_entries store for plus-access and plus-draft. No migration, background activation or retroactive trial required. Membership state uses account-scoped optimistic updates. An authenticated owner can use /plus/#admin to create an account-specific, single-use invitation with a seven-day redemption window. Creating a replacement invalidates the earlier unused invitation. Only a verifier is stored. No card processing, simulated payment API or test sign-in on the production server. Do not use preview codes in production.

Run node --test tests/plus_access.test.js tests/plus.test.js tests/workspace.test.js for lifecycle and API coverage. Roll back by redeploying the prior frontend and backend together. Preserve private entries and workspace records.

## Local review

Run `npm ci` with Node 24 and then `npm run preview:plus`. Open the [original dashboard](http://127.0.0.1:4189/home) and click a locked Plus option to buy or redeem in place. The preview wraps the existing Express app, binds to loopback and uses its account verification, sessions, workspace and Academy reader against `.local/plus-usd.sqlite`. Previous INR test data stays in `.local/plus.sqlite`.

* The footer switches between two synthetic students. Guest checkout and redemption start a learner session. Use **Learner** for the private invitation and **Checkout tester** for the $100 simulation. The two sample sessions share the browser's cookie jar. Use separate profiles to review concurrently.
* The initial invitation is one use for learner over seven days. On a fresh machine, pipe a code from a private secret source to `node scripts/plus-preview.js --invite` on stdin before starting. Verifiers use HMAC with a random local key. No code recovery. Keep the ignored `.local` directory private.
* The local owner opens `.local/owner.html` and follows the launch link. It contains a private ticket regenerated at startup. Use the synthetic account IDs above to create new invites. Disable a code to stop future redemptions. A disabled invite does not revoke previous grants.
* Test checkout signs events locally. The webhook adapter authenticates the raw bytes and checks freshness, currency, amount, order and event ID. Only full refunds are supported. An approved percentage is applied to positive simulated net after refunds, operating costs and charges. Secured funds are zero.
