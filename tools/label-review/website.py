"""Build a static, screenshot-only Pages gallery. No network unless --github is explicit."""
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

here=Path(__file__).resolve().parent
root=here.parents[1]
local=root/'Label review'
marker='gallery-files.json'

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
    cards=[]
    hashes={}
    for r in report['results']:
        scene=scenes[r['sceneId']]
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
                     f'<h2>{caption}</h2><a href="{name}"><img loading="lazy" src="{name}" alt="{caption}"></a></article>')
    html=f"""<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · Screen gallery</title>
<style>body{{margin:3% 5%;background:#f6f6f1;color:#173d38;font:16px/1.5 system-ui}}main{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(440px,100%),1fr));gap:18px}}
article{{padding:17px;background:white;border:1px solid #d3e0dc;border-radius:14px}}img{{width:100%;max-height:380px;object-fit:contain;object-position:top}}h2{{font-size:20px;margin:4px 0 12px}}</style>
<h1>{title} · Screen gallery</h1><p>{len(cards)} views with fictional examples. Select an image to see it at full size.</p>
<main>{''.join(cards)}</main></html>"""
    (target/'index.html').write_bytes(html.encode())
    hashes['index.html']=sha(html.encode())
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
            require(all(n=='index.html' or re.fullmatch('[a-z0-9-]+[.]png',n) for n in manifest['files']),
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

def github(source,repo):
    require(re.fullmatch(r'[A-Za-z0-9-]+/[A-Za-z0-9_.-]+',repo) and
            repo.lower().split('/')[1] not in {'writing-doctor','tutorprompts','reflectivewriter','sports-reporter-tools','desktop-platform','prompt-platform'},
            'Use a separate, existing GitHub Pages repository for galleries')
    pages=json.loads(subprocess.check_output(['gh','api','repos/'+repo+'/pages']))
    branch=pages['source']['branch']
    path=pages['source']['path']
    require(pages['build_type']=='legacy' and path in ('/','/docs') and branch in ('main','master','gh-pages'),
            'This command supports Pages published from a branch. Use --site-root for a workflow staging folder.')
    with tempfile.TemporaryDirectory() as tmp:
        checkout=Path(tmp)/'site'
        subprocess.run(['gh','repo','clone',repo,str(checkout),'--','--depth','1','--branch',branch],check=True)
        site=checkout/path.lstrip('/')
        require(not site.is_symlink() and (site/'index.html').is_file(),'Expected an existing Pages site with index.html')
        dest=copy_site(source,site)
        rel=dest.relative_to(checkout).as_posix()
        git=['git','-C',str(checkout),'-c','core.autocrlf=false']
        subprocess.run(git+['add','-f','-A','--',rel],check=True)
        if not subprocess.check_output(git+['diff','--cached','--name-only']):
            print('No changes to publish.')
            return
        url=pages['html_url'].rstrip('/')+'/ui-review/'+dest.name+'/'
        print('This publishes the reviewed screenshots and captions at',url)
        print('Repository',repo,'branch',branch,'folder',rel)
        print('Type PUBLISH to upload these files and press Enter.',flush=True)
        require(input()=='PUBLISH','Cancelled before upload')
        subprocess.run(git+['commit','-m','Update '+dest.name+' screen gallery','--',rel],check=True)
        subprocess.run(git+['push','origin','HEAD:refs/heads/'+branch],check=True)
        print('Uploaded. Check the Pages deployment for',url)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--from',dest='source',type=Path,default=local)
    group=parser.add_mutually_exclusive_group()
    group.add_argument('--site-root',type=Path,default=local/'website')
    group.add_argument('--github',metavar='OWNER/REPO')
    args=parser.parse_args()
    if args.github: github(args.source,args.github)
    else: copy_site(args.source,args.site_root)
