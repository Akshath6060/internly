import mongoose from 'mongoose';
import { config } from '../config.js';
import { User } from '../models.js';
import { hashPassword, passwordPattern } from '../services/authService.js';

const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error('Set ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD before running seed:admin.');
if (!passwordPattern.test(ADMIN_PASSWORD)) throw new Error('ADMIN_PASSWORD must meet the application password policy.');

await mongoose.connect(config.mongoUri);
const email = ADMIN_EMAIL.trim().toLowerCase();
const existing = await User.findOne({ email });
if (existing && !['admin', 'super_admin'].includes(existing.role)) throw new Error('That email belongs to a student account.');
await User.findOneAndUpdate({ email }, {
  fullName: ADMIN_NAME.trim(), email, passwordHash: await hashPassword(ADMIN_PASSWORD),
  role: existing?.role || 'admin', isActive: true
}, { upsert: true, runValidators: true });
console.log(`Admin account created or updated for ${email}. No password was written to source.`);
await mongoose.disconnect();
