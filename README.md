# Unified Virtual Campus

A role-based university platform for **admins, faculty and students**. It brings together live online classes, class enrollment, QR attendance, participation logs, learning resources, faculty groups and moderation in one place.

- **Live app:** https://quadrix-air-nexsus-2026.vercel.app
- **API:** https://quadrix-air-nexsus-api.onrender.com/api/health

## What it does

| Module | Features |
|---|---|
| User & academic management | Separate approved email domains for students and faculty, checked on the server. Email verification is required. Admins add or invite users, assign roles, and activate or suspend accounts. Faculty who register through a domain need admin approval. |
| Virtual classroom | Faculty schedule sessions, which show as upcoming, live or ended. Classes run on WebRTC video and audio: the teacher connects to each student, and students connect only to the teacher. The teacher can share their screen. The room has chat, private questions to the teacher, hand raise, and teacher controls to let a student speak or mute them. Only enrolled students can join. |
| Smart attendance & session logs | The teacher opens a time-limited QR code and students scan it with their phone camera. Duplicates and non-enrolled students are blocked, and faculty can correct records. Every join and leave is logged, with rejoin intervals and total connected time. This is labelled as connection history, not proof of attention. |
| Learning resources | Faculty publish PDFs and slides by topic or week, stored on Cloudinary. Only the class can see them. |
| Analytics, reports & moderation | Attendance summary with a configurable low-attendance threshold, PDF export and an optional AI insight from Gemini (assistance only). Teachers can report a student, or a single message with the exact text and surrounding context preserved as evidence even if the message is later hidden. Admins review reports with a status and action history, and every view is recorded. A full audit trail is kept. |
| Faculty groups | Admin-created private groups for announcements and documents, delivered in real time. Only members can read them, and only admins or group managers can post. |

Removing a student from a class keeps their attendance and participation history. Only an admin can reinstate them.

## Tech

- **Client:** React (Vite), Tailwind CSS, shadcn/ui, Firebase Auth (email/password and Google), Socket.IO client, WebRTC, jsPDF, qrcode.react. Deployed on Vercel.
- **Server:** Express 5, Mongoose (MongoDB Atlas), firebase-admin (ID token verification), Socket.IO (realtime and WebRTC signaling), zod validation, helmet, rate limiting, @google/genai. Deployed on Render.
- **Security:** passwords are handled and hashed by Firebase Auth. Every API call and socket connection verifies the Firebase ID token on the server. Role and enrollment checks run on the server, input is validated, and HTTPS is used everywhere.

## Run locally

```bash
cd server && npm install && cp .env.example .env   # fill in values
npm run dev
cd ../client && npm install && cp .env.example .env
npm run dev
```

The first admin is the account whose email equals `ADMIN_EMAIL`.

`npm test` in `server/` runs the end-to-end integration test (77 checks). It uses real Firebase test accounts and a separate test database, and deletes them afterwards.
