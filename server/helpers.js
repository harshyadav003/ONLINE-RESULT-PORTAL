import { isObjectIdOrHexString } from 'mongoose';
import { timingSafeEqual } from 'node:crypto';
import { isSeedDemoAccount } from './credentials.js';

export const clean = value => typeof value === 'string' ? value.trim() : '';
export const idOK = value => typeof value === 'string' && isObjectIdOrHexString(value);
export const validEmail = value => value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
export const validPassword = value =>
  typeof value === 'string' && value.trim().length >= 10 && Buffer.byteLength(value) <= 72;
export const passwordHint = 'Use at least 10 characters and at most 72 UTF-8 bytes.';
export function check(condition, status, message) {
  if (!condition) throw Object.assign(new Error(message), { clientStatus: status });
}

export function secretMatches(candidate, expected) {
  if (typeof candidate !== 'string' || !expected || Buffer.byteLength(candidate) > 256) return false;
  const provided = Buffer.from(candidate);
  const configured = Buffer.from(expected);
  return provided.length === configured.length && timingSafeEqual(provided, configured);
}

export function allow(...roles) {
  return (req, res, next) => {
    check(roles.includes(req.user.role), 403, 'You do not have permission for this action.');
    next();
  };
}
export function publicUser(u) {
  const { id, name, email, role, rollNo, teacher, active, changeRequired } = u;
  return { id, name, email, role, rollNo, teacher, active, changeRequired, demoAccount: isSeedDemoAccount(u) };
}
