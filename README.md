# Online Result Portal

A full-stack result portal built with React, Node.js, Express and MongoDB. Teachers submit semester PDFs, admins review and publish them, and students can view only their own published results. The portal stores marksheets as PDFs. It does not calculate marks, SGPA or CGPA.

## How it works

```mermaid
flowchart LR
  A[Admin creates accounts and assigns students] --> T[Teacher uploads semester PDFs]
  T --> R[Admin reviews and publishes results]
  R --> S[Student views their published PDFs]
```

Teachers submit results for review. They cannot publish results. Admin checks the student, semester and PDF, then publishes it. Published results are locked.

## System overview

```mermaid
flowchart TD
  B[Browser: React app] -->|Requests| E[Express API]
  E -->|Checks role and record access| A[Authorization checks]
  A -->|Reads and writes accounts and results| M[(MongoDB)]
```

React displays the portal. Express handles sign-in and checks permissions on every protected request. MongoDB stores accounts and result records. Before returning a PDF, the server checks that the student owns the result and that it is published.

## Demo sign-in

Use these fictional credentials with the prepared demo database. Select the matching role on the sign-in page.

| Account | Login ID | Password |
| --- | --- | --- |
| Demo Student 1 | `DEMO001` or `1@demo.in` | `100OMED@1OMED` |
| Demo Student 2 | `DEMO002` or `2@demo.in` | `200OMED@2OMED` |
| Demo Teacher | `teacher@demo.test` | `DemoPass123!` |
| Demo Admin | `admin@demo.test` | `DemoPass123!` |

Students can sign in with their roll number or registered email. Teachers and admins sign in with their email. The public Demo Admin account cannot change its password. These accounts are for the prepared fictional database. A fresh `npm run demo` seed does not create both custom student accounts, so add or restore the matching accounts in the database before relying on this table.

Never use real student records or reuse these passwords. Do not publish private owner credentials.

## Uploading results

1. Admin creates student and teacher accounts, then assigns students to a teacher.
2. Teacher chooses one semester and submits PDFs for assigned students.
3. For a ZIP upload, put the PDFs at the ZIP's top level. Each filename must match the student's roll number, such as `DEMO001.pdf`.
4. Admin reviews each PDF and publishes approved results.
5. Student signs in to view and download their own published PDFs.

PDFs must be valid and no larger than 8 MB. A student can have one result per semester. The server checks roster assignments, duplicates and PDF validity during upload. Admins must verify each document before publication. The app cannot verify that the PDF's contents match the selected student.

## Run locally

Use Node.js 22.12 or newer and npm. In PowerShell, open the project folder and run:

```powershell
npm ci
npm run build
npm run demo
```

Open [http://127.0.0.1:5174](http://127.0.0.1:5174). Stop the demo with `Ctrl+C`. The first run may download a local MongoDB binary. The terminal prints the location where local demo data is stored.

## Render deployment

Create a Render Web Service connected to this repository.

| Setting | Value |
| --- | --- |
| Build command | `npm ci && npm run build` |
| Start command | `npm start` |
| Health check path | `/api/health` |

Set secret values in Render's Environment settings. Do not commit them to GitHub.

- `NODE_ENV=production`
- `MONGODB_URI` for a separate fictional demo database
- `JWT_SECRET` with a unique random value of at least 32 characters
- `ADMIN_ACTION_SECRET` with a private value of at least 18 characters
- `DEMO_PASSWORD_LOCK=true`
- `ALLOW_ADMIN_CREATION=false`
- `BULK_ENABLED=true` if the public demo should allow bulk workflows

Render supplies `PORT` automatically. Seed the database with the intended fictional demo accounts before sharing the site. Keep `.env` private and out of GitHub.

## Tests

```powershell
npm test
npm run build
```

The tests cover sign-in, role permissions, PDF privacy and validation, uploads, review and publication, account management, CSV imports and batch workflows.

## Limitations

This is a portfolio/demo project. It does not calculate grades or provide a workflow for correcting published results. Do not use real student information without institutional approval and a security and privacy review.
