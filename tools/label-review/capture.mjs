import {plan,inventory} from './inventory.mjs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {existsSync,readFileSync,writeFileSync,mkdirSync,realpathSync} from 'node:fs'
import {resolve,join,relative,extname,sep} from 'node:path'
import {parseArgs} from 'node:util'
import {seed,exercise} from './scenes.mjs'
const here=import.meta.dirname,root=resolve(here,'../..')
const {values:v}=parseArgs({options:{size:{type:'string',default:'laptop'},scene:{type:'string'},label:{type:'string'},out:{type:'string'},before:{type:'string'}}})
const read=path=>readFileSync(path,'utf8')
const data=JSON.parse(execFileSync(process.env.PYTHON||'python',[join(here,'map.py'),'--json'],{cwd:root,encoding:'utf8'}))
const {cfg,apps,labels,scenes,prompts}=data
const sizes={desktop:[1440,900],laptop:[1280,720],ipad:[1024,768],dark:[1440,900]}
const devices=v.size==='all'?Object.keys(sizes):[v.size]
if(devices.some(d=>!Object.hasOwn(sizes,d)))throw Error('Choose laptop, desktop, ipad, dark or all')
const out=resolve(v.out||join(root,'Label review',v.scene||v.label?'selection':'')),file=join(out,'review.json')
const before=v.before?resolve(v.before):null
if(before===out)throw Error('Use separate baseline and output directories')
const previous=before?JSON.parse(read(join(before,'review.json'))):null
if(previous&&(previous.product!==cfg.product||JSON.stringify(previous.prompts)!==JSON.stringify(prompts)))throw Error('Product or protected prompts changed')
if(existsSync(join(out,'index.html'))&&(!existsSync(file)||JSON.parse(read(file)).product!==cfg.product))throw Error('Choose an empty output directory')
let selected=scenes
if(v.label){
  const keys=new Set([v.label])
  for(let n=0;n<labels.length;n++)for(const l of labels)if(l.references.some(r=>keys.has(r)))keys.add(l.key)
  const ids=new Set(labels.filter(l=>keys.has(l.key)).flatMap(l=>l.screens))
  selected=selected.filter(s=>ids.has(s.id))
}
if(v.scene)selected=selected.filter(s=>s.id===v.scene)
if(!selected.length)throw Error('No mapped scene. Check map.py --find and add coverage.')
const exe=[process.env.DD_BROWSER,...[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
  .flatMap(base=>['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe'].map(f=>join(base,f))),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p))
const planned=plan(selected,devices,sizes,apps)
mkdirSync(out,{recursive:true})
const report={product:cfg.product,title:cfg.title,prompts,labels,results:planned,baseline:!!previous,run:process.env.REVIEW_RUN,complete:false,source:data.source}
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
  const html=read(join(here,'gallery.html')).replace('/*REPORT*/',()=>JSON.stringify(report).replaceAll('<','\\u003c'))
  writeFileSync(join(out,'index.html'),html)
}
flush()
console.log('Planned '+planned.length+' screens in '+out)
const {chromium}=await import('playwright-core')
const browser=await chromium.launch({executablePath:exe})
console.log('Chromium '+browser.version())
try{
  for(const result of planned){
    const {device,id}=result,scene={...result,id:result.sceneId}
    console.log('START '+id+' | '+result.appName+' | '+result.name)
    const [width,height]=sizes[device],app=apps[scene.app],args={cfg,scene,app,dark:device==='dark'}
    const context=await browser.newContext({viewport:{width,height},colorScheme:args.dark?'dark':'light',serviceWorkers:'block',reducedMotion:'reduce'})
    const started=Date.now()
    try{
      await context.route('**/*',local)
      await context.addInitScript(seed,args)
      const p=await context.newPage()
      p.setDefaultTimeout(6500)
      p.on('console',m=>{if(['error','warning'].includes(m.type()))console.warn(id+' console '+m.type()+' '+m.text().slice(0,400))})
      p.on('requestfailed',req=>console.warn(id+' request failed '+new URL(req.url()).pathname+' '+req.failure()?.errorText))
      p.on('pageerror',err=>{console.error(id,err.stack);result.errors.push(err.message)})
      const home=['home','card','transfer'].includes(scene.step)
      const path=scene.step==='guide'?cfg.ui+'/guide.html':scene.step==='directory'?(cfg.directory||'docs/tools/single-tools.html'):home?cfg.site+'/'+(cfg.product==='tutor'?'draft-desk/':'')+'index.html':cfg.ui+(cfg.engine==='journal'?'/index.html':'/app.html')
      result.page=path
      await p.goto(origin+'/'+path,{waitUntil:'load',timeout:12000})
      try{await exercise(p,args)}catch(e){console.error(id,e.stack);result.errors.push(e.message.slice(0,350))}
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
      const image=id+'.png'
      const png=await p.screenshot({path:join(out,image),animations:'disabled',fullPage:['home','directory'].includes(scene.step)})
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
          result.changed=!bytes.equals(readFileSync(join(out,image)))
          result.oldText=old.text
        }
      }
    }catch(e){console.error(id,e.stack);result.errors.push(e.message.slice(0,350))}
    finally{await context.close()}
    result.elapsedMs=Date.now()-started
    result.status=result.errors.length?'Failed':'Passed'
    console.log(id,result.elapsedMs+'ms',result.errors.length?'FAIL '+result.errors.join(' ').slice(0,180):'OK')
    if(result.errors.length)process.exitCode=1
    flush()
  }
}finally{await browser.close()}
report.complete=true
flush()
console.log('Total '+planned.length+' | Failed '+planned.filter(r=>r.errors.length).length)
console.log(join(out,'index.html'))
