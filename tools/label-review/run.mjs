// The supervisor must start even if the browser dependency or catalogue is broken.
import {spawn} from 'node:child_process'
import {appendFileSync,mkdirSync,writeFileSync,existsSync,readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createInterface} from 'node:readline'
const here=import.meta.dirname,root=resolve(here,'../..')
const args=process.argv.slice(2)
const logs=join(root,'Label review','logs')
const run=new Date().toISOString().replace(/[:.]/g,'-')+'-'+process.pid
mkdirSync(logs,{recursive:true})
const log=join(logs,run+'.log'),latest=join(logs,'latest.log')
const kind=join(logs,args.includes('--copy')?'last-copy.log':'last-review.log')
for(const f of [latest,kind])writeFileSync(f,'')
function record(text,error=false){
  const line=new Date().toISOString()+' '+text
  for(const f of [log,latest,kind])appendFileSync(f,line+'\n')
  if(error)console.error(text)
  else console.log(text)
}
record('Run '+run+' | Node '+process.version+' | '+process.platform+' | '+args.join(' '))
record('Log '+log)
function execute(exe,argv,stdin='ignore'){
  return new Promise((ok,fail)=>{
    const child=spawn(exe,argv,{cwd:root,env:{...process.env,REVIEW_RUN:run},stdio:[stdin,'pipe','pipe']})
    for(const stream of [child.stdout,child.stderr])
      createInterface({input:stream}).on('line',s=>record(s,stream===child.stderr))
    child.on('error',fail)
    child.on('close',(code,signal)=>code===0?ok():fail(Error('Exit '+(signal||code)+' in '+argv[0])))
  })
}
try{
  const python=process.env.PYTHON||'python'
  if(args.includes('--local')){
    args.splice(args.indexOf('--local'),1)
    const cfg=JSON.parse(readFileSync(join(here,'product.json'),'utf8'))
    if(cfg.engine==='journal')await execute(python,['desktop/prepare.py'])
    await execute(python,[join(here,'map.py'),'--check'])
  }
  if(!args.includes('--copy')&&!args.includes('--check')&&!existsSync(join(here,'node_modules/playwright-core/package.json'))){
    const install=['ci','--prefix','tools/label-review','--ignore-scripts','--no-audit','--no-fund']
    if(process.platform==='win32')await execute('cmd.exe',['/d','/c','npm',...install])
    else await execute('npm',install)
  }
  if(args[0]==='--copy')await execute(python,[join(here,'website.py'),...args.slice(1)],'inherit') // It asks before publishing.
  else await execute(process.execPath,[join(here,'capture.mjs'),...args])
  record('PASS '+run)
}catch(e){
  record('FAIL '+e.message+' | See '+log,true)
  process.exitCode=1
}
