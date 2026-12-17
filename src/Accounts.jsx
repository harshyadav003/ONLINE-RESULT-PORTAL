import { useState } from 'react';
import { api } from './api';
import { Modal, Notice, Password, title } from './Common';

export function Accounts({ users, search, edit, allowAdminCreation = false }) {
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const teachers = new Map(users.filter(u => u.role === 'teacher').map(t => [t.id,t.name]));
  const rows = users.filter(u => (!role || role === u.role) &&
    (!status || u.active === (status === 'active')) &&
    [u.name, u.role, u.rollNo, u.email, teachers.get(u.teacher)].join(' ').toLowerCase().includes(search));
  return <>
    <div className="directory-tools">
      <select aria-label="Account role" value={role} onChange={e => setRole(e.target.value)}>
        <option value="">All roles</option><option value="student">Students</option>
        <option value="teacher">Teachers</option><option value="admin">Admins</option>
      </select>
      <select aria-label="Account status" value={status} onChange={e => setStatus(e.target.value)}>
        <option value="">All statuses</option><option value="active">Active</option><option value="disabled">Disabled</option>
      </select>
      <span aria-live="polite">{rows.length} of {users.length} accounts</span>
    </div>
    {!rows.length ? <p className="empty">No matches. Try a different name, role or status.</p> : <table>
    <thead><tr><th>Account</th><th>Role</th><th>Roll number</th><th>Assigned teacher</th><th>Status</th><th>Action</th></tr></thead>
    <tbody>{rows.map(u => <tr key={u.id}>
      <td data-label="Account"><div className="person"><span aria-hidden="true">{u.name.slice(0,1).toUpperCase()}</span>
        <div><b>{u.name}</b><small>{u.email}</small></div></div></td>
      <td data-label="Role">{title(u.role)}</td>
      <td data-label="Roll number">{u.rollNo || '—'}</td>
      <td data-label="Teacher">{teachers.get(u.teacher) || '—'}</td>
      <td data-label="Status"><span className={'badge ' + (u.active ? 'published' : 'returned')}>{u.active ? 'Active' : 'Disabled'}</span></td>
      <td data-label="Action">{u.role !== 'admin' || (allowAdminCreation && !u.demoAccount)
        ? <button className="link" onClick={() => edit(u)}>Manage</button> : '—'}</td>
    </tr>)}</tbody>
  </table>}</>;
}

export function AccountForm({ row, users, done, close, allowAdminCreation = false }) {
  const [role, setRole] = useState(row?.role || 'student');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reset, setReset] = useState(false);
  const [active, setActive] = useState(Boolean(row?.active));
  const teachers = users.filter(u => u.role === 'teacher' && (u.active || u.id === row?.teacher));
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try {
      if (row) {
        const body = { ...values, active: values.active === 'on', resetPassword: reset };
        await api('/users/' + row.id, { method: 'PATCH', body });
        done('Account updated. Existing sessions have ended.');
      } else {
        await api('/users', { method: 'POST', body: { ...values, role } });
        done(title(role) + ' account created. The user must change the initial password at first sign-in.');
      }
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <Modal name={row ? 'Manage account' : 'Create account'} close={busy ? undefined : close}>
    <form onSubmit={submit} className="stack">
      {row ? <div className="summary">
        <strong>{row.name}</strong>
        <p className="hint">{row.rollNo || title(row.role)} · {row.email}</p>
      </div> : <>
        <label>Role
          <select value={role} onChange={e => setRole(e.target.value)}>
            <option value="student">Student</option><option value="teacher">Teacher</option>
            {allowAdminCreation && <option value="admin">Admin</option>}
          </select>
        </label>
        <label>Full name<input required name="name" placeholder="Enter full name" maxLength={100}/></label>
        <label>Email address<input required type="email" name="email" placeholder="Enter email address" maxLength={254}/></label>
        {role === 'student' && <label>Roll number<input required name="rollNo" placeholder="e.g. DEMO003" maxLength={40}/></label>}
      </>}
      {role === 'student' && <label>Assigned teacher
        <select name="teacher" defaultValue={row?.teacher || ''}>
          <option value="">None · Admin uploads only</option>
          {teachers.map(t => <option key={t.id} value={t.id}>{t.name} · {t.email}{t.active ? '' : ' (disabled)'}</option>)}
        </select>
      </label>}
      {row && <div className="manage-options space-y-3">
        <label className="check"><input name="active" type="checkbox" checked={active} onChange={e => setActive(e.target.checked)}/>Account active</label>
        {(active !== row.active || (row.role === 'admin' && reset)) &&
          <Password name="actionKey" label="Owner-only secret key" placeholder="Enter the private owner key"/>}
        <label className="check"><input type="checkbox" checked={reset} onChange={e => setReset(e.target.checked)}/>Reset password to initial formula</label>
      </div>}
      {!row && <p className="hint">Student initial password uses reverse roll number + @ + reverse name. Teacher/Admin initial password uses the reversed email name before @ + @ + reverse name. Change is required at first sign-in.</p>}
      {row && <p className="hint">Saving changes ends existing sessions. Reset uses the account’s initial password formula and requires a change at next sign-in.</p>}
      <Notice message={error}/>
      <button className="primary" disabled={busy}>{busy ? 'Saving…' : row ? 'Save changes' : 'Create account'}</button>
    </form>
  </Modal>;
}
