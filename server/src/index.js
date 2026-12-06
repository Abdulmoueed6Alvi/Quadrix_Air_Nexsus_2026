import 'dotenv/config'
import http from 'http'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import mongoose from 'mongoose'
import rateLimit from 'express-rate-limit'
import { initializeApp } from 'firebase-admin/app'
import { attachSocket } from './socket.js'
import { errorHandler } from './util.js'
import { Participation } from './models.js'
import authRoutes from './routes/auth.js'
import adminRoutes from './routes/admin.js'
import academicRoutes from './routes/academic.js'
import moderationRoutes from './routes/moderation.js'
import groupRoutes from './routes/groups.js'

initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID })

const origins = (process.env.CLIENT_URL || '').split(',').map((s) => s.trim()).filter(Boolean)
const app = express()
app.set('trust proxy', 1) // behind Render's proxy
app.use(helmet())
app.use(cors({ origin: origins.length ? origins : true }))
app.use(express.json({ limit: '200kb' }))
if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'))

app.get('/api/health', (req, res) => res.json({ ok: true, db: mongoose.connection.readyState === 1 }))

app.use('/api', rateLimit({ windowMs: 60_000, limit: 400, standardHeaders: true, legacyHeaders: false }))
app.use('/api/auth', authRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api', academicRoutes)
app.use('/api', moderationRoutes)
app.use('/api', groupRoutes)
app.use(errorHandler)

const server = http.createServer(app)
app.set('io', attachSocket(server, origins.length ? origins : true))

const port = process.env.PORT || 5000
server.listen(port, () => console.log(`server on port ${port}`))

try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 })
  await Participation.updateMany({ leftAt: null }, { leftAt: new Date() }) // close intervals left open by a restart
  console.log('mongo connected')
} catch (e) {
  console.error('mongo connection failed:', e.message)
}
