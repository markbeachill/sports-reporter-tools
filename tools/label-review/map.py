"""Resolve labels with the actual compiler. Never evaluate templates or search saved work."""
import argparse, hashlib, json, sys
from pathlib import Path
here = Path(__file__).resolve().parent
root = here.parents[1]
def read(path):
    return (root/path).read_text(encoding='utf-8')
def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()
def assigned(path, name):
    return json.JSONDecoder().raw_decode(read(path).split('window.'+name+' = ',1)[1].lstrip())[0]

cfg = json.loads(read(here/'product.json'))
sys.dont_write_bytecode = True
sys.path.insert(0,str(root/'scripts'))
from check_labels import apps
from product_labels import COMMON, TOKEN
spec = json.loads(read('src/product.labels.json'))
product = cfg['product']
journal = cfg['engine']=='journal'
doctor = product=='writing-doctor'
sports = product=='sports-reporter'
web, desktop = product+'-web', product+'-desktop'
if spec['product']!=product or set(apps)!={web,desktop}:
    raise ValueError('Review product registration')
scenes = []
def add(key, app, step, question, choice=None):
    scenes.append(dict(id=key,app=app,step=step,question=question,choice=choice))
add('home',web,'home','Can you recognise the product and choose where to begin?')
if journal:
    add('directory',web,'directory','Are the journal tools named consistently on the website?')
    for k in apps[desktop]['tools']:
        add('preview-'+k,desktop,'preview','Does the preview identify the selected tool and the text being shared?',k)
        add('reply-'+k,desktop,'reply','Does the retained feedback carry the same name?',k)
    add('action',desktop,'action','Can the writer decide and record what to try next?')
    add('versions',desktop,'versions','Can the writer return to their own earlier words?')
else:
    pick = 'tone' if doctor else 'report' if sports else 'wt3-p'
    if doctor:
        add('guide',web,'guide','Does the guide use the same names as the editor?')
        for k in apps[web]['tools']:
            add('card-'+k,web,'card','Does the description explain the check and keep the writer in control?',k)
        add('transfer',web,'transfer','Does the website open the editor with the same focus?',pick)
    if sports:
        add('directory',web,'directory','Can a writer tell which tool suits their piece?')
        add('guide',web,'guide','Does the guide point to every tool?')
    for a in (web,desktop):
        add(a+'-drafts',a,'drafts','Does the draft list identify the app correctly?')
        add(a+'-choose',a,'choose','Can the writer recognise the selected check?',pick)
    for k,t in apps[desktop]['tools'].items():
        if t['code']=='WT5-E':
            add('finding',desktop,'finding','Does a specific finding lead to the lesson?',k)
        elif doctor or sports or k in ('wt3-p','wt4-s','wt6','st2','at10'):
            add('choose-'+k,desktop,'choose','Is the tool name readable beside the draft?',k)
    for k in (('tone','wordiness') if doctor else (pick,)):
        for step,question in [('send','Is it clear who sends what to the provider?'),('feedback','Is the check recognisable in the response?'),('history','Can the writer trace which check they used?')]:
            add(step+'-'+k,desktop,step,question,k)
    add('settings',desktop,'settings','Do the document options suit this audience?')

if cfg.get('detail'):
    for key,entry in json.loads(read(cfg['detail']+'/catalog.json')).items():
        add(key.lower(),web,'detail',entry[4] if len(entry)>4 else '')
        scenes[-1].update(group=entry[0],name=key+' '+entry[1])

def hashes():
    if journal:
        return {k:digest(v['text']) for k,v in assigned(cfg['bundle'],'templates').items()}
    bundle=assigned(cfg['bundle'],'DRAFT_DESK_PROMPTS')
    cfg['promptVersion']=bundle['prompt_library_version']
    tools=bundle['tools']
    if {t['code'] for t in tools}!={t['code'] for t in apps[desktop]['tools'].values()}:
        raise ValueError('Tool coverage differs from the prompt bundle')
    return {t['code']+'-'+mode:digest(body) for t in tools for mode,body in
            [('chat',t['template']),('direct',t['templates']['direct'])]}

def trace(a,key):
    choices = apps[a]['tools']
    parts=key.split('.')
    k=parts[1] if len(parts)==3 and parts[0]=='tool' else None
    stages={'history-copy':['history'],'history-feedback':['history'],'privacy':['choose','send','transfer'],'review':['choose','send','reply'],'copy':['card','send'],'choose':['choose'],
            'options':['settings','send'],'context':['settings'],'feedback':['feedback','reply'],
            'open-app':['home'],'continue-app':['card'],'select-text':['transfer'],
            'library-name':['home','settings'],'about-app':['settings'],'ai-role':['feedback','reply']}
    def relevant(s):
        if s['app']!=a or s['step']=='detail': return False
        if not k: return key=='app-name' or s['step'] in stages.get(key,[])
        if s['step']=='guide': return doctor and k in ('mistakes','tone','wordiness','practice') and parts[-1]=='title'
        if s['step']=='directory': return True
        if s['step']=='home': return (doctor and parts[-1]!='focus') or (sports and parts[-1] in ('title','description'))
        if s['step']=='card' and s['choice']=='practice' and k=='mistakes': return parts[-1]=='title'
        if s['step']=='choose' and s['choice']!=k:
            return s['id']==a+'-choose' and choices[k]['code']!='WT5-E' and parts[-1]!='focus'
        if s['choice']!=k: return False
        return parts[-1]=='title' or s['step'] in ('card','choose','send','transfer')
    return [s['id'] for s in scenes if relevant(s)],choices.get(k,{}).get('code')

def rows():
    for a,data in apps.items():
        lib=data['libraryId']
        layers=[('apps.'+a,spec['apps'][a]),('product',spec),('libraries.'+lib,spec['libraries'][lib])]
        for key,value in data['labels'].items():
            layer,raw=next(((path,obj['labels'][data['locale']][key]) for path,obj in layers
                           if key in obj['labels'].get(data['locale'],{})),('common',COMMON.get(key)))
            location='scripts/product_labels.py COMMON (override in product)' if layer=='common' else 'src/product.labels.json # '+('' if layer=='product' else layer+'.')+'labels.'+data['locale']+'.'+key
            screens,code=trace(a,key)
            refs=TOKEN.findall(raw)
            if key.startswith('tool.') and key.endswith('.focus'):
                policy='prompt input'
            elif any(ref.endswith('.title') and key=='practice' for ref in refs):
                policy='display alias'
            else: policy='display'
            purposes={'title':'Name the selected check','category':'Group checks','description':'Explain the check',
                      'focus':'Steer the AI request','app-name':'Identify this application','library-name':'Identify the prompt library'}
            yield dict(app=a,library=lib,key=key,value=value,source=location,raw=raw,references=refs,
                       purpose=purposes.get(key.split('.')[-1],'Interface wording for '+key),code=code,
                       policy=policy,screens=screens)

def source_id():
    # Hash display sources and fixtures independently of the prompt-body lock.
    paths={root/path for path in cfg['sources']}|{here/'product.json',root/cfg['catalogue']}
    if cfg.get('detail'):
        paths.update(p for p in (root/cfg['detail']).iterdir() if p.is_file())
    for folder in (root/cfg['ui'],root/cfg['ui']/'js',root/cfg['ui']/'css',root/cfg['site']):
        for pattern in ('*.css','*.js','*.html'):
            paths.update(folder.glob(pattern))
    return digest(json.dumps([(p.relative_to(root).as_posix(),digest(read(p))) for p in sorted(paths)]))

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--find')
    p.add_argument('--json',action='store_true')
    p.add_argument('--check',action='store_true')
    opt=p.parse_args()
    entries=list(rows())
    if opt.find:
        q=opt.find.casefold()
        for r in entries:
            if q in json.dumps(r,ensure_ascii=False).casefold():print(json.dumps(r,ensure_ascii=False))
        paths=set(cfg['sources'])
        for folder in (root/cfg['ui'],root/cfg['ui']/'js'):
            for ext in ('*.js','*.html'):
                paths.update(path.relative_to(root).as_posix() for path in folder.glob(ext)
                             if path.name not in ('templates.js','catalogue.js','product-labels.js'))
        for path in sorted(paths):
            for n,line in enumerate(read(path).splitlines(),1):
                start=0
                while (at:=line.casefold().find(q,start))>=0:
                    print(f'{path}:{n}:{at+1}',line[max(0,at-40):at+len(q)+55].strip())
                    start=at+len(q)
        return
    if opt.check or opt.json:
        if assigned(cfg['catalogue'],'PRODUCT_CATALOGUE')!=apps: raise ValueError('Stale catalogue. '+cfg['rebuild'])
        bodies=hashes()
        lock=json.loads(read(here/'review.lock.json'))
        for file,sha in lock['files'].items():
            if digest(read(here/file))!=sha: raise ValueError('Shared review module drift: '+file)
        if bodies!=lock['prompts']: raise ValueError('Protected prompt bodies differ from the reviewed baseline')
        if opt.json:
            print(json.dumps(dict(source=source_id(),cfg=cfg,scenes=scenes,labels=entries,apps=apps,prompts=bodies)))
        else: print(product,len(entries),'resolved labels,',len(scenes),'scenes,',len(bodies),'protected prompts verified')
    else: print(json.dumps(entries,indent=2,ensure_ascii=False))
if __name__=='__main__': main()
