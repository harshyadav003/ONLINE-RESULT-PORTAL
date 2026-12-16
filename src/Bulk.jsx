import { lazy, Suspense, useState } from 'react';
import { FileArchive, FileSpreadsheet, ListChecks } from 'lucide-react';
import { Modal, Notice, DownloadButton } from './Common';
import { preview, submitImport, publishSelection } from './batches';
import './bulk.css';
import './bulk-upload.css';

const PdfPreview = lazy(() => import('./PdfPreview'));

export function BulkActions({ accounts, admin, open, loading }) {
  return <div className="bulk-actions">
    {accounts ? <button className="secondary" disabled={loading} onClick={() => open('students')}>
      <FileSpreadsheet size={18}/>Import accounts CSV
    </button> : <>
      <button className="secondary" disabled={loading} onClick={() => open('results')}>
        <FileArchive size={18}/>Upload result ZIP
      </button>
      {admin && <button className="secondary" disabled={loading} onClick={() => open('publish')}>
        <ListChecks size={18}/>Review batch results
      </button>}
    </>}
  </div>;
}

function Progress({ value, total }) {
  return <label>{value} / {total} processed · Keep this window open
    <progress value={value} max={total}/>
  </label>;
}

function saveReport(rows, credentials) {
  const lines = rows.map(r => [r.label || r.rollNo || 'Missing roll', credentials ? r.password : r.error || 'Check record']
    .map(v => String(v || '').replace(/[\r\n\t]/g, ' ')).join(' · '));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' }));
  a.download = credentials ? 'private-initial-passwords.txt' : 'batch-issues.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

function Receipt({ outcomes, done, verb }) {
  const count = outcomes.filter(r => r.ok).length;
  const passwords = outcomes.some(r => r.password);
  const summary = `${count} of ${outcomes.length} ${verb}.`;
  return <Modal name="Import complete" close={() => done(summary)}>
    <div className="batch stack">
      <Notice message={summary} success={count === outcomes.length}/>
      {passwords && <>
        <p className="hint">Initial passwords are shown once. Share them privately. Every new user must change the password at first sign-in.</p>
        <button className="secondary" onClick={() => saveReport(outcomes.filter(r => r.password), true)}>Save private password list (.txt)</button>
      </>}
      {count < outcomes.length && <button className="secondary" onClick={() => saveReport(outcomes.filter(r => !r.ok), false)}>Download issues (.txt)</button>}
      <div className="batch-list">{outcomes.map((r, i) => <div key={i}>
        <strong>{r.label || r.rollNo || r.email}</strong>
        {r.password ? <code>{r.password}</code> : <span>{r.ok ? 'Done' : r.error || 'Refresh and check this result'}</span>}
      </div>)}</div>
      <button className="primary" onClick={() => done(summary)}>Done</button>
    </div>
  </Modal>;
}

export function BatchImport({ type, users, close, done }) {
  const csv = type === 'students';
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [target, setTarget] = useState('');
  const [accountRole, setAccountRole] = useState('student');
  const [plan, setPlan] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const errors = plan?.rows.filter(r => r.error).length || 0;
  const teachers = users.filter(u => u.role === 'teacher' && u.active);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    setProgress(0);
    try {
      if (plan) setReport(await submitImport(csv, file, target, plan, setProgress, accountRole));
      else setPlan(await preview(csv, file, target, accountRole));
    } catch (err) {
      setError(err.message);
      setPlan(null);
    } finally { setBusy(false); }
  }
  if (report) return <Receipt outcomes={report} done={done} verb={csv ? 'accounts processed' : 'results submitted for review'}/>;

  return <Modal name={csv ? 'Import accounts' : 'Upload semester PDFs'} close={busy ? undefined : close}>
    <form className="batch stack" onSubmit={submit}>
      <p className="hint">{csv ? <>Use a UTF-8 CSV with up to 500 rows. Student fields are <code>rollNo,name,email</code>. Teacher fields are <code>name,email</code>. <a download className="link" href={accountRole === 'teacher' ? '/teachers-template.csv' : '/students-template.csv'}>Download template</a></> :
        'Choose one semester. Put ROLLNO.pdf files directly inside a ZIP. Each PDF may be up to 8 MB.'}</p>
      {csv && <label>Account type
        <select disabled={busy || !!plan} value={accountRole} onChange={e => { setAccountRole(e.target.value); setTarget(''); setFile(null); }}>
          <option value="student">Students</option><option value="teacher">Teachers</option>
        </select>
      </label>}
      {csv && accountRole === 'student' && <label>Assigned teacher
        <select disabled={busy || !!plan} value={target} onChange={e => setTarget(e.target.value)}>
          <option value="">None · Admin uploads only</option>
          {teachers.map(t => <option key={t.id} value={t.id}>{t.name} · {t.email}</option>)}
        </select>
      </label>}
      {!csv && <label>Semester
        <select disabled={busy || !!plan} required value={target} onChange={e => setTarget(e.target.value)}>
          <option value="">Choose semester</option>
          {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>Semester {i + 1}</option>)}
        </select>
      </label>}
      <label className={`batch-dropzone${dragging ? ' is-dragging' : ''}`}
        onDragEnter={e => { e.preventDefault(); setDragging(true); }}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={e => { e.preventDefault(); setDragging(false); }}
        onDrop={e => {
          e.preventDefault();
          setDragging(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) {
            const valid = csv ? /\.csv$/i.test(dropped.name) : /\.zip$/i.test(dropped.name);
            if (!valid) { setError(csv ? 'Choose a CSV file.' : 'Choose a ZIP containing the PDFs.'); return; }
            setFile(dropped);
            setPlan(null);
            setError('');
          }
        }}>
        <strong>{csv ? 'Drop your CSV here' : 'Drop your ZIP of PDFs here'}</strong>
        <span>or choose a file</span>
        <input type="file" accept={csv ? '.csv,text/csv' : '.zip,application/zip'} disabled={busy || !!plan}
          onChange={e => { setFile(e.target.files?.[0] || null); setPlan(null); setError(''); }} required/>
        {file && <small>{file.name}</small>}
      </label>
      {plan && <>
        <p role="status">{plan.rows.length - errors} ready · {errors} will be skipped{!csv && ` · ${plan.size} MB`}<br/>Review each row before confirming.</p>
        <div className="batch-list">{plan.rows.map((r, i) => <div key={i}>
          <span><b>{r.rollNo || r.email || 'Missing identifier'}</b> · {r.name}<small>{r.email || r.file}</small></span>
          <span className={r.error ? 'issue' : 'ready'}>{r.error || 'Ready'}</span>
        </div>)}</div>
        <button type="button" className="link" disabled={busy} onClick={() => setPlan(null)}>Change selection</button>
      </>}
      <Notice message={error}/>
      {busy && plan && <Progress value={progress} total={plan.rows.length}/>} 
      <button className="primary" disabled={busy || !file || (!!plan && errors === plan.rows.length)}>
        {busy ? 'Processing…' : !plan ? 'Preview batch' : csv ? 'Create accounts' : 'Submit batch for review'}
      </button>
    </form>
  </Modal>;
}

function resultLabel(row) { return `Semester ${row.semester}`; }

export function BatchReview({ results, close, done }) {
  const rows = results.filter(r => r.status === 'pending');
  const [current, setCurrent] = useState(rows[0] || null);
  const [selected, setSelected] = useState([]);
  const [confirm, setConfirm] = useState(false);
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);
  const visible = rows.filter(r => `${r.student?.name || ''} ${r.student?.rollNo || ''} ${resultLabel(r)}`.toLowerCase().includes(search.trim().toLowerCase()));
  const group = current?.batch && current.uploadedBy?._id ? rows.filter(r =>
    r.batch === current.batch && r.semester === current.semester && r.uploadedBy?._id === current.uploadedBy._id) : [];

  async function publish() {
    if (!verified || busy) return;
    setBusy(true);
    setError('');
    try {
      const outcomes = await publishSelection(selected, setProgress);
      setReport(outcomes.map((r, i) => ({ ...r, label: `${selected[i]?.student?.name || 'Student'} · ${resultLabel(selected[i] || {})}` })));
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  if (report) return <Receipt outcomes={report} done={done} verb="results published"/>;
  if (!rows.length) return <Modal name="Bulk review" close={close}><div className="empty">No pending results to review.</div></Modal>;

  return <Modal name="Bulk review" close={busy ? undefined : close}>
    {confirm ? <div className="batch stack">
      <p>Publishing locks these PDFs and makes them visible to the listed students.</p>
      <div className="batch-list">{selected.map(r => <div key={r._id}><b>{r.student?.name}</b><span>{resultLabel(r)}</span></div>)}</div>
      <label className="check"><input type="checkbox" disabled={busy} checked={verified} onChange={e => setVerified(e.target.checked)}/>
        I verified every selected PDF, student, semester and required approval.</label>
      <Notice message={error}/>
      {busy && <Progress value={progress} total={selected.length}/>} 
      <button className="primary" disabled={busy || !verified} onClick={publish}>{busy ? 'Publishing…' : `Publish ${selected.length} selected`}</button>
      <button className="secondary" disabled={busy} onClick={() => setConfirm(false)}>Back to review</button>
    </div> : <div className="batch review-grid">
      <Suspense fallback={<p>Opening PDF…</p>}><PdfPreview key={current?._id} row={current}/></Suspense>
      <div className="stack">
        <input aria-label="Find pending result" type="search" placeholder="Student, roll number or semester" value={search} onChange={e => setSearch(e.target.value)}/>
        <div className="batch-list">{visible.map(r => <button key={r._id} aria-pressed={r === current} onClick={() => { setCurrent(r); setError(''); }}>
          <span><b>{r.student?.name}</b><small>{resultLabel(r)} · {r.student?.rollNo}</small></span>{selected.includes(r) && <span className="ready">Selected</span>}
        </button>)}{!visible.length && <p>No matching results.</p>}</div>
        {current && <div className="summary"><strong>{current.student?.name}</strong><p>{resultLabel(current)}</p><DownloadButton row={current} onError={setError}/></div>}
        {current && <label className="check"><input type="checkbox" checked={selected.includes(current)} disabled={selected.length >= 500 && !selected.includes(current)}
          onChange={e => setSelected(e.target.checked ? [...selected, current] : selected.filter(r => r !== current))}/>Include this result</label>}
        {group.length > 1 && group.length <= 500 && <>
          <button className="secondary" onClick={() => setSelected(group)}>Select this upload ({group.length})</button>
          <p className="hint">Replaces the selection with all pending results from this upload, including hidden search matches.</p>
        </>}
        <Notice message={error}/>
        <button className="primary" disabled={!selected.length} onClick={() => { setError(''); setVerified(false); setConfirm(true); }}>Review selection ({selected.length}/500)</button>
      </div>
    </div>}
  </Modal>;
}
