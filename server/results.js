import { Router } from 'express';
import multer from 'multer';
import { PDFDocument } from 'pdf-lib';
import { rateLimit } from 'express-rate-limit';
import { Result, User } from './models.js';
import { check, clean, idOK, allow } from './helpers.js';

const results = Router();
const staff = allow('admin', 'teacher');
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 2, parts: 4, fieldSize: 128 }
}).single('pdf');
const limitUploads = rateLimit({
  windowMs: 60_000, limit: 30, legacyHeaders: false, standardHeaders: 'draft-7',
  message: { message: 'Too many uploads. Please wait a minute.' }
});

export async function validatePdf(file) {
  check(file && file.mimetype === 'application/pdf' && /\.pdf$/i.test(file.originalname) &&
    file.buffer.subarray(0, 5).toString() === '%PDF-' &&
    file.buffer.subarray(-1024).includes('%%EOF'), 400, 'Attach a valid PDF up to 8 MB.');
  try {
    const pdf = await PDFDocument.load(file.buffer, { throwOnInvalidObject: true, updateMetadata: false });
    if (!pdf.getPageCount()) throw new Error();
  } catch {
    check(false, 400, 'Use a readable PDF with pages and no password.');
  }
  return file.buffer;
}
// Use the same database restrictions for the list, PDF and staff changes.
async function scope(user) {
  if (user.role === 'student') return { student: user._id, status: 'published' };
  if (user.role === 'teacher') {
    const students = await User.distinct('_id', { role: 'student', teacher: user._id });
    return { student: { $in: students }, uploadedBy: user._id };
  }
  check(user.role === 'admin', 403, 'Access denied.');
  return {};
}

// A review must apply to precisely the revision the reviewer saw.
function revision(req) {
  const value = req.get('If-Match');
  check(/^"\d{1,10}"$/.test(value || ''), 428, 'Refresh and select the result again.');
  return Number(value.slice(1, -1));
}
function ensureUpdated(row) {
  check(row, 409, 'This record has changed or is unavailable. Refresh and review it again.');
}

results.param('id', (req, res, next, id) => {
  check(idOK(id), 404, 'Result not found.');
  next();
});

results.get('/', async (req, res) => {
  const isStudent = req.user.role === 'student';
  const query = Result.find(await scope(req.user));
  if (isStudent) {
    query.select('semester __v').sort({ semester: -1 });
  } else {
    query.select('student semester status batch uploadedBy publishedAt feedback __v').populate('student', 'name rollNo').populate('uploadedBy', 'name').sort({ updatedAt: -1 });
  }
  res.json({ results: await query });
});

results.post('/', staff, limitUploads, upload, async (req, res) => {
  const rollNo = clean(req.body?.rollNo).toUpperCase();
  const sem = clean(req.body?.semester);
  check(rollNo && /^([1-9]|1[0-2])$/.test(sem), 400, 'Provide a roll number and semester (1–12).');
  const assignment = req.user.role === 'teacher' ? { teacher: req.user.id } : {};
  const student = await User.findOne({ rollNo, role: 'student', active: true, ...assignment });
  check(student, 404, 'Student not found in your active roster.');
  const result = await Result.create({
    student: student.id, semester: Number(sem),
    uploadedBy: req.user.id, pdf: await validatePdf(req.file)
  });
  res.status(201).json({ id: result.id, message: 'Result submitted for review.' });
});

const editable = { $in: ['pending', 'returned'] };
results.patch('/:id', staff, limitUploads, upload, async (req, res) => {
  const updates = { pdf: await validatePdf(req.file), status: 'pending' };
  const row = await Result.findOneAndUpdate({
    _id: req.params.id, ...await scope(req.user), status: editable, __v: revision(req)
  }, { $set: updates, $unset: { feedback: 1 }, $inc: { __v: 1 } }, { runValidators: true });
  ensureUpdated(row);
  res.json({ message: 'Updated result submitted for review.' });
});

results.patch('/:id/publish', allow('admin'), async (req, res) => {
  const row = await Result.findOneAndUpdate({
    _id: req.params.id, status: 'pending', __v: revision(req)
  }, {
    $set: { status: 'published', publishedBy: req.user.id, publishedAt: new Date() },
    $inc: { __v: 1 }
  });
  ensureUpdated(row);
  res.json({ message: 'Result published.' });
});

results.patch('/:id/return', allow('admin'), async (req, res) => {
  const feedback = clean(req.body?.feedback);
  check(feedback && feedback.length <= 300, 400, 'Enter a short correction note.');
  const row = await Result.findOneAndUpdate({
    _id: req.params.id, status: 'pending', __v: revision(req)
  }, { $set: { status: 'returned', feedback }, $inc: { __v: 1 } });
  ensureUpdated(row);
  res.json({ message: 'Result returned for correction.' });
});

results.delete('/:id', staff, async (req, res) => {
  const row = await Result.findOneAndDelete({
    _id: req.params.id, ...await scope(req.user), status: editable, __v: revision(req)
  });
  ensureUpdated(row);
  res.json({ message: 'Unpublished result removed.' });
});

results.get('/:id/pdf', async (req, res) => {
  const filter = { _id: req.params.id, ...await scope(req.user) };
  if (req.get('If-Match')) filter.__v = revision(req);
  const row = await Result.findOne(filter).select('semester +pdf');
  check(row, 404, 'Result unavailable. Refresh to see current results.');
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'attachment; filename="semester-' + row.semester + '-result.pdf"',
    'Content-Security-Policy': "sandbox; default-src 'none'"
  });
  res.send(row.pdf);
});

export default results;
