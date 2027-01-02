"""SmartOrderX2: FastAPI routes using the caller's Supabase identity."""
from datetime import date
from typing import Literal
from uuid import UUID, uuid4
import re

import httpx
from fastapi import Depends, FastAPI, HTTPException
from fastapi.encoders import jsonable_encoder
from fastapi.security import HTTPBearer
from pydantic import BaseModel, Field

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
BASE = 'https://rgmrgecmrzszywmstqzw.supabase.co'
PUBLIC_KEY = 'sb_publishable_mybVqLoBJIaEuFwIFw46ew_jEw2ndhc'
bearer = HTTPBearer(auto_error=False)
Status = Literal['Received','In Review','Accepted','Cancelled']

class OrderCreate(BaseModel):
    part_name: str = Field(min_length=1,max_length=350)
    material: str | None = Field(default=None,max_length=350)
    quantity: int = Field(gt=0,le=9999999)
    deadline: date | None = None

class OrderStatusUpdate(BaseModel):
    status: Status
    previous: Status

class QualityNoteCreate(BaseModel):
    note: str = Field(min_length=1,max_length=350)

class ChatMessage(BaseModel):
    message: str = Field(min_length=1,max_length=350)

@app.middleware('http')
async def no_cache(request, call_next):
    response = await call_next(request)
    response.headers['Cache-Control']='private, no-store'
    return response

async def database(credentials=Depends(bearer)):
    if not credentials or credentials.credentials.count('.') != 2:
        raise HTTPException(401, 'Sign in first.')
    headers={'apikey':PUBLIC_KEY, 'Authorization':'Bearer '+credentials.credentials}
    async with httpx.AsyncClient(base_url=BASE,headers=headers,timeout=10) as client:
        try:
            user = await client.get('/auth/v1/user')
            if not user.is_success or not user.json().get('id'):
                raise HTTPException(401,'Please sign in again.')
            yield client
        except httpx.HTTPError:
            raise HTTPException(503,'Supabase is unavailable. Try again later.')

async def request(db,method,resource,filters=None,body=None):
    result=await db.request(method,'/rest/v1/'+resource,params=filters,
                            headers={'Prefer':'return=representation'},json=body)
    if not result.is_success:
        if result.status_code in (401,403):
            raise HTTPException(403,'Check your login and order access.')
        raise HTTPException(409,'The change was rejected. Check the fields and order status.')
    return result.json()

@app.get('/api/health')
def health():
    return {'status':'ok','ai':'openrouter' if configured() else 'tf-idf'}

@app.get('/api/orders')
async def orders(db=Depends(database)):
    return await request(db,'GET','orders',{'order':'created_at.desc',
        'select':'*,quality_notes(id,note,created_at),status_history(new_status,changed_at)'})

@app.get('/api/orders/{order_id}')
async def get_order(order_id:UUID,db=Depends(database)):
    data=await request(db,'GET','orders',{'id':'eq.'+str(order_id)})
    if not data:
        raise HTTPException(404,'Order not found.')
    return data[0]

@app.post('/api/orders',status_code=201)
async def create_order(order:OrderCreate,db=Depends(database)):
    data=jsonable_encoder(order)
    data['order_number']='SOX-'+uuid4().hex[:8].upper()
    return (await request(db,'POST','orders',body=data))[0]

async def update(db,order_id,previous,status):
    rows=await request(db,'PATCH','orders',{'id':'eq.'+str(order_id),'status':'eq.'+previous},{'status':status})
    if not rows:
        raise HTTPException(409,'Order missing or changed. Refresh and retry.')
    return rows[0]

@app.patch('/api/orders/{order_id}/status')
async def set_status(order_id:UUID,change:OrderStatusUpdate,db=Depends(database)):
    return await update(db,order_id,change.previous,change.status)

@app.delete('/api/orders/{order_id}/cancel')
async def cancel(order_id:UUID,ref_date:date|None=None,db=Depends(database)):
    rows=await request(db,'GET','orders',{'id':'eq.'+str(order_id),'select':'status,created_at'})
    if not rows: raise HTTPException(404,'Order not found.')
    order=rows[0]
    if order['status']!='Accepted':
        raise HTTPException(400,"Cannot cancel: only 'Accepted' orders can be cancelled (current status: "+order['status']+').')
    if ref_date:
        diff=(ref_date-date.fromisoformat(order['created_at'][:10])).days
        if diff<0 or diff>30:
            raise HTTPException(400,f'Cannot cancel: the reference date must be 0 to 30 days after the order was created (difference: {diff} days).')
    return await update(db,order_id,'Accepted','Cancelled')

@app.post('/api/orders/{order_id}/quality',status_code=201)
async def add_note(order_id:UUID,body:QualityNoteCreate,db=Depends(database)):
    return (await request(db,'POST','quality_notes',body={'order_id':str(order_id),'note':body.note}))[0]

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

from functools import lru_cache
from openrouter_client import choose, MODEL, configured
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

@lru_cache(maxsize=256)
def tag(msg):
    # Repeated messages reuse the answer; failures raise, so they are never cached.
    return choose('Tag each request with its intent. Use only create, view, list, change, note, other.',
                  EXAMPLES+msg, [' '+x for x in LABELS],prefix='Intent:').strip()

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
        model=LABELS[tag(msg)]
    except (ValueError,ImportError,RuntimeError,OSError) as err:
        print('AI fallback to TF-IDF:',err)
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
