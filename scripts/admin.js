import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { connect, User } from '../server/models.js';
import { clean, validEmail } from '../server/helpers.js';

const email = clean(process.argv[2]).toLowerCase();
const name = clean(process.argv[3]) || 'Portal administrator';
if (!validEmail(email)) throw new Error('Run npm run admin -- your-email "Full name"');
try {
  await connect(process.env.MONGODB_URI);
  if (await User.exists({ role: 'admin' })) throw new Error('An administrator already exists.');
  const temporary = randomBytes(18).toString('base64url');
  await User.create({ role: 'admin', name, email, passwordHash: await bcrypt.hash(temporary, 12), changeRequired: true });
  console.log('Initial administrator created. Change this temporary password on first login:', temporary);
} finally {
  await mongoose.disconnect();
}
