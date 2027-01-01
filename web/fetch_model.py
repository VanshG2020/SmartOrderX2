"""Fetch public, revision-pinned weights once per running instance; never send user input."""
from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen
from concurrent.futures import ThreadPoolExecutor

base = 'https://huggingface.co/onnx-community/SmolLM2-135M-Instruct-ONNX/resolve/b8a5c0f183b78c55955a5364f610c36668b5e681/'
files = {
    'onnx/model_quantized.onnx': '0fab87142e3eb1fcacb881f8282e7473e62ad66920c347b81f088da6fda2da37',
    'tokenizer.json': '7d27c493c729a66ecefc837280b05d948b1ed50d130eebdbf911b1b36cf38ed7',
}
def fetch(file,folder):
    path=folder/Path(file).name
    path.parent.mkdir(exist_ok=True)
    for attempt in range(2):
        try:
            digest=sha256()
            with urlopen(base+file,timeout=20) as stream, path.open('wb') as out:
                while chunk:=stream.read(1048576):
                    digest.update(chunk)
                    out.write(chunk)
            if digest.hexdigest()!=files[file]:
                raise ValueError('Unexpected model digest')
            return
        except OSError:
            if attempt==1:
                raise

def download(folder):
    with ThreadPoolExecutor(2) as pool:
        list(pool.map(lambda file: fetch(file,folder), files))

if __name__=='__main__':
    download(Path('weights'))
