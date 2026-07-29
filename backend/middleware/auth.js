import jwt from 'jsonwebtoken';
import { User } from '../models.js';
import { config } from '../config.js';
import { fail } from '../utils/http.js';

export async function authenticateUser(req, res, next) {
  const value = req.get('authorization') || '';
  const token = value.startsWith('Bearer ') ? value.slice(7) : null;
  if (!token) return fail(res, 401, 'AUTH_REQUIRED', 'Authentication is required.');
  try {
    const payload = jwt.verify(token, config.accessSecret, { issuer: 'internly-api', audience: 'internly-web' });
    const user = await User.findById(payload.sub);
    if (!user || !user.isActive) return fail(res, 401, 'AUTH_INVALID', 'Authentication is invalid.');
    req.user = user;
    next();
  } catch {
    return fail(res, 401, 'AUTH_INVALID', 'Authentication is invalid or expired.');
  }
}

const requireRole = roles => (req, res, next) => roles.includes(req.user?.role)
  ? next()
  : fail(res, 403, 'FORBIDDEN', 'You do not have permission to access this resource.');

export const requireStudent = requireRole(['student']);
export const requireAdmin = requireRole(['admin', 'super_admin']);
export const requireSuperAdmin = requireRole(['super_admin']);
