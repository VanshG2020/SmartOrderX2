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
    return {'status':'ok'}

@app.get('/api/orders')
async def orders(db=Depends(database)):
    return await request(db,'GET','orders',{'order':'created_at.desc',
        'select':'*,quality_notes(note),status_history(new_status,changed_at)'})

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
async def cancel(order_id:UUID,db=Depends(database)):
    return await update(db,order_id,'Accepted','Cancelled')

@app.post('/api/orders/{order_id}/quality',status_code=201)
async def add_note(order_id:UUID,body:QualityNoteCreate,db=Depends(database)):
    return (await request(db,'POST','quality_notes',body={'order_id':str(order_id),'note':body.note}))[0]

@app.post('/api/chat')
def classify(body:ChatMessage):
    """Extract the original intents and entities. This route cannot change data."""
    msg=body.message.strip()
    if re.fullmatch(r'(list|show)( my| all)? orders[.!]?',msg,re.I):
        return {'intent':'list_orders'}
    ref=re.search(r'\bSOX-[a-z0-9-]+',msg,re.I)
    if ref:
        order=ref.group().upper()
        if re.search(r'\bnote\b',msg,re.I):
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
