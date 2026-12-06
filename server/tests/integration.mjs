import fs from 'fs'
import crypto from 'crypto'
import { spawn } from 'child_process'
import { createRequire } from 'module'
import { fileURLToPath } from 'url'
const { io } = createRequire(new URL('../../client/package.json', import.meta.url))('socket.io-client')
const env = Object.fromEntries(fs.readFileSync(new URL('../.env', import.meta.url),'utf8').split(/\r?\n/).filter(l=>l.includes('=')).map(l=>[l.split('=')[0],l.slice(l.indexOf('=')+1)]))
const cenv = Object.fromEntries(fs.readFileSync(new URL('../../client/.env', import.meta.url),'utf8').split(/\r?\n/).filter(l=>l.includes('=')).map(l=>[l.split('=')[0],l.slice(l.indexOf('=')+1)]))
const h = crypto.randomBytes(3).toString('hex')
const E = { adm:`adm${h}@uvc.test`, fac:`fac${h}@fac.test`, s1:`s1${h}@stud.test`, s2:`s2${h}@stud.test`, s3:`s3${h}@stud.test`, out:`out${h}@nope.test` }
const PORT = 5091, BASE = `http://localhost:${PORT}`
const dbUri = env.MONGODB_URI.replace(/\/[^/?]*\?/, '/webathon_test?')
const srv = spawn('node', [fileURLToPath(new URL('../src/index.js', import.meta.url))], { env: { ...process.env, ...env, PORT, MONGODB_URI: dbUri, ADMIN_EMAIL: E.adm, ALLOW_UNVERIFIED_TESTING: '1', NODE_ENV: 'test' }, stdio: ['ignore','pipe','pipe'] })
srv.stderr.on('data', d => process.stderr.write(d))
await new Promise((res, rej) => { srv.stdout.on('data', d => String(d).includes('mongo connected') && res()); setTimeout(()=>rej(new Error('server start timeout')), 30000) })

const T = {}, results = []
const check = (name, cond, note='') => results.push({ test: name, result: cond ? 'PASS' : 'FAIL', note: cond ? '' : String(note).slice(0,120) })
async function fb(path, body) { const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${path}?key=${cenv.VITE_FB_API_KEY}`, { method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify(body) }); return r.json() }
async function api(who, method, path, body) {
  const r = await fetch(BASE + '/api' + path, { method, headers: { 'content-type':'application/json', ...(T[who] ? { authorization: 'Bearer ' + T[who] } : {}) }, body: body ? JSON.stringify(body) : undefined })
  let j = null; try { j = await r.json() } catch {}
  return { s: r.status, j }
}
const sock = (who) => new Promise((res, rej) => { const s = io(BASE, { auth: { token: T[who] }, reconnection: false }); s.on('connect', () => res(s)); s.on('connect_error', rej) })
const emit = (s, ev, data) => new Promise(res => s.emit(ev, data, res))
const once = (s, ev, ms=4000) => new Promise((res, rej) => { const t = setTimeout(()=>rej(new Error('timeout '+ev)), ms); s.once(ev, d => { clearTimeout(t); res(d) }) })

try {
  for (const k of Object.keys(E)) { const j = await fb('signUp', { email: E[k], password: 'Test#'+h+'aA1', returnSecureToken: true }); T[k] = j.idToken; T[k+'_uid'] = j.localId; if (!j.idToken) throw new Error('signup failed '+JSON.stringify(j).slice(0,100)) }
  check('5 test Firebase users created', true)

  let r = await api('adm','GET','/auth/me'); check('me before register: unregistered', r.s===200 && r.j.registered===false)
  r = await api('adm','POST','/auth/register',{name:'Admin A'}); check('bootstrap admin registers as admin', r.s===201 && r.j.user.role==='admin', JSON.stringify(r.j))
  r = await api('fac','GET','/admin/users'); check('non-admin blocked from admin API', r.s===403 || r.s===401)
  r = await api('adm','POST','/admin/domains',{type:'student',domain:'@stud.test'}); check('admin adds student domain', r.s===201 && r.j.domain==='stud.test', JSON.stringify(r.j))
  r = await api('adm','POST','/admin/domains',{type:'faculty',domain:'fac.test'}); check('admin adds faculty domain', r.s===201)
  r = await api('out','POST','/auth/register',{name:'Outsider'}); check('unapproved domain rejected by server', r.s===403 && r.j.code==='DOMAIN_NOT_APPROVED', JSON.stringify(r.j))
  r = await api('fac','POST','/auth/register',{name:'Prof F'}); check('faculty registers as pending', r.s===201 && r.j.user.status==='pending' && r.j.user.role==='faculty')
  r = await api('fac','GET','/classes'); check('pending faculty cannot use app', r.s===403 && r.j.code==='ACCOUNT_PENDING', JSON.stringify(r.j))
  const facUser = (await api('adm','GET','/admin/users?role=faculty')).j.find(u=>u.email===E.fac)
  r = await api('adm','PATCH','/admin/users/'+facUser._id,{status:'active'}); check('admin approves faculty', r.s===200 && r.j.status==='active')
  for (const k of ['s1','s2','s3']) { r = await api(k,'POST','/auth/register',{name:'Student '+k}); if (!(r.s===201 && r.j.user.role==='student' && r.j.user.status==='active')) check('student register '+k,false,JSON.stringify(r.j)) }
  check('students register via approved domain', true)
  r = await api('s1','PATCH','/auth/me',{avatar:'https://evil.example/x.png'}); check('profile picture must be an uploaded image', r.s===400, JSON.stringify(r.j))
  r = await api('s1','PATCH','/auth/me',{avatar:'https://res.cloudinary.com/demo/image/upload/v1/a.jpg', name:'Student S1'}); check('user sets own profile picture and name', r.s===200 && r.j.user.avatar.includes('res.cloudinary.com') && r.j.user.name==='Student S1', JSON.stringify(r.j))
  r = await api('s1','PATCH','/auth/me',{avatar:null}); check('user removes profile picture', r.s===200 && !r.j.user.avatar, JSON.stringify(r.j))
  const stu = Object.fromEntries((await api('adm','GET','/admin/users?role=student')).j.map(u=>[u.email,u]))

  r = await api('s1','POST','/classes',{title:'X'}); check('student cannot create class', r.s===403)
  r = await api('fac','POST','/classes',{title:'Network Security',course:'CY-301',section:'A',schedule:'Mon 10:00'}); const cls = r.j; check('faculty creates class with code', r.s===201 && cls.code?.length===6)
  r = await api('s1','POST','/classes/join',{code:cls.code}); check('student joins by code', r.s===200)
  r = await api('s3','POST','/classes/join',{code:'ZZZZZZ'}); check('wrong code rejected', r.s===404)
  r = await api('fac','POST',`/classes/${cls._id}/students`,{email:E.s2}); check('faculty adds student by email', r.s===201, JSON.stringify(r.j))
  r = await api('s3','GET',`/classes/${cls._id}`); check('non-enrolled student cannot open class', r.s===403)
  r = await api('s1','GET',`/classes/${cls._id}`); check('student sees class without join code', r.s===200 && !('code' in r.j))
  r = await api('s1','GET',`/classes/${cls._id}/roster`); check('student cannot see roster', r.s===403)

  r = await api('fac','POST',`/classes/${cls._id}/sessions`,{title:'Lecture 1',startsAt:new Date().toISOString()}); const ses = r.j; check('faculty schedules session', r.s===201 && ses.status==='upcoming')
  const sTeacher = await sock('fac'), sS1 = await sock('s1'), sS2 = await sock('s2')
  let a = await emit(sS1,'class:join',{sessionId:ses._id}); check('student cannot join before class is live', a.ok===false, JSON.stringify(a))
  a = await emit(sTeacher,'class:join',{sessionId:ses._id}); check('teacher joins and starts class', a.ok && a.self.role==='teacher' && a.status==='live', JSON.stringify(a))
  const sigIn = once(sTeacher,'peer-joined')
  a = await emit(sS1,'class:join',{sessionId:ses._id}); check('enrolled student joins live class', a.ok && a.peers.length===1 && a.peers[0].role==='teacher', JSON.stringify(a))
  check('teacher notified of student', (await sigIn).role==='student')
  const out = await sock('s3'); a = await emit(out,'class:join',{sessionId:ses._id}); check('non-enrolled student cannot join class room', a.ok===false); out.close()

  const sigP = once(sTeacher,'signal'); sS1.emit('signal',{to:sTeacher.id,data:{sdp:{type:'offer',sdp:'x'}}}); const sg = await sigP; check('WebRTC signal student->teacher', sg.from===sS1.id)
  const chatP = once(sTeacher,'chat:message'); await emit(sS1,'chat:send',{text:'hello sir'}); const chat = await chatP; check('chat message persisted and delivered', chat.text==='hello sir' && chat._id)
  await emit(sS1,'chat:send',{text:'rude message here'}); 
  const qP = once(sTeacher,'q:new'); await emit(sS1,'q:ask',{text:'What is a nonce?'}); check('student question reaches teacher', (await qP).text==='What is a nonce?')
  const hP = once(sTeacher,'hands:update'); await emit(sS1,'hand:raise'); const hands = await hP; check('hand raise visible to teacher', hands.length===1)
  const ackP = once(sS1,'hand:acked'); await emit(sTeacher,'hand:ack',{uid:T.s1_uid}); await ackP; check('teacher acknowledges hand (student may speak)', true)
  a = await emit(sS1,'hand:ack',{uid:T.s1_uid}); check('student cannot acknowledge hands', a.ok===false)

  a = await emit(sS2,'class:join',{sessionId:ses._id}); await new Promise(r=>setTimeout(r,300)); sS2.close(); await new Promise(r=>setTimeout(r,500))
  r = await api('fac','GET',`/sessions/${ses._id}/participation`); const p2 = r.j.students.find(x=>x.student.email===E.s2)
  check('participation log records join and leave', p2 && p2.joins===1 && p2.intervals[0].leftAt && p2.totalMs>=200, JSON.stringify(r.j).slice(0,150))
  r = await api('s1','GET',`/sessions/${ses._id}/participation`); check('student cannot read participation log', r.s===403)

  r = await api('fac','POST',`/sessions/${ses._id}/attendance/start`,{minutes:5}); const win = r.j; check('faculty starts QR attendance window', r.s===201 && win.token)
  r = await api('s1','POST','/attendance/mark',{token:win.token}); check('student scans QR: present', r.s===201, JSON.stringify(r.j))
  r = await api('s1','POST','/attendance/mark',{token:win.token}); check('duplicate attendance prevented', r.s===409)
  r = await api('s3','POST','/attendance/mark',{token:win.token}); check('non-enrolled student cannot mark', r.s===403)
  r = await api('s1','POST','/attendance/mark',{token:'bogus-token-123'}); check('invalid token rejected', r.s===404)
  r = await api('fac','PUT',`/sessions/${ses._id}/attendance/${stu[E.s2]._id}`,{status:'late'}); check('faculty corrects attendance manually', r.s===200)
  r = await api('fac','GET',`/sessions/${ses._id}/attendance`); check('attendance list has both students', r.s===200 && r.j.length===2 && r.j.find(x=>x.student.email===E.s1).status==='present' && r.j.find(x=>x.student.email===E.s2).status==='late')
  r = await api('fac','GET',`/classes/${cls._id}/attendance-summary`); check('summary: 1 session, 100%', r.s===200 && r.j.sessions===1 && r.j.students.every(x=>x.percentage===100), JSON.stringify(r.j).slice(0,150))
  r = await api('s1','GET',`/classes/${cls._id}/my-attendance`); check('student sees own attendance', r.s===200 && r.j.percentage===100)
  r = await api('fac','GET','/analytics/attendance'); check('analytics: per-class on-time / late split', r.s===200 && r.j.classes[0].onTime===1 && r.j.classes[0].late===1 && r.j.classes[0].percentage===100, JSON.stringify(r.j).slice(0,160))
  r = await api('s1','GET','/analytics/attendance'); check('analytics: student sees only own record', r.s===200 && r.j.classes[0].students===1 && r.j.classes[0].low.length===0)
  r = await api('fac','PUT',`/sessions/${ses._id}/attendance/${stu[E.s2]._id}`,{status:'present', reason:'Arrived with a valid pass'}); check('late -> present correction is recorded', r.s===200 && r.j.corrections.length===2 && r.j.corrections[1].from==='late' && r.j.corrections[1].to==='present' && r.j.corrections[1].reason, JSON.stringify(r.j).slice(0,200))
  r = await api('fac','PUT',`/sessions/${ses._id}/attendance/${stu[E.s2]._id}`,{status:'late'})
  r = await api('fac','GET','/analytics/records'); check('records: one row per student per session with %', r.s===200 && r.j.rows.length===2 && r.j.rows.every(x=>x.percentage===100 && 'join' in x && 'minutes' in x && x.student.studentId), JSON.stringify(r.j).slice(0,200))
  r = await api('fac','GET','/analytics/records?status=late'); check('records: status filter', r.s===200 && r.j.rows.length===1 && r.j.rows[0].status==='late')
  r = await api('fac','GET','/analytics/records?q=Student%20s1'); check('records: search by student name', r.s===200 && r.j.rows.length===1 && r.j.rows[0].student.email===E.s1)
  r = await api('s1','GET','/analytics/records'); check('records: student sees only own rows', r.s===200 && r.j.rows.length===1 && r.j.rows[0].student.email===E.s1)
  r = await api('fac','GET','/analytics/records?from=2000-01-01&to=2000-01-02'); check('records: date range filter', r.s===200 && r.j.rows.length===0)
  r = await api('fac','POST',`/classes/${cls._id}/ai-insight`); check('AI/rule insight returns text', r.s===200 && r.j.text?.length>10, JSON.stringify(r.j).slice(0,100))

  r = await api('fac','POST',`/classes/${cls._id}/resources`,{title:'Week 1 slides',topic:'Week 1',url:'https://res.cloudinary.com/demo/raw/upload/sample.pdf'}); check('faculty publishes resource', r.s===201)
  r = await api('s1','GET',`/classes/${cls._id}/resources`); check('enrolled student sees resource', r.s===200 && r.j.length===1)
  r = await api('s3','GET',`/classes/${cls._id}/resources`); check('outsider cannot see resources', r.s===403)

  const msgs = (await api('fac','GET',`/classes/${cls._id}/messages`)).j; const bad = msgs.find(m=>m.text==='rude message here')
  r = await api('fac','POST','/reports',{type:'message',studentId:stu[E.s1]._id,classId:cls._id,sessionId:ses._id,messageId:bad._id,reason:'Disruptive',description:'Test'}); const rep = r.j; check('teacher reports a message with evidence', r.s===201 && rep.evidence.text==='rude message here' && rep.evidence.context.length>=1, JSON.stringify(r.j).slice(0,150))
  r = await api('fac','DELETE','/messages/'+bad._id); check('teacher deletes message from view', r.s===200)
  r = await api('adm','GET','/reports/'+rep._id); check('admin sees preserved evidence after deletion', r.s===200 && r.j.evidence.text==='rude message here')
  r = await api('fac','GET','/reports/'+rep._id); check('faculty cannot read report evidence', r.s===403)
  r = await api('s1','GET','/reports'); check('student cannot list reports', r.s===403)
  r = await api('adm','PATCH','/reports/'+rep._id,{status:'under_review',note:'checking'}); check('admin updates report status', r.s===200 && r.j.status==='under_review')
  r = await api('adm','GET','/reports/'+rep._id); check('views and actions are tracked', r.j.views.length>=1 && r.j.actions.length===1)
  r = await api('fac','POST','/reports',{type:'student',studentId:stu[E.s3]._id,classId:cls._id,reason:'x y z'}); check('cannot report student outside own class', r.s===400)

  r = await api('fac','DELETE',`/classes/${cls._id}/students/${stu[E.s2]._id}`,{reason:'test'}); check('teacher removes student from class', r.s===200)
  r = await api('s2','GET',`/classes/${cls._id}`); check('removed student loses access', r.s===403)
  r = await api('fac','GET',`/sessions/${ses._id}/participation`); check('removed student history is preserved', r.j.students.some(x=>x.student.email===E.s2))
  r = await api('s2','POST','/classes/join',{code:cls.code}); check('removed student cannot rejoin by code', r.s===403 || r.s===404)
  r = await api('fac','POST',`/classes/${cls._id}/students/${stu[E.s2]._id}/reinstate`); check('faculty cannot reinstate (admin only)', r.s===403)
  r = await api('adm','POST',`/classes/${cls._id}/students/${stu[E.s2]._id}/reinstate`); check('admin reinstates student', r.s===200)

  r = await api('fac','POST',`/sessions/${ses._id}/end`); check('teacher ends session', r.s===200 && r.j.status==='ended')
  a = await emit(await sock('s1'),'class:join',{sessionId:ses._id}); check('cannot join ended session', a.ok===false)

  r = await api('adm','POST','/groups',{name:'CS Faculty',description:'d',members:[facUser._id]}); const grp = r.j; check('admin creates faculty group', r.s===201 && grp.members.length===1)
  r = await api('adm','POST','/groups',{name:'Students?',members:[stu[E.s1]._id]}); check('students cannot be group members', r.s===201 && r.j.members.length===0)
  r = await api('fac','GET','/groups'); check('faculty sees own groups', r.s===200 && r.j.length>=1 && r.j.every(g=>g.members.some(m=>m._id===facUser._id)))
  r = await api('fac','POST',`/groups/${grp._id}/messages`,{text:'hi'}); check('plain member cannot post', r.s===403)
  const gs = await sock('fac'); a = await emit(gs,'group:join',{groupId:grp._id}); check('member joins group room', a.ok)
  const gP = once(gs,'group:message'); r = await api('adm','POST',`/groups/${grp._id}/messages`,{text:'Notice: meeting at 3'}); check('admin posts announcement (realtime)', r.s===201 && (await gP).text==='Notice: meeting at 3')
  r = await api('fac','GET',`/groups/${grp._id}/messages`); check('member reads announcements', r.s===200 && r.j.length===1)
  r = await api('s1','POST',`/groups/${grp._id}/messages`,{text:'x'}); check('student cannot read/post in faculty group', r.s===403)

  // ---- class groups, files, notifications, encryption at rest ----
  r = await api('s1','POST','/groups',{name:'Mine',classId:cls._id}); check('student cannot create groups', r.s===403)
  r = await api('fac','POST','/groups',{name:'Lab group A',classId:cls._id,allStudents:true}); const cg = r.j
  check('teacher creates class group with all students', r.s===201 && cg.kind==='class' && cg.members.length===3, JSON.stringify(r.j).slice(0,150))
  r = await api('s1','GET','/groups'); check('student sees own class group', r.s===200 && r.j.some(g=>g._id===cg._id))
  r = await api('s3','GET',`/groups/${cg._id}/messages`); check('non-member student blocked from class group', r.s===403)
  const s1g = await sock('s1'), s2g = await sock('s2'), facN = await sock('fac')
  a = await emit(s2g,'group:join',{groupId:cg._id}); check('student joins class group room', a.ok)
  const out3 = await sock('s3'); a = await emit(out3,'group:join',{groupId:cg._id}); check('outsider cannot join group room', a.ok===false); out3.close()
  const liveP = once(s2g,'group:message'), notP = once(facN,'notify')
  r = await api('s1','POST',`/groups/${cg._id}/messages`,{text:'Assignment draft attached',attachmentUrl:'https://res.cloudinary.com/demo/raw/upload/sample.pdf',attachmentName:'draft.pdf'}); const gm = r.j
  check('student posts message with a file', r.s===201 && gm.attachmentName==='draft.pdf' && gm.text==='Assignment draft attached', JSON.stringify(r.j).slice(0,150))
  const live = await liveP; check('classmate receives it live', live.text==='Assignment draft attached' && live.attachmentUrl)
  const nt = await notP; check('teacher gets a live notification', nt.title.includes('Lab group A') && nt.body==='Assignment draft attached', JSON.stringify(nt))
  r = await api('fac','POST',`/groups/${cg._id}/messages`,{text:'Looks good, see feedback'}); check('teacher replies in class group', r.s===201)
  r = await api('s1','POST',`/groups/${cg._id}/messages`,{text:'bad link',attachmentUrl:'javascript:alert(1)'}); check('non-https attachment rejected', r.s===400)
  {
    const { default: mg } = await import('mongoose'); const c = await mg.createConnection(dbUri).asPromise()
    const raw = await c.db.collection('groupmessages').findOne({ _id: new mg.Types.ObjectId(gm._id) })
    check('group message encrypted in database', raw.text.startsWith('enc:v1:') && !raw.text.includes('Assignment') && raw.attachmentUrl.startsWith('enc:v1:'), JSON.stringify(raw).slice(0,120))
    const rawChat = await c.db.collection('messages').findOne({})
    check('class chat encrypted in database', rawChat.text.startsWith('enc:v1:'))
    const rawRep = await c.db.collection('reports').findOne({ type:'message' })
    check('report evidence encrypted in database', rawRep.evidence.text.startsWith('enc:v1:') && rawRep.evidence.context.every(x=>x.text.startsWith('enc:v1:')))
    const rawN = await c.db.collection('notifications').findOne({ body: { $exists: true } })
    check('notification preview encrypted in database', rawN.body.startsWith('enc:v1:'))
    await c.close()
  }
  r = await api('s2','DELETE',`/groups/${cg._id}/messages/${gm._id}`); check("student cannot delete another's message", r.s===403)
  const rmP = once(s2g,'group:message:removed'); r = await api('fac','DELETE',`/groups/${cg._id}/messages/${gm._id}`); check('teacher removes a message (realtime)', r.s===200 && (await rmP)._id===gm._id)
  r = await api('s2','GET',`/groups/${cg._id}/messages`); check('removed message hidden from members', r.s===200 && r.j.find(m=>m._id===gm._id).deleted && !r.j.find(m=>m._id===gm._id).text)
  r = await api('s2','GET','/notifications'); check('student has unread notifications', r.s===200 && r.j.unread>=2, JSON.stringify(r.j).slice(0,120))
  r = await api('s1','GET','/notifications'); check('new resource and session notified to students', r.j.list.some(n=>n.kind==='resource') && r.j.list.some(n=>n.kind==='session-live'))
  r = await api('s2','POST','/notifications/read',{}); r = await api('s2','GET','/notifications'); check('mark all notifications read', r.j.unread===0)
  r = await api('fac','POST','/groups',{name:'Open study circle',classId:cls._id,joinable:true}); const og = r.j; check('teacher creates open group', r.s===201 && og.members.length===1)
  r = await api('s1','GET','/groups/discover'); check('student discovers joinable group', r.s===200 && r.j.some(g=>g._id===og._id))
  r = await api('s1','POST',`/groups/${og._id}/join`); check('student joins open group', r.s===200)
  r = await api('s3','POST',`/groups/${og._id}/join`); check('non-enrolled student cannot join', r.s===403)
  r = await api('fac','POST',`/groups/${og._id}/members`,{userId:stu[E.s3]._id}); check('teacher cannot add non-enrolled student', r.s===400)
  r = await api('s1','POST',`/groups/${og._id}/leave`); r = await api('s1','GET','/groups'); check('student leaves group', !r.j.some(g=>g._id===og._id))
  s1g.close(); s2g.close(); facN.close()

  r = await api('adm','GET','/admin/overview'); check('admin overview', r.s===200 && r.j.students===3 && r.j.classes===1, JSON.stringify(r.j))
  r = await api('adm','GET','/admin/audit'); check('audit trail recorded', r.s===200 && r.j.length>10)
  r = await api('adm','POST','/admin/users',{email:'invited@somewhere.test',role:'faculty'}); check('admin invites user directly', r.s===201 && r.j.status==='invited')
  r = await api('adm','PATCH','/admin/users/'+stu[E.s3]._id,{status:'suspended'}); check('admin suspends student', r.s===200)
  r = await api('s3','GET','/classes'); check('suspended account blocked', r.s===403 && r.j.code==='ACCOUNT_SUSPENDED', JSON.stringify(r.j))
  r = await api('adm','PATCH','/admin/users/'+(await api('adm','GET','/auth/me')).j.user._id,{status:'suspended'}); check('admin cannot suspend self', r.s===400)
  r = await fetch(BASE+'/api/classes'); check('no token -> 401', r.status===401)
} catch (e) { check('TEST RUN CRASHED', false, e.stack || e.message) }

// cleanup: firebase test accounts + test database
for (const k of Object.keys(E)) if (T[k]) await fb('delete', { idToken: T[k] }).catch(()=>{})
srv.kill()
const { default: mongoose } = await import('mongoose')
await mongoose.connect(dbUri); for (const c of await mongoose.connection.db.collections()) await c.deleteMany({}); await mongoose.disconnect()
console.table(results); console.log(results.filter(x=>x.result==='PASS').length + '/' + results.length + ' passed')
process.exit(results.some(x=>x.result==='FAIL')?1:0)
