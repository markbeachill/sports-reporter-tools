// Takes the pictures and writes the review gallery. See README.md for the options.
import {plan,inventory} from './inventory.mjs'
import {createHash} from 'node:crypto'
import {execFileSync,spawn} from 'node:child_process'
import {existsSync,readFileSync,writeFileSync,mkdirSync,realpathSync} from 'node:fs'
import {cpus} from 'node:os'
import {resolve,join,dirname,extname,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {parseArgs} from 'node:util'
import {Script} from 'node:vm'
import {seed,exercise} from './scenes.mjs'
const here=import.meta.dirname,root=resolve(here,'../..')
const {values:v,positionals}=parseArgs({allowPositionals:true,options:{size:{type:'string'},scene:{type:'string'},label:{type:'string'},out:{type:'string'},before:{type:'string'},
  quick:{type:'boolean'},steady:{type:'boolean'},guide:{type:'boolean'},check:{type:'boolean'},open:{type:'boolean'}}})
const read=path=>readFileSync(path,'utf8')
const data=JSON.parse(execFileSync(process.env.PYTHON||'python',[join(here,'map.py'),'--json'],{cwd:root,encoding:'utf8',maxBuffer:1e8}))
const {cfg,apps,labels,scenes,prompts}=data
// A product can add its own detailed screens (product.json "detail"). TutorPrompts has Draft Desk's.
const detail=cfg.detail?await import(pathToFileURL(join(root,cfg.detail,'detail.mjs'))):null
const sizes={desktop:[1440,900],laptop:[1280,720],ipad:[1024,768],dark:[1440,900]}
const gallery=()=>read(join(here,'gallery.html'))
if(v.check){
  const all=new Set(plan(scenes,Object.keys(sizes),sizes,apps).map(r=>r.id))
  for(const [id,path] of Object.entries(cfg.pictures||{}))if(!all.has(id)||!existsSync(join(root,path)))throw Error('Website picture '+id+' or '+path+' is missing')
  new Script(gallery().split('<script>')[1].split('</script>')[0].replace('/*REPORT*/','{}'))
  const checked=detail?await detail.check():''
  console.log('Checked '+scenes.length+' screens and the gallery'+(checked&&'. '+checked))
  process.exit(0)
}
// Sizes and screens can be typed without their option names: PowerShell splits "D1,D5" into two words.
const words=text=>(text||'').split(/[\s,]+/).filter(Boolean)
const typed=positionals.flatMap(words)
let devices=[...new Set([...words(v.size),...typed.filter(w=>w==='all'||Object.hasOwn(sizes,w))])]
if(devices.includes('all'))devices=Object.keys(sizes)
if(!devices.length)devices=v.steady?['desktop','laptop','ipad']:['laptop']
if(devices.some(d=>!Object.hasOwn(sizes,d)))throw Error('Choose laptop, desktop, ipad, dark or all')
const wanted=[...words(v.scene),...typed.filter(w=>w!=='all'&&!Object.hasOwn(sizes,w))].map(w=>w.toLowerCase())
let selected=v.quick?scenes.filter(s=>s.step!=='detail'):scenes
if(v.label){
  const keys=new Set([v.label])
  for(let n=0;n<labels.length;n++)for(const l of labels)if(l.references.some(r=>keys.has(r)))keys.add(l.key)
  const ids=new Set(labels.filter(l=>keys.has(l.key)).flatMap(l=>l.screens))
  selected=selected.filter(s=>ids.has(s.id))
}
if(wanted.length){
  // One letter chooses a group of the detailed screens: W is W1 to W15.
  const matches=(s,w)=>s.id===w||s.step==='detail'&&w.length===1&&s.id[0]===w
  const unknown=wanted.filter(w=>!selected.some(s=>matches(s,w)))
  if(unknown.length)throw Error('Unknown screen: '+unknown.join(', '))
  selected=selected.filter(s=>wanted.some(w=>matches(s,w)))
}
if(v.steady&&!detail)throw Error('This product has no detailed screens')
// The pictures this product's own website shows: {capture ID: file}.
const pictures=cfg.pictures||{}
let planned=plan(selected,devices,sizes,apps)
if(v.guide)planned=plan(scenes,Object.keys(sizes),sizes,apps).filter(r=>Object.hasOwn(pictures,r.id))
if(v.steady)planned=[]
else if(!planned.length)throw Error('No mapped scene. Check map.py --find and add coverage.')
const partial=v.quick||v.label||wanted.length||v.guide||v.steady
// Steadiness is measured with a whole run. The dark size is laid out like the desktop size.
const measure=detail&&(v.steady||!partial)?devices.filter(d=>d!=='dark'):[]
const out=resolve(v.out||join(root,'Label review',partial&&!v.quick?'selection':'')),file=join(out,'review.json')
const before=v.before?resolve(v.before):null
if(before===out)throw Error('Use separate baseline and output directories')
const previous=before?JSON.parse(read(join(before,'review.json'))):null
if(previous&&(previous.product!==cfg.product||JSON.stringify(previous.prompts)!==JSON.stringify(prompts)))throw Error('Product or protected prompts changed')
if(existsSync(join(out,'index.html'))&&(!existsSync(file)||JSON.parse(read(file)).product!==cfg.product))throw Error('Choose an empty output directory')
const exe=[process.env.DD_BROWSER,...[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
  .flatMap(base=>['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe'].map(f=>join(base,f))),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p))
let commit=''
try{commit=execFileSync('git',['rev-parse','--short','HEAD'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()}catch{}
mkdirSync(out,{recursive:true})
const report={product:cfg.product,title:cfg.title,prompts,labels,results:planned,baseline:!!previous,run:process.env.REVIEW_RUN,complete:false,source:data.source,
  commit,taken:new Date().toISOString(),steadiness:{},extras:[]}
if(detail&&!v.steady)for(const [name,bytes] of Object.entries(await detail.extras())){
  writeFileSync(join(out,name),bytes)
  report.extras.push(name)
}
const origin='https://review.invalid'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.jpg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon'}
async function local(route){
  const url=new URL(route.request().url()),path=resolve(root,'.'+decodeURIComponent(url.pathname))
  const mime=types[extname(path)]
  if(url.origin!==origin||!mime||!existsSync(path)||![cfg.site,cfg.ui].some(d=>realpathSync(path).startsWith(resolve(root,d)+sep)))return route.abort()
  await route.fulfill({path,contentType:mime})
}
function flush(){
  inventory(out,report)
  writeFileSync(join(out,'failed-screens.json'),JSON.stringify(report.results.filter(r=>r.errors.length)
    .map(({id,name,errors})=>({id,name,errors})),null,2))
  writeFileSync(file,JSON.stringify(report,null,2))
  writeFileSync(join(out,'index.html'),gallery().replace('/*REPORT*/',()=>JSON.stringify(report).replaceAll('<','\\u003c')))
}
flush()
console.log('Planned '+planned.length+' screens in '+out)
const {chromium}=await import('playwright-core')
// Scroll bars take up room in the real app, so show them.
const browser=await chromium.launch({executablePath:exe,ignoreDefaultArgs:['--hide-scrollbars']})
console.log('Chromium '+browser.version())
const appFile=cfg.ui+(cfg.engine==='journal'?'/index.html':'/app.html')

async function newPage(device,id,errors){
  const [width,height]=sizes[device]
  const context=await browser.newContext({viewport:{width,height},colorScheme:device==='dark'?'dark':'light',serviceWorkers:'block',reducedMotion:'reduce',locale:'en-GB',timezoneId:'Europe/London'})
  await context.route('**/*',local)
  const p=await context.newPage()
  p.setDefaultTimeout(6500)
  // The same moment and free space every time, so an unchanged screen gives an unchanged picture.
  await p.clock.setFixedTime(new Date('2026-12-14T10:00:00Z'))
  await p.addInitScript(()=>{if(window.StorageManager)StorageManager.prototype.estimate=async()=>({usage:5e6,quota:1e10})})
  // The analysis report is shown in a frame with no scripts, so ours are refused there.
  p.on('console',m=>{if(['error','warning'].includes(m.type())&&!/'allow-scripts' permission is not set/.test(m.text()))console.warn(id+' console '+m.type()+' '+m.text().slice(0,400))})
  p.on('requestfailed',req=>console.warn(id+' request failed '+new URL(req.url()).pathname+' '+req.failure()?.errorText))
  p.on('pageerror',err=>{console.error(id,err.stack);errors.push(err.message)})
  return p
}
const openDetail=(p,device,id)=>detail.openScene(p,{id,size:device,url:origin+'/'+appFile,html:read(join(root,appFile))})

// The words a person can see in the picture, for the plain-text list of screens.
const visibleText=()=>{
  const lines=[]
  const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
  for(let node;node=walk.nextNode();){
    const text=node.data.replace(/\s+/g,' ').trim(),parent=node.parentElement
    if(!text||parent.closest('script,style,textarea,select'))continue
    const range=document.createRange();range.selectNodeContents(node)
    const seen=[...range.getClientRects()].some(b=>{
      const x=b.left+b.width/2,y=b.top+b.height/2
      const hit=b.width>1&&x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&document.elementFromPoint(x,y)
      return hit&&(hit===parent||hit.contains(parent)||parent.contains(hit))
    })
    if(!seen)continue
    const block=parent.closest('button,a,label,p,li,h1,h2,h3,h4,td,th,summary,.cm-line')||parent
    if(lines.at(-1)?.block===block)lines.at(-1).text+=' '+text
    else lines.push({block,text})
  }
  for(const box of document.querySelectorAll('textarea,input,select')){
    const b=box.getBoundingClientRect(),hit=b.width&&document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)
    if(hit!==box||['checkbox','radio','file','range','password'].includes(box.type))continue
    const value=box.tagName==='SELECT'?box.selectedOptions[0]?.text:box.value||box.placeholder
    if(!value?.trim())continue
    const label=box.labels?.[0]?.cloneNode(true)
    for(const control of label?.querySelectorAll('select,input,textarea,button')||[])control.remove()
    lines.push({text:'['+(box.getAttribute('aria-label')||label?.textContent||'Box').replace(/\s+/g,' ').trim()+'] '+value.replace(/\s+/g,' ').trim()})
  }
  return lines.map(l=>l.text)
}

async function take(result){
  const {device,id}=result,scene={...result,id:result.sceneId}
  const app=apps[scene.app],args={cfg,scene,app,dark:device==='dark'}
  const p=await newPage(device,id,result.errors)
  try{
    if(scene.step==='detail'){
      result.page=appFile
      try{await openDetail(p,device,scene.id)}catch(e){console.error(id,e.stack);result.errors.push(e.message.slice(0,350))}
    }else{
      await p.addInitScript(seed,args)
      const home=['home','card','transfer'].includes(scene.step)
      result.page=scene.step==='guide'?cfg.ui+'/guide.html':scene.step==='directory'?(cfg.directory||'docs/tools/single-tools.html'):home?cfg.site+'/'+(cfg.product==='tutor'?'draft-desk/':'')+'index.html':appFile
      await p.goto(origin+'/'+result.page,{waitUntil:'load',timeout:12000})
      try{await exercise(p,args)}catch(e){console.error(id,e.stack);result.errors.push(e.message.slice(0,350))}
      if(result.page===appFile)await p.waitForTimeout(700) // Let the app finish saving.
    }
    await p.evaluate(()=>document.fonts.ready)
    result.text=await p.evaluate(()=>{
      const main=document.querySelector('dialog[open]')||document.body
      const attrs=Array.from(main.querySelectorAll('[title],[aria-label],[placeholder]'))
        .filter(n=>n.getClientRects().length).map(n=>[n.title,n.getAttribute('aria-label'),n.placeholder].filter(Boolean).join(' '))
      return [main.innerText,...attrs].join('\n')
    })
    if(cfg.product==='writing-doctor' && /\bstudent(?:'s)? own AI chat|AI tutor['’]s feedback|your course rules/i.test(result.text))
      result.errors.push('Educational wording in a professional workflow')
    if(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2))result.errors.push('Horizontal page overflow')
    result.matches=labels.filter(l=>l.app===scene.app&&l.policy==='display'&&result.text.toLowerCase().includes(l.value.toLowerCase())).map(l=>l.key)
    const fullPage=['home','directory'].includes(scene.step)
    result.seen=fullPage?await p.evaluate(()=>document.body.innerText.split('\n').map(l=>l.trim()).filter(Boolean)):await p.evaluate(visibleText)
    const image=id+'.png'
    const png=await p.screenshot({path:join(out,image),animations:'disabled',caret:'hide',fullPage})
    result.image=image
    result.sha256=createHash('sha256').update(png).digest('hex')
    if(previous){
      const old=previous.results.find(r=>r.id===id)
      if(!old)result.added=true
      else if(old.errors.length||old.image!==image)result.errors.push('Failed baseline screen')
      else{
        const bytes=readFileSync(join(before,image))
        result.before='before-'+image
        writeFileSync(join(out,result.before),bytes)
        result.changed=!bytes.equals(png)
        result.oldText=old.text
      }
    }
  }catch(e){console.error(id,e.stack);result.errors.push(e.message.slice(0,350))}
  finally{await p.context().close()}
}
async function screen(result){
  const {id}=result,started=Date.now()
  console.log('START '+id+' | '+result.appName+' | '+result.name)
  await take(result)
  if(result.errors.length){
    console.warn(id+' RETRY '+result.errors.join(' ').slice(0,180))
    result.errors=[]
    await take(result)
  }
  result.elapsedMs=Date.now()-started
  result.status=result.errors.length?'Failed':'Passed'
  console.log(id,result.elapsedMs+'ms',result.errors.length?'FAIL '+result.errors.join(' ').slice(0,180):'OK')
  if(result.errors.length)process.exitCode=1
  flush()
}
async function steady(device){
  const errors=[]
  const p=await newPage(device,device+'-steady',errors)
  try{
    const measured=JSON.parse(await openDetail(p,device,'steady'))
    report.steadiness[device]=measured
    console.log('Steadiness at '+device+': '+measured.items.filter(i=>!i.ok).length+' of '+measured.items.length+' screens move or spill over')
  }catch(e){
    console.error(device+' steadiness '+e.stack)
    report.steadiness[device]={size:sizes[device],items:[{id:'failed',title:'Not measured',ok:false,notes:[e.message.slice(0,350)]}]}
    process.exitCode=1
  }finally{await p.context().close()}
  flush()
}
try{
  const jobs=[...planned.map(r=>()=>screen(r)),...measure.map(d=>()=>steady(d))]
  const worker=async()=>{for(let job;job=jobs.shift();)await job()}
  await Promise.all(Array.from({length:Math.max(1,Math.min(4,cpus().length>>1))},worker))
}finally{await browser.close()}
report.complete=true
flush()
const failed=planned.filter(r=>r.errors.length).length
console.log('Total '+planned.length+' | Failed '+failed)
if(v.guide){
  if(failed)throw Error('The website pictures were not copied because a screen failed')
  for(const [id,path] of Object.entries(pictures)){
    mkdirSync(dirname(join(root,path)),{recursive:true})
    writeFileSync(join(root,path),readFileSync(join(out,id+'.png')))
  }
  console.log('Copied '+planned.length+' pictures into the website')
}
console.log(join(out,'index.html'))
if(v.open){
  const command={win32:'explorer.exe',darwin:'open'}[process.platform]||'xdg-open'
  spawn(command,[join(out,'index.html')],{detached:true,stdio:'ignore'}).on('error',()=>{}).unref()
}
