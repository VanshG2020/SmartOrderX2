"""Nearest-example intent classification using TF-IDF on normalized utterances."""
import math
import re
from collections import Counter

SAMPLES = {
 'create_order': ['order qty item','create order for qty item','i need qty item','please buy qty item',
                  'get us qty item','purchase qty item','i would like qty item','we want qty item',
                  'can you source qty item','send me qty item','could we get qty item'],
 'list_orders': ['show all my orders','list orders','what have i ordered','show my purchases',
                 'order history','what orders do i have','bring up my orders','see my orders'],
 'get_order': ['where is ref','how is ref doing','check ref','what is the status of ref',
               'has ref been accepted','is ref cancelled','track ref','show details for ref'],
 'update_status': ['accept ref','please approve ref','put ref under review','mark ref as received',
                   'move ref to in review','set ref to accepted','cancel ref','change status of ref to received'],
 'add_quality_note': ['add a note to ref','log note for ref','record inspection for ref',
                      'save a comment on ref','add feedback for ref','quality remark for ref'],
}
REF = r'\bSOX-[a-z0-9]+(?:-[a-z0-9]+)*\b'
QTY = r'\b([1-9]\d{0,6})\s+(.+)'
def features(sentence):
    words=re.findall('[a-z]+',sentence.lower())
    return set(words) | set(zip(words,words[1:]))

DOCS=[(label,features(s)) for label,examples in SAMPLES.items() for s in examples]
DF=Counter(f for _,doc in DOCS for f in doc)
WEIGHTS={f:(1+math.log((1+len(DOCS))/(1+n)))**2 for f,n in DF.items()}

def predict(text,model):
    text=re.sub(REF,'ref',text.lower()).partition(':')[0]
    query=features(re.sub(QTY,'qty item',text))
    def weight(tokens):
        return sum(WEIGHTS.get(t,6) for t in tokens)
    scores={}
    for label,doc in DOCS:
        cosine=weight(query & doc)/math.sqrt(max(1,weight(query)*weight(doc)))
        scores[label]=max(scores.get(label,0),cosine)
    # Agreement with the language model can resolve near ties.
    if model in scores:
        scores[model]+=0.12
    best=max(scores,key=scores.get)
    return best if scores[best]>=0.40 else 'unknown'
