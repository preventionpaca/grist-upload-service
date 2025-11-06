// server.js
import express from "express";
import multer from "multer";
import fetch from "node-fetch";
import cors from "cors";

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 10000;
const GRIST_API_URL = process.env.GRIST_API_URL;         // ex: https://docs.getgrist.com
const GRIST_API_KEY = process.env.GRIST_API_KEY;         // token API
const DEFAULT_DOC_ID = process.env.DEFAULT_DOC_ID;       // id du doc
const DEFAULT_TABLE_ID = process.env.DEFAULT_TABLE_ID;   // ex: Liste_des_equipements
const DEFAULT_COLUMN_ID = process.env.DEFAULT_COLUMN_ID; // ex: Photo (Pièce jointe)

const upload = multer({ storage: multer.memoryStorage() });

app.get("/health", (_req, res) => res.json({ ok: true, now: Date.now() }));

// POST /upload  (form-data: file, rowId, [docId], [tableId], [colId])
app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    if (!GRIST_API_URL || !GRIST_API_KEY) {
      return res.status(500).json({ ok: false, error: "Missing GRIST_API_* env vars" });
    }
    if (!req.file) return res.status(400).json({ ok: false, error: "file is required" });

    const docId = (req.body.docId || DEFAULT_DOC_ID);
    const tableId = (req.body.tableId || DEFAULT_TABLE_ID);
    const colId = (req.body.colId || DEFAULT_COLUMN_ID);
    const rowId = Number(req.body.rowId);

    if (!docId || !tableId || !colId || !rowId) {
      return res.status(400).json({ ok: false, error: "docId/tableId/colId/rowId required" });
    }

    // 1) Upload attachment → returns attachment id
    const form = new FormData();
    form.append("upload", new Blob([req.file.buffer]), req.file.originalname);

    const up = await fetch(`${GRIST_API_URL}/api/docs/${encodeURIComponent(docId)}/attachments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${GRIST_API_KEY}` },
      body: form
    });
    if (!up.ok) {
      const txt = await up.text();
      return res.status(502).json({ ok: false, error: "Attachment upload failed", details: txt });
    }
    const { attachmentId } = await up.json();

    // 2) Patch row → set column to [attachmentId]
    const payload = {
      records: [{ id: rowId, fields: { [colId]: [attachmentId] } }]
    };
    const patch = await fetch(`${GRIST_API_URL}/api/docs/${encodeURIComponent(docId)}/tables/${encodeURIComponent(tableId)}/records`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${GRIST_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    if (!patch.ok) {
      const txt = await patch.text();
      return res.status(502).json({ ok: false, error: "Row update failed", details: txt });
    }

    // Optionnel: si tu as un proxy CDN public, renvoie l’URL publique
    const cdnUrl = process.env.PUBLIC_BASE
      ? `${process.env.PUBLIC_BASE}/api/docs/${encodeURIComponent(docId)}/attachments/${attachmentId}/download`
      : null;

    res.json({ ok: true, attId: attachmentId, cdnUrl });
  } catch (e) {
    res.status(500).json({ ok: false, error: e?.message || String(e) });
  }
});

app.listen(PORT, () => {
  console.log(`upload service on :${PORT}`);
});

