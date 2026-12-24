import {app,login} from './pages.js'
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}
const html=s=>new Response(s,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
const send=(o={},status=200,cookie)=>Response.json(o,{status,headers:cookie?{...headers,'Set-Cookie':'__Host-lesson='+cookie+'; Secure; HttpOnly; Path=/; SameSite=Strict'}:headers})
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('')
async function handle(req,env){
 const {origin,pathname:p}=new URL(req.url),method=req.method,now=Date.now(),db=env.DB
 if(!db||!/^[a-f0-9]{64}$/.test(env.LOGIN_HASH||''))return send({},503)
 if(method!=='GET'&&(req.headers.get('Origin')!==origin||req.headers.get('X-Lesson')!=='1'))return send({},403)
 const sql=(q,...args)=>args.length?db.prepare(q).bind(...args):db.prepare(q)
 if(p==='/login'&&method==='POST'){
  if(Number(req.headers.get('Content-Length'))>1024)return send({},413)
  const ip=await hash(req.headers.get('CF-Connecting-IP')||'local')
  const row=await sql('INSERT INTO attempts VALUES(?,?,1) ON CONFLICT(ip) DO UPDATE SET n=CASE WHEN untiltime<=? THEN 1 ELSE n+1 END,untiltime=CASE WHEN untiltime<=? THEN excluded.untiltime ELSE untiltime END RETURNING n',ip,now+600000,now,now).first()
  if(row.n>10)return send({},429)
  const {password,remember}=await req.json()
  if(typeof password!=='string'||await hash(password)!==env.LOGIN_HASH)return send({},401)
  const id=crypto.randomUUID()+crypto.randomUUID(),seconds=remember===true?2592000:28800
  await db.batch([sql('DELETE FROM attempts WHERE ip=? OR untiltime<=?',ip,now),sql('DELETE FROM sessions WHERE expires<=?',now),sql('INSERT INTO sessions VALUES(?,?)',await hash(id+env.LOGIN_HASH),now+seconds*1000)])
  return send({},200,id+(remember===true?'; Max-Age='+seconds:''))
 }
 const id=req.headers.get('Cookie')?.match(/(?:^|; *)__Host-lesson=([a-f0-9-]{72})(?:;|$)/)?.[1]
 const token=id?await hash(id+env.LOGIN_HASH):''
 if(p==='/logout'&&method==='POST'){
  await sql('DELETE FROM sessions WHERE token=?',token).run()
  return send({},200,'; Max-Age=0')
 }
 const ok=token&&await sql('SELECT 1 FROM sessions WHERE token=? AND expires>?',token,now).first()
 if(method==='GET'&&p==='/')return html(ok?app:login)
 if(!ok)return send({},401)
 if(!p.startsWith('/api/')||req.headers.get('X-Lesson')!=='1')return send({},404)
 const k=p.slice(5)
 if(k==='days'&&method==='GET')return send({days:(await sql('SELECT day FROM days ORDER BY day DESC').all()).results.map(r=>r.day)})
 if(!/^\d{4}-\d{2}-\d{2}$/.test(k)||!Number.isFinite(Date.parse(k))||new Date(k).toISOString().slice(0,10)!==k)return send({},400)
 if(method==='GET'){
  const rows=(await sql('SELECT rev,data FROM days JOIN parts USING(day) WHERE day=? ORDER BY part',k).all()).results
  return rows.length?send({rev:rows[0].rev,day:JSON.parse(rows.map(r=>r.data).join(''))}):send({rev:'',day:null})
 }
 if(method!=='PUT')return send({},405)
 const limit=10000000
 if(Number(req.headers.get('Content-Length'))>limit)return send({},413)
 const body=await req.arrayBuffer()
 if(body.byteLength>limit)return send({},413)
 const {rev,day}=JSON.parse(new TextDecoder().decode(body))
 if(typeof rev!=='string'||day?.date!==k||!Array.isArray(day.cards)||!day.cards.every(c=>typeof c?.plan==='string'&&Array.isArray(c.files)&&Array.isArray(c.links)&&c.links.every(l=>/^https?:\/\//i.test(l.url))))return send({},400)
 // A single atomic D1 batch. Every write is guarded by the newly assigned revision.
 const next=crypto.randomUUID(),raw=JSON.stringify(day)
 const writes=[rev?sql('UPDATE days SET rev=? WHERE day=? AND rev=?',next,k,rev):sql('INSERT OR IGNORE INTO days VALUES(?,?)',k,next),
 sql('DELETE FROM parts WHERE day=? AND EXISTS(SELECT 1 FROM days WHERE day=? AND rev=?)',k,k,next)]
 for(let i=0,j=0;i<raw.length;j++){
  let end=Math.min(i+400000,raw.length)
  if(/[\uD800-\uDBFF]/.test(raw[end-1]))end--
  writes.push(sql('INSERT INTO parts SELECT day,?,? FROM days WHERE day=? AND rev=?',j,raw.slice(i,end),k,next))
  i=end
 }
 const result=await db.batch(writes)
 return result[0].meta.changes===1?send({rev:next}):send({},409)
}
export default {async fetch(req,env){try{return await handle(req,env)}catch(e){return send({},e instanceof SyntaxError?400:500)}}}
