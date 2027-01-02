"""Pure NLP microservice. This service classifies messages and never writes orders."""
from datetime import date
import re
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

class ChatMessage(BaseModel):
    message: str = Field(min_length=1,max_length=350)

@app.get('/api/nlp-health')
def health():
    return {'status': 'ok', 'service': 'FastAPI NLP'}

def parse_command(body:ChatMessage):
    """Extract the original intents and entities. This route cannot change data."""
    msg=body.message.strip()
    if re.fullmatch(r'(list|show)( my| all)? orders[.!]?',msg,re.I):
        return {'intent':'list_orders'}
    ref=re.search(r'\bSOX-[a-z0-9-]+',msg,re.I)
    if ref:
        order=ref.group().upper()
        if re.match(r'^(?:log|add|save|record) (?:a )?(?:quality )?note\b',msg,re.I):
            note=msg.partition(':')[2].strip()
            if not note:
                raise HTTPException(422,'Add a colon followed by your note.')
            return dict(intent='add_quality_note',order_id=order,note=note)
        if re.match(r'^cancel\b',msg,re.I):
            return dict(intent='update_status',order_id=order,status='Cancelled')
        if re.match(r'^(set|update|mark|change|move)\b',msg,re.I):
            for status in ('In Review','Accepted','Received','Cancelled'):
                if msg.lower().rstrip('.!').endswith(' '+status.lower()):
                    return dict(intent='update_status',order_id=order,status=status)
            raise HTTPException(422,'Choose Received, In Review, Accepted or Cancelled.')
        return dict(intent='get_order',order_id=order)
    match=re.fullmatch(r'(?:please )?(?:(?:create|add|place|make|new)(?: an?| the)?(?: new)? )?order(?: for| of)? ([1-9]\d{0,6}) (.+)',msg,re.I)
    if match:
        part,material,deadline=re.fullmatch(r'(.+?)(?: made of (.+?))?(?: (?:by|due) (\d{4}-\d\d-\d\d))?',match[2],re.I).groups()
        if deadline:
            try:
                date.fromisoformat(deadline)
            except ValueError:
                raise HTTPException(422,'Use a valid deadline in YYYY-MM-DD format.')
        return dict(intent='create_order',quantity=int(match[1]),part_name=part,material=material,deadline=deadline)
    return dict(intent='unknown')

from small_model import choose, MODEL
from intent import REF, QTY, predict

EXAMPLES = """Request: Please purchase 30 bolts
Intent: create
Request: How is SOX-903 doing?
Intent: view
Request: Show all my purchases
Intent: list
Request: Mark SOX-456 as Accepted
Intent: change
Request: Add a note for SOX-678: tested
Intent: note
Request: What time is it?
Intent: other
Request: """
LABELS={'create':'create_order','view':'get_order','list':'list_orders',
        'change':'update_status','note':'add_quality_note','other':'unknown'}

@app.post('/api/chat')
def classify(body: ChatMessage):
    """Model proposes an intent. Validate entities independently of predictions."""
    msg=body.message.strip()
    refs=re.findall(REF,msg,re.I)
    head,_,note=msg.partition(':')
    if len(refs)>1 or re.search(r"\b(no|not|never|without|don['’]?t|do\s+not|shouldn['’]?t|cannot|can['’]?t)\b",head,re.I):
        return dict(intent='unknown',engine='validation',source='ambiguous')
    engine=MODEL
    try:
        label=choose('Tag each request with its intent. Use only create, view, list, change, note, other.',
                     EXAMPLES+msg, [' '+x for x in LABELS],prefix='Intent:').strip()
        model=LABELS[label]
    except (ValueError,ImportError,RuntimeError,OSError):
        engine='TF-IDF'
        model=None
    intent=predict(msg,model)
    def answer(result,source='NLP'):
        return dict(result,engine=engine,source=source)
    explicit=parse_command(body)
    if explicit['intent'] not in ('unknown','get_order'):
        return answer(explicit,'agreement' if model==explicit['intent'] else 'validated command')
    if refs:
        ref=refs[0].upper()
        if intent=='add_quality_note' and note.strip():
            return answer(dict(intent=intent,order_id=ref,note=note.strip(),confirm=True))
        if intent=='update_status' and not re.match(r'^(has|is|was|when|why|did|how|what)\b',head,re.I):
            options={'Accepted':r'accept(?:ed)?|approve','In Review':r'(?:in|under) review',
                     'Received':'received','Cancelled':r'cancel(?:led)?'}
            statuses=[k for k,v in options.items() if re.search(r'\b(?:'+v+r')\b',head,re.I)]
            if len(statuses)==1:
                return answer(dict(intent=intent,order_id=ref,status=statuses[0],confirm=True))
        return answer(explicit,'lookup')
    if intent=='create_order':
        match=re.search(QTY,msg.rstrip('.?!'),re.I)
        if match and len(match[2])<=330 and re.search(r'\b(need|want|like|order|buy|get|purchase|source|send)\b',msg[:match.start()],re.I):
            result=parse_command(ChatMessage(message='Order '+match[1]+' '+match[2]))
            return answer(dict(result,confirm=True),'model' if model==intent else 'NLP')
    if intent=='list_orders' and re.search(r'\b(orders?|ordered|purchases)\b',msg,re.I):
        return answer(dict(intent=intent))
    return answer(dict(intent='unknown'))
