import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { createApp } from '../server/app.js';
import { connect } from '../server/models.js';
import { seedDemo } from './fixtures.js';
import { startMongo } from './mongo.js';

if (process.env.NODE_ENV === 'production') throw new Error('Use npm start for a configured server.');
if (!existsSync(new URL('../dist/index.html', import.meta.url))) {
  throw new Error('The prebuilt frontend is missing. Extract the full v2.1 ZIP including dist/.');
}
let mongo, server, stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  server?.close();
  await mongoose.disconnect();
  await mongo?.stop({ doCleanup: false });
}

try {
  const data = path.resolve(process.env.DEMO_DATA_DIR || '.demo-data');
  await mkdir(data, { recursive: true });
  console.log('Preparing local demo. MongoDB downloads once on first run.');
  mongo = await startMongo(data);
  await connect(mongo.getUri('orp_demo'));
  await seedDemo();
  const app = createApp({
    secret: randomBytes(48).toString('hex'),
    accountActionSecret: process.env.ADMIN_ACTION_SECRET,
    demo: true,
    demoPasswordLock: process.env.DEMO_PASSWORD_LOCK === 'true',
    allowAdminCreation: process.env.ALLOW_ADMIN_CREATION === 'true'
  });
  const port = Number(process.env.DEMO_PORT || 5173);
  server = app.listen(port, '127.0.0.1', async err => {
    if (err) {
      console.error('Cannot use port', port, err.code, 'Close the other server or change DEMO_PORT.');
      await stop();
      process.exitCode = 1;
      return;
    }
    console.log('Local demo at http://127.0.0.1:' + port + '   |   Ctrl+C to stop');
    console.log('Use fictional data only. Local changes persist in ' + data + '/');
  });
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} catch (error) {
  console.error(error.message);
  console.error('Check the first-run download and close other demo instances. If device policy restricts MongoDB, see README.md for setup with an approved database.');
  await stop();
  process.exitCode = 1;
}
