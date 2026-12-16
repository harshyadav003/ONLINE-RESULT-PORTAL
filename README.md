# Online Result Portal

A full-stack portfolio project for distributing approved semester marksheets. Teachers submit existing PDFs, admins verify and publish them, and students retrieve only their own published results. The portal leaves grades and calculations in the original document.

## Local demo

Use Node.js 24 (tested on 24.16.0), npm and a current desktop browser. Run from the folder containing package.json.

```powershell
npm ci --include=dev
npm run build
npm run demo
```

Open http://127.0.0.1:5173 and choose **Fill demo login** for the selected role. The first demo run can download MongoDB 7.0.28 if missing. Existing local records persist in .demo-data. Stop with Ctrl+C. For source changes, rebuild before restarting the demo.

| Role | Demo login |
| --- | --- |
| Student | DEMO001 or DEMO002 |
| Teacher | teacher@demo.test |
| Admin | admin@demo.test |

Demo password for all roles is `DemoPass123!`. Use fictional data only. Keep demo mode on loopback. Never seed these credentials in a public database.

## Five-minute walkthrough

1. Sign in as teacher. Drop samples/DEMO001-sem4.pdf into **Upload PDF** for DEMO001, semester 4. You can also browse for the file. Submit for review.
2. As admin, open **Review**. Check the student, semester and every page. Zoom or download the original if necessary. Return it with a correction note.
3. As teacher, filter by **Returned**. Open **Manage**, choose **Edit result**, then resubmit a corrected document.
4. As admin, review again and confirm the publication checklist. Published results are locked. Under **Accounts**, filter by role or status, assign teachers, disable accounts or reset passwords.
5. As DEMO001, download the semester PDF. DEMO002 has a separate result list. In a reused database, choose an unused semester and a matching sample instead.

## Implementation

- React, Tailwind and Vite serve a responsive application built into dist. Express serves the UI and API from one origin.
- src/ResultForms.jsx handles drag-and-drop and the file picker. The server checks the 8 MB limit, MIME type, PDF structure, page count and encryption.
- src/PdfPreview.jsx loads PDF.js on demand. The viewer calls the same authorized endpoint as downloads and renders one page at a time on a canvas. No third-party viewer receives the file.
- server/auth.js checks bcrypt password hashes and uses HttpOnly, SameSite JWT cookies. Password resets, account changes and logout invalidate old sessions.
- server/results.js restricts queries by owner, assignment and publication status. If-Match checks prevent approval of a different revision after a PDF replacement.
- MongoDB stores PDFs and metadata in the same result document. A compound index enforces one result per student and semester.

## Verification

Run `npm test` against the isolated MongoDB test instance. Tests cover authentication, private PDFs, invalid uploads, duplicate semesters, correction and publication, account changes, stale preview requests and logout. Run `npm audit` separately for dependency advisories.

## Deployment

Use a dedicated private MongoDB database and an HTTPS Node web service. This project requires a running server. Keep a separate database for each environment.

| Setting | Value |
| --- | --- |
| Build | npm ci --include=dev && npm run build |
| Start | npm start |
| Health endpoint | /api/health |
| NODE_ENV | production |
| HOST | 0.0.0.0 inside a private hosting network with HTTPS ingress |
| PORT | Hosting service port, defaults to 5000 |
| MONGODB_URI | Private URI including database name, set as a secret |
| JWT_SECRET | Unique random value, set as a secret |

Use `npm run setup` on a trusted machine to generate a local .env if needed. Generate a separate production key with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`. Store it in the host secret manager. Restrict database network access and credentials to the application. Do not commit .env, database folders, sample backups or real student records.

Use a private terminal connected to the production database for the one-time bootstrap command `npm run admin -- admin@example.edu "Portal Admin"`. Substitute your own administrator address. Keep the temporary password out of build logs and change it at first login. Only set TRUST_PROXY_HOPS=1 when exactly one trusted reverse proxy always overwrites forwarding headers and direct backend access is blocked. Verify per-client rate limiting before release.

Check /api/health for ready=true and demo=false. Verify login, logout, prohibited access across two fictional accounts and download integrity over HTTPS before inviting users. Do not expose npm run demo. For a public recruiter demo, use a separate restricted environment with fictional data and controlled access.

## Scope and limitations

The preview helps a human check the document. The application cannot establish that the contents match the roll number. An admin can publish their own upload. There is no enforced two-person approval or post-publication correction mechanism. Real academic use needs an institutional review, document scanning, audit logs, backups, retention rules and a correction process. Rate limiting currently assumes a single server process.
