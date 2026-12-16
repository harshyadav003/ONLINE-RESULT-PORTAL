import { api } from './api';

const MB = 1024 * 1024;
async function post(path, body) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await api('/bulk/' + path, { method: 'POST', body });
    } catch (err) {
      if (err.status !== 429 || attempt >= 6) throw err;
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
    }
  }
}

async function archive(file, work) {
  const { BlobReader, ZipReader } = await import('@zip.js/zip.js');
  const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  try {
    const entries = [];
    for await (const entry of reader.getEntriesGenerator()) {
      if (entries.length >= 500) throw new Error('Maximum 500 PDFs per ZIP.');
      if (entry.directory || entry.encrypted || !/^[a-z0-9-]{2,40}\.pdf$/i.test(entry.filename))
        throw new Error('Use unencrypted ROLLNO.pdf files directly inside the ZIP, without folders.');
      entries.push(entry);
    }
    if (!entries.length) throw new Error('The ZIP is empty.');
    return await work(entries);
  } finally { await reader.close(); }
}

function studentForm(file, teacher) {
  const body = new FormData();
  body.set('file', file);
  body.set('teacher', teacher);
  return body;
}

export function preview(csv, file, target, role = 'student') {
  if (csv) return post(role === 'teacher' ? 'teachers' : 'students',
    studentForm(file, role === 'student' ? target : ''));
  return archive(file, async entries => {
    const { rows } = await post('plan', { semester: target, files: entries.map(e => e.filename) });
    let bytes = 0;
    rows.forEach((row, i) => {
      const size = entries[i].uncompressedSize;
      if (!size || size > 8 * MB) row.error = 'Empty or exceeds 8 MB';
      if (!row.error) bytes += size;
    });
    return { rows, size: (bytes / MB).toFixed(1) };
  });
}

async function extract(entry) {
  let bytes = 0;
  const parts = [];
  await entry.getData(new WritableStream({
    write(chunk) {
      bytes += chunk.byteLength;
      if (bytes > 8 * MB || bytes > entry.uncompressedSize) throw new Error('Invalid size');
      parts.push(chunk);
    }
  }), { checkSignature: true, useWebWorkers: false });
  if (bytes !== entry.uncompressedSize) throw new Error('Incomplete PDF');
  return new Blob(parts, { type: 'application/pdf' });
}

// Keep confirmed outcomes (including one-time credentials) if a later request fails.
async function run(rows, progress, work) {
  const report = [];
  const record = results => {
    report.push(...results);
    progress(report.length);
  };
  try { await work(record); }
  catch (err) {
    for (const r of rows.slice(report.length))
      report.push({ rollNo: r.rollNo, error: r.error || 'Unconfirmed. Check records. ' + err.message });
  }
  return report;
}

export function submitImport(csv, file, target, plan, progress, role = 'student') {
  const { rows } = plan;
  return run(rows, progress, async record => {
    if (csv) {
      for (let offset = 0; offset < rows.length; offset += 10) {
        const body = studentForm(file, role === 'student' ? target : '');
        body.set('confirm', plan.token);
        body.set('offset', offset);
        record((await post(role === 'teacher' ? 'teachers' : 'students', body)).outcomes);
      }
      return;
    }
    const batch = crypto.randomUUID();
    await archive(file, async entries => {
      for (let start = 0; start < rows.length;) {
        const body = new FormData();
        body.set('semester', target);
        body.set('batch', batch);
        let bytes = 0;
        const group = [];
        while (start < rows.length && group.length < 20) {
          const row = rows[start], entry = entries[start];
          if (!row.error && bytes + entry.uncompressedSize > 12 * MB) break;
          start++;
          let error = row.error;
          if (!error) {
            try {
              const pdf = await extract(entry);
              body.append('pdf', pdf, row.file);
              bytes += pdf.size;
            } catch { error = 'Cannot read PDF. Check ZIP integrity.'; }
          }
          group.push({ rollNo: row.rollNo, error });
        }
        const saved = bytes ? (await post('results', body)).outcomes : [];
        record(group.map(r => r.error ? r : saved.shift()));
      }
    });
  });
}

export function publishSelection(rows, progress) {
  return run(rows, progress, async record => {
    for (let i = 0; i < rows.length; i += 20) {
      const items = rows.slice(i, i + 20).map(r => ({ id: r._id, rev: r.__v }));
      record((await post('publish', { items, verified: true })).outcomes);
    }
  });
}
