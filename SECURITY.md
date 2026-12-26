# Security

## Reporting a problem

Please do not open a public issue. Use **Security > Report a vulnerability** on this repository. That goes to the maintainer only. Say what you did, what happened, and what you expected. I will look at it as soon as I can and tell you what I found.

The live site is https://krikbuzz-live-033c.onrender.com. Look around as much as you like with your own account. Please do not run load or denial-of-service tests against it: it is one small server with real people on it. `npm run load` does that against your own copy.

The two logins in the README are published on purpose. The admin one can bowl the next ball of a made-up match and nothing else.

## What protects what

| Risk | What stops it | Where |
|---|---|---|
| Stolen or guessed passwords | bcrypt, off the main thread. Ten tries in five minutes for one account, sixty wrong ones in fifteen minutes for one network. The same answer, in the same time, whether or not the account exists | `server/src/users.ts`, `routes/auth.ts` |
| A stolen session | httpOnly, Secure, SameSite cookie, so scripts cannot read it. "Log out everywhere" ends every session at once | `server/src/http.ts`, `users.ts` |
| Pretending to be an admin | The token only says who you are. The role is read from the database for every admin request | `server/src/http.ts` |
| Another site acting as you | Changes made with the cookie must come from our own pages | `server/src/http.ts` |
| Injected scripts | A content security policy that allows only our own files, with a hash for each inline script. React escapes everything people type | `server/src/web.ts` |
| SQL injection | Every query has parameters. Every request body is checked by a schema first | `server/src/routes` |
| Floods | Sliding-window limits on login, chat, questions and alerts. Caps on sockets for each network, on message size and on messages a second | `server/src/limits.ts`, `hub.ts` |
| Tricking the AI | Questions and chat are passed as data. Whatever the model says, code checks every number and name before it is shown | `server/src/ai/validate.ts` |
| A runaway AI bill | A daily budget counted from real token use, after which the site carries on without it | `server/src/ai/client.ts` |
| Using alerts to reach private addresses | Alert addresses must belong to a known push service | `server/src/push.ts` |
| Leaked keys | Keys live only in the host's settings. GitHub blocks pushes that contain one, and every commit is scanned | `.github/workflows/ci.yml` |

## Known limits

- Emails are not confirmed, so an account proves nothing about who owns the address.
- With several servers, a session that was ended can work for up to a minute on the others, until their cache runs out.
