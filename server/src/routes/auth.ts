import { Router } from 'express';
import { z } from 'zod';
import type { App } from '../app';
import { COOKIE, HttpError, cookieOptions, ipOf, limit, parse, requireAuth, whoIs } from '../http';
import { Users } from '../users';
import type { User } from '../types';

const email = z.string('Enter your email').trim().toLowerCase().max(254, 'That email is too long').pipe(z.email('That does not look like an email address'));
const signup = z.object({
  email,
  // bcrypt reads 72 bytes and silently ignores the rest, so longer ones are refused instead.
  password: z.string('Choose a password').min(6, 'Use at least 6 characters').refine((p) => Buffer.byteLength(p) <= 72, 'Use at most 72 characters'),
  name: z.string('Enter your name').trim().min(2, 'Use at least 2 characters for your name').max(40, 'Use at most 40 characters for your name')
    .regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]*$/u, 'That name has characters we cannot show'),
});
const login = z.object({ email, password: z.string('Enter your password').min(1, 'Enter your password').max(200, 'That password is too long') });

export function authRoutes(app: App) {
  const r = Router();
  const start = (user: User) => app.users.token(user);

  r.post('/signup', async (req, res) => {
    const body = parse(signup, req.body);
    await limit(app, res, `signup:${ipOf(req)}`, 100, 3_600_000, 'Too many new accounts from here. Try again later.');
    const user = await app.users.create(body.email, body.password, body.name);
    if (!user) throw new HttpError(409, 'That email already has an account', 'email_taken');
    const token = start(user);
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: Users.cookieMs }).status(201).json({ token, user });
  });

  r.post('/login', async (req, res) => {
    const body = parse(login, req.body);
    const tries = `login:${ipOf(req)}:${body.email}`;
    await limit(app, res, tries, 10, 300_000, 'Too many tries. Wait a few minutes and try again.');
    const user = await app.users.login(body.email, body.password);
    if (!user) {
      // One list of leaked passwords tried against many accounts stays under the limit above, so wrong ones are also counted per network.
      await limit(app, res, `login-wrong:${ipOf(req)}`, 60, 900_000, 'Too many wrong passwords from this network. Try again in a few minutes.');
      throw new HttpError(401, 'Wrong email or password', 'bad_login');
    }
    await app.limits.clear(tries); // only wrong passwords add up
    const token = start(user);
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: Users.cookieMs }).json({ token, user });
  });

  // 200 with null when logged out, so an ordinary visit shows no failed request.
  r.get('/me', async (req, res) => { res.json({ user: await whoIs(app, req) }); });

  r.post('/logout', (_req, res) => { res.clearCookie(COOKIE, cookieOptions).json({ ok: true }); });

  r.post('/logout-everywhere', requireAuth(app), async (req, res) => {
    // The two published logins are shared, and one visitor must not be able to throw the others out.
    if (req.user!.email.endsWith('@krikbuzz.test')) throw new HttpError(403, 'This is a shared test account, so that is switched off here', 'shared_account');
    await app.users.endSessions(req.user!);
    res.clearCookie(COOKIE, cookieOptions).json({ ok: true });
  });
  return r;
}
