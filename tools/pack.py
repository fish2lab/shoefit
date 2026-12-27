"""Bake results on disk: parts reused only while their inputs are the same, and a blob the header names by its content."""
import hashlib, json, os, pickle


def digest(*parts):
    h = hashlib.sha256()
    for p in parts: b = p if isinstance(p, bytes) else str(p).encode(); h.update(len(b).to_bytes(8, 'little')); h.update(b)
    return h.hexdigest()


def write(path, data):
    """whole or not at all"""
    with open(path + '.part', 'wb') as f: f.write(data)
    os.replace(path + '.part', path)


def recall(path, key):
    """the part stored under this key, or None. Reads the key first: a part from other inputs is never unpickled"""
    try:
        with open(path, 'rb') as f: return pickle.load(f) if f.read(64) == key.encode() else None
    except FileNotFoundError: return None


def remember(path, key, part): write(path, key.encode() + pickle.dumps(part))


def load(out):
    """(header, blob), checked against each other"""
    head = json.load(open(f'{out}/shoefit.json')); blob = open(f"{out}/{head['bin']['file']}", 'rb').read()
    if hashlib.sha256(blob).hexdigest() != head['bin']['sha256']: raise SystemExit('blob does not match its header')
    return head, bytearray(blob)


def publish(out, head, blob):
    """The blob goes out under a name of its own, then the header that names it. A reader sees the old pair or the new one, never a mix."""
    sha = hashlib.sha256(blob).hexdigest(); head['bin'] = dict(file=f'shoefit-{sha[:16]}.bin', bytes=len(blob), sha256=sha)
    try: old = json.load(open(f'{out}/shoefit.json'))['bin']['file']
    except (FileNotFoundError, KeyError): old = None
    os.makedirs(out, exist_ok=True); write(f"{out}/{head['bin']['file']}", bytes(blob)); write(f'{out}/shoefit.json', json.dumps(head).encode())
    if old and old != head['bin']['file']: os.remove(f'{out}/{old}')
