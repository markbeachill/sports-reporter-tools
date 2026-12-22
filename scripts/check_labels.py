"""Check the label compiler against the reviewed prompt-platform commit, then compile the labels."""
from pathlib import Path
import hashlib,json
from product_labels import build
root=Path(__file__).resolve().parents[1]
for name, meta in json.loads((root/'labels.lock.json').read_text()).items():
    data=(root/name).read_bytes().replace(b'\r\n',b'\n')
    if hashlib.sha256(data).hexdigest()!=meta['sha256']:
        raise ValueError('Label module drift: '+name)
apps=build(root/'src/product.labels.json')
