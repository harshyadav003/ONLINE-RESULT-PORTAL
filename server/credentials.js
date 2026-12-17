// Predictable credentials are suitable only for fictional/demo accounts.
// Real student records should use unique private activation credentials.
const reverse = value => [...value].reverse().join('');
const normalized = value => value.normalize('NFKC').replace(/\s+/g, '').toUpperCase();

export function initialPassword({ role, rollNo, email, name }) {
  const identifier = role === 'student' ? rollNo : email.split('@')[0];
  return reverse(normalized(identifier)) + '@' + reverse(normalized(name));
}

export function isSeedDemoAccount({ role, rollNo, email }) {
  return (role === 'student' && ['DEMO001', 'DEMO002'].includes(String(rollNo || '').toUpperCase())) ||
    (role === 'teacher' && String(email || '').toLowerCase() === 'teacher@demo.test') ||
    (role === 'admin' && String(email || '').toLowerCase() === 'admin@demo.test');
}
