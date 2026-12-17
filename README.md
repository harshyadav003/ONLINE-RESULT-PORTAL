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
| Admin | Create and manage student and teacher accounts, assign students to teachers, import accounts, review PDFs and publish results. In private owner mode, manage additional Admin accounts too. |
| Teacher | Upload PDFs for assigned students, check submission status and correct returned submissions |
| Student | See and download their own published semester PDFs |

## Demo sign-in

For a local demo database created by `npm run demo` or `npm run seed`, use these fictional accounts. The same accounts are provided for the public portfolio demo:

| Role | Login ID |
| --- | --- |
| Student | `DEMO001` |
| Teacher | `teacher@demo.test` |
| Admin | `admin@demo.test` |

Use `DemoPass123!` for all three seeded demo roles. Choose the matching role on the sign-in page. Students can enter a roll number or registered email. Teachers and admins use their email.

These shared credentials are intentionally public for recruiter walkthroughs. A fresh demo database contains one account for each role. The public demo uses `DEMO_PASSWORD_LOCK=true`. All portal workflows remain available with fictional data. Only password changes for these three shared demo accounts are blocked, with an explanation shown when the user clicks **Change password**. Never enter real student records or reuse this password elsewhere.

In the public demo, the seeded `admin@demo.test` account cannot manage or reset itself through the Accounts page. In a private owner environment, additional Admin accounts can be managed from **Accounts**. An Admin cannot disable the account currently in use. Students and Teachers can be managed from the same page in either environment.

I keep a separate working environment and database for the owner-side walkthrough. Contact me through GitHub during the interview process if you want to see that editable version.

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

The clean `ORP.zip` source package excludes `.env`, local MongoDB data folders and `node_modules`. Its first demo run creates fresh fictional accounts. Recreate any private Owner account inside the new folder. Existing project folders and their local account data are not changed by extracting the ZIP elsewhere.

To preview the public demo locally, use a fresh database folder and set the password-lock flag in the current PowerShell window:

```powershell
$env:DEMO_DATA_DIR = '.demo-public-preview'
$env:DEMO_PASSWORD_LOCK = 'true'
npm run demo
```

This uses a separate local database folder, so existing demo data is left untouched. Account management, uploads, reviews and publishing work. Only password changes for the seeded Student, Teacher and Admin logins are blocked. After stopping the server with `Ctrl+C`, run `Remove-Item Env:DEMO_PASSWORD_LOCK` and `Remove-Item Env:DEMO_DATA_DIR` to return to the existing local demo.

For a separate editable owner copy, use another database folder and leave the password-lock flag unset:

```powershell
$env:DEMO_DATA_DIR = '.demo-owner-data'
$env:ALLOW_ADMIN_CREATION = 'true'
Remove-Item Env:DEMO_PASSWORD_LOCK -ErrorAction SilentlyContinue
npm run demo
```

The owner copy has its own local database. Its seeded admin can change the password and create another Admin account from **Accounts → Create account**. Leave `ALLOW_ADMIN_CREATION` unset for the public demo. Additional Admin accounts can be managed from **Accounts** in owner mode. The shared seeded Demo Admin stays protected from account management.

To run the public demo and owner copy at the same time, use two PowerShell windows. In the first window, start the owner copy:

```powershell
$env:DEMO_DATA_DIR = '.demo-data-owner-admin2'
$env:DEMO_PORT = '5174'
$env:ALLOW_ADMIN_CREATION = 'true'
Remove-Item Env:DEMO_PASSWORD_LOCK -ErrorAction SilentlyContinue
npm run demo
```

In the second window, start a fresh public-style demo:

```powershell
$env:DEMO_DATA_DIR = '.demo-public-clean'
$env:DEMO_PORT = '5175'
$env:DEMO_PASSWORD_LOCK = 'true'
Remove-Item Env:ALLOW_ADMIN_CREATION -ErrorAction SilentlyContinue
npm run demo
```

Open `http://127.0.0.1:5174` for the private owner copy and `http://127.0.0.1:5175` for the public-style demo. Keep both terminal windows open while using the sites. Each uses a separate local database folder. Use fictional data only.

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

The test suite covers login and role authorization, student PDF privacy, PDF validation, duplicate semesters, teacher and admin workflows, account changes, session revocation, CSV preview, bulk uploads, batch publication and the public/owner account protections. The current suite contains 14 tests.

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
| Public demo password lock | `DEMO_PASSWORD_LOCK=true` only on the public demo service |
| Create additional admins | `ALLOW_ADMIN_CREATION=true` only in a private owner environment |
| Secret | `MONGODB_URI` with the database name |
| Secret | A unique `JWT_SECRET` |

Set secrets in Render's environment settings, not in this README or in Git. Use a separate fictional database for a public portfolio demo. `DEMO_PASSWORD_LOCK=true` blocks password changes for the three seeded demo accounts only. `ALLOW_ADMIN_CREATION=true` should be limited to a private owner environment. Do not deploy seeded admin credentials against real student records.

## Scope and limitations

The portal is a portfolio prototype. PDF preview helps staff inspect a file, but the app cannot prove that the PDF contents match the selected student. An admin must verify each document before publication. There is no multi-admin approval process, post-publication correction workflow, automated grade calculation, or production-grade audit and retention system. Do not use real student information without institutional approval and a security and privacy review.
