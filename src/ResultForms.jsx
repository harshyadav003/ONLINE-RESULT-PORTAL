import { lazy, Suspense, useEffect, useState } from 'react';
import { Check, FileUp, Pencil, Trash2, Undo2 } from 'lucide-react';
import { api, version } from './api';
import { DownloadButton, Modal, Notice } from './Common';

import './workflows.css';

const PdfPreview = lazy(() => import('./PdfPreview'));

export function ResultForm({ row, close, done }) {
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  function choose(files) {
    setDrag(false);
    if (busy) return;
    setFile(null);
    const next = files[0];
    if (files.length !== 1 || !/\.pdf$/i.test(next.name) || (next.type && next.type !== 'application/pdf'))
      return setError('Choose one PDF file.');
    if (!next.size || next.size > 8 * 1024 * 1024) return setError('Choose a non-empty PDF up to 8 MB.');
    setFile(next);
    setError('');
  }
  const [students, setStudents] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [roll, setRoll] = useState(row?.student?.rollNo || '');
  useEffect(() => {
    if (!row) api('/roster').then(r => setStudents(r.students)).catch(e => setError(e.message));
  }, [row]);
  const student = row?.student || students?.find(s => s.rollNo === roll.toUpperCase().trim());
  async function send(event) {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    if (!file) return setError('Choose a marksheet PDF.');
    body.set('pdf', file.type ? file : new Blob([file], { type: 'application/pdf' }), file.name);
    if (!student) return setError('Select a roll number from your roster.');
    setBusy(true);
    try {
      const result = row ? await api('/results/' + row._id, { method: 'PATCH', body, headers: version(row) })
        : await api('/results', { method: 'POST', body });
      done(result.message);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <Modal name={row ? 'Edit result' : 'Upload result'} close={busy ? undefined : close}>
    <form onSubmit={send} className="stack">
      {row ? <div className="summary">
        <strong>{student.name}</strong>
        <div className="hint">{roll} · Semester {row.semester}</div>
        {row.feedback && <p className="feedback">{row.feedback}</p>}
      </div> : <>
        <div className="grid grid-cols-[1.35fr_1fr] gap-3">
          <label>Roll number
            <input name="rollNo" list="roster" required autoComplete="off" placeholder="Enter roll no."
              value={roll} onChange={e => setRoll(e.target.value)} maxLength={40}/>
            <datalist id="roster">{students?.map(s => <option key={s.rollNo} value={s.rollNo}>{s.name}</option>)}</datalist>
          </label>
          <label>Semester
            <select name="semester" required defaultValue="">
              <option disabled value="">Select</option>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i+1}>{i+1}</option>)}
            </select>
          </label>
        </div>
        <div className="hint -mt-3">{student ? 'Student · ' + student.name : !students ? 'Loading students…'
          : students.length ? 'Choose a student from your roster.' : 'No active students. Ask the admin to assign an account.'}</div>
      </>}
      <div>
        <label className={'drop-pdf' + (drag ? ' dragging' : '')}
          onDragOver={e => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files); }}>
          <FileUp size={28}/>
          <strong>{file ? file.name : row ? 'Drop a corrected PDF or browse' : 'Drop a marksheet PDF or browse'}</strong>
          <span>{file ? Math.ceil(file.size/1024) + ' KB · Click to replace' : 'One unencrypted PDF, up to 8 MB'}</span>
          <input type="file" name="pdf" disabled={busy} aria-label="Marksheet PDF" accept=".pdf,application/pdf"
            onChange={e => { choose(e.target.files); e.target.value = ''; }}/>
        </label>
        {file && <button type="button" className="link mt-2" disabled={busy} onClick={() => setFile(null)}>Remove file</button>}
      </div>
      <Notice message={error}/>
      <button className="primary" disabled={busy || !file || (!row && !students?.length)}>
        <FileUp size={18}/>{busy ? 'Submitting…' : row ? 'Save and resubmit' : 'Submit for review'}
      </button>
    </form>
  </Modal>;
}

export function Review({ row, admin, edit, done, close }) {
  const [action, setAction] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const pending = row.status === 'pending';
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const remove = action === 'remove';
      const data = await api('/results/' + row._id + (remove ? '' : '/' + action), {
        method: remove ? 'DELETE' : 'PATCH', headers: version(row),
        body: action === 'return' ? { feedback } : undefined
      });
      done(data.message);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <Modal name={admin && pending ? 'Review result' : 'Result details'} close={busy ? undefined : close}>
    <div className="review-grid">
      <Suspense fallback={<p role="status">Opening preview…</p>}><PdfPreview key={row._id+':'+row.__v} row={row}/></Suspense>
      <div className="stack">
      <div className="summary">
        <strong>{row.student.name}</strong>
        <p className="hint">{row.student.rollNo} · Semester {row.semester}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <span className="hint">Uploaded by {row.uploadedBy?.name}</span>
        <DownloadButton row={row} onError={setError}/>
      </div>
      {row.feedback && <div className="feedback"><b>Correction requested</b><p>{row.feedback}</p></div>}
      <Notice message={error}/>
      {!action ? <>
        {admin && pending && <>
          <button className="primary" onClick={() => setAction('publish')}><Check size={18}/>Approve and publish</button>
          <button className="secondary" onClick={() => setAction('return')}><Undo2 size={17}/>Return for correction</button>
        </>}
        <div className="flex justify-between items-center pt-4 border-t border-line">
          <button className="link" onClick={edit}><Pencil size={15}/>Edit result</button>
          <button className="link text-rose-700" onClick={() => setAction('remove')}><Trash2 size={16}/>Remove</button>
        </div>
      </> : <form className="stack" onSubmit={submit}>
        {action === 'publish' && <label className="check">
          <input type="checkbox" required/>
          I verified the PDF, student details and required approvals. Publishing makes this result visible to the student and locks it.
        </label>}
        {action === 'return' && <label>Correction note<textarea required rows="3" maxLength={300}
          value={feedback} placeholder="Describe the change needed" onChange={e => setFeedback(e.target.value)}/></label>}
        {action === 'remove' && <p>This permanently removes the unpublished marksheet for {row.student.rollNo}.</p>}
        <div className="flex gap-3">
          <button className="secondary" type="button" disabled={busy} onClick={() => setAction('')}>Back</button>
          <button className={'flex-1 primary ' + (action === 'remove' ? 'danger' : '')} disabled={busy}>
            {busy ? 'Saving…' : { remove: 'Confirm removal', return: 'Send back', publish: 'Publish result' }[action]}
          </button>
        </div>
      </form>}
      </div>
    </div>
  </Modal>;
}
