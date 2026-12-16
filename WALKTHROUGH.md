# How to explain the portal

## A 30-second introduction

“I built a result distribution portal for students, teachers and administrators. The college prepares the marksheet PDF. A teacher submits them against a roll number, an admin checks the document and publishes it, and the student can download it after signing in. The server checks permissions again on each PDF download. I also handled a case where a teacher corrects a result while an admin is reviewing the previous version.”

## Follow one request through the code

1. **Login** — In `src/Login.jsx`, the role, identifier and password go to `POST /api/auth/login`. The API helper in `src/api.js` uses the same origin and sends the browser cookie automatically.
2. **Authentication** — In `server/auth.js`, the server finds a matching account, compares the password using bcrypt and signs an eight-hour JWT. It stores that JWT in an HttpOnly cookie. The token identifies an account. Each protected request reloads its current role, active flag and session version from MongoDB.
3. **Account setup** — In `server/users.js`, admins can create accounts and assign one teacher per student. A teacher only sees their active roster. A student's temporary password must be changed before result access.
4. **Upload** — In `src/ResultForms.jsx`, FormData sends a PDF, roll number and semester. In `server/results.js`, the server resolves the roll number to a student's database ID, checks the teacher assignment, validates the inputs and inserts a pending record. Two concurrent uploads for the same semester encounter the unique database index in `server/models.js`.
5. **Review** — The admin checks the marksheet and institution’s approvals. Publishing requires the pending status and the version seen in the review. A teacher's edit increments the version. If the admin still has the old version open, the update matches no record and the portal asks them to review again.
6. **Download** — In `server/results.js`, the PDF and list share the same scope function. For students the query always includes their authenticated database ID and published status. The default list excludes PDF bytes. The download route selects them only for an authorized match.
7. **Logout** — The server increments the account's session version and clears the cookie. All existing sessions for that account expire, including another browser signed in under the same account.

## Viva practice

| Question | Short answer |
| --- | --- |
| What is authentication versus authorization? | Authentication verifies who signed in. Authorization decides whether that person may perform this operation on this record. |
| Why check the student ID if there is a valid JWT? | A valid token tells us who is asking. A separate database filter ensures the marksheet belongs to that student. |
| Why store the PDF with the result? | One document update keeps metadata and PDF together. An 8 MB cap keeps the design simple. Large archives would call for a private object store and a separate file lifecycle. |
| Why does a teacher see fewer records than an admin? | The server requires both a current assignment and the original uploader ID for teacher access. |
| How do you prevent duplicate results? | MongoDB enforces a compound unique index on student and semester, even for simultaneous requests. |
| What does the version check solve? | It stops an admin from approving a changed PDF without reviewing the new revision. |
| What does the student see? | Their name, roll number and downloads for published semesters. The portal does not calculate grades. |
| Can a record be fixed after publishing? | Published records are locked here. A real college would need an approved revision workflow and an audit trail. |

## Try these checks yourself

- Open the teacher view and submit a fictional PDF. In a different browser profile, sign in as the assigned student and refresh. The new result is hidden while pending.
- In the admin profile, open the review. Edit the result using the teacher profile. Try publishing from the old review. Refresh the admin screen and inspect the new revision.
- Publish and sign in as DEMO001, then DEMO002. Compare their result lists. The automated tests also check the direct PDF endpoint.
- Read one test at a time in `tests/portal.test.js`. Predict its expected HTTP status, then run `npm test`.

Use separate browser profiles for concurrent roles. Tabs in one profile share a session.
