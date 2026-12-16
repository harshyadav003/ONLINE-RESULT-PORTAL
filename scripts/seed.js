import 'dotenv/config';
import mongoose from 'mongoose';
import { connect } from '../server/models.js';
import { seedDemo } from './fixtures.js';

if (process.env.NODE_ENV !== 'development') throw new Error('Seed only in development.');
try {
  await connect(process.env.MONGODB_URI);
  if (!mongoose.connection.name.endsWith('_dev')) throw new Error('Use a dedicated database ending in _dev.');
  await seedDemo();
} finally {
  await mongoose.disconnect();
}
