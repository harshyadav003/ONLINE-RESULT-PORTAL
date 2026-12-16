import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { api, version } from './api';

GlobalWorkerOptions.workerSrc = worker;

// Only draw the visible page. No embedded links, scripts or third-party viewer.
export default function PdfPreview({ row }) {
  const canvas = useRef(null);
  const [pdf, setPdf] = useState(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState('');
  const [drawing, setDrawing] = useState(true);
  useEffect(() => {
    let closed = false, task;
    async function load() {
      try {
        const file = await api('/results/' + row._id + '/pdf', { pdf: true, headers: version(row) });
        const data = await file.arrayBuffer();
        if (closed) return;
        task = getDocument({ data, isEvalSupported: false, maxImageSize: 24000000 });
        const doc = await task.promise;
        if (!closed) setPdf(doc);
      } catch (e) {
        if (!closed) setError(e.status ? e.message : 'Preview unavailable. Download the PDF to verify it.');
      }
    }
    load();
    return () => { closed = true; task?.destroy(); };
  }, [row]);

  useEffect(() => {
    if (!pdf) return;
    let closed = false, job;
    setDrawing(true);
    async function draw() {
      try {
        const sheet = await pdf.getPage(page);
        if (closed) return;
        const size = sheet.getViewport({ scale: 1 });
        const viewport = sheet.getViewport({ scale: Math.min(1800 / size.width, 2400 / size.height) });
        const node = canvas.current;
        node.width = Math.ceil(viewport.width);
        node.height = Math.ceil(viewport.height);
        job = sheet.render({ canvas: node, viewport });
        await job.promise;
        if (!closed) setDrawing(false);
      } catch {
        if (!closed) setError('Could not render this page. Download the PDF to verify it.');
      }
    }
    draw();
    return () => { closed = true; job?.cancel(); };
  }, [pdf, page]);

  if (error) return <p role="alert" className="notice bad">{error}</p>;
  return <section className="pdf-reader" aria-label="Marksheet preview">
    {pdf && <div className="reader-tools">
      <button type="button" aria-label="Previous page" disabled={drawing || page === 1} onClick={() => setPage(page-1)}><ChevronLeft/></button>
      <span aria-live="polite">Page {page} / {pdf.numPages}</span>
      <button type="button" aria-label="Next page" disabled={drawing || page === pdf.numPages} onClick={() => setPage(page+1)}><ChevronRight/></button>
      <button type="button" aria-label="Zoom out" disabled={zoom === 1} onClick={() => setZoom(zoom-.5)}><Minus/></button>
      <button type="button" aria-label="Zoom in" disabled={zoom === 3} onClick={() => setZoom(zoom+.5)}><Plus/></button>
    </div>}
    <div className="reader-sheet" tabIndex={0} key={page}>
      {drawing && <p role="status">Loading page…</p>}
      <canvas hidden={drawing} ref={canvas} style={{width: zoom*100+'%'}} aria-label={'Marksheet page '+page}/>
    </div>
  </section>;
}
