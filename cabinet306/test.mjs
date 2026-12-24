import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {readFileSync as read} from 'node:fs'
import {randomBytes,createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {app} from './pages.js'
const password=randomBytes(18).toString('base64url')
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'cabinet306',modules:['worker.js','pages.js'].map(path=>({path,type:'ESModule'})),compatibilityDate:'2025-12-01',d1Databases:['DB'],bindings:{LOGIN_HASH:createHash('sha256').update(password).digest('hex')}}]}))
const origin='https://local.test'
let cookie=''
async function req(path,body,code=200,method=body?'POST':'GET',from=origin){
 const r=await mf.dispatchFetch(origin+path,{method,headers:{Origin:from,'X-Lesson':'1',Cookie:cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
 assert.equal(r.status,code,path+' '+method+' '+r.status)
 if(path==='/login'&&code===200)cookie=r.headers.get('set-cookie').split(';')[0]
 return path==='/'?r.text():r.json()
}
try{
 const db=await mf.getD1Database('DB')
 await db.exec(read('schema.sql','utf8'))
 assert.ok((await req('/')).includes('Войти'))
 await req('/api/days',null,401)
 await req('/login',{password:'wrong'},401)
 await req('/login',{password},403,'POST','https://other.test')
 await req('/login',{password})
 assert.equal(await req('/'),app)
 const day=process.argv[2]?JSON.parse(read(process.argv[2],'utf8').split('id="seed">')[1].split('</script>')[0]):{date:'2026-01-01',cards:[{plan:'План',files:[],links:[],title:'Тема',note:'а'.repeat(2100000)}]}
 const path='/api/'+day.date
 const {rev}=await req(path,{day,rev:''},200,'PUT')
 assert.deepEqual((await req(path)).day,day)
 assert.deepEqual((await req('/api/days')).days,[day.date])
 await req(path,{day,rev:''},409,'PUT')
 day.cards[0].done=true
 await req(path,{day,rev},200,'PUT')
 await req(path,{day,rev},409,'PUT')
 assert.deepEqual((await req(path)).day,day)
 await req('/logout',{})
 await req(path,null,401)
 for(let i=0;i<11;i++)await req('/login',{password:'wrong'},i<10?401:429)
 console.log('PASS',day.cards.length,'cards, auth, origin, D1, conflict, logout, rate limiting')
}finally{await mf.dispose()}
