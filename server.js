/**
 * Minimal Express microservice to upload an image and attach it to a Grist "Attachments" column.
 * Endpoints:
 *   GET  /health
 *   POST /upload (multipart/form-data) -> {docId, table, rowId, col?=Photo, file}
 *   POST /upload-url (json)           -> {docId, table, rowId, col?=Photo, url}
 *
 * Requires env:
 *   GRIST_BASE_URL=https://docs.getgrist.com
 *   GRIST_API_KEY=XXXXXXXX
 * Optional:
 *   DEFAULT_DOC_ID=...   (fallback if docId is not sent by the client)
 */
const express = require('express');
const multer = require('multer');
const fetch = require('node-fetch');
const FormData = require('form-data');
const path = require('path');

const app = express();
app.use(express.json({ limit: '10mb' }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

const GRIST_BASE_URL = process.env.GRIST_BASE_URL || 'https://docs.getgrist.com';
const GRIST_API_KEY  = process.env.GRIST_API_KEY;
const DEFAULT_DOC_ID = process.env.DEFAULT_DOC_ID || '';

if (!GRIST_API_KEY) {
  console.error('❌ Missing GRIST_API_KEY in env');
}

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'grist-photo-service', grist: GRIST_BASE_URL, hasKey: !!GRIST_API_KEY });
});

/**
 * Helper: upload a buffer to Grist attachments endpoint
 */
async function uploadToGristAttachment(docId, filename, buffer, mimetype) {
  const url = `${GRIST_BASE_URL}/api/docs/${encodeURIComponent(docId)}/attachments`;
  const form = new FormData();
  form.append('upload', buffer, { filename, contentType: mimetype });
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${GRIST_API_KEY}` },
    body: form
  });
  if (!resp.ok) {
    const t = await resp.text().catch(() => '');
    throw new Error(`Grist attachment upload failed: ${resp.status} ${resp.statusText} ${t}`);
  }
  const data = await resp.json();
  // data looks like: { attachments: [ { id, fileName, fileSize, ... } ] }
  const attId = data?.attachments?.[0]?.id;
  if (!attId) throw new Error('Attachment ID missing in Grist response');
  return attId;
}

/**
 * Helper: set the attachment id on a cell (Attachments column)
 */
async function setCellAttachment(docId, table, rowId, col, attId) {
  const url = `${GRIST_BASE_URL}/api/docs/${encodeURIComponent(docId)}/tables/${encodeURIComponent(table)}/records`;
  const payload = {
    records: [ { id: Number(rowId), fields: { [col]: attId } } ]
  };
  const resp = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Authorization': `Bearer ${GRIST_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  if (!resp.ok) {
    const t = await resp.text().catch(() => '');
    throw new Error(`Grist patch failed: ${resp.status} ${resp.statusText} ${t}`);
  }
  const data = await resp.json().catch(() => ({}));
  return data;
}

/**
 * POST /upload (multipart)
 * form-data fields: docId?, table, rowId, col?=Photo, file
 */
app.post('/upload', upload.single('file'), async (req, res) => {
  try {
    const docId = (req.body.docId || DEFAULT_DOC_ID || '').trim();
    const table = (req.body.table || '').trim();
    const rowId = Number(req.body.rowId);
    const col   = (req.body.col || 'Photo').trim();

    if (!docId) throw new Error('docId is required (or set DEFAULT_DOC_ID in env)');
    if (!table) throw new Error('table is required');
    if (!rowId) throw new Error('rowId is required');
    if (!req.file) throw new Error('file is required');

    const attId = await uploadToGristAttachment(docId, req.file.originalname, req.file.buffer, req.file.mimetype);
    const patch = await setCellAttachment(docId, table, rowId, col, attId);

    res.json({ ok: true, attId, patched: patch });
  } catch (e) {
    res.status(400).json({ ok: false, error: String(e.message || e) });
  }
});

/**
 * POST /upload-url
 * body: { docId?, table, rowId, col?=Photo, url }
 * Downloads the image then uploads to Grist.
 */
app.post('/upload-url', async (req, res) => {
  try {
    const { url, table, col = 'Photo' } = req.body || {};
    const docId = (req.body.docId || DEFAULT_DOC_ID || '').trim();
    const rowId = Number(req.body.rowId);

    if (!docId) throw new Error('docId is required (or set DEFAULT_DOC_ID in env)');
    if (!table) throw new Error('table is required');
    if (!rowId) throw new Error('rowId is required');
    if (!url) throw new Error('url is required');

    const r = await fetch(url);
    if (!r.ok) throw new Error(`Fetch URL failed: ${r.status} ${r.statusText}`);
    const buf = await r.buffer();
    const contentType = r.headers.get('content-type') || 'application/octet-stream';
    const filename = path.basename(new URL(url).pathname) || 'image';

    const attId = await uploadToGristAttachment(docId, filename, buf, contentType);
    const patch = await setCellAttachment(docId, table, rowId, col, attId);

    res.json({ ok: true, attId, patched: patch });
  } catch (e) {
    res.status(400).json({ ok: false, error: String(e.message || e) });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`✅ Listening on :${PORT}`));
