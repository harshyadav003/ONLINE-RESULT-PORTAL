import { useState } from 'react';
import { ArrowRight, GraduationCap, Presentation, UserRound, ShieldCheck, Mail, CircleHelp, KeyRound } from 'lucide-react';
import { api } from './api';
import { Modal, Notice, Password, title } from './Common';
import Campus from './Campus';

const roles = { student: GraduationCap, teacher: Presentation, admin: ShieldCheck };
const demoIds = { student: 'DEMO001', teacher: 'teacher@demo.test', admin: 'admin@demo.test' };

export default function Login({ onUser, demo, demoPasswordLock, expired }) {
  const [role, setRole] = useState('student');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(expired ? 'Your session ended. Please sign in again.' : '');
  const [help, setHelp] = useState(false);
  const [id, setId] = useState('');
  const [pass, setPass] = useState('');
  const student = role === 'student';
  const demoAvailable = demo || demoPasswordLock;

  function switchRole(next) {
    setRole(next);
    setId('');
    setPass('');
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await api('/auth/login', { method: 'POST', body: { role, identifier: id, password: pass } });
      onUser(data.user);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return <main className="login">
    <section className="scene">
  <div className="orp-logo">ORP</div>
  <Campus/>
</section>
    <section className="login-side">
      <div className="login-form">
        
        <h1>Welcome back</h1>
        <p className="mt-2 text-muted">Sign in with your college credentials.</p>
        <div role="group" className="roles" aria-label="Sign-in role">
          {Object.entries(roles).map(([r, Icon]) => <button key={r} disabled={busy} aria-pressed={r === role}
            type="button" onClick={() => switchRole(r)}><Icon size={18}/>{title(r)}</button>)}
        </div>
        <form onSubmit={submit} className="stack" key={role}>
          <div className="field">
            <label htmlFor="identifier">{student ? 'Roll number or email' : 'Email address'}</label>
            <div className="input-icon">
              {student ? <UserRound size={19}/> : <Mail size={18}/>}
              <input name="identifier" id="identifier" type={student ? 'text' : 'email'} required maxLength="254"
                placeholder={student ? 'Enter roll number or email' : 'Enter your email address'}
                value={id} onChange={e => setId(e.target.value)} autoComplete="username" autoCapitalize="none"/>
            </div>
          </div>
          <Password value={pass} onChange={e => setPass(e.target.value)}/>
          <Notice message={error}/>
          <button className="primary login-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}<ArrowRight size={19}/></button>
        </form>
        <div className="flex flex-wrap items-center justify-center gap-x-7 gap-y-3 mt-6">
          <button className="link help-link" onClick={() => setHelp(true)}><CircleHelp size={16}/>Sign-in help</button>
          {demoAvailable && <button className="link" onClick={() => {
            setId(demoIds[role]); setPass('DemoPass123!'); setError('');
          }}><KeyRound size={16}/>Fill demo login</button>}
        </div>
      </div>
      <footer><ShieldCheck size={16}/>{demoPasswordLock || demo ? 'Fictional demo records' : 'Authorized users only · Private result access'}</footer>
    </section>
    {help && <Modal close={() => setHelp(false)} name="Sign-in help">
      <div className="stack text-muted text-[15px]">
        <p>Choose your account type first. Students can use a roll number or registered email. Teachers and administrators sign in with their email.</p>
        <p>{demoAvailable ? 'Use Fill demo login to fill the fictional sign-in details for the selected role.' :
          'If you forgot your password, contact the academic office to request a temporary password. You’ll choose a new one when you sign in.'}</p>
        {demoAvailable && <p>Select a role and click <strong>Fill demo login</strong> to fill the fictional sign-in details for that role.</p>}
      </div>
    </Modal>}
  </main>;
}
