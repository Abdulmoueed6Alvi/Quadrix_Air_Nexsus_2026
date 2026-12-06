import mongoose from 'mongoose'

const { Schema, model } = mongoose
const ref = (m, extra = {}) => ({ type: Schema.Types.ObjectId, ref: m, ...extra })

export const User = model('User', new Schema({
  uid: { type: String, unique: true, sparse: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: String,
  role: { type: String, enum: ['admin', 'faculty', 'student'], required: true },
  status: { type: String, enum: ['active', 'pending', 'suspended', 'invited'], default: 'active' },
  department: String,
  campus: String,
}, { timestamps: true }))

// approved email domains, configured separately for students and faculty
export const Domain = model('Domain', new Schema({
  type: { type: String, enum: ['student', 'faculty'], required: true },
  domain: { type: String, required: true, lowercase: true, trim: true },
  enabled: { type: Boolean, default: true },
}, { timestamps: true }).index({ type: 1, domain: 1 }, { unique: true }))

export const Class = model('Class', new Schema({
  title: { type: String, required: true },
  course: String,
  section: String,
  schedule: String,
  code: { type: String, unique: true },
  faculty: ref('User', { required: true }),
}, { timestamps: true }))

export const Enrollment = model('Enrollment', new Schema({
  class: ref('Class', { required: true }),
  student: ref('User', { required: true }),
  status: { type: String, enum: ['enrolled', 'removed'], default: 'enrolled' },
  method: { type: String, enum: ['code', 'faculty'], default: 'code' },
  removedBy: ref('User'),
  removedAt: Date,
  removeReason: String,
}, { timestamps: true }).index({ class: 1, student: 1 }, { unique: true }))

export const Session = model('Session', new Schema({
  class: ref('Class', { required: true }),
  title: { type: String, required: true },
  startsAt: { type: Date, required: true },
  status: { type: String, enum: ['upcoming', 'live', 'ended'], default: 'upcoming' },
  startedAt: Date,
  endedAt: Date,
}, { timestamps: true }))

// a time-limited QR window for one session
export const AttendanceWindow = model('AttendanceWindow', new Schema({
  session: ref('Session', { required: true }),
  class: ref('Class', { required: true }),
  token: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
  createdBy: ref('User'),
}, { timestamps: true }))

export const Attendance = model('Attendance', new Schema({
  session: ref('Session', { required: true }),
  class: ref('Class', { required: true }),
  student: ref('User', { required: true }),
  status: { type: String, enum: ['present', 'late', 'absent'], default: 'present' },
  method: { type: String, enum: ['qr', 'manual'], default: 'qr' },
  markedBy: ref('User'),
  at: { type: Date, default: Date.now },
}, { timestamps: true }).index({ session: 1, student: 1 }, { unique: true }))

// join / leave history of a live class (connection history, not proof of attention)
export const Participation = model('Participation', new Schema({
  session: ref('Session', { required: true, index: true }),
  class: ref('Class', { required: true }),
  student: ref('User', { required: true }),
  joinedAt: { type: Date, required: true },
  leftAt: Date,
}))

export const Resource = model('Resource', new Schema({
  class: ref('Class', { required: true }),
  title: { type: String, required: true },
  topic: String,
  url: { type: String, required: true },
  kind: { type: String, default: 'pdf' },
  uploadedBy: ref('User'),
}, { timestamps: true }))

export const Message = model('Message', new Schema({
  class: ref('Class', { required: true }),
  session: ref('Session'),
  sender: ref('User', { required: true }),
  senderName: String,
  text: { type: String, required: true },
  deleted: { type: Boolean, default: false },
}, { timestamps: true }))

export const Question = model('Question', new Schema({
  session: ref('Session', { required: true, index: true }),
  class: ref('Class', { required: true }),
  student: ref('User', { required: true }),
  studentName: String,
  text: { type: String, required: true },
  answered: { type: Boolean, default: false },
}, { timestamps: true }))

export const Report = model('Report', new Schema({
  type: { type: String, enum: ['student', 'message'], required: true },
  reporter: ref('User', { required: true }),
  reported: ref('User', { required: true }),
  class: ref('Class', { required: true }),
  session: ref('Session'),
  reason: { type: String, required: true },
  description: String,
  // exact copy of the message as it was when reported (stays even if the message is later deleted)
  evidence: {
    messageId: ref('Message'),
    text: String,
    sender: ref('User'),
    senderName: String,
    sentAt: Date,
    context: [{ senderName: String, text: String, sentAt: Date }],
  },
  status: { type: String, enum: ['submitted', 'under_review', 'resolved', 'dismissed'], default: 'submitted' },
  actions: [{ by: ref('User'), action: String, note: String, at: { type: Date, default: Date.now } }],
  views: [{ by: ref('User'), at: { type: Date, default: Date.now } }],
}, { timestamps: true }))

export const Group = model('Group', new Schema({
  name: { type: String, required: true },
  description: String,
  members: [ref('User')],
  managers: [ref('User')],
  createdBy: ref('User'),
}, { timestamps: true }))

export const GroupMessage = model('GroupMessage', new Schema({
  group: ref('Group', { required: true, index: true }),
  sender: ref('User', { required: true }),
  senderName: String,
  text: String,
  attachmentUrl: String,
  attachmentName: String,
}, { timestamps: true }))

export const Audit = model('Audit', new Schema({
  actor: ref('User'),
  actorEmail: String,
  action: { type: String, required: true },
  entity: String,
  detail: Schema.Types.Mixed,
}, { timestamps: true }))
