import 'dotenv/config';
import mongoose from 'mongoose';
import { connect } from './models.js';
import { createApp } from './app.js';

const app = createApp({
  secret: process.env.JWT_SECRET,
  accountActionSecret: process.env.ADMIN_ACTION_SECRET,
  production: process.env.NODE_ENV === 'production',
  demoPasswordLock: process.env.DEMO_PASSWORD_LOCK === 'true',
  allowAdminCreation: process.env.ALLOW_ADMIN_CREATION === 'true'
});
const host = process.env.HOST || '127.0.0.1';
if (process.env.TRUST_PROXY_HOPS === '1') app.set('trust proxy', 1);
const port = Number(process.env.PORT || 5000);
try {
  await connect(process.env.MONGODB_URI);
  app.listen(port, host, (error) => {
    if (error) {
      console.error('Cannot start the portal on port', port, error.code);
      mongoose.disconnect();
      process.exitCode = 1;
    } else {
      console.log('Portal API listening at http://' + host + ':' + port);
    }
  });
} catch {
  console.error('Check MONGODB_URI in .env and start MongoDB. For a local demo, use npm run demo.');
  await mongoose.disconnect();
  process.exitCode = 1;
}
