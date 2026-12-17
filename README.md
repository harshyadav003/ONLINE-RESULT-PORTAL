# Online Result Portal

A simple result portal built with React, Node.js, Express and MongoDB. Teachers submit semester PDFs, admins review and publish them, and students can view only their own published results.

The portal stores marksheets as PDFs. It does not calculate marks, SGPA or CGPA.

## Demo sign-in

Use fictional demo data only. Select the matching role on the sign-in page. The credentials below are for the prepared demo database.

| Account | Login ID | Password |
| --- | --- | --- |
| Demo Student 1 | `DEMO001` | `100OMED@1OMED` |
| Demo Student 2 | `DEMO002` | `200OMED@2OMED` |
| Demo Teacher | `teacher@demo.test` | `DemoPass123!` |
| Demo Admin | `admin@demo.test` | `DemoPass123!` |

Students can sign in with their roll number or registered email. Teachers and admins use their email address.

Never use real student records, personal passwords or private owner credentials in the public demo. The public Demo Admin account cannot change its own password. Student and Teacher accounts can change theirs. A fresh local seed currently creates only `DEMO001` and uses `DemoPass123!` for its seeded accounts.

## How it works

1. Admin creates accounts and assigns students to teachers.
2. Teacher uploads a semester PDF or a ZIP of PDFs for assigned students.
3. Admin reviews each submission and publishes approved results.
4. Students view and download their own published PDFs.

Teachers submit results for review. They do not publish results. Published results are locked, and the portal has no workflow for changing a published result.

## Upload requirements

- Single PDF uploads must be valid PDFs and no larger than 8 MB.
- ZIP uploads must contain PDFs directly at the top level.
- Each filename must match the student's roll number, such as `DEMO001.pdf`.
- A student can have one result per semester.
- Admin must review and publish submitted results before students can access them.

## Run locally

Use Node.js 22.12 or newer and npm. In PowerShell, open the project folder and run:

```powershell
npm ci
npm run build
npm run demo
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Stop the demo with `Ctrl+C`. Demo data is stored in `.demo-data/` and remains on that computer.

To use an existing `.env` owner key when running `npm run demo`, `scripts/demo.js` loads dotenv. Keep `.env` private. It is ignored by Git.

## Owner actions

Admin password changes and resets, and account activation or deactivation, require the private server-side `ADMIN_ACTION_SECRET`. The secret must be at least 18 characters in this project configuration. Enter it only in the owner action form or the server environment. Never put it in this README, GitHub, or browser code.

The public demo should use:

```env
DEMO_PASSWORD_LOCK=true
ALLOW_ADMIN_CREATION=false
```

Keep admin creation disabled in a public environment. Use fictional records and a separate demo database.

## Render deployment

Create a Render Web Service connected to this repository.

| Setting | Value |
| --- | --- |
| Build command | `npm ci && npm run build` |
| Start command | `npm start` |
| Health check path | `/api/health` |

Set these variables in Render's Environment settings. Do not commit their values.

- `NODE_ENV=production`
- `MONGODB_URI` for the fictional demo database
- `JWT_SECRET` with a unique random value of at least 32 characters
- `ADMIN_ACTION_SECRET` with a private value of at least 18 characters
- `DEMO_PASSWORD_LOCK=true`
- `ALLOW_ADMIN_CREATION=false`
- `BULK_ENABLED=true` if the public demo should allow bulk workflows

Render supplies `PORT` automatically. Seed the fictional database before inviting users to sign in. The current `scripts/fixtures.js` default creates `DEMO001`, `teacher@demo.test` and `admin@demo.test`, all initially using `DemoPass123!`. It does not create `DEMO002` unless `includeSecondStudent` is enabled. Make the seed data match the demo credentials above before using this README with a newly seeded public database.

## Tests and build

```powershell
npm test
npm run build
```

The tests cover sign-in, role permissions, PDF access, uploads, review and publication, account management, CSV imports and batch workflows.

## Privacy and limitations

Use fictional records only. Admins must verify each PDF before publication. The portal does not verify that the contents of a PDF belong to the selected student, calculate grades, or provide a post-publication correction workflow.
