"""Build a static Pages gallery of pictures. Nothing is uploaded until someone types PUBLISH."""
import argparse
import hashlib
from html import escape
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import webbrowser

here=Path(__file__).resolve().parent
root=here.parents[1]
local=root/'Label review'
marker='gallery-files.json'
listing='screens.txt'
gallery='markbeachill/ui-review'

def require(condition,message):
    if not condition:
        raise ValueError(message)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def build(source,target):
    current=json.loads(subprocess.check_output([sys.executable,str(here/'map.py'),'--json'],cwd=root))
    report=json.loads((source/'review.json').read_text(encoding='utf8'))
    cfg=current['cfg']
    product=cfg['product']
    require(report['product']==product and report.get('complete'),'Wrong product or incomplete review')
    require(report['prompts']==current['prompts'] and report['source']==current['source'],'Sources changed. Capture again.')
    scenes={s['id']:s for s in current['scenes']}
    devices={r['device'] for r in report['results']}
    require(devices and devices<={'laptop','ipad','desktop','dark'},'Unknown view')
    expected={d+'-'+s for d in devices for s in scenes}
    require(len(report['results'])==len(expected) and {r['id'] for r in report['results']}==expected,
            'Only a complete set of screens can be copied. Run Review.cmd without a filter.')
    title=escape(cfg['title'])
    # The detailed screens go online at one size. A review on the computer can have them all.
    detail_size='laptop' if 'laptop' in devices else sorted(devices)[0]
    shown=[r for r in report['results'] if scenes[r['sceneId']]['step']!='detail' or r['device']==detail_size]
    # Group the detailed screens under their headings, after the others.
    shown.sort(key=lambda r:scenes[r['sceneId']]['step']=='detail')
    cards=[]
    hashes={}
    group=None
    for r in shown:
        scene=scenes[r['sceneId']]
        if scene.get('group')!=group:
            group=scene.get('group')
            cards.append(f'<h2 class="group">{escape(group)}</h2>')
        app=current['apps'][scene['app']]
        name=r['id']+'.png'
        require(r['status']=='Passed' and not r['errors'] and r['image']==name and
                r['id']==r['device']+'-'+scene['id'] and re.fullmatch('[a-z0-9-]+[.]png',name),
                'Failed or invalid capture '+r['id'])
        path=source/name
        require(path.is_file() and not path.is_symlink(),'Missing or linked image '+name)
        image=path.read_bytes()
        require(image.startswith(b'\x89PNG\r\n\x1a\n') and sha(image)==r['sha256'],'Image changed '+name)
        (target/name).write_bytes(image)
        hashes[name]=sha(image)
        caption=escape(r['name'])
        cards.append(f'<article id="{r["id"]}"><small>{escape(app["labels"]["app-name"])} · {r["device"]}</small>'
                     f'<h3>{caption}</h3><a href="{name}"><img loading="lazy" src="{name}" alt="{caption}"></a></article>')
    html=f"""<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · Screen gallery</title>
<style>body{{margin:3% 5%;background:#f6f6f1;color:#173d38;font:16px/1.5 system-ui}}main{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(440px,100%),1fr));gap:18px}}
article{{padding:17px;background:white;border:1px solid #d3e0dc;border-radius:14px}}img{{width:100%;max-height:380px;object-fit:cover;object-position:top}}h3{{font-size:20px;margin:4px 0 12px}}.group{{grid-column:1/-1;margin:22px 0 0}}</style>
<h1>{title} · Screen gallery</h1><p>{len(shown)} views with fictional examples, taken {escape(report['taken'][:10])}. Select an image to see it at full size. <a href="{listing}">Plain-text list of screens</a> for searching or for an AI assistant.</p>
<main>{''.join(cards)}</main></html>"""
    (target/'index.html').write_bytes(html.encode())
    hashes['index.html']=sha(html.encode())
    # The list of screens is written by the review, for the pictures copied here.
    words=subprocess.check_output(['node',str(here/'screen-list.mjs')],input=json.dumps({**report,'results':shown}).encode())
    (target/listing).write_bytes(words)
    hashes[listing]=sha(words)
    (target/marker).write_bytes(json.dumps(dict(product=product,files=hashes),indent=2).encode()+b'\n')
    return product

def copy_site(source,site):
    parent=site/'ui-review'
    require(not parent.is_symlink(),'Refusing a linked gallery directory')
    parent.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory(dir=parent) as tmp:
        fresh=Path(tmp)/'new'
        fresh.mkdir()
        product=build(source,fresh)
        dest=parent/product
        old=Path(tmp)/'old'
        require(product in ('tutor','reflective','writing-doctor','sports-reporter'),'Unexpected product ID')
        require(not dest.is_symlink(),'Refusing a linked product directory')
        if dest.exists():
            require((dest/marker).is_file(),'Choose a separate destination. Existing folder is unmanaged.')
            manifest=json.loads((dest/marker).read_bytes())
            require(manifest['product']==product and set(p.name for p in dest.iterdir())==set(manifest['files'])|{marker},
                    'Existing gallery contains unrelated files')
            require(all(n in ('index.html',listing) or re.fullmatch('[a-z0-9-]+[.]png',n) for n in manifest['files']),
                    'Unexpected files in previous website inventory')
            for path in dest.iterdir():
                require(path.is_file() and not path.is_symlink(),'Unexpected gallery entry')
                if path.name!=marker:
                    require(sha(path.read_bytes())==manifest['files'][path.name],'Existing gallery was edited')
            dest.rename(old)
        try:
            fresh.rename(dest)
        except Exception:
            if old.exists(): old.rename(dest)
            raise
    print('Website copy:',dest/'index.html')
    return dest

def sizes(folder):
    return {p.name.split('-')[0] for p in folder.glob('*.png')}

def github(source,repo):
    require(re.fullmatch(r'[A-Za-z0-9-]+/[A-Za-z0-9_.-]+',repo) and
            repo.lower().split('/')[1] not in {'writing-doctor','tutorprompts','reflectivewriter','sports-reporter-tools','desktop-platform','prompt-platform'},
            'Use a separate, existing GitHub Pages repository for galleries')
    owner,name=repo.split('/')
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        site=Path(tmp)/'site'
        subprocess.run(['git','clone','--quiet','--depth','1','--branch','main',f'https://github.com/{repo}.git',str(site)],check=True)
        require((site/'index.html').is_file() and (site/'ui-review').is_dir(),'Expected an existing gallery site')
        product=json.loads((here/'product.json').read_text(encoding='utf8'))['product']
        online=sizes(site/'ui-review'/product)
        dest=copy_site(source,site)
        missing=online-sizes(dest)
        require(not missing,'The gallery online also has the sizes '+', '.join(sorted(missing))+
                '. Publishing now would remove them. Run Review-UI.cmd --size all, then try again.')
        rel=dest.relative_to(site).as_posix()
        git=['git','-C',str(site),'-c','core.autocrlf=false']
        subprocess.run(git+['add','-f','-A','--',rel],check=True)
        changed=subprocess.check_output(git+['diff','--cached','--name-only'],text=True).splitlines()
        if not changed:
            print('The pictures online are already the same.')
            return
        url=f'https://{owner}.github.io/{name}/ui-review/{dest.name}/'
        if not confirmed(f'{len(changed)} files are new or changed. Publish them at {url} ?'): return
        subprocess.run(git+['commit','--quiet','-m','Update '+dest.name+' screen gallery','--',rel],check=True)
        subprocess.run(git+['push','origin','HEAD:refs/heads/main'],check=True)
        print('Published. The website updates in a minute or two:',url)

def confirmed(question):
    print(question)
    print('Type PUBLISH and press Enter. Press Enter alone to stop here.',flush=True)
    try: answer=input()
    except EOFError: answer=''
    if answer.strip()=='PUBLISH': return True
    print('Nothing was published.')
    return False

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--from',dest='source',type=Path,default=local)
    group=parser.add_mutually_exclusive_group()
    group.add_argument('--site-root',type=Path,help='copy into a prepared website folder, and do not ask about publishing')
    group.add_argument('--github',metavar='OWNER/REPO',help='publish to another gallery repository')
    group.add_argument('--no-publish',action='store_true',help='make the local copy only')
    args=parser.parse_args()
    sys.stdout.reconfigure(line_buffering=True)
    try:
        if args.site_root: copy_site(args.source,args.site_root)
        else:
            copied=copy_site(args.source,local/'website')
            if not args.no_publish:
                if sys.stdin.isatty(): webbrowser.open((copied/'index.html').as_uri())
                repo=args.github or gallery
                print('Look through the copy that has just opened, then decide whether to put it online.')
                github(args.source,repo)
    except ValueError as error:
        sys.exit('Not copied or published: '+str(error))
