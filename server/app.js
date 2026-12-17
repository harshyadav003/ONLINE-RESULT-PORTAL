import bulk from './bulk.js';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import multer from 'multer';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { authRouter } from './auth.js';
import users from './users.js';
import results from './results.js';

export function createApp({ secret, production = false, demo = false, demoPasswordLock = false, allowAdminCreation = false,
  accountActionSecret = '',
  bulkEnabled = !production || process.env.BULK_ENABLED === 'true' }) {
  if (!secret || secret.length < 32 || secret.startsWith('replace_with')) {
    throw new Error('Set a random JWT_SECRET with at least 32 characters in .env.');
  }
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet(production ? {} : {
    strictTransportSecurity: false,
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } }
  }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    // The UI is same-origin. Cross-origin forms cannot set this custom header.
    if (!['GET', 'HEAD'].includes(req.method) &&
        (req.get('X-Portal-Request') !== '1' || req.get('Sec-Fetch-Site') === 'cross-site')) {
      return res.status(403).json({ message: 'Use the portal to submit this request.' });
    }
    next();
  });
  app.use('/api/bulk/plan', express.json({ limit: '48kb' }));
  app.use(express.json({ limit: '16kb' }));
  app.use(cookieParser());
  const canCreateAdmins = Boolean(allowAdminCreation && !demoPasswordLock);
  app.get('/api/health', (req, res) => res.status(mongoose.connection.readyState === 1 ? 200 : 503)
    .json({ ready: mongoose.connection.readyState === 1, demo, bulkEnabled, demoPasswordLock, allowAdminCreation: canCreateAdmins }));
  app.use('/api', authRouter({ secret, production, demoPasswordLock, accountActionSecret }));
  if (bulkEnabled) app.use('/api/bulk', bulk);
  app.use('/api', users({ allowAdminCreation: canCreateAdmins, accountActionSecret }));
  app.use('/api/results', results);
  app.use('/api', (req, res) => res.status(404).json({ message: 'API route not found.' }));
  app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))));

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const fail = (status, message) => res.status(status).json({ message });
    if (err.clientStatus) return fail(err.clientStatus, err.message);
    if (err.code === 11000) return fail(409, err.keyPattern?.semester
      ? 'This student already has a result for that semester.'
      : 'An account already uses that email or roll number.');
    if (err instanceof multer.MulterError || /Multipart:|Unexpected end of form/.test(err.message))
      return fail(400, 'Upload a single PDF up to 8 MB.');
    if (err.name === 'ValidationError' || err.status === 400) return fail(400, 'Invalid input.');
    if (err.status === 413) return fail(413, 'Request too large.');
    console.error('Server error', err.name, err.code || '');
    return fail(500, 'Unable to complete the request. Please retry.');
  });
  return app;
}
