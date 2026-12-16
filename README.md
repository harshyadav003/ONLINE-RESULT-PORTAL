# Online Result Portal

A full-stack result portal built with React, Node.js, Express and MongoDB. Teachers upload semester marksheets, admins review and publish them, and students can access only their own published results.

This is a portfolio/demo project. It stores and serves PDFs. It does not calculate marks, SGPA or CGPA.

## How the portal works

```mermaid
flowchart LR
  A[Admin creates accounts and assigns students] --> T[Teacher uploads semester PDFs]
  T --> R[Admin checks and publishes PDFs]
  R --> S[Student views their published PDFs]
```

In simple words, the teacher submits a PDF for a student. The admin checks the student, semester and document, then publishes it. The student signs in and downloads their own published document.

## User roles

| Role | What they can do |
| --- | --- |
| Admin | Create student and teacher accounts, assign students to teachers, import accounts, review PDFs, publish results, disable accounts and reset passwords |
| Teacher | Upload PDFs for assigned students, check submission status and correct returned submissions |
| Student | See and download their own published semester PDFs |

## Demo sign-in

For a local demo database created by `npm run demo` or `npm run seed`, use these fictional accounts. The same accounts are provided for the public portfolio demo:

| Role | Login ID |
| --- | --- |
| Student | `DEMO001` or `DEMO002` |
| Teacher | `teacher@demo.test` |
| Admin | `admin@demo.test` |

Use `DemoPass123!` for all three seeded demo roles. Choose the matching role on the sign-in page. Students can enter a roll number or registered email. Teachers and admins use their email.

These shared credentials are intentionally public for recruiter walkthroughs. The demo database contains fictional data and is writable. Admins and teachers can change demo accounts and results, and the contents may be reset or modified by other visitors. Never enter real student records or reuse this password elsewhere.

### Accounts created by the admin

New student and teacher accounts use an initial password based on their account details. The user must change it after signing in for the first time.

- Student initial password: reversed roll number, then `@`, then reversed full name.
- Teacher initial password: reversed email name before `@`, then `@`, then reversed full name.

The formula removes spaces and converts letters to uppercase before reversing. For example, roll number `AB12` and name `Riya Shah` produce `21BA@HAHSAYIR`. Share initial passwords privately. CSV imports show them once and let the admin save a private password list. Do not put that list in GitHub or send it in a public chat.

The formula is for fictional/demo accounts only. It is predictable and should not be used for real student accounts. Real deployments should use individually generated activation credentials.

## Try the workflow

1. Create or use a fictional student account and assign it to a teacher.
2. Sign in as that teacher. Choose **Upload result ZIP**, select a semester and drop a ZIP file or browse to it.
3. Check the preview. Each PDF filename must be the student's roll number, such as `DEMO001.pdf`, and the student must be assigned to that teacher.
4. Submit the batch for review.
5. Sign in as admin. Review every PDF and confirm the publication checklist before publishing.
6. Sign in as the student. Confirm only that student's published PDF is listed and downloadable.

Published results are locked. The current app does not include an admin workflow for correcting an already published result.

## Bulk account and result uploads

### Import accounts from CSV

Only admins can import accounts. The page has templates for both formats. Use UTF-8 CSV files with these exact headers:

Students

```csv
rollNo,name,email
DEMO003,Riya Shah,riya@example.test
```

Teachers

```csv
name,email
Aman Verma,aman@example.test
```

A batch can contain up to 500 rows. Preview the rows before creating accounts. Duplicate or invalid rows are reported and skipped. Students can be assigned to one active teacher during import, or left unassigned for admin uploads.

### Upload result PDFs in a ZIP

Put the PDFs directly at the top level of the ZIP. Do not put them inside a folder. Each filename must be a roll number, for example `DEMO001.pdf`. Choose one semester for the whole ZIP. The app previews the roster match before submitting PDFs. The server checks the current assignment, PDF validity and duplicate semester records again during upload.

The batch flow supports up to 500 PDFs. Each PDF can be up to 8 MB. Requests are sent in smaller groups to keep uploads manageable. Admins review and publish results separately after upload.

## How sign-in works

1. The user selects Student, Teacher or Admin.
2. The user enters the identifier allowed for that role and their password.
3. The server checks the account, password hash, role and account status.
4. If valid, the server creates a secure session cookie. New accounts must change the initial password before using the portal.
5. For every result request, the server checks the signed-in user's role and access to that specific student or PDF.

The browser does not decide which student records a user can access. The server applies those checks.

## Run locally

Use Node.js 24 and npm. Open PowerShell in the project folder, the folder containing `package.json`.

The easiest fictional local demo is:

```powershell
npm ci
npm run build
npm run demo
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Stop the server with `Ctrl+C`. The first run may download a local MongoDB binary. Demo changes are kept in `.demo-data/`.

### Use MongoDB Atlas or a local MongoDB server

1. Run `npm run setup` to create a local `.env` file with a generated JWT secret.
2. Set `MONGODB_URI` in `.env` to your MongoDB URI, including a database name. Keep the URI private. If the password contains reserved URL characters, URL-encode those characters.
3. For a fresh fictional development database whose name ends in `_dev`, run `npm run seed` to create demo accounts and marksheets.
4. Run `npm start` and open [http://127.0.0.1:5000](http://127.0.0.1:5000).

Do not run the demo seed against a public or real academic database. Keep `.env` out of GitHub.

### Create the first admin account

For a fresh database that does not already contain an admin, run this from a trusted terminal connected to that database:

```powershell
npm run admin -- admin@example.edu "Portal Admin"
```

Replace the email and name with the administrator's details. The command prints a one-time temporary password. Share it privately and change it at first sign-in. Do not paste the password into source code, README, or a public issue.

## Tests and build

```powershell
npm test
npm run build
```

The test suite covers login and role authorization, student PDF privacy, PDF validation, duplicate semesters, teacher and admin workflows, account changes, session revocation, CSV preview, bulk uploads and batch publication. The current suite contains 13 tests.

## Simple system diagram

```mermaid
flowchart TD
  B[Browser: React app] -->|API request and session cookie| E[Express server]
  E -->|Check role and record access| E
  E -->|Read or save users and PDFs| M[(MongoDB)]
```

A simple interview explanation: “React displays the portal. Express handles login and result APIs. MongoDB stores accounts and PDF records. Before returning a PDF, the server checks the user's role, student assignment and publication status.”

## Main engineering choices

- Passwords are stored as bcrypt hashes, not readable text.
- Sessions use HTTP-only cookies. Account changes, password resets and logout revoke existing sessions.
- Server routes enforce roles and record ownership.
- PDF uploads are checked for size and validity. A student can have only one result per semester.
- Bulk imports preview rows first, then process small groups. The server checks duplicates and assignments again when writing.
- Review requests include a revision check so an outdated preview cannot publish a changed result.
- Tests use an isolated MongoDB instance and fictional records.

## Render deployment notes

This app needs a Node web service and MongoDB. Typical Render commands are:

| Setting | Value |
| --- | --- |
| Build command | `npm ci && npm run build` |
| Start command | `npm start` |
| Environment | `NODE_ENV=production` |
| Secret | `MONGODB_URI` with the database name |
| Secret | A unique `JWT_SECRET` |

Set secrets in Render's environment settings, not in this README or in Git. Use a separate fictional database for a public portfolio demo. Do not deploy seeded admin credentials to an unrestricted public service.

## Scope and limitations

The portal is a portfolio prototype. PDF preview helps staff inspect a file, but the app cannot prove that the PDF contents match the selected student. An admin must verify each document before publication. There is no multi-admin approval process, post-publication correction workflow, automated grade calculation, or production-grade audit and retention system. Do not use real student information without institutional approval and a security and privacy review.
