import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleAlert, Download, Eye, EyeOff, LockKeyhole, X } from 'lucide-react';
import { api, version } from './api';

export const title = text => text[0].toUpperCase() + text.slice(1);

export function Brand() {
  return <div className="brand">
    <img src="/mark.svg" width="44" height="44" alt=""/>
    <div>Online Result Portal<small>Digital Academic Result System</small></div>
  </div>;
}

export function Notice({ message, success = false }) {
  if (!message) return null;
  const Icon = success ? CheckCircle2 : CircleAlert;
  return <div role={success ? 'status' : 'alert'} className={success ? 'notice good' : 'notice bad'}>
    <Icon size={17}/>{message}
  </div>;
}

export function Password({ label = 'Password', name = 'password', creating, placeholder, ...props }) {
  const [shown, setShown] = useState(false);
  const id = 'pass-' + name;
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <div className="input-icon">
      <LockKeyhole size={18}/>
      <input id={id} name={name} type={shown ? 'text' : 'password'} required
        autoComplete={creating ? 'new-password' : 'current-password'}
        placeholder={placeholder || 'Enter your password'} minLength={creating ? 10 : 1} maxLength={72} {...props}/>
      <button type="button" className="icon-btn" aria-label={shown ? 'Hide password' : 'Show password'}
        onClick={() => setShown(!shown)}>{shown ? <EyeOff size={19}/> : <Eye size={19}/>}</button>
    </div>
  </div>;
}

export function Modal({ name, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={e => { e.preventDefault(); close?.(); }}>
    <div className="flex items-center justify-between gap-3 mb-5">
      <h2 id="dialog-title">{name}</h2>
      {close && <button className="icon-btn" aria-label="Close" onClick={close}><X size={20}/></button>}
    </div>
    {children}
  </dialog>;
}

export function ChangePassword({ onUser, close, signOut, ownerKeyRequired = false }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const { current, password, repeat, actionKey } = Object.fromEntries(new FormData(event.currentTarget));
    if (password !== repeat) return setError('The new passwords do not match.');
    setBusy(true);
    try {
      const data = await api('/auth/password', { method: 'POST', body: { current, password, ...(ownerKeyRequired ? { actionKey } : {}) } });
      onUser(data.user);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <Modal name={close ? 'Change password' : 'Set a new password'} close={busy ? undefined : close}>
    <form onSubmit={submit} className="stack">
      <p className="hint">{!close && 'Replace your temporary password to continue. '}Use at least 10 characters and at most 72 UTF-8 bytes.</p>
      <Password label={close ? 'Current password' : 'Temporary password'} name="current"/>
      {ownerKeyRequired && <Password label="Owner-only secret key" name="actionKey" placeholder="Enter the private owner key"/>}
      <Password label="New password" creating placeholder="At least 10 characters"/>
      <Password label="Confirm password" name="repeat" creating placeholder="Repeat new password"/>
      <Notice message={error}/>
      <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
      {!close && <button type="button" className="link" onClick={signOut}>Sign out</button>}
    </form>
  </Modal>;
}

export function DownloadButton({ row, roll, onError }) {
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    try {
      const file = await api('/results/' + row._id + '/pdf', { pdf: true, headers: version(row) });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = (roll || row.student?.rollNo || 'result') + '-semester-' + row.semester + '.pdf';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (err) { onError(err.message); }
    finally { setBusy(false); }
  }
  return <button type="button" className="link download" onClick={download} disabled={busy}>
    <Download size={16}/>{busy ? 'Loading…' : 'Download PDF'}
  </button>;
}
