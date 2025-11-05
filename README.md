# grist-photo-service

Petit service Express pour **téléverser une image en pièce jointe** dans Grist et **renseigner la cellule** (colonne `Attachments`, ex: `Photo`).

## Endpoints

- `GET /health` → status JSON
- `POST /upload` (multipart/form-data) → champs requis: `docId?`, `table`, `rowId`, `col?=Photo`, `file`
- `POST /upload-url` (JSON) → `{ docId?, table, rowId, col?='Photo', url }`

## Déploiement ultra-court sur Render

1. Crée un **nouvel Web Service** → **Environment: Node**  
2. **Source**: Upload d’un `.zip` **ou** GitHub repo contenant ces fichiers
3. **Build command**: *(vide)*
4. **Start command**: `node server.js`
5. **Environment Variables** (dans Render):
   - `GRIST_BASE_URL = https://docs.getgrist.com`
   - `GRIST_API_KEY = (ta clé)`
   - `DEFAULT_DOC_ID = (l’ID de ton doc)`
6. Deploy → note l’URL de ton service, ex: `https://ton-service.onrender.com`

## Tests rapides (cURL)

### 1) Santé
```bash
curl -s https://ton-service.onrender.com/health | jq
```

### 2) Upload d’un fichier (multipart)
```bash
curl -X POST https://ton-service.onrender.com/upload \
  -H "Accept: application/json" \
  -F "docId=TON_DOC_ID" \
  -F "table=Liste_des_equipements" \
  -F "rowId=123" \
  -F "col=Photo" \
  -F "file=@/chemin/vers/image.jpg"
```

### 3) Upload depuis une URL
```bash
curl -X POST https://ton-service.onrender.com/upload-url \
  -H "Content-Type: application/json" -H "Accept: application/json" \
  -d '{
    "docId":"TON_DOC_ID",
    "table":"Liste_des_equipements",
    "rowId":123,
    "col":"Photo",
    "url":"https://exemple.com/image.jpg"
  }'
```

## Notes
- La colonne cible (`col`) doit être de **type “Pièces jointes”** (Attachments) dans Grist.
- Si `DEFAULT_DOC_ID` est renseigné dans Render, tu peux **omettre `docId`** côté client.
- Limite d’upload par défaut: 20 MB (modifiable dans `multer`).

Bonne mise en prod 🚀
