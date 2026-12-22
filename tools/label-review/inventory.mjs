import {screenList} from './screen-list.mjs'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
const titles={home:'Website home',directory:'Tool directory',guide:'Editor guide',drafts:'All drafts',card:'Website check',transfer:'Website to editor',choose:'Choose a tool',send:'Send or copy',feedback:'Feedback',finding:'Mistake follow-up',history:'History',settings:'Document settings',preview:'Preview prompt',reply:'Saved feedback',action:'Action plan',versions:'Saved versions'}
export function plan(scenes,devices,sizes,apps){
  return devices.flatMap(device=>scenes.map(scene=>{
    const app=apps[scene.app],tool=app.tools[scene.choice]
    const name=scene.step==='detail'?scene.name:titles[scene.step]+(tool?' — '+tool.title:'')
    const id=device+'-'+scene.id
    if(scene.step!=='detail'&&!titles[scene.step]||!name||!/^[a-z0-9-]+$/.test(id))throw Error('Unregistered capture '+id)
    return {...scene,sceneId:scene.id,id,device,name,appName:app.labels['app-name'],tool:tool?.code||'',
      viewport:sizes[device].join('x'),filename:id+'.png',status:'Pending',errors:[]}
  }))
}
const html=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function csv(value){
  const s=String(value??'')
  return '"'+(/^[=+@\-\t\r]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'
}
export function inventory(out,report){
  const headers=['Capture ID','Screen name','Group','App','App ID','Tool','Choice','View','Viewport','Status','Image','Page','Review question','Repeat command','Error']
  const lines=[headers.map(csv).join(',')]
  const rows=report.results.map(r=>{
    const cmd='node tools/label-review/run.mjs --size '+r.device+' --scene '+r.sceneId+' --out "Label review/retry/'+r.id+'"'
    const row=[r.id,r.name,r.group||'Quick set',r.appName,r.app,r.tool,r.choice,r.device,r.viewport,r.status,r.filename,r.page,r.question,cmd,r.errors.join(' | ')]
    lines.push(row.map(csv).join(','))
    const link=r.image?'<a href="'+r.image+'">'+html(r.name)+'</a>':html(r.name)
    return '<tr><td>'+link+'<br><small>'+r.id+' · '+html(r.tool)+'</small></td><td>'+html(r.appName)+'<br>'+r.device+' · '+r.viewport+'</td><td>'+html(r.question)+'</td><td>'+r.status+'<br>'+html(r.filename)+'</td></tr>'
  })
  writeFileSync(join(out,'captures.csv'),'\uFEFF'+lines.join('\r\n')+'\r\n')
  writeFileSync(join(out,'screens.txt'),screenList(report))
  const total=report.results.length,passed=report.results.filter(r=>r.status==='Passed').length
  writeFileSync(join(out,'captures.html'),`<!doctype html><html lang="en"><meta charset="utf-8"><title>Capture index</title>
<style>body{max-width:1200px;margin:3% auto;padding:16px;font:16px/1.5 system-ui;color:#173d38}a{color:#006758}td,th{text-align:left;padding:12px;border-bottom:1px solid #ccd9d5}th{background:#e2efeb}small{color:#48605c}tr:hover{background:#f4f8f6}</style>
<h1>${html(report.title)} · Capture index</h1><p>${passed} of ${total} passed · <a href="captures.csv">Open spreadsheet</a> · <a href="index.html">Review gallery</a></p>
<table><thead><tr><th>Screen</th><th>Application and view</th><th>Review question</th><th>Result and filename</th></tr></thead><tbody>${rows.join('')}</tbody></table></html>`)
}
