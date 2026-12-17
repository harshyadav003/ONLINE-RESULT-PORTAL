import { initialPassword } from '../server/credentials.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { startMongo } from '../scripts/mongo.js';
import { seedDemo, samplePdf } from '../scripts/fixtures.js';
import { connect, Result, User } from '../server/models.js';
import { createApp } from '../server/app.js';

let mongo, server, readOnlyServer, ownerServer, url, readOnlyUrl, ownerUrl, secret, student, other, admin, teacher, pdf;
const temp = 'Temporary123!';
const newPass = 'ChangedPass123!';

async function callAt(baseUrl, path, cookie, { method = 'GET', body, rev, expected = 200 } = {}) {
  const headers = { 'X-Portal-Request': '1' };
  if (cookie) headers.Cookie = cookie;
  if (rev !== undefined) headers['If-Match'] = '"' + rev + '"';
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const res = await fetch(baseUrl + path, { method, headers, body });
  const isPdf = res.headers.get('content-type') === 'application/pdf';
  const data = isPdf ? Buffer.from(await res.arrayBuffer()) : await res.json();
  assert.equal(res.status, expected, method + ' ' + path + ' ' + (data.message || res.status));
  assert.match(res.headers.get('cache-control'), /no-store/);
  return { data, cookie: res.headers.get('set-cookie')?.split(';')[0], headers: res.headers };
}
async function call(path, cookie, options) { return callAt(url, path, cookie, options); }
async function login(role, identifier, password = 'DemoPass123!', expected = 200) {
  const response = await call('/auth/login', null, { method: 'POST', expected, body: { role, identifier, password } });
  if (expected === 200) assert.match(response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  return response.cookie;
}
async function loginAt(baseUrl, role, identifier, password = 'DemoPass123!', expected = 200) {
  const response = await callAt(baseUrl, '/auth/login', null,
    { method: 'POST', expected, body: { role, identifier, password } });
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
const actionSecret = 'TestOnlyAccountActionSecret2026-Long';

before(async () => {
  mongo = await startMongo();
  await connect(mongo.getUri('orp_test'));
  await seedDemo({ includeSecondStudent: true });
  secret = randomBytes(48).toString('hex');
  const app = createApp({ secret, accountActionSecret: actionSecret });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = 'http://127.0.0.1:' + server.address().port + '/api';
  const publicDemoApp = createApp({ secret, demoPasswordLock: true, allowAdminCreation: true, accountActionSecret: actionSecret });
  readOnlyServer = publicDemoApp.listen(0, '127.0.0.1');
  await once(readOnlyServer, 'listening');
  readOnlyUrl = 'http://127.0.0.1:' + readOnlyServer.address().port + '/api';
  const ownerApp = createApp({ secret, allowAdminCreation: true, accountActionSecret: actionSecret });
  ownerServer = ownerApp.listen(0, '127.0.0.1');
  await once(ownerServer, 'listening');
  ownerUrl = 'http://127.0.0.1:' + ownerServer.address().port + '/api';
  student = await login('student', 'demo001');
  other = await login('student', 'student2@demo.test');
  admin = await login('admin', 'admin@demo.test');
  teacher = await login('teacher', 'teacher@demo.test');
  pdf = await samplePdf('DEMO001', 4);
});
after(async () => {
  server?.close();
  readOnlyServer?.close();
  ownerServer?.close();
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

test('Public demo keeps every workflow working and locks password changes only for seeded demo accounts', async () => {
  const health = await callAt(readOnlyUrl, '/health', null);
  assert.equal(health.data.demoPasswordLock, true);
  assert.equal(health.data.allowAdminCreation, false);
  assert.equal(health.data.demo, false);

  const demoAdmin = await loginAt(readOnlyUrl, 'admin', 'admin@demo.test');
  let demoTeacher = await loginAt(readOnlyUrl, 'teacher', 'teacher@demo.test');
  let demoStudent = await loginAt(readOnlyUrl, 'student', 'DEMO001');
  const users = (await callAt(readOnlyUrl, '/users', demoAdmin)).data.users;
  assert.equal(users.length, await User.countDocuments());
  assert.ok(users.filter(u => u.demoAccount).length >= 3);
  const published = (await callAt(readOnlyUrl, '/results', demoStudent)).data.results;
  assert.ok(published.length > 0);
  const publishedRow = published[0];
  await callAt(readOnlyUrl, '/results/' + publishedRow._id + '/pdf', demoStudent);

  const studentChanged = await callAt(readOnlyUrl, '/auth/password', demoStudent, {
    method: 'POST', body: { current: 'DemoPass123!', password: newPass }
  });
  demoStudent = studentChanged.cookie;
  const studentRestored = await callAt(readOnlyUrl, '/auth/password', demoStudent, {
    method: 'POST', body: { current: newPass, password: 'DemoPass123!' }
  });
  demoStudent = studentRestored.cookie;
  student = demoStudent;

  const teacherChanged = await callAt(readOnlyUrl, '/auth/password', demoTeacher, {
    method: 'POST', body: { current: 'DemoPass123!', password: newPass }
  });
  demoTeacher = teacherChanged.cookie;
  const teacherRestored = await callAt(readOnlyUrl, '/auth/password', demoTeacher, {
    method: 'POST', body: { current: newPass, password: 'DemoPass123!' }
  });
  demoTeacher = teacherRestored.cookie;
  teacher = demoTeacher;
  await callAt(readOnlyUrl, '/auth/password', demoAdmin, {
    method: 'POST', body: { current: 'DemoPass123!', password: newPass }, expected: 403
  });
  await callAt(readOnlyUrl, '/users', demoAdmin, {
    method: 'POST', body: { name: 'Extra Admin', role: 'admin', email: 'extra-admin@demo.test' }, expected: 400
  });
  const seededAdmin = users.find(u => u.role === 'admin' && u.demoAccount);
  await callAt(readOnlyUrl, '/users/' + seededAdmin.id, demoAdmin,
    { method: 'PATCH', body: { active: false }, expected: 404 });
  let child, resultId;
  try {
    const created = await callAt(readOnlyUrl, '/users', demoAdmin, {
      method: 'POST', body: { name: 'Public Demo Child', role: 'student', email: 'public-child@demo.test', rollNo: 'PUBCHILD', password: temp }, expected: 201
    });
    child = created.data.user;
    await callAt(readOnlyUrl, '/users/' + child.id, demoAdmin, { method: 'PATCH', body: { active: false, actionKey: actionSecret } });
    await callAt(readOnlyUrl, '/users/' + child.id, demoAdmin, { method: 'PATCH', body: { active: true, actionKey: actionSecret } });
    const childPassword = initialPassword({ role: 'student', rollNo: 'PUBCHILD', email: 'public-child@demo.test', name: 'Public Demo Child' });
    const childLogin = await loginAt(readOnlyUrl, 'student', 'PUBCHILD', childPassword);
    assert.equal((await callAt(readOnlyUrl, '/auth/me', childLogin)).data.user.changeRequired, true);
    const changed = await callAt(readOnlyUrl, '/auth/password', childLogin, {
      method: 'POST', body: { current: childPassword, password: newPass }
    });
    assert.equal(changed.data.user.changeRequired, false);
    await callAt(readOnlyUrl, '/auth/me', childLogin, { expected: 401 });
    await loginAt(readOnlyUrl, 'student', 'PUBCHILD', newPass);
    const upload = await callAt(readOnlyUrl, '/results', demoTeacher, { method: 'POST', body: form({ semester: 10 }), expected: 201 });
    resultId = upload.data.id;
    const pending = (await callAt(readOnlyUrl, '/results', demoAdmin)).data.results.find(r => r._id === resultId);
    await callAt(readOnlyUrl, '/results/' + resultId + '/publish', demoAdmin,
      { method: 'PATCH', body: {}, rev: pending.__v });
    assert.ok((await callAt(readOnlyUrl, '/results', demoStudent)).data.results.some(r => r.semester === 10));
  } finally {
    if (child) await User.deleteOne({ _id: child.id });
    if (resultId) await Result.deleteOne({ _id: resultId });
  }

  const ownerStatus = await callAt(ownerUrl, '/health', null);
  assert.equal(ownerStatus.data.allowAdminCreation, true);
  const ownerAdmin = await loginAt(ownerUrl, 'admin', 'admin@demo.test');
  const createdAdmin = await callAt(ownerUrl, '/users', ownerAdmin, {
    method: 'POST', body: { name: 'Owner Admin Two', role: 'admin', email: 'owner2@private.test' }, expected: 201
  });
  const secondAdmin = createdAdmin.data.user;
  try {
    const starterPassword = initialPassword(secondAdmin);
    const secondAdminCookie = await loginAt(ownerUrl, 'admin', secondAdmin.email, starterPassword);
    assert.equal((await callAt(ownerUrl, '/auth/me', secondAdminCookie)).data.user.changeRequired, true);
    await callAt(ownerUrl, '/auth/password', secondAdminCookie, {
      method: 'POST', body: { current: starterPassword, password: newPass }, expected: 403
    });
    await callAt(ownerUrl, '/auth/password', secondAdminCookie, {
      method: 'POST', body: { current: starterPassword, password: newPass, actionKey: 'wrong' }, expected: 403
    });
    const changed = await callAt(ownerUrl, '/auth/password', secondAdminCookie, {
      method: 'POST', body: { current: starterPassword, password: newPass, actionKey: actionSecret }
    });
    assert.equal(changed.data.user.changeRequired, false);
    await callAt(ownerUrl, '/users/' + secondAdmin.id, changed.cookie,
      { method: 'PATCH', body: { active: false }, expected: 400 });
    await loginAt(ownerUrl, 'admin', secondAdmin.email, newPass);
    await callAt(ownerUrl, '/users/' + secondAdmin.id, ownerAdmin,
      { method: 'PATCH', body: { active: false }, expected: 403 });
    await callAt(ownerUrl, '/users/' + secondAdmin.id, ownerAdmin,
      { method: 'PATCH', body: { active: false, actionKey: 'wrong' }, expected: 403 });
    await callAt(ownerUrl, '/users/' + secondAdmin.id, ownerAdmin,
      { method: 'PATCH', body: { active: false, actionKey: actionSecret } });
    await callAt(ownerUrl, '/users/' + secondAdmin.id, ownerAdmin,
      { method: 'PATCH', body: { active: true, actionKey: actionSecret } });
    await callAt(ownerUrl, '/users/' + secondAdmin.id, ownerAdmin,
      { method: 'PATCH', body: { resetPassword: true }, expected: 403 });
    await callAt(ownerUrl, '/users/' + secondAdmin.id, ownerAdmin,
      { method: 'PATCH', body: { resetPassword: true, actionKey: 'wrong' }, expected: 403 });
    await callAt(ownerUrl, '/users/' + secondAdmin.id, ownerAdmin,
      { method: 'PATCH', body: { resetPassword: true, actionKey: actionSecret } });
    const resetCookie = await loginAt(ownerUrl, 'admin', secondAdmin.email, starterPassword);
    assert.equal((await callAt(ownerUrl, '/auth/me', resetCookie)).data.user.changeRequired, true);
    await callAt(ownerUrl, '/auth/password', resetCookie, {
      method: 'POST', body: { current: starterPassword, password: newPass, actionKey: actionSecret }
    });
    await loginAt(ownerUrl, 'admin', secondAdmin.email, newPass);
  } finally {
    await User.deleteOne({ _id: secondAdmin.id });
  }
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
  const first = await login('teacher', another.email, initialPassword(another));
  await call('/results', first, { expected: 403 });
  const changed = await call('/auth/password', first, { method: 'POST', body: { current: initialPassword(another), password: newPass } });
  const assigned = changed.cookie;
  await call('/auth/me', first, { expected: 401 });
  assert.deepEqual((await call('/roster', assigned)).data.students.map(s => s.rollNo), ['DEMO003']);
  await call('/results', assigned, { method: 'POST', body: form({ semester: 5 }), expected: 404 });
  assert.deepEqual(await list(assigned), []);
  await call('/results/' + (await list(teacher))[0]._id + '/pdf', assigned, { expected: 404 });
  const path = '/users/' + freshStudent.id;
  await call(path, admin, { method: 'PATCH', body: { teacher: '' } });
  assert.deepEqual((await call('/roster', assigned)).data.students, []);
  await call('/users/' + another.id, admin, { method: 'PATCH', body: { active: false, actionKey: actionSecret } });
  await call('/auth/me', assigned, { expected: 401 });
  await login('teacher', another.email, newPass, 401);
  const s = await login('student', 'DEMO003', initialPassword(freshStudent));
  await call(path, admin, { method: 'PATCH', body: { resetPassword: true } });
  await call('/auth/me', s, { expected: 401 });
  const reset = await login('student', 'DEMO003', initialPassword(freshStudent));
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

function batch(file, token, extra = {}) {
  const body = new FormData();
  body.append('file', new Blob([file]), typeof file === 'string' ? 'students.csv' : 'marksheets.zip');
  if (token) body.append('confirm', token);
  for (const [k,v] of Object.entries(extra)) body.append(k, v);
  return body;
}
const postBatch = (path, cookie, body, expected=200) =>
  call('/bulk/' + path, cookie, { method: 'POST', body, expected }).then(r => r.data);

test('Admin CSV preview is read-only, rejects duplicates and issues distinct temporary credentials', async () => {
  const input = 'rollNo,name,email\nB101,"Test, One",one@example.test\nB102,Test Two,two@example.test';
  await postBatch('students', teacher, batch(input), 403);
  const repeated = await postBatch('students', admin, batch(input+'\nb101,Duplicate,three@example.test'));
  assert.equal(repeated.rows.filter(r=>r.error).length, 2);
  await postBatch('students', admin, batch(input, repeated.token), 409);
  const plan = await postBatch('students', admin, batch(input));
  assert.equal(plan.rows[0].name, 'Test, One');
  assert.equal(await User.countDocuments({rollNo:'B101'}), 0);
  const result = await postBatch('students', admin, batch(input, plan.token));
  assert.ok(result.outcomes.every(r=>r.ok && r.password));
  assert.notEqual(result.outcomes[0].password, result.outcomes[1].password);
  const cookie = await login('student','B101',result.outcomes[0].password);
  await call('/results', cookie, {expected:403});
  assert.ok((await postBatch('students',admin,batch(input,plan.token))).outcomes.every(r=>!r.ok));
});

const batchId = '0e2bbc81-a198-41fd-b9d4-3b5ad512b129';
function files(entries,semester=8) {
  const body = new FormData();
  body.set('batch',batchId);
  body.set('semester',String(semester));
  for (const [file,data] of entries) body.append('pdf',new Blob([data],{type:'application/pdf'}),file);
  return body;
}
test('Roster, duplicate, malformed and invalid PDF checks apply on the server', async () => {
  for (const name of ['../test.pdf','one.txt']) await postBatch('plan',teacher,{semester:8,files:[name]},400);
  const invalid = await postBatch('results',teacher,files([['B101.pdf',pdf],['NONE.pdf',pdf],['DEMO001.pdf',Buffer.from('invalid')]]));
  assert.ok(invalid.outcomes.every(r=>!r.ok));
  const dup = await postBatch('results',teacher,files([['demo001.pdf',pdf],['DEMO001.pdf',pdf]]));
  assert.ok(dup.outcomes.every(r=>!r.ok));
  await postBatch('results',await login('student','DEMO001'),files([['DEMO001.pdf',pdf]]),403);
});

test('Batch upload stays private until admin confirmation and rejects stale and repeated publication', async () => {
  const entries = [['DEMO001.pdf',pdf],['DEMO002.pdf',await samplePdf('DEMO002',1)]];
  const preview = await postBatch('plan',teacher,{semester:8,files:entries.map(([name])=>name)});
  assert.ok(preview.rows.every(r=>!r.error));
  const written = await postBatch('results',teacher,files(entries));
  assert.equal(written.outcomes.filter(r=>r.ok).length,2);
  const items = (await list(admin)).filter(r=>r.semester===8).map(r=>({id:r._id,rev:r.__v}));
  assert.equal(items.length,2);
  const user = await login('student','DEMO001');
  assert.ok(!(await list(user)).some(r=>r.semester===8));
  await postBatch('publish', teacher, {items,verified:true},403);
  await postBatch('publish', admin, {items},400);
  await postBatch('publish', admin, {items:[items[0],{...items[1],rev:55}],verified:true},409);
  const published = await postBatch('publish',admin,{items,verified:true});
  assert.ok(published.outcomes.every(r=>r.ok));
  assert.equal((await list(user)).filter(r=>r.semester===8).length,1);
  await postBatch('publish',admin,{items,verified:true},409);
});

test('CSV accepts 500 and rejects 501. A confirmation only writes the requested slice.',async()=>{
  const input = n => 'rollNo,name,email\n'+Array.from({length:n},(_,i)=>'X'+i+',Demo '+i+',x'+i+'@example.test').join('\n');
  await postBatch('students',admin,batch(input(501)),400);
  const plan=await postBatch('students',admin,batch(input(500)));
  assert.equal(plan.rows.length,500);
  const csv = input(11);
  const {token}=await postBatch('students',admin,batch(csv));
  const last=await postBatch('students',admin,batch(csv,token,{offset:10}));
  assert.equal(last.outcomes.length,1);
  assert.equal(last.outcomes[0].rollNo,'X10');
  assert.equal(await User.countDocuments({rollNo:'X0'}),0);
});

test('400 students in one semester: match, submit, review, publish and isolate',async()=>{
  const owner = await User.findOne({email:'teacher@demo.test'}).select('+passwordHash');
  const students = Array.from({length:400},(_,i)=>({rollNo:'S'+(1000+i),name:'Demo '+i,
    email:'s'+i+'@example.test',role:'student',teacher:owner.id,passwordHash:owner.passwordHash}));
  await User.insertMany(students);
  const names=students.map(s=>s.rollNo+'.pdf');
  await postBatch('plan',teacher,{files:Array(501).fill('S1000.pdf'),semester:9},400);
  const {rows}=await postBatch('plan',teacher,{files:names,semester:9});
  assert.equal(rows.filter(r=>!r.error).length,400);
  for(let i=0;i<400;i+=20){
    const data=await postBatch('results',teacher,files(names.slice(i,i+20).map(name=>[name,pdf]),9));
    assert.equal(data.outcomes.filter(x=>x.ok).length,20);
  }
  const items=(await list(admin)).filter(r=>r.batch===batchId && r.semester===9).map(r=>({id:r._id,rev:r.__v}));
  assert.equal(items.length,400);
  const login1=await login('student','S1000');
  assert.equal((await list(login1)).length,0);
  for(let i=0;i<400;i+=20){
    const data=await postBatch('publish',admin,{items:items.slice(i,i+20),verified:true});
    assert.equal(data.outcomes.filter(x=>x.ok).length,20);
  }
  assert.equal((await list(login1)).length,1);
  assert.equal((await list(admin)).filter(r=>r.semester===9 && r.status==='published').length,400);
});
