import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export const passwordPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/;
export const hashPassword = password => bcrypt.hash(password, 12);
export const verifyPassword = (password, hash) => bcrypt.compare(password, hash);
export const hashToken = token => crypto.createHash('sha256').update(token).digest('hex');

export function createAccessToken(user) {
  return jwt.sign({ role: user.role }, config.accessSecret, {
    subject: String(user._id), issuer: 'internly-api', audience: 'internly-web', expiresIn: config.accessTtl
  });
}

export function createRefreshToken(user) {
  return jwt.sign({ type: 'refresh', nonce: crypto.randomUUID() }, config.refreshSecret, {
    subject: String(user._id), issuer: 'internly-api', audience: 'internly-web',
    expiresIn: `${config.refreshDays}d`
  });
}

export const refreshCookieOptions = {
  httpOnly: true, secure: config.isProduction, sameSite: 'strict',
  maxAge: config.refreshDays * 24 * 60 * 60 * 1000, path: '/api'
};

export const studentRefreshCookie = 'internly_student_refresh';
export const adminRefreshCookie = 'internly_admin_refresh';
