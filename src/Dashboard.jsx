import { BulkActions, BatchImport, BatchReview } from './Bulk';
import { useEffect, useState } from 'react';
import {
  CheckCircle2, ChevronDown, Clock3, FileCheck2, FileText, FolderOpen,
  KeyRound, LogOut, Plus, RefreshCw, Undo2, Search, UsersRound
} from 'lucide-react';
import { api } from './api';
import './style.css';
import './dashboard.css';
import { ChangePassword, DownloadButton, Modal, Notice, title } from './Common';
import { AccountForm, Accounts } from './Accounts';
import { ResultForm, Review } from './ResultForms';

const states = { pending: 'In review', published: 'Published', returned: 'Returned' };

function PageLines() {
  return <svg className="page-lines" aria-hidden="true" viewBox="0 0 540 190" preserveAspectRatio="none">
    {Array.from({ length: 24 }, (_, i) =>
      <path key={i} d={`M0 ${190 + i * 3} C190 ${190 - i * 6}, 230 ${-120 + i * 19}, 560 ${88 - i * 6}`}
        stroke={i % 6 === 0 ? '#f5d28c' : '#85baff'} opacity={i % 6 === 0 ? .7 : .4} fill="none"/>)}
  </svg>;
}

function StaffOverview({ results, admin, filter, setFilter }) {
  const tabs = [
    ['', FolderOpen, 'All results'],
    ['pending', Clock3, 'In review'],
    ['returned', Undo2, 'Returned'],
    ['published', FileCheck2, 'Published']
  ];
  if (!admin) [tabs[1], tabs[2]] = [tabs[2], tabs[1]];
  return <div className="queue" role="group" aria-label="Filter results">
    {tabs.map(([key, Icon, label]) => {
      const count = key ? results.filter(r => r.status === key).length : results.length;
      return <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
        <Icon size={18} aria-hidden="true"/>{label}<span>{count}</span>
      </button>;
    })}
  </div>;
}

function StudentResults({ results, user, onError }) {
  if (!results.length) return <div className="empty">
    <FileText size={32} className="mx-auto mb-3 text-accent"/>
    <b>No published results yet</b>
    <p className="hint mt-1">Your semester PDFs will appear here after publication.</p>
  </div>;
  return <ul className="semester-list">
    {[...results].sort((a,b) => b.semester - a.semester).map(r => <li key={r._id}>
      <div className="flex gap-3 items-center">
        <span className="file-icon"><FileText size={23} aria-hidden="true"/></span>
        <strong>Semester {r.semester}</strong>
      </div>
      <DownloadButton row={r} roll={user.rollNo} onError={onError}/>
    </li>)}
  </ul>;
}

function StaffResults({ results, user, review, onError, filter, search }) {
  const rows = results.filter(r => (!filter || r.status === filter) &&
    [r.student?.name, r.student?.rollNo, 'Semester ' + r.semester].join(' ').toLowerCase().includes(search));
  const priority = user.role === 'admin' ? 'pending' : 'returned';
  rows.sort((a,b) => Number(b.status === priority) - Number(a.status === priority));
  if (!rows.length) return <div className="empty">
    <FileText size={32} className="mx-auto mb-3 text-accent"/>
    <b>{results.length ? 'No matching results' : 'No results yet'}</b>
    <p className="hint mt-1">{results.length ? 'Try a different search or filter.' : 'Upload a semester PDF to begin.'}</p>
  </div>;
  return <table>
    <thead><tr><th>Student</th><th>Semester</th><th>Status</th><th>Marksheet</th><th>Action</th></tr></thead>
    <tbody>{rows.map(r => <tr key={r._id}>
      <td data-label="Student"><b>{r.student?.name}</b><small>{r.student?.rollNo}</small></td>
      <td data-label="Semester">Semester {r.semester}</td>
      <td data-label="Status"><span className={'badge ' + r.status}>
        {r.status === 'published' ? <CheckCircle2 size={14}/> : r.status === 'returned' ? <Undo2 size={14}/> : <Clock3 size={14}/>}{states[r.status]}
      </span></td>
      <td data-label="Marksheet"><DownloadButton row={r} onError={onError}/></td>
      <td data-label="Action">
        {r.status === 'published' ? '—' : <button className="link" onClick={() => review(r)}>
          {user.role === 'admin' && r.status === 'pending' ? 'Review' : 'Manage'}
        </button>}
      </td>
    </tr>)}</tbody>
  </table>;
}

export default function Dashboard({ user, demo, demoPasswordLock, allowAdminCreation, bulkEnabled, onUser, signOut }) {
  const student = user.role === 'student';
  const admin = user.role === 'admin';
  const [results, setResults] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [modal, setModal] = useState(null);
  const [accounts, setAccounts] = useState(false);
  const [menu, setMenu] = useState(false);
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');

  async function refresh() {
    setLoading(true);
    setError('');
    try {
      const [records, people] = await Promise.all([api('/results'), admin ? api('/users') : null]);
      setResults(records.results);
      if (people) setUsers(people.users);
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, []);
  function done(msg) {
    setModal(null);
    setMessage(msg);
    setFilter('');
    setSearch('');
    refresh();
  }
  function navigate(accountPage) {
    setAccounts(accountPage);
    setFilter('');
    setSearch('');
    setMessage('');
    setError('');
    setMenu(false);
  }
  function open(type, row) {
    setModal({ type, row });
    setMenu(false);
    setMessage('');
    setError('');
  }
  const close = () => setModal(null);
  const dialog = { row: modal?.row, done, close };
  const heading = accounts ? 'Manage accounts' : student ? user.name : admin ? 'Result management' : 'Teacher uploads';
  const details = accounts ? 'Create logins and assign students to teachers.' : student
    ? 'Roll no. ' + user.rollNo
    : admin ? 'Review pending PDFs, return corrections or publish results.'
    : 'Upload marksheets for assigned students. Returned results appear first.';

  return <div className={`dashboard orp-ui role-${user.role}`} onKeyDown={e => { if (e.key === 'Escape') setMenu(false); }}>
    <header>
      <div className="wrap header-content">
        <div className="portal-brand"><img src="/mark.svg" width="30" height="30" alt=""/>Online Result Portal</div>
        {admin && <nav>
          <button aria-pressed={!accounts} onClick={() => navigate(false)}><FileText size={17}/>Results</button>
          <button aria-pressed={accounts} onClick={() => navigate(true)}><UsersRound size={17}/>Accounts</button>
        </nav>}
        <div className="profile">
          <button className="profile-toggle" aria-label="Account menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <span className="avatar">{user.name.split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase()}</span>
            <span className="profile-name">{user.name}<small>{title(user.role)}</small></span>
            <ChevronDown size={16}/>
          </button>
          {menu && <>
            <button className="backdrop" tabIndex={-1} aria-label="Close menu" onClick={() => setMenu(false)}/>
            <div className="account-menu">
              <div>{user.name}<small>{user.email}</small></div>
              <button onClick={() => open(demoPasswordLock && user.demoAccount ? 'demo-password' : 'password')}>
                <KeyRound size={15}/>Change password
              </button>
              <button onClick={signOut}><LogOut size={16}/>Sign out</button>
            </div>
          </>}
        </div>
      </div>
    </header>
    <main className="wrap board">
      <div className="workspace-title">
        {student && <PageLines/>}
        <div className="min-w-0 relative">
          <span className="eyebrow">{title(user.role)} portal</span>
          <h1>{heading}</h1>
          <p className="mt-2 text-muted break-words">{details}</p>
        </div>
        {!student && <div className="batch-actions">
          {bulkEnabled && <BulkActions {...{accounts,admin,open,loading}}/>}
          <button className="primary" disabled={loading} onClick={() => open(accounts ? 'account' : 'upload')}>
          <Plus size={18}/>{accounts ? 'Create account' : 'Upload PDF'}
          </button>
        </div>}
      </div>
      {error && <Notice message={error}/>}
      {message && <Notice success message={message}/>}

      <section className="panel" aria-busy={loading}>
        <div className="panel-head">
          <h2>{accounts ? 'Registered accounts' : student ? 'Semester results' : 'Result records'}</h2>
          <div className="toolbar">
            {!student && <>
              <div className="input-icon search">
                <Search size={16}/>
                <input type="search" aria-label="Search" placeholder={accounts ? 'Search accounts' : 'Name or roll number'}
                  value={search} onChange={e => setSearch(e.target.value)}/>
              </div>
            </>}
            <button className="icon-btn border border-line" disabled={loading} title="Refresh" aria-label="Refresh"
              onClick={() => { setMessage(''); refresh(); }}><RefreshCw size={16} className={loading ? 'animate-spin' : ''}/></button>
          </div>
        </div>
        {!accounts && !student && !loading && <StaffOverview {...{ results, admin, filter, setFilter }}/> }
        {loading ? <div className="orp-loading" role="status"><span className="sr-only">Loading…</span><i/><i/><i/></div> : accounts ?
          <Accounts users={users} edit={u => open('account', u)} search={search.trim().toLowerCase()}
            allowAdminCreation={allowAdminCreation}/> :
          student ? <StudentResults {...{ results, user }} onError={setError}/> :
          <StaffResults {...{ results, user, filter }} search={search.trim().toLowerCase()} review={r => open('review', r)} onError={setError}/>}
      </section>
      <div className="board-footer">
        <span>{demoPasswordLock ? 'Public demo · Fictional data' : demo ? 'Local demo · Fictional records only' : 'Online Result Portal'}</span>
        <button className="link" onClick={signOut}><LogOut size={15}/>Sign out</button>
      </div>
    </main>
    {modal?.type === 'demo-password' && <Modal name="Demo account password locked" close={close}>
      <div className="stack">
        <p>This is a shared public demo account. Password changes are disabled for these demo logins. The other portal workflows are available to explore.</p>
        <button className="primary" onClick={close}>Got it</button>
      </div>
    </Modal>}
    {['students','results'].includes(modal?.type) && <BatchImport type={modal.type} {...{users,close,done}}/>}
    {modal?.type === 'publish' && <BatchReview {...{results,close,done}}/>}
    {modal?.type === 'password' && <ChangePassword close={close} ownerKeyRequired={user.role === 'admin'} onUser={u => { onUser(u); done('Password updated.'); }}/>}
    {modal?.type === 'upload' && <ResultForm {...dialog}/>}
    {modal?.type === 'review' && <Review {...dialog} admin={admin} edit={() => open('upload', modal.row)}/>}
    {modal?.type === 'account' && <AccountForm {...dialog} users={users} allowAdminCreation={allowAdminCreation}/>}
  </div>;
}
