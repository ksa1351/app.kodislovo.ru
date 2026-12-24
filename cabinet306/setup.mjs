import {spawnSync} from 'node:child_process'
import {randomBytes,createHash} from 'node:crypto'
import {readFileSync,writeFileSync,existsSync,unlinkSync} from 'node:fs'
import {createInterface} from 'node:readline/promises'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const rl=createInterface({input:process.stdin,output:process.stdout})
const run=(...args)=>{
 const r=spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js',...args],{stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false'}})
 if(r.status!==0)throw Error('Команда Cloudflare не выполнена. Проверьте сообщение выше и повторите запуск из этой же папки.')
}
async function main(){
 const file='wrangler.jsonc'
 if(!existsSync(file)){
  const name='cabinet306-'+randomBytes(5).toString('hex')
  writeFileSync(file,JSON.stringify({name,main:'worker.js',compatibility_date:'2025-12-01',workers_dev:true,preview_urls:false},null,2))
 }
 const config=readFileSync(file,'utf8'),name=config.match(/"name"\s*:\s*"(cabinet306-[a-f0-9]{10})"/)?.[1]
 if(!name)throw Error('Не удалось определить имя приложения.')
 console.log('Кабинет 306 · '+name+'\nВойдите в Cloudflare через Google. Проверьте аккаунт и разрешения Wrangler в браузере.')
 run('login')
 run('whoami')
 console.log('Будут настроены Worker и база D1 для '+name+'. Домен школы не меняется. Файлы уроков не загружаются.')
 if((await rl.question('Для продолжения введите 306 и нажмите Enter: ')).trim()!=='306')return
 if(!config.includes('database_id'))run('d1','create',name,'--binding','DB','--update-config')
 if(!readFileSync(file,'utf8').includes('database_id'))throw Error('Нет привязки базы DB. Проверьте wrangler.jsonc.')
 run('d1','execute','DB','--remote','--file=schema.sql','--yes')
 if(existsSync('installed.local')&&!process.argv.includes('--reset')){
  run('deploy')
 }else{
  const pass=randomBytes(18).toString('base64url')
  console.log('\nНовый пароль приложения (сохраните в менеджере паролей):\n\n'+pass+'\n')
  if((await rl.question('После сохранения пароля введите 306 и нажмите Enter: ')).trim()!=='306')return
  const secret='.secret-'+randomBytes(5).toString('hex')+'.json'
  writeFileSync(secret,JSON.stringify({LOGIN_HASH:createHash('sha256').update(pass).digest('hex')}),{mode:0o600,flag:'wx'})
  try{run('deploy','--secrets-file',secret)}finally{unlinkSync(secret)}
  writeFileSync('installed.local',name)
 }
 console.log('Откройте показанный выше адрес workers.dev. Войдите и нажмите «Импорт HTML». Сохраните эту папку для дальнейших обновлений.')
}
try{await main()}catch(e){console.error(e.message);process.exitCode=1}finally{rl.close()}
