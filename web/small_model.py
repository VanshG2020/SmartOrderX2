"""CPU inference for SmolLM2-135M-Instruct. Never execute model text."""
from pathlib import Path
from threading import Lock
from functools import lru_cache

lock = Lock()
MODEL = 'SmolLM2-135M-Instruct'

@lru_cache(maxsize=1)
def runtime():
    import numpy as np
    import onnxruntime as ort
    from tokenizers import Tokenizer
    folder=Path(__file__).resolve().parent/'weights'
    if not (folder/'model_quantized.onnx').is_file():
        from tempfile import TemporaryDirectory
        from fetch_model import download
        with TemporaryDirectory() as tmp:
            folder=Path(tmp)
            download(folder)
            return load_session(folder,np,ort,Tokenizer)
    return load_session(folder,np,ort,Tokenizer)

def load_session(folder,np,ort,Tokenizer):
    tokenizer=Tokenizer.from_file(str(folder/'tokenizer.json'))
    if hasattr(tokenizer,'compile'):
        tokenizer=tokenizer.compile()
    opt=ort.SessionOptions()
    opt.intra_op_num_threads=1
    opt.inter_op_num_threads=1
    opt.enable_cpu_mem_arena=False
    session=ort.InferenceSession(str(folder/'model_quantized.onnx'),opt,providers=['CPUExecutionProvider'])
    return np,tokenizer,session

def choose(system,text,choices,prefix=''):
    """Decode only permitted completions. Never pass unrestricted output to the apps."""
    with lock:
        np,tok,session=runtime()
        clean=text.replace('<','').replace('>','')
        prompt=f'<|im_start|>system\n{system}<|im_end|>\n<|im_start|>user\n{clean}<|im_end|>\n<|im_start|>assistant\n{prefix}'
        ids=tok.encode(prompt).ids
        if len(ids)>512:
            raise ValueError('Too many tokens')
        valid=[(answer,tok.encode(answer).ids+[2]) for answer in choices]
        cache={i.name:np.zeros((1,3,0,64),dtype=np.float32) for i in session.get_inputs()[3:]}
        offset=0
        while len(valid)>1:
            # Advance through shared tokens without additional inference.
            while len({tokens[0] for _,tokens in valid})==1:
                ids.append(valid[0][1][0])
                valid=[(a,ts[1:]) for a,ts in valid]
            size=offset+len(ids)
            y,*kv=session.run(None,dict(input_ids=np.array([ids],dtype=np.int64),
                attention_mask=np.ones((1,size),dtype=np.int64),
                position_ids=np.arange(offset,size,dtype=np.int64)[None,:],**cache))
            logits=y[0,-1]
            token=max((ts[0] for _,ts in valid),key=lambda t:float(logits[t]))
            valid=[(a,ts[1:]) for a,ts in valid if ts[0]==token]
            offset=size
            ids=[token]
            cache=dict(zip(cache,kv))
        return valid[0][0]
