import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api';
import Login from './Login';
import Dashboard from './Dashboard';
import { Brand, ChangePassword, Notice } from './Common';
import './style.css';

function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [bulkEnabled, setBulkEnabled] = useState(false);
  const [demo, setDemo] = useState(false);
  const [demoPasswordLock, setDemoPasswordLock] = useState(false);
  const [allowAdminCreation, setAllowAdminCreation] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try {
      const status = await api('/health');
      setDemo(status.demo);
      setDemoPasswordLock(Boolean(status.demoPasswordLock));
      setAllowAdminCreation(Boolean(status.allowAdminCreation));
      setBulkEnabled(Boolean(status.bulkEnabled));
      const data = await api('/auth/me');
      setUser(data.user);
    } catch (err) {
      if (err.status !== 401) setError(err.message);
    } finally { setReady(true); }
  }
  useEffect(() => {
    load();
    const expire = () => { setUser(null); setExpired(true); setError(''); };
    const sync = e => { if (e.key === 'orp-auth-change') window.location.reload(); };
    window.addEventListener('session-ended', expire);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('session-ended', expire);
      window.removeEventListener('storage', sync);
    };
  }, []);
  function onUser(next) {
    setExpired(false);
    setUser(next);
    try { localStorage.setItem('orp-auth-change', String(Date.now())); } catch { /* Cookies still work. */ }
  }
  async function signOut() {
    try {
      await api('/auth/logout', { method: 'POST' });
      onUser(null);
    } catch (err) { window.alert(err.message); }
  }
  if (!ready || error) return <main className="loading">
    <Brand/>
    {error ? <><Notice message={error}/><button className="secondary" onClick={load}>Try again</button></> : 'Opening portal…'}
  </main>;
  if (!user) return <Login {...{ onUser, demo, demoPasswordLock, expired }}/>;
  if (user.changeRequired) return <ChangePassword {...{ onUser, signOut }} ownerKeyRequired={user.role === 'admin'}/>;
  return <Dashboard key={user.id} {...{ user, onUser, signOut, demo, demoPasswordLock, allowAdminCreation, bulkEnabled }}/>;
}
createRoot(document.getElementById('root')).render(<App/>);
