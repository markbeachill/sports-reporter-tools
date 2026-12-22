// Based on TutorPrompts tools/ui-review/scene.js. Only injected into a fresh review context.
export function seed({cfg,scene,app,dark}){
  const desktop=scene.app.endsWith('-desktop')
  if(dark)for(const key of ['draftDesk.theme','reflective.theme','sportsReporter.theme'])localStorage.setItem(key,'dark')
  if(cfg.engine==='journal'){
    window.desktop={load:async()=>({format:'reflective-desktop/1',entries:[]}),save:async()=>{},onClose(){}}
    return
  }
  if(desktop)window.draftDeskDesktop={isDesktop:true}
  if(!location.pathname.endsWith('/app.html')||scene.step==='transfer')return
  const {text,topic}={...cfg,...cfg.examples?.[scene.choice]}, {reply}=cfg, time='2026-12-12T14:00:00Z'
  const finding=scene.step==='finding'
  const tool=finding?Object.values(app.tools).find(t=>t.code==='WT4-S'):app.tools[scene.choice]
  const steps=[{type:'snapshot',id:'v0',v:0,text,time,note:'First draft'}]
  if(['feedback','history','finding'].includes(scene.step)){
    const meta={time,promptVersion:cfg.promptVersion,version:0,toolCode:tool.code,toolTitle:tool.title}
    const first=text.split('.')[0]+'.', word=first.includes('dates')?'is':'stay'
    const sentences=[{n:1,text:first,start:0,end:first.length}]
    const response=['=== DRAFT DESK SENTENCE REVIEW ===','Tool: WT4-S — Find My Mistakes',
      'First focus: Check verb agreement.','','S1','Sentence: '+first,'Words: '+word,'Type: grammar',
      'Correction: '+(word==='is'?'are':'stays'),'Explanation: Check the subject of the verb.',
      'Grammar note: The verb agrees with its subject.','','Patterns:','- grammar: 1','=== END DRAFT DESK SENTENCE REVIEW ==='].join('\n')
    steps.push({...meta,type:'sent',id:'s1',scope:'whole',text,sentences,offset:0,words:text.split(' ').length,settings:{englishVariety:'UK English'}},
      {...meta,type:'feedback',id:'f1',forSentId:'s1',kind:finding?'sentence_review':'feedback',text:finding?response:reply})
  }
  const piece={id:'example',title:topic,created:time,updated:time,text,steps,options:{}}
  const ui={tab:finding?'feedback':'draft',scope:'whole',askStep:1,tool:tool?.code}
  localStorage.setItem(cfg.store||'draftDesk.v1',JSON.stringify({version:1,pieces:[piece],currentPieceId:piece.id,ui,trash:[],settings:{}}))
}

export async function exercise(page,{cfg,scene,app}){
  const {step,choice}=scene,t=app.tools[choice],loc=s=>page.locator(s).first()
  const click=async s=>loc(s).click()
  async function type(selector,text){
    await loc(selector).evaluate((input,value)=>{
      input.value=value
      input.dispatchEvent(new Event('input',{bubbles:true}))
    },text)
    if(await loc(selector).inputValue()!==text)throw Error('Input was lost: '+selector)
  }
  async function check(selector,expected){
    await loc(selector).waitFor({state:'visible'})
    const actual=await loc(selector).innerText()
    if(!actual.includes(expected))throw Error(selector+' expected '+expected+' but saw '+actual.slice(0,90))
    await loc(selector).scrollIntoViewIfNeeded()
  }
  if(step==='home'){
    if(cfg.product==='writing-doctor'){
      const titles=await page.locator('#grid .check strong').allTextContents()
      if(JSON.stringify(titles)!==JSON.stringify(Object.values(app.tools).map(t=>t.title)))throw Error('Card titles differ')
    }else await check('body',app.labels['open-app'].replace(/^Open /,''))
    return
  }
  if(step==='guide'){
    if(cfg.product==='sports-reporter'){
      for(const tool of Object.values(app.tools))await check('main',tool.code)
      await page.evaluate(()=>scrollTo(0,0))
      return
    }
    for(const key of ['tone','wordiness','practice','mistakes'])await check('body',app.tools[key].title)
    return
  }
  if(step==='directory'){
    for(const tool of Object.values(app.tools))await check('body',tool.title)
    return
  }
  if(cfg.engine==='journal'){
    await page.evaluate(()=>window.journalReady)
    await check('header strong',app.labels['app-name'])
    await loc('#title').fill(cfg.topic)
    await loc('#draft').evaluate((input,text)=>{
      input.value=text
      input.dispatchEvent(new Event('input',{bubbles:true}))
    },cfg.text)
    await check('#words',String(cfg.text.split(' ').length))
    if(step==='action'){await click('[data-tab=action]');await type('#next','Ask for another view before moving on.');return}
    if(step==='versions'){await click('#snapshot');await check('#versions','Saved version');return}
    await loc('#tool').selectOption(choice)
    await type('#excerpt',cfg.text)
    if(step==='preview'){await click('#preview');await check('#dialogTitle',t.title)}
    else{await type('#reply',cfg.reply);await click('#addReply');await check('#responses',t.title)}
    return
  }
  if(step==='transfer'||step==='card'){
    await click('[data-check="'+Object.keys(app.tools).indexOf(choice)+'"]')
    await check('#title',t.title)
    await type('#draft',t.requires?'Sentence: The dates is set. Mistake: is. Correction: are. Explanation: dates is plural.':cfg.text)
    if(step==='card')return
    if(await loc('#transfer').isDisabled())throw Error('Cannot continue in editor')
    await click('#transfer')
    await page.waitForURL('**/app.html*')
  }
  await page.waitForSelector('#dd-main[data-view]')
  if(!((await page.title()).includes(app.labels['app-name'])))throw Error('Incorrect window title')
  if(step==='drafts'){
    await click('#dd-drafts-btn')
    await check('.dd-home-name',app.labels['app-name'])
    return
  }
  if(step==='transfer'){await check('#dd-wiz-where',t.title);return}
  if(step==='settings'){await click('#dd-tab-options');await loc('#dd-subject').waitFor();return}
  if(step==='finding'){
    await loc('[data-open-review]').evaluate(b=>b.click())
    await check('.dd-mi-explain',t.title)
    if((await loc('.dd-mi-explain').innerText()).trim()!==t.title)throw Error('Lesson label drift')
    return
  }
  if(step==='feedback'||step==='history'){
    await click('#dd-tab-'+step)
    await check(step==='feedback'?'#dd-feedback-list':'#dd-history',t.title)
    return
  }
  await check('#dd-tab-ask',app.labels.review)
  await click('#dd-tab-ask')
  const item=page.locator('.dd-tool').filter({has:page.locator('.dd-tool-name').filter({hasText:t.title})}).first()
  await item.click()
  await check('#dd-wiz-where',t.title)
  if(step==='send'){
    for(let i=0;i<3;i++)await click('#dd-wiz-next')
    await loc('[data-wiz="4"]').waitFor()
    await check('#dd-wiz-where',t.title)
  }
}
