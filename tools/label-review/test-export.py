"""Offline regression checks. Run after a complete local capture set."""
import csv
import json
import sys
import tempfile
from pathlib import Path
sys.dont_write_bytecode=True
from website import copy_site, local

report=json.loads((local/'review.json').read_bytes())
with (local/'captures.csv').open(encoding='utf-8-sig',newline='') as stream:
    rows=list(csv.DictReader(stream))
assert [r['Capture ID'] for r in rows]==[s['id'] for s in report['results']]
assert all(r['Screen name'] and r['Status']=='Passed' and (local/r['Image']).is_file() for r in rows)
with tempfile.TemporaryDirectory() as folder:
    site=Path(folder)
    target=copy_site(local,site)
    detailed={s['id'] for s in report['results'] if s['step']=='detail' and s['device']!='laptop'}
    expected={'index.html','gallery-files.json','screens.txt'}|{r['Image'] for r in rows if r['Capture ID'] not in detailed}
    words=(target/'screens.txt').read_text(encoding='utf8')
    assert all(p in words for p in expected if p.endswith('.png'))
    assert {p.name for p in target.iterdir()}==expected
    original=(target/'index.html').read_bytes()
    def reject(source):
        try:
            copy_site(source,site)
        except ValueError:
            assert (target/'index.html').read_bytes()==original
        else:
            raise AssertionError('Unsafe copy succeeded')
    extra=target/'keep.txt'
    extra.write_text('existing file')
    reject(local)
    assert extra.exists()
    extra.unlink()
    copy_site(local,site)
    bad=site/'bad'
    bad.mkdir()
    for key,value in [('complete',False),('source','stale'),('results',report['results'][:-1])]:
        (bad/'review.json').write_text(json.dumps({**report,key:value}))
        reject(bad)
    (bad/'review.json').write_text(json.dumps(report))
    (bad/rows[0]['Image']).write_bytes(b'changed')
    reject(bad)
print('Index, website scope, stale images, incomplete runs and preservation checks passed')
