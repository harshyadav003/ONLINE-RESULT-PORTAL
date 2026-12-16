import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { startMongo } from '../scripts/mongo.js';
import { seedDemo, samplePdf } from '../scripts/fixtures.js';
import { connect, User } from '../server/models.js';
import { createApp } from '../server/app.js';

let mongo, server, url, student, other, admin, teacher, pdf;
const temp = 'Temporary123!';
const newPass = 'ChangedPass123!';

async function call(path, cookie, { method = 'GET', body, rev, expected = 200 } = {}) {
  const headers = { 'X-Portal-Request': '1' };
  if (cookie) headers.Cookie = cookie;
  if (rev !== undefined) headers['If-Match'] = '"' + rev + '"';
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const res = await fetch(url + path, { method, headers, body });
  const isPdf = res.headers.get('content-type') === 'application/pdf';
  const data = isPdf ? Buffer.from(await res.arrayBuffer()) : await res.json();
  assert.equal(res.status, expected, method + ' ' + path + ' ' + (data.message || res.status));
  assert.match(res.headers.get('cache-control'), /no-store/);
  return { data, cookie: res.headers.get('set-cookie')?.split(';')[0], headers: res.headers };
}
async function login(role, identifier, password = 'DemoPass123!', expected = 200) {
  const response = await call('/auth/login', null, { method: 'POST', expected, body: { role, identifier, password } });
  if (expected === 200) assert.match(response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  return response.cookie;
}
function form(overrides = {}, file = pdf) {
  const body = new FormData();
  for (const [key, val] of Object.entries({ rollNo: 'DEMO001', semester: '4', ...overrides }))
    body.set(key, val);
  if (file) body.set('pdf', new Blob([file], { type: 'application/pdf' }), 'sample.pdf');
  return body;
}
async function list(cookie) {
  return (await call('/results', cookie)).data.results;
}
async function add(user) {
  return (await call('/users', admin, {
    method: 'POST', body: { ...user, password: temp }, expected: 201
  })).data.user;
}
before(async () => {
  mongo = await startMongo();
  await connect(mongo.getUri('orp_test'));
  await seedDemo();
  const app = createApp({ secret: randomBytes(48).toString('hex') });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = 'http://127.0.0.1:' + server.address().port + '/api';
  student = await login('student', 'demo001');
  other = await login('student', 'student2@demo.test');
  admin = await login('admin', 'admin@demo.test');
  teacher = await login('teacher', 'teacher@demo.test');
  pdf = await samplePdf('DEMO001', 4);
});
after(async () => {
  server?.close();
  await mongoose.disconnect();
  await mongo?.stop();
});

test('Routes require a session, a correct role and a same-origin write header', async () => {
  await call('/results', null, { expected: 401 });
  await login('teacher', 'admin@demo.test', 'DemoPass123!', 401);
  await login('student', 'DEMO001', 'wrong password', 401);
  await call('/users', teacher, { expected: 403 });
  await call('/roster', student, { expected: 403 });
  await call('/results', student, { method: 'POST', body: form(), expected: 403 });
  const missing = await fetch(url + '/auth/logout', { method: 'POST', headers: { Cookie: student } });
  assert.equal(missing.status, 403);
  const users = (await call('/users', admin)).data.users;
  assert.equal(users.some(u => 'passwordHash' in u), false);
  assert.match((await User.findOne().select('+passwordHash')).passwordHash, /^\$2/);
});

test('A known PDF ID cannot expose another student’s record or an unpublished result', async () => {
  const rows = await list(student);
  assert.deepEqual(rows.map(r => r.semester), [3, 2, 1]);
  assert.ok(rows.every(r => !r.pdf && !r.uploadedBy && !r.student && !('sgpa' in r) && !('cgpa' in r)));
  const path = '/results/' + rows[0]._id + '/pdf';
  await call(path, other, { expected: 404 });
  await call(path, null, { expected: 401 });
  assert.deepEqual((await call('/results?rollNo=DEMO001', other)).data.results, []);
  const pending = (await list(admin)).find(r => r.status === 'pending');
  await call('/results/' + pending._id + '/pdf', other, { expected: 404 });
  const download = await call(path, student);
  assert.deepEqual(download.data, await samplePdf('DEMO001', 3));
  assert.match(download.headers.get('content-disposition'), /^attachment/);
});

test('PDF validation, semester range and duplicate semesters are enforced', async () => {
  for (const body of [form({}, null), form({}, 'wrong'), form({ semester: 13 }),
    form({ semester: '1.5' }), form({}, Buffer.alloc(8388609))]) {
    await call('/results', teacher, { method: 'POST', body, expected: 400 });
  }
  await call('/results', teacher, { method: 'POST', body: form({ semester: 3 }), expected: 409 });
});

test('Teacher upload, return, correction, admin review, publication and immutable download', async () => {
  const original = await samplePdf('DEMO001', 3);
  const uploaded = await call('/results', teacher, { method: 'POST', body: form({}, original), expected: 201 });
  const path = '/results/' + uploaded.data.id;
  await call(path + '/pdf', student, { expected: 404 });
  await call(path + '/publish', teacher, { method: 'PATCH', rev: 0, expected: 403 });
  await call(path + '/return', admin, { method: 'PATCH', rev: 0, body: { feedback: 'Check PDF' } });
  const returned = (await list(teacher)).find(r => r._id === uploaded.data.id);
  assert.equal(returned.feedback, 'Check PDF');
  await call(path + '/publish', admin, { method: 'PATCH', rev: 1, expected: 409 });
  await call(path, teacher, { method: 'PATCH', rev: 1, body: form() });
  await call(path + '/pdf', admin, { rev: 0, expected: 404 });
  await call(path + '/publish', admin, { method: 'PATCH', rev: 0, expected: 409 });
  await call(path + '/publish', admin, { method: 'PATCH', expected: 428 });
  await call(path + '/publish', admin, { method: 'PATCH', rev: 2 });
  const latest = (await list(student))[0];
  assert.equal('sgpa' in latest, false);
  assert.equal('cgpa' in latest, false);
  assert.equal(latest.semester, 4);
  assert.deepEqual((await call(path + '/pdf', student)).data, pdf);
  await call(path + '/pdf', other, { expected: 404 });
  await call(path, teacher, { method: 'PATCH', rev: 3, body: form(), expected: 409 });
  await call(path, admin, { method: 'DELETE', rev: 3, expected: 409 });
});

test('New accounts, password changes, teacher assignments, deactivation and session revocation', async () => {
  const another = await add({ name: 'Other Teacher', role: 'teacher', email: 'new@demo.test' });
  const freshStudent = await add({ name: 'New Student', role: 'student', email: 'newstudent@demo.test',
    rollNo: 'DEMO003', teacher: another.id });
  const first = await login('teacher', another.email, temp);
  await call('/results', first, { expected: 403 });
  const changed = await call('/auth/password', first, { method: 'POST', body: { current: temp, password: newPass } });
  const assigned = changed.cookie;
  await call('/auth/me', first, { expected: 401 });
  assert.deepEqual((await call('/roster', assigned)).data.students.map(s => s.rollNo), ['DEMO003']);
  await call('/results', assigned, { method: 'POST', body: form({ semester: 5 }), expected: 404 });
  assert.deepEqual(await list(assigned), []);
  await call('/results/' + (await list(teacher))[0]._id + '/pdf', assigned, { expected: 404 });
  const path = '/users/' + freshStudent.id;
  await call(path, admin, { method: 'PATCH', body: { teacher: '' } });
  assert.deepEqual((await call('/roster', assigned)).data.students, []);
  await call('/users/' + another.id, admin, { method: 'PATCH', body: { active: false } });
  await call('/auth/me', assigned, { expected: 401 });
  await login('teacher', another.email, newPass, 401);
  const s = await login('student', 'DEMO003', temp);
  await call(path, admin, { method: 'PATCH', body: { password: 'ResetPass123!' } });
  await call('/auth/me', s, { expected: 401 });
  const reset = await login('student', 'DEMO003', 'ResetPass123!');
  await call('/auth/logout', reset, { method: 'POST' });
  await call('/auth/me', reset, { expected: 401 });
});

test('Admin can upload, replace a PDF, and remove an unpublished upload', async () => {
  const upload = await call('/results', admin, { method: 'POST', body: form({ semester: 5 }), expected: 201 });
  const path = '/results/' + upload.data.id;
  await call(path, admin, { method: 'PATCH', rev: 0, body: form({}, null), expected: 400 });
  const replacement = await samplePdf('DEMO001', 3);
  await call(path, admin, { method: 'PATCH', rev: 0, body: form({}, replacement) });
  assert.deepEqual((await call(path + '/pdf', admin)).data, replacement);
  await call(path + '/pdf', teacher, { expected: 404 });
  await call(path, admin, { method: 'DELETE', rev: 1 });
  await call(path + '/pdf', admin, { expected: 404 });
});

test('Review preview only returns the selected revision to authorized staff', async () => {
  const row = (await list(admin)).find(r => r.student.rollNo === 'DEMO001' && r.semester === 3);
  const path = '/results/' + row._id + '/pdf';
  const preview = await call(path, admin, { rev: row.__v });
  assert.deepEqual(preview.data, await samplePdf('DEMO001', 3));
  assert.equal(preview.headers.get('x-content-type-options'), 'nosniff');
  assert.match(preview.headers.get('content-security-policy'), /sandbox/);
  await call(path, admin, { rev: row.__v + 1, expected: 404 });
  await call(path, other, { rev: row.__v, expected: 404 });
});

test('Signing out revokes the previous cookie for list and PDF requests', async () => {
  const cookie = await login('student', 'DEMO001');
  const row = (await list(cookie))[0];
  await call('/auth/logout', cookie, { method: 'POST' });
  await call('/results', cookie, { expected: 401 });
  await call('/results/' + row._id + '/pdf', cookie, { expected: 401 });
});
