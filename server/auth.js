import { Router } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { User } from './models.js';
import { isSeedDemoAccount } from './credentials.js';
import { check, clean, idOK, passwordHint, publicUser, validPassword, secretMatches } from './helpers.js';

const invalid = 'Sign in again to continue.';
const badLogin = 'Check your role, login ID and password.';
const dummyHash = bcrypt.hashSync('no matching user', 12);
const limitAttempts = () => rateLimit({
  windowMs: 15 * 60 * 1000, limit: 15, skipSuccessfulRequests: true,
  standardHeaders: 'draft-7', legacyHeaders: false,
  message: { message: 'Too many attempts. Try again in 15 minutes.' }
});

export function authRouter({ secret, production, demoPasswordLock = false, accountActionSecret = '' }) {
  const router = Router();
  const cookie = { httpOnly: true, secure: production, sameSite: 'strict', path: '/api' };
  const cookieName = 'orp_session';

  function signIn(res, user) {
    const token = jwt.sign({ sub: user.id, v: user.sessionVersion }, secret, {
      algorithm: 'HS256', expiresIn: '8h', issuer: 'orp'
    });
    res.cookie(cookieName, token, { ...cookie, maxAge: 8 * 60 * 60 * 1000 });
    res.json({ user: publicUser(user) });
  }

  function readToken(req) {
    try {
      const claims = jwt.verify(req.cookies[cookieName] || '', secret, {
        algorithms: ['HS256'], issuer: 'orp'
      });
      return idOK(claims.sub) && Number.isInteger(claims.v) ? claims : null;
    } catch {
      return null;
    }
  }

  router.post('/auth/login', limitAttempts(), async (req, res) => {
    const { identifier, password, role } = req.body || {};
    const key = clean(identifier);
    check(key && key.length <= 254 && typeof password === 'string' && password &&
      Buffer.byteLength(password) <= 72 && ['student', 'teacher', 'admin'].includes(role), 400, badLogin);
    const byRoll = role === 'student' && !key.includes('@');
    const user = await User.findOne({ role, ...(byRoll ? { rollNo: key.toUpperCase() }
      : { email: key.toLowerCase() }) }).select('+passwordHash');
    const match = await bcrypt.compare(password, user?.passwordHash || dummyHash);
    check(user?.active && match, 401, badLogin);
    signIn(res, user);
  });

  router.post('/auth/logout', async (req, res) => {
    const token = readToken(req);
    if (token) {
      await User.updateOne({ _id: token.sub, sessionVersion: token.v }, { $inc: { sessionVersion: 1 } });
    }
    res.clearCookie(cookieName, cookie).json({ ok: true });
  });

  // Every route below this point needs a current, active database account.
  router.use(async (req, res, next) => {
    const token = readToken(req);
    check(token, 401, invalid);
    req.user = await User.findById(token.sub);
    check(req.user?.active && req.user.sessionVersion === token.v, 401, invalid);
    next();
  });

  router.get('/auth/me', (req, res) => res.json({ user: publicUser(req.user) }));
  router.post('/auth/password', limitAttempts(), async (req, res) => {
    check(!(demoPasswordLock && req.user.role === 'admin' && isSeedDemoAccount(req.user)), 403, 'For security reasons, the owner does not allow password changes for the public demo Admin account.');
    if (req.user.role === 'admin') {
      check(accountActionSecret, 503, 'Admin password changes are disabled until the owner configures ADMIN_ACTION_SECRET.');
      check(secretMatches(req.body?.actionKey, accountActionSecret), 403, 'The owner action key is incorrect.');
    }
    const { current, password } = req.body || {};
    check(validPassword(password) && current !== password, 400, 'Choose a different password. ' + passwordHint);
    const user = await User.findById(req.user.id).select('+passwordHash');
    check(typeof current === 'string' && Buffer.byteLength(current) <= 72 &&
      await bcrypt.compare(current, user.passwordHash), 400, 'Your current password is incorrect.');
    const updated = await User.findOneAndUpdate({
      _id: user.id, sessionVersion: req.user.sessionVersion, active: true
    }, {
      $set: { passwordHash: await bcrypt.hash(password, 12), changeRequired: false },
      $inc: { sessionVersion: 1 }
    }, { returnDocument: 'after' });
    check(updated, 401, invalid);
    signIn(res, updated);
  });

  router.use((req, res, next) => {
    check(!req.user.changeRequired, 403, 'Change your temporary password first.');
    next();
  });
  return router;
}
