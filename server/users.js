import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { User, Result } from './models.js';
import { clean, check, idOK, allow, publicUser, validEmail, validPassword, passwordHint } from './helpers.js';

const users = Router();

async function teacherId(value) {
  if (value === '' || value === undefined || value === null) return null;
  check(idOK(value) && await User.exists({ _id: value, role: 'teacher', active: true }),
    400, 'Choose an active teacher.');
  return value;
}

users.get('/roster', allow('admin', 'teacher'), async (req, res) => {
  const scope = req.user.role === 'teacher' ? { teacher: req.user._id } : {};
  const students = await User.find({ role: 'student', active: true, ...scope })
    .select('name rollNo -_id').sort({ rollNo: 1 });
  res.json({ students });
});

users.use('/users', allow('admin'));
users.get('/users', async (req, res) => {
  const list = await User.find().sort({ name: 1 });
  res.json({ users: list.map(publicUser) });
});

users.post('/users', async (req, res) => {
  const { password, role, teacher } = req.body || {};
  const name = clean(req.body?.name);
  const email = clean(req.body?.email).toLowerCase();
  const rollNo = clean(req.body?.rollNo).toUpperCase();
  check(['student', 'teacher'].includes(role) && name && name.length <= 100 && validEmail(email),
    400, 'Provide a name, role and valid email.');
  check(validPassword(password), 400, passwordHint);
  const details = {};
  if (role === 'student') {
    check(/^[A-Z0-9-]{2,40}$/.test(rollNo), 400, 'Use 2–40 letters, numbers or hyphens for roll number.');
    details.rollNo = rollNo;
    details.teacher = await teacherId(teacher);
  }
  const user = await User.create({
    name, email, role, ...details, passwordHash: await bcrypt.hash(password, 12), changeRequired: true
  });
  res.status(201).json({ user: publicUser(user) });
});

users.patch('/users/:id', async (req, res) => {
  const target = idOK(req.params.id) && await User.findById(req.params.id);
  check(target && target.role !== 'admin', 404, 'Account not found.');
  const { active, password, teacher } = req.body || {};
  const changes = {};
  if (typeof active === 'boolean') changes.active = active;
  if (password !== undefined) {
    check(validPassword(password), 400, passwordHint);
    changes.passwordHash = await bcrypt.hash(password, 12);
    changes.changeRequired = true;
  }
  if (target.role === 'student' && teacher !== undefined && teacher !== String(target.teacher || '')) {
    const waiting = await Result.exists({ student: target.id, status: { $ne: 'published' } });
    check(!waiting, 409, 'Publish or remove unfinished results before changing this assignment.');
    changes.teacher = await teacherId(teacher);
  }
  check(Object.keys(changes).length, 400, 'No changes to save.');
  const saved = await User.findByIdAndUpdate(target.id, {
    $set: changes, $inc: { sessionVersion: 1 }
  }, { returnDocument: 'after', runValidators: true });
  res.json({ user: publicUser(saved) });
});
export default users;
