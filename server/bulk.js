import { Router } from 'express';
import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { parse } from 'csv-parse/sync';
import { allow, check, clean, idOK, validEmail } from './helpers.js';
import { Result, User } from './models.js';
import { validatePdf } from './results.js';
import { initialPassword } from './credentials.js';

const bulk = Router();
const MB = 1024 * 1024;
const rollPattern = /^[A-Z0-9-]{2,40}$/;
const upload = size => multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: size + 1, fields: 3, fieldSize: 128 }
}).single('file');

bulk.use(allow('admin', 'teacher'), rateLimit({
  windowMs: 60000, limit: 90, keyGenerator: req => req.user.id,
  message: { message: 'Too many batches. Retry in a minute.' }
}));

// Preview and commit use the same validation. Bind the preview to the file,
// destination and operator. Check current duplicates again on every slice.
async function finish(req, res, rows, destination, write) {
  const token = createHash('sha256').update(req.file.buffer)
    .update(JSON.stringify([req.user.id, destination])).digest('hex');
  if (!req.body.confirm) return res.json({ rows, token });
  const offset = Number(req.body.offset ?? 0);
  check(Number.isInteger(offset) && offset >= 0 && offset < rows.length && offset % 10 === 0, 400, 'Invalid offset.');
  check(token === req.body.confirm,
    409, 'Batch changed or invalid. Preview the file again.');
  const outcomes = [];
  for (const row of rows.slice(offset, offset + 10)) {
    const identifier = row.rollNo || row.email;
    if (row.error) {
      outcomes.push({ rollNo: identifier, ok: false, error: row.error });
      continue;
    }
    try {
      const extra = await write(row);
      outcomes.push({ rollNo: identifier, ok: true, ...extra });
    } catch (err) {
      outcomes.push({ rollNo: identifier, ok: false, error: err.code === 11000
        ? 'Already exists' : 'Check the current record before retrying' });
    }
  }
  res.json({ outcomes });
}

bulk.post('/students', allow('admin'), upload(512*1024), async (req, res) => {
  check(req.file && /\.csv$/i.test(req.file.originalname), 400, 'Choose a CSV file up to 512 KB.');
  let lines;
  try {
    lines = parse(new TextDecoder('utf-8', { fatal: true }).decode(req.file.buffer),
      { trim: true, skip_empty_lines: true, max_record_size: 1024 });
  } catch { check(false, 400, 'Use a UTF-8 CSV with three fields on every row.'); }
  const header = lines.shift();
  check(header?.length === 3 && header.join(',') === 'rollNo,name,email', 400, 'Expected header: rollNo,name,email');
  check(lines.length && lines.length <= 500, 400, 'Use 1–500 student rows per batch.');
  const id = clean(req.body.teacher);
  const teacher = id && idOK(id) && await User.findOne({ _id: id, role: 'teacher', active: true });
  check(!id || teacher, 400, 'Select an active teacher.');
  const rows = lines.map(([roll, name, email]) => ({
    rollNo: clean(roll).toUpperCase(), name: clean(name), email: clean(email).toLowerCase()
  }));
  const existing = await User.find({ $or: [
    { rollNo: { $in: rows.map(r => r.rollNo) } }, { email: { $in: rows.map(r => r.email) } }
  ] }).select('rollNo email');
  for (const r of rows) {
    const matches = u => u.rollNo === r.rollNo || u.email === r.email;
    if (!rollPattern.test(r.rollNo)) r.error = 'Invalid roll number';
    else if (!r.name || r.name.length > 100 || /[\r\n]/.test(r.name)) r.error = 'Invalid name';
    else if (!validEmail(r.email)) r.error = 'Invalid email';
    else if (rows.some(u => u !== r && matches(u))) r.error = 'Repeated roll number or email';
    else if (existing.some(matches)) r.error = 'Roll number or email already registered';
  }
  await finish(req, res, rows, id, async row => {
    const password = initialPassword({ role: 'student', ...row });
    const passwordHash = await bcrypt.hash(password, 12);
    await User.create({ ...row, role: 'student', teacher: id || null, changeRequired: true, passwordHash });
    return { password };
  });
});

bulk.post('/teachers', allow('admin'), upload(512*1024), async (req, res) => {
  check(req.file && /\.csv$/i.test(req.file.originalname), 400, 'Choose a CSV file up to 512 KB.');
  let lines;
  try {
    lines = parse(new TextDecoder('utf-8', { fatal: true }).decode(req.file.buffer),
      { trim: true, skip_empty_lines: true, max_record_size: 1024 });
  } catch { check(false, 400, 'Use a UTF-8 CSV with two fields on every row.'); }
  const header = lines.shift();
  check(header?.length === 2 && header.join(',') === 'name,email', 400, 'Expected header: name,email');
  check(lines.length && lines.length <= 500, 400, 'Use 1–500 teacher rows per batch.');
  const rows = lines.map(([name, email]) => ({ name: clean(name), email: clean(email).toLowerCase() }));
  const existing = await User.find({ email: { $in: rows.map(r => r.email) } }).select('email');
  for (const row of rows) {
    if (!row.name || row.name.length > 100 || /[\r\n]/.test(row.name)) row.error = 'Invalid name';
    else if (!validEmail(row.email)) row.error = 'Invalid email';
    else if (rows.some(other => other !== row && other.email === row.email)) row.error = 'Repeated email';
    else if (existing.some(user => user.email === row.email)) row.error = 'Email already registered';
  }
  await finish(req, res, rows, 'teachers', async row => {
    const password = initialPassword({ role: 'teacher', ...row });
    const passwordHash = await bcrypt.hash(password, 12);
    await User.create({ ...row, role: 'teacher', changeRequired: true, passwordHash });
    return { password };
  });
});

// Only filenames cross the network during ZIP preview. Verify the roster again
// on every write. Never accept a student ID supplied by the browser.
async function matchFiles(user, files, semester) {
  check(Number.isInteger(semester) && semester >= 1 && semester <= 12, 400, 'Choose semester 1–12.');
  check(Array.isArray(files) && files.length && files.length <= 500, 400, 'Select 1–500 PDFs.');
  const rolls = files.map(name => {
    check(typeof name === 'string' && /^[a-z0-9-]{2,40}\.pdf$/i.test(name), 400, 'Use ROLLNO.pdf filenames.');
    return name.slice(0,-4).toUpperCase();
  });
  const scope = user.role === 'teacher' ? {teacher:user.id} : {};
  const students = await User.find({...scope, role:'student',active:true,rollNo:{$in:rolls}}).select('name rollNo');
  const byRoll = new Map(students.map(u => [u.rollNo,u]));
  const existing = await Result.distinct('student',{student:{$in:students.map(u=>u.id)},semester});
  const taken = new Set(existing.map(String));
  return rolls.map((rollNo,i) => {
    const student = byRoll.get(rollNo);
    const row = {rollNo, name:student?.name, file:files[i], semester, student:student?.id};
    if (!student) row.error = 'Outside your active roster';
    else if (rolls.indexOf(rollNo) !== rolls.lastIndexOf(rollNo)) row.error = 'Repeated roll number';
    else if (taken.has(student.id)) row.error = 'Semester already exists';
    return row;
  });
}
bulk.post('/plan', async (req,res) => {
  const rows = await matchFiles(req.user, req.body?.files, Number(req.body?.semester));
  res.json({rows});
});

const pdfs = multer({ storage: multer.memoryStorage(), preservePath: true,
  limits:{files:20, fileSize:8*MB+1, fields:2, fieldSize:64} }).array('pdf',20);

// Bound memory before multer buffers the multipart request, including overhead.
let receiving = false;
function reserve(req,res,next) {
  const length = Number(req.get('content-length'));
  check(length > 0 && length <= 13*MB, 413, 'Send up to 12 MB of PDFs per request.');
  check(!receiving, 429, 'Another upload is running. Retry shortly.');
  receiving = true;
  res.once('close', () => { receiving = false; });
  next();
}
bulk.post('/results', reserve, pdfs, async (req,res) => {
  const semester = Number(req.body.semester);
  const batch = clean(req.body.batch);
  check(/^[a-f0-9-]{36}$/i.test(batch), 400, 'Missing batch ID.');
  const files = req.files || [];
  const rows = await matchFiles(req.user,files.map(f=>f.originalname),semester);
  const outcomes = [];
  for (const [i,row] of rows.entries()) {
    if (!row.error) {
      try {
        const pdf = await validatePdf(files[i]);
        const scope = req.user.role === 'teacher' ? {teacher:req.user.id} : {};
        const active = await User.exists({_id:row.student,active:true,role:'student',...scope});
        check(active,409,'Roster changed');
        await Result.create({student:row.student,semester,uploadedBy:req.user.id,pdf,batch});
      } catch (e) {
        row.error = e.clientStatus ? e.message : e.code === 11000 ? 'Semester already exists' : 'Check record before retrying';
      }
    }
    outcomes.push({rollNo:row.rollNo,ok:!row.error,error:row.error});
  }
  res.json({outcomes});
});

bulk.post('/publish', allow('admin'), async (req, res) => {
  const items = req.body?.items;
  check(req.body?.verified === true && Array.isArray(items) && items.length && items.length <= 20 &&
    items.every(item => idOK(item?.id) && Number.isSafeInteger(item.rev) && item.rev >= 0) &&
    new Set(items.map(i => i.id.toLowerCase())).size === items.length, 400, 'Confirm 1–20 distinct results.');
  const pending = await Result.find({ _id: { $in: items.map(i => i.id) }, status: 'pending' });
  check(items.every(i => pending.some(p => p.id === i.id && p.__v === i.rev)),
    409, 'Selection changed. Refresh and review again.');
  const outcomes = [];
  for (const { id, rev } of items) {
    try {
      const result = await Result.updateOne({ _id: id, status: 'pending', __v: rev },
        { $set: { status: 'published', publishedBy: req.user.id, publishedAt: new Date() }, $inc: { __v: 1 } });
      outcomes.push({ id, ok: result.modifiedCount === 1 });
    } catch { outcomes.push({ id, ok: false }); }
  }
  res.json({ outcomes });
});

bulk.use((err, req, res, next) => {
  if (!(err instanceof multer.MulterError)) return next(err);
  const csv = ['/students', '/teachers'].includes(req.path);
  res.status(400).json({ message: csv ? 'Use one CSV up to 512 KB.' : 'Use 1–20 PDFs up to 8 MB each per request.' });
});

export default bulk;
