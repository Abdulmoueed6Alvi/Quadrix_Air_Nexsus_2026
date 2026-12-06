// Seeds realistic, generic demo data (no real university) into the database named in MONGODB_URI.
//   node --env-file=.env scripts/seed-demo.mjs [--reset] [--no-email]
// Demo logins are real Firebase accounts using plus-addresses of ADMIN_EMAIL
// (e.g. you+uvc.fac1@gmail.com) so the verification emails reach the admin's inbox.
// Passwords are written to DEMO_SECRETS_FILE (default ../../../webathon-secrets/uvc-demo-users.txt), never printed.
// Lecture-note PDFs are generated with jsPDF and uploaded to Cloudinary (URLs cached next to the secrets file).
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import mongoose from 'mongoose'
import {
  Attendance, AttendanceWindow, Audit, Class, Domain, Enrollment, Group, GroupMessage,
  Message, Notification, Participation, Question, Report, Resource, Session, User,
} from '../src/models.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const args = new Set(process.argv.slice(2))
const secretsDir = path.resolve(here, '../../../webathon-secrets')
const secretsFile = process.env.DEMO_SECRETS_FILE || path.join(secretsDir, 'uvc-demo-users.txt')
const pdfCacheFile = path.join(secretsDir, 'uvc-demo-pdfs.json')
const readEnv = (p) => Object.fromEntries(fs.readFileSync(p, 'utf8').split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]))
const cenv = readEnv(path.resolve(here, '../../client/.env'))
const API_KEY = cenv.VITE_FB_API_KEY
const ADMIN = (process.env.ADMIN_EMAIL || '').trim().toLowerCase()
if (!API_KEY || !ADMIN) throw new Error('Need VITE_FB_API_KEY in client/.env and ADMIN_EMAIL in server/.env')
const { jsPDF } = createRequire(path.resolve(here, '../../client/package.json'))('jspdf')

const [local, host] = ADMIN.split('@')
const plus = (tag) => `${local}+uvc.${tag}@${host}`

// ---------- people (generic) ----------
const LOGIN_USERS = [
  { tag: 'fac1', name: 'Dr. Nadia Hassan', role: 'faculty', department: 'Computer Science', campus: 'Main Campus' },
  { tag: 'fac2', name: 'Mr. Omar Farooq', role: 'faculty', department: 'Computer Science', campus: 'City Campus' },
  { tag: 'std1', name: 'Ali Raza', role: 'student', department: 'Computer Science', campus: 'Main Campus' },
  { tag: 'std2', name: 'Sara Ahmed', role: 'student', department: 'Computer Science', campus: 'Main Campus' },
  { tag: 'std3', name: 'Bilal Khan', role: 'student', department: 'Electrical Engineering', campus: 'City Campus' },
  { tag: 'std4', name: 'Ayesha Malik', role: 'student', department: 'Business Administration', campus: 'Main Campus' },
]
// roster-only students (no login yet; they can sign up later with this email and get linked)
const ROSTER_ONLY = [
  { tag: 'std5', name: 'Hamza Iqbal', department: 'Computer Science', campus: 'Main Campus' },
  { tag: 'std6', name: 'Zara Sheikh', department: 'Computer Science', campus: 'City Campus' },
  { tag: 'std7', name: 'Usman Tariq', department: 'Electrical Engineering', campus: 'Main Campus' },
  { tag: 'std8', name: 'Fatima Noor', department: 'Business Administration', campus: 'City Campus' },
].map((s) => ({ ...s, role: 'student' }))

// ---------- firebase REST ----------
async function fb(method, body) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${method}?key=${API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const json = await res.json()
  if (!res.ok) { const e = new Error(json.error?.message || res.statusText); e.fb = json.error?.message; throw e }
  return json
}
function loadSaved() {
  if (!fs.existsSync(secretsFile)) return {}
  const out = {}
  for (const line of fs.readFileSync(secretsFile, 'utf8').split('\n')) {
    const m = line.match(/^(\S+@\S+)\s+(\S+)/)
    if (m) out[m[1]] = m[2]
  }
  return out
}
async function ensureFirebaseUser(email, saved) {
  let password = saved[email]
  if (!password) {
    password = 'Uvc-' + crypto.randomBytes(9).toString('base64url')
    try {
      const r = await fb('signUp', { email, password, returnSecureToken: true })
      return { email, password, uid: r.localId, idToken: r.idToken, verified: false, created: true }
    } catch (e) {
      if (e.fb !== 'EMAIL_EXISTS') throw e
      throw new Error(`${email} already exists in Firebase but its password is not in ${secretsFile}`)
    }
  }
  const r = await fb('signInWithPassword', { email, password, returnSecureToken: true })
  const info = await fb('lookup', { idToken: r.idToken })
  return { email, password, uid: r.localId, idToken: r.idToken, verified: !!info.users?.[0]?.emailVerified, created: false }
}

// ---------- lecture-note PDFs ----------
function makePdf(course, title, sections) {
  const d = new jsPDF({ unit: 'pt', format: 'a4' })
  const W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight(), M = 56
  let y = M
  const header = () => {
    d.setFillColor(14, 74, 69); d.rect(0, 0, W, 6, 'F')
    d.setFont('helvetica', 'bold'); d.setFontSize(9); d.setTextColor(14, 74, 69)
    d.text('UNIFIED VIRTUAL CAMPUS', M, 30); d.setTextColor(91, 107, 103); d.setFont('helvetica', 'normal')
    d.text(course, W - M, 30, { align: 'right' })
  }
  const ensure = (h) => { if (y + h > H - M) { d.addPage(); header(); y = M + 10 } }
  header(); y = 70
  d.setFont('helvetica', 'bold'); d.setFontSize(20); d.setTextColor(18, 33, 31)
  for (const line of d.splitTextToSize(title, W - 2 * M)) { d.text(line, M, y); y += 26 }
  y += 6
  for (const [h, paras] of sections) {
    ensure(40)
    d.setFont('helvetica', 'bold'); d.setFontSize(13); d.setTextColor(14, 74, 69); d.text(h, M, y); y += 20
    d.setFont('helvetica', 'normal'); d.setFontSize(11); d.setTextColor(18, 33, 31)
    for (const p of paras) {
      const bullet = p.startsWith('- ')
      const lines = d.splitTextToSize(bullet ? p.slice(2) : p, W - 2 * M - (bullet ? 14 : 0))
      ensure(lines.length * 15 + 6)
      if (bullet) d.text('•', M, y)
      for (const line of lines) { d.text(line, M + (bullet ? 14 : 0), y); y += 15 }
      y += 6
    }
    y += 8
  }
  const pages = d.getNumberOfPages()
  for (let i = 1; i <= pages; i++) { d.setPage(i); d.setFontSize(9); d.setTextColor(91, 107, 103); d.text(`Page ${i} of ${pages}`, W / 2, H - 28, { align: 'center' }) }
  return Buffer.from(d.output('arraybuffer'))
}

async function uploadPdf(key, buf, cache) {
  if (cache[key]) return cache[key]
  const fd = new FormData()
  fd.append('file', new Blob([buf], { type: 'application/pdf' }), key + '.pdf')
  fd.append('upload_preset', cenv.VITE_CLOUDINARY_PRESET)
  const r = await fetch(`https://api.cloudinary.com/v1_1/${cenv.VITE_CLOUDINARY_CLOUD}/auto/upload`, { method: 'POST', body: fd })
  const j = await r.json()
  if (!r.ok) throw new Error('Cloudinary upload failed: ' + (j.error?.message || r.status))
  cache[key] = j.secure_url
  fs.writeFileSync(pdfCacheFile, JSON.stringify(cache, null, 2))
  return j.secure_url
}

// ---------- helpers ----------
let seed = 11
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR
const now = Date.now()
const at = (ms) => new Date(ms)
const code = () => crypto.randomBytes(4).toString('hex').slice(0, 6).toUpperCase()
const COLLECTIONS = [Attendance, AttendanceWindow, Audit, Class, Domain, Enrollment, Group, GroupMessage, Message, Notification, Participation, Question, Report, Resource, Session, User]

async function audit(actor, action, entity, detail, when) {
  await Audit.create({ actor: actor._id, actorEmail: actor.email, action, entity, detail, createdAt: at(when), updatedAt: at(when) })
}

// ---------- course content ----------
const CLASSES = [
  {
    title: 'Introduction to Programming', course: 'CS-101', section: 'A', schedule: 'Mon & Wed 09:00-10:30', fac: 'fac1', department: 'Computer Science', campus: 'Main Campus',
    roster: ['std1', 'std2', 'std3', 'std4', 'std5', 'std6', 'std7', 'std8'],
    topics: ['Variables, types and expressions', 'Conditions and loops', 'Functions and scope', 'Lists and dictionaries', 'Files and error handling'],
    notes: [
      ['Week 1', 'Week 1 notes: Variables, types and expressions', [
        ['What a program is', ['A program is a list of precise instructions that a computer follows step by step. In this course we write programs in Python because its syntax is short and readable.']],
        ['Variables', ['A variable is a name that refers to a value stored in memory.', '- name = "Sara" stores text (a string).', '- age = 19 stores a whole number (an int).', '- gpa = 3.4 stores a decimal number (a float).', 'Choose names that describe the value, such as total_marks instead of x.']],
        ['Expressions', ['An expression combines values and operators to produce a new value. Python follows the usual order of operations: brackets, powers, multiplication and division, then addition and subtraction.', '- 7 // 2 gives 3 (whole-number division).', '- 7 % 2 gives 1 (the remainder).']],
        ['Practice', ['- Write a program that asks for two numbers and prints their sum and average.', '- Convert a temperature from Celsius to Fahrenheit using F = C * 9 / 5 + 32.']],
      ]],
      ['Week 2', 'Week 2 notes: Conditions and loops', [
        ['Making decisions', ['An if statement runs a block of code only when a condition is true. Use elif for extra cases and else for everything else.', '- if marks >= 50: print("Pass")', '- else: print("Try again")']],
        ['Repeating work', ['A for loop repeats once for each item in a sequence. A while loop repeats as long as its condition stays true.', 'Always make sure a while loop changes something, otherwise it never stops.']],
        ['Practice', ['- Print the multiplication table for any number the user enters.', '- Keep asking for a password until the user types the correct one, then print "Welcome".']],
      ]],
    ],
  },
  {
    title: 'Database Systems', course: 'CS-220', section: 'B', schedule: 'Tue & Thu 11:00-12:30', fac: 'fac2', department: 'Software Engineering', campus: 'City Campus',
    roster: ['std1', 'std2', 'std4', 'std5', 'std6', 'std7'],
    topics: ['The relational model', 'SQL: SELECT and filtering', 'Joins and relationships', 'Normalisation', 'Transactions and indexing'],
    notes: [
      ['Week 1', 'Week 1 notes: The relational model', [
        ['Tables, rows and columns', ['A relational database stores data in tables. Each row is one record and each column is one attribute, such as student_id, name or department.']],
        ['Keys', ['- A primary key uniquely identifies each row, for example student_id.', '- A foreign key links a row to a row in another table, for example enrollment.student_id points to student.student_id.']],
        ['Why not one big spreadsheet?', ['Splitting data into related tables avoids repeating the same facts, which prevents update mistakes and saves space.']],
      ]],
      ['Week 2', 'Week 2 notes: SQL SELECT and filtering', [
        ['Reading data', ['SELECT name, department FROM student WHERE department = \'Computer Science\' ORDER BY name;', 'The WHERE clause filters rows and ORDER BY sorts the result.']],
        ['Aggregates', ['- COUNT(*) counts rows.', '- AVG(marks) finds the average.', '- GROUP BY department gives one result per department.']],
        ['Practice', ['- List every student enrolled in more than three courses.', '- Find the average attendance percentage for each class.']],
      ]],
    ],
  },
  {
    title: 'Data Structures', course: 'CS-210', section: 'A', schedule: 'Fri 10:00-13:00', fac: 'fac1', department: 'Computer Science', campus: 'Main Campus',
    roster: ['std1', 'std2', 'std3', 'std6', 'std8'],
    topics: ['Arrays and complexity', 'Linked lists', 'Stacks and queues', 'Trees and binary search'],
    notes: [
      ['Week 1', 'Week 1 notes: Arrays and Big-O complexity', [
        ['Arrays', ['An array stores items next to each other in memory, so reading item i takes the same time no matter how large the array is.']],
        ['Big-O notation', ['Big-O describes how running time grows with input size n.', '- O(1): constant, such as reading arr[5].', '- O(n): linear, such as searching an unsorted list.', '- O(log n): logarithmic, such as binary search on a sorted list.', '- O(n squared): quadratic, such as comparing every pair of items.']],
      ]],
      ['Week 3', 'Week 3 notes: Stacks and queues', [
        ['Stack (last in, first out)', ['A stack adds and removes items from the same end. Uses: undo history, matching brackets, function calls.']],
        ['Queue (first in, first out)', ['A queue adds at the back and removes from the front. Uses: print jobs, scheduling, breadth-first search.']],
        ['Practice', ['- Use a stack to check whether the brackets in "(a[b]{c})" are balanced.', '- Simulate a ticket counter queue with five customers.']],
      ]],
    ],
  },
]

const QUESTIONS = [
  'Will this topic come in the midterm?',
  'Could you explain that again with an example?',
  'Is the assignment deadline still Friday?',
  'Which chapter of the book covers this?',
  'Can you upload the slides for today?',
  'What is the difference between this and the last approach?',
]

async function main() {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 })
  const dbName = mongoose.connection.db.databaseName
  const existing = await Class.countDocuments()
  if (existing && !args.has('--reset')) throw new Error(`${dbName} already has ${existing} classes. Re-run with --reset to wipe and reseed.`)
  if (args.has('--reset')) for (const M of COLLECTIONS) await M.deleteMany({})
  for (const M of COLLECTIONS) await M.syncIndexes()

  // ---- firebase accounts ----
  const saved = loadSaved()
  const accounts = {}
  for (const u of LOGIN_USERS) accounts[u.tag] = await ensureFirebaseUser(plus(u.tag), saved)
  fs.mkdirSync(secretsDir, { recursive: true })
  fs.writeFileSync(secretsFile, [
    '# Unified Virtual Campus demo logins (email  password  role  name). Do not commit.',
    '# Admin: sign in with Google using ADMIN_EMAIL.',
    ...LOGIN_USERS.map((u) => `${accounts[u.tag].email}  ${accounts[u.tag].password}  ${u.role}  ${u.name}`),
    '',
  ].join('\n'))
  let sent = 0
  if (!args.has('--no-email')) {
    for (const a of Object.values(accounts)) {
      if (a.verified) continue
      await fb('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: a.idToken }); sent++
    }
  }

  // ---- PDFs ----
  const cache = fs.existsSync(pdfCacheFile) ? JSON.parse(fs.readFileSync(pdfCacheFile, 'utf8')) : {}
  const pdfUrls = {}
  for (const c of CLASSES) for (const [, title, sections] of c.notes) {
    const key = (c.course + '-' + title).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)
    pdfUrls[title] = await uploadPdf(key, makePdf(`${c.course} ${c.title}`, title, sections), cache)
  }
  const midtermUrl = await uploadPdf('midterm-schedule', makePdf('Faculty Council', 'Midterm examination schedule', [
    ['Dates', ['- Week of the 14th: Introduction to Programming, Data Structures.', '- Week of the 21st: Database Systems and all other theory courses.']],
    ['Instructions for faculty', ['- Submit question papers to the examination office five working days before the paper.', '- Mark attendance through QR in every online session so the semester report is complete.', '- Report any clash to the coordinator by Friday.']],
  ]), cache)
  const erdUrl = await uploadPdf('db-project-brief', makePdf('CS-220 Database Systems', 'Group project brief: Library management database', [
    ['Goal', ['Design and build a database for a small university library: books, members, loans and fines.']],
    ['Deliverables', ['- An entity relationship diagram with at least five entities.', '- Tables in third normal form with primary and foreign keys.', '- Ten SQL queries, including two joins and one GROUP BY.']],
    ['Marking', ['- Design 40%, SQL 40%, presentation 20%.']],
  ]), cache)

  // ---- users ----
  const admin = await User.findOneAndUpdate({ email: ADMIN }, { $setOnInsert: { email: ADMIN, role: 'admin', status: 'active', name: 'Campus Administrator' } }, { upsert: true, returnDocument: 'after' })
  const U = {}
  let sidN = 1040
  const sid = () => `STU-2026-${String(sidN++).padStart(5, '0')}`
  for (const u of LOGIN_USERS) U[u.tag] = await User.create({ uid: accounts[u.tag].uid, email: plus(u.tag), name: u.name, role: u.role, status: 'active', department: u.department, campus: u.campus, ...(u.role === 'student' && { studentId: sid() }), createdAt: at(now - 32 * DAY) })
  for (const u of ROSTER_ONLY) U[u.tag] = await User.create({ email: plus(u.tag), name: u.name, role: 'student', status: 'active', department: u.department, campus: u.campus, studentId: sid(), createdAt: at(now - 31 * DAY) })
  const pendingFac = await User.create({ email: plus('fac3'), name: 'Dr. Kamran Yousuf', role: 'faculty', status: 'pending', department: 'Business Administration', campus: 'City Campus' })
  await User.create({ email: plus('fac4'), name: 'Ms. Hina Aslam', role: 'faculty', status: 'invited', department: 'Electrical Engineering', campus: 'Main Campus' })

  await Domain.insertMany([
    { type: 'student', domain: 'student.example.edu' },
    { type: 'student', domain: 'alumni.example.edu', enabled: false },
    { type: 'faculty', domain: 'example.edu' },
  ])
  await audit(admin, 'domain.create', 'Domain', { type: 'faculty', domain: 'example.edu' }, now - 33 * DAY)
  await audit(admin, 'domain.create', 'Domain', { type: 'student', domain: 'student.example.edu' }, now - 33 * DAY)

  // ---- classes, sessions, attendance, participation ----
  const counts = { sessions: 0, attendance: 0, participation: 0, questions: 0 }
  const classes = []
  for (const [ci, def] of CLASSES.entries()) {
    const faculty = U[def.fac]
    const cls = await Class.create({ title: def.title, course: def.course, section: def.section, schedule: def.schedule, department: def.department, campus: def.campus, code: code(), faculty: faculty._id, createdAt: at(now - 30 * DAY) })
    classes.push(cls)
    await audit(faculty, 'class.create', 'Class', { id: cls._id, title: cls.title }, now - 30 * DAY)
    for (const [i, s] of def.roster.entries()) {
      await Enrollment.create({ class: cls._id, student: U[s]._id, method: i % 3 === 0 ? 'faculty' : 'code', createdAt: at(now - (29 - i) * DAY) })
    }
    for (const [ri, [topic, title]] of def.notes.entries()) {
      await Resource.create({ class: cls._id, title, topic, url: pdfUrls[title], kind: 'pdf', uploadedBy: faculty._id, createdAt: at(now - (24 - ri * 7) * DAY) })
    }

    const past = def.topics.length - 1
    for (let k = 0; k < past; k++) {
      // newest past lecture was earlier today for the first class, otherwise 1-2 days ago
      const start = now - ((past - 1 - k) * 7 + (ci === 0 ? 0 : 1 + ci)) * DAY - (ci === 0 ? 3 * HOUR : 0)
      const end = start + 80 * MIN
      const sess = await Session.create({ class: cls._id, title: `Lecture ${k + 1}: ${def.topics[k]}`, startsAt: at(start), status: 'ended', startedAt: at(start), endedAt: at(end) })
      counts.sessions++
      await AttendanceWindow.create({ session: sess._id, class: cls._id, token: crypto.randomBytes(16).toString('hex'), expiresAt: at(start + 15 * MIN), createdBy: faculty._id, createdAt: at(start + 2 * MIN) })
      for (const s of def.roster) {
        // Bilal Khan (std3) and Usman Tariq (std7) have weak attendance so the low-attendance list is not empty
        const weak = s === 'std3' || s === 'std7'
        const r = rand()
        const status = r < (weak ? 0.45 : 0.07) ? 'absent' : r < (weak ? 0.62 : 0.2) ? 'late' : 'present'
        const manual = status === 'absent' || rand() < 0.06
        // 0-10 min after start = present, later = late
        const joinMin = status === 'late' ? 11 + Math.floor(rand() * 10) : Math.floor(rand() * 9)
        await Attendance.create({ session: sess._id, class: cls._id, student: U[s]._id, status, method: manual ? 'manual' : 'qr', markedBy: manual ? faculty._id : undefined, at: at(start + (joinMin + 1) * MIN) })
        counts.attendance++
        if (status === 'absent') continue
        let t = start + joinMin * MIN
        const rejoins = rand() < 0.3 ? 1 + Math.floor(rand() * 2) : 0
        for (let j = 0; j <= rejoins; j++) {
          const remaining = end - t
          const len = j === rejoins ? remaining - Math.floor(rand() * 4) * MIN : Math.floor(remaining * (0.3 + rand() * 0.3))
          await Participation.create({ session: sess._id, class: cls._id, student: U[s]._id, joinedAt: at(t), leftAt: at(t + len) })
          counts.participation++
          t += len + (1 + Math.floor(rand() * 4)) * MIN
          if (t >= end) break
        }
      }
      for (const s of def.roster.filter(() => rand() < 0.3).slice(0, 2)) {
        await Question.create({ session: sess._id, class: cls._id, student: U[s]._id, studentName: U[s].name, text: pick(QUESTIONS), answered: rand() < 0.7, createdAt: at(start + (20 + Math.floor(rand() * 40)) * MIN) })
        counts.questions++
      }
    }
    // upcoming: one later today, one next week
    await Session.create({ class: cls._id, title: `Lecture ${past + 1}: ${def.topics[past]}`, startsAt: at(now + (1 + ci * 2) * HOUR), status: 'upcoming' })
    await Session.create({ class: cls._id, title: `Lecture ${past + 2}: Review and practice`, startsAt: at(now + 7 * DAY + ci * HOUR), status: 'upcoming' })
    counts.sessions += 2
  }
  const [prog, db, ds] = classes

  // ---- live chat in the latest programming lecture, with one reported message ----
  const lastProg = await Session.findOne({ class: prog._id, status: 'ended' }).sort({ startsAt: -1 })
  const base = lastProg.startsAt.getTime()
  const chat = [
    ['fac1', 'Good morning everyone. Today we finish functions and look at scope.'],
    ['std1', 'Good morning'],
    ['std2', 'Will the slides be shared after class?'],
    ['fac1', 'Yes, the notes are already in Resources under Week 2.'],
    ['std4', 'Is a local variable deleted when the function returns?'],
    ['std7', 'this class is a waste of time honestly, nobody understands anything she says'],
    ['std2', 'Please keep the chat respectful.'],
    ['fac1', 'Good question Ayesha. Yes, local variables only exist while the function runs.'],
    ['std3', 'Sorry, my connection dropped for a few minutes. Did I miss the quiz date?'],
    ['fac1', 'Quiz 2 is next Monday and covers weeks 2 and 3.'],
  ]
  const msgs = []
  for (const [i, [who, text]] of chat.entries()) msgs.push(await Message.create({ class: prog._id, session: lastProg._id, sender: U[who]._id, senderName: U[who].name, text, createdAt: at(base + (6 + i * 4) * MIN) }))
  const bad = msgs[5]
  const rep1 = await Report.create({
    type: 'message', reporter: U.fac1._id, reported: U.std7._id, class: prog._id, session: lastProg._id,
    reason: 'Disrespectful message', description: 'Posted in the live class chat in front of all students.',
    evidence: {
      messageId: bad._id, text: bad.text, sender: U.std7._id, senderName: U.std7.name, sentAt: bad.createdAt,
      context: msgs.slice(2, 5).concat(msgs.slice(6, 9)).map((m) => ({ senderName: m.senderName, text: m.text, sentAt: m.createdAt })),
    },
    createdAt: at(base + 45 * MIN),
  })
  await audit(U.fac1, 'report.create', 'Report', { id: rep1._id, type: 'message' }, base + 45 * MIN)
  const rep2 = await Report.create({
    type: 'student', reporter: U.fac2._id, reported: U.std5._id, class: db._id,
    reason: 'Repeated disruption', description: 'Kept unmuting and playing music in two lectures after being asked to stop.',
    status: 'under_review',
    actions: [{ by: admin._id, action: 'status:under_review', note: 'Speaking with the student advisor before deciding.', at: at(now - 1 * DAY) }],
    views: [{ by: admin._id, at: at(now - 1 * DAY) }],
    createdAt: at(now - 3 * DAY),
  })
  await audit(U.fac2, 'report.create', 'Report', { id: rep2._id, type: 'student' }, now - 3 * DAY)
  await audit(admin, 'report.view', 'Report', { id: rep2._id }, now - 1 * DAY)
  await audit(admin, 'report.status', 'Report', { id: rep2._id, status: 'under_review' }, now - 1 * DAY)

  // a removed enrollment, history kept
  await Enrollment.updateOne({ class: db._id, student: U.std7._id }, { status: 'removed', removedBy: U.fac2._id, removedAt: at(now - 5 * DAY), removeReason: 'Moved to section A' })
  await audit(U.fac2, 'enrollment.remove', 'Class', { class: db._id, student: U.std7._id, reason: 'Moved to section A' }, now - 5 * DAY)

  // ---- groups ----
  const post = async (g, who, text, d, extra = {}) => GroupMessage.create({ group: g._id, sender: who._id, senderName: who.name, senderRole: who.role, text, createdAt: at(now - d), ...extra })

  const council = await Group.create({ kind: 'faculty', name: 'Faculty Council', description: 'Official notices and documents for all faculty.', members: [U.fac1._id, U.fac2._id], managers: [U.fac1._id], createdBy: admin._id, createdAt: at(now - 25 * DAY) })
  await audit(admin, 'group.create', 'Group', { id: council._id, name: council.name, kind: 'faculty' }, now - 25 * DAY)
  await post(council, admin, 'Welcome to the Faculty Council group. Official notices for all faculty will be posted here.', 25 * DAY)
  await post(council, admin, 'The midterm schedule is final. Please send question papers to the examination office five working days before each paper.', 6 * DAY, { attachmentName: 'Midterm schedule.pdf', attachmentUrl: midtermUrl })
  await post(council, U.fac1, 'Reminder: the computer lab on the Main Campus is closed on Wednesday for maintenance. Classes stay online.', 2 * DAY)

  const lab = await Group.create({ kind: 'class', class: prog._id, name: 'Programming Lab - Group A', description: 'Lab tasks, questions and code help for CS-101.', joinable: true, members: [U.fac1._id, ...['std1', 'std2', 'std3', 'std4', 'std5'].map((s) => U[s]._id)], managers: [U.fac1._id], createdBy: U.fac1._id, createdAt: at(now - 20 * DAY) })
  await post(lab, U.fac1, 'Lab task 3 is up: write a function that returns the largest number in a list without using max(). Submit by Thursday.', 4 * DAY)
  await post(lab, U.std2, 'Can we use a for loop with an index, or should it be for item in list?', 4 * DAY - 2 * HOUR)
  await post(lab, U.fac1, 'Either is fine. Try both and see which one reads better.', 4 * DAY - 90 * MIN)
  await post(lab, U.std1, 'Sharing my notes from today, they might help with task 3.', 1 * DAY, { attachmentName: 'Week 2 notes - loops.pdf', attachmentUrl: pdfUrls['Week 2 notes: Conditions and loops'] })
  await post(lab, U.std4, 'Thanks Ali, this helped a lot.', 20 * HOUR)
  await post(lab, U.std3, 'Is the lab open tomorrow or are we online?', 3 * HOUR)

  const team = await Group.create({ kind: 'class', class: db._id, name: 'Library Database Project', description: 'Project team for the CS-220 group project.', joinable: false, members: [U.fac2._id, U.std1._id, U.std2._id, U.std4._id], managers: [U.fac2._id], createdBy: U.fac2._id, createdAt: at(now - 12 * DAY) })
  await post(team, U.fac2, 'Here is the project brief. First milestone: the entity relationship diagram, due next Tuesday.', 12 * DAY, { attachmentName: 'Project brief.pdf', attachmentUrl: erdUrl })
  await post(team, U.std4, 'I will draft the Book and Member tables tonight.', 10 * DAY)
  await post(team, U.std1, 'I can take Loans and Fines. Should fines be a separate table?', 9 * DAY)
  await post(team, U.fac2, 'Yes, keep fines separate so one loan can have more than one fine.', 9 * DAY - HOUR)

  const circle = await Group.create({ kind: 'class', class: ds._id, name: 'Data Structures Study Circle', description: 'Open group for revision before the quiz. Anyone in CS-210 can join.', joinable: true, members: [U.fac1._id, U.std2._id, U.std6._id], managers: [U.fac1._id], createdBy: U.fac1._id, createdAt: at(now - 6 * DAY) })
  await post(circle, U.fac1, 'Use this group to share practice problems. I will answer questions every evening.', 6 * DAY)
  await post(circle, U.std2, 'Practice: reverse a linked list in place. Anyone want to compare answers?', 2 * DAY)
  for (const g of [lab, team, circle]) await audit(U[g.class.equals(db._id) ? 'fac2' : 'fac1'], 'group.create', 'Group', { id: g._id, name: g.name, kind: 'class' }, now - 6 * DAY)

  // ---- notifications ----
  const N = async (u, kind, title, body, link, d, read = false) => Notification.create({ user: u._id, kind, title, body, link, read, createdAt: at(now - d) })
  for (const s of ['std1', 'std2', 'std3', 'std4']) {
    await N(U[s], 'session', 'New session in Introduction to Programming', `Lecture 5: Files and error handling`, `/classes/${prog._id}`, 2 * HOUR)
    await N(U[s], 'resource', 'New resource in Introduction to Programming', 'Week 2 notes: Conditions and loops', `/classes/${prog._id}?tab=resources`, 2 * DAY, true)
  }
  await N(U.std1, 'group-message', 'Bilal Khan in Programming Lab - Group A', 'Is the lab open tomorrow or are we online?', `/groups?g=${lab._id}`, 3 * HOUR)
  await N(U.std2, 'group-message', 'Bilal Khan in Programming Lab - Group A', 'Is the lab open tomorrow or are we online?', `/groups?g=${lab._id}`, 3 * HOUR)
  await N(U.std4, 'group', 'Added to group "Library Database Project"', 'Mr. Omar Farooq added you to a group in Database Systems.', `/groups?g=${team._id}`, 12 * DAY, true)
  await N(U.fac1, 'group-message', 'Bilal Khan in Programming Lab - Group A', 'Is the lab open tomorrow or are we online?', `/groups?g=${lab._id}`, 3 * HOUR)
  await N(U.fac2, 'group-message', 'Campus Administrator in Faculty Council', 'The midterm schedule is final.', `/groups?g=${council._id}`, 6 * DAY)

  await audit(admin, 'user.invite', 'User', { email: plus('fac4'), role: 'faculty' }, now - 2 * DAY)
  await audit(pendingFac, 'user.register', 'User', { role: 'faculty', status: 'pending' }, now - 6 * HOUR)

  console.log(JSON.stringify({
    db: dbName,
    demoLogins: LOGIN_USERS.map((u) => ({ role: u.role, name: u.name, created: accounts[u.tag].created, verified: accounts[u.tag].verified })),
    verificationEmailsSent: sent,
    secretsFile,
    classes: classes.map((c) => ({ title: c.title, code: c.code })),
    pdfsUploaded: Object.keys(cache).length,
    ...counts,
  }, null, 2))
  await mongoose.disconnect()
}

main().catch(async (e) => { console.error('Seed failed:', e.message); await mongoose.disconnect(); process.exit(1) })
