import subprocess,threading,tempfile,pathlib,os,json,urllib.request as u,urllib.error as err,time,secrets
from http.server import BaseHTTPRequestHandler,HTTPServer
from pathlib import Path
import socket, shutil
root_repo=Path(__file__).resolve().parents[2]
pb=shutil.which(os.getenv('POCKETBASE_BIN','pocketbase'))
assert pb, 'Set POCKETBASE_BIN to PocketBase 0.36.0'
with socket.socket() as sock:
 sock.bind(('127.0.0.1',0))
 port=sock.getsockname()[1]
subject='storeabcdefghij'
paystate='CONFIRMED'
class Mock(BaseHTTPRequestHandler):
 def log_message(self,*a): pass
 def do_GET(self):
  if self.path.endswith('/subscriptions?customer=cus_fake&limit=100'):
   return self.respond(dict(hasMore=False,data=[]))
  if self.path.endswith('/customers/cus_fake'):
   return self.respond(dict(id='cus_fake',name='TESTE Galeno Assinante 001',notificationDisabled=True))
  s=dict(id='sub_fake',customer='cus_fake',value=39.90,cycle='MONTHLY',billingType='CREDIT_CARD',externalReference=prod+':'+subject,status='ACTIVE')
  result=s if self.path.endswith('/sub_fake') else dict(hasMore=False,data=[dict(id='pay_test',subscription=s['id'],customer=s['customer'],value=s['value'],status=paystate,dueDate='2026-12-13')])
  self.respond(result)
 def do_POST(self):
  payload=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
  creations.append(payload)
  self.respond(dict(id='sub_fake'))
 def respond(self,result):
  self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps(result).encode())
server=HTTPServer(('127.0.0.1',0),Mock)
threading.Thread(target=server.serve_forever,daemon=True).start()
for prod in ['borali']:
 paystate='CONFIRMED'
 creations=[]
 with tempfile.TemporaryDirectory() as tmp:
  root=Path(tmp);(root/'pb_hooks').mkdir();(root/'pb_migrations').mkdir()
  code=(root_repo/'pocketbase/hooks/asaas_sandbox.pb.js').read_text().replace('https://api-sandbox.asaas.com/v3/',f'http://127.0.0.1:{server.server_port}/').replace('catch(_)','catch(_)')
  assert 'https://api-sandbox' not in code
  (root/'pb_hooks/test.pb.js').write_text(code)
  (root/'pb_migrations/9110_test.js').write_text((root_repo/'pocketbase/migrations/0014_asaas_sandbox.js').read_text())
  (root/'pb_migrations/9111_seed.js').write_text("""migrate(app=>{
    const users=app.findCollectionByNameOrId('users')
    users.fields.add(new TextField({name:'store_id'}));users.fields.add(new TextField({name:'role'}));app.save(users)
    const user=new Record(users);user.set('id','storeabcdefghij');user.set('email','test@example.invalid');user.setPassword('synthetic-only-pass');user.set('role','merchant');user.set('store_id','storeabcdefghij');app.save(user)
    const c=new Collection({name:'merchant_dues',type:'base',fields:['store_id','reference_month','due_date','payment_method','payment_note','status','paid_at','amount','is_exempt'].map(name=>({name,type:name==='amount'?'number':name==='is_exempt'?'bool':'text'}))})
    app.save(c)
    const d=new Record(c)
    d.set('store_id','storeabcdefghij');d.set('reference_month','2026-12');d.set('amount',39.9);d.set('due_date','2026-12-13');d.set('status','a_pagar');app.save(d)
  })""")
  token=secrets.token_hex(24)
  env={prod.upper()+'_ASAAS_'+k:v for k,v in dict(MODE='sandbox',SUBJECT=subject,CUSTOMER='cus_fake',KEY='$aact_hmlg_fixture',WEBHOOK_TOKEN=token,SUBSCRIPTION='sub_fake' if prod=='borali' else '',PRICE_CENTS='3990').items()}
  proc=subprocess.Popen([str(Path(pb).resolve()),'serve','--dir='+str(root/'pb_data'),'--hooksDir='+str(root/'pb_hooks'),'--migrationsDir='+str(root/'pb_migrations'),f'--http=127.0.0.1:{port}'],cwd=tmp,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  try:
   time.sleep(1)
   def event(event_id,sub='sub_fake',secret=token,op='webhook'):
    req=u.Request(f'http://127.0.0.1:{port}/backend/v1/asaas/'+prod+'/'+op,json.dumps(dict(id=event_id,payment=dict(subscription=sub))).encode(),{'Content-Type':'application/json','asaas-access-token':secret})
    try:res=u.urlopen(req)
    except err.HTTPError as ex:res=ex
    return json.load(res)['state']
   base=f'http://127.0.0.1:{port}'
   login=u.Request(base+'/api/collections/users/auth-with-password',json.dumps(dict(identity='test@example.invalid',password='synthetic-only-pass')).encode(),{'Content-Type':'application/json'})
   jwt=json.load(u.urlopen(login))['token']
   def auth(op):
    req=u.Request(base+'/backend/v1/asaas/'+prod+'/'+op,b'{}',{'Authorization':jwt,'Content-Type':'application/json'})
    return json.load(u.urlopen(req))
   assert auth('status')['state']=='unlinked'
   if prod=='galeno':
    assert auth('subscribe')['state']=='linked'
    assert auth('subscribe')['state']=='linked'
    assert len(creations)==1 and creations[0]['value']==39.9
    import datetime as dt
    assert creations[0]['nextDueDate']==str((dt.datetime.now(dt.timezone.utc)+dt.timedelta(days=30,hours=-4)).date())
   import sqlite3
   db=sqlite3.connect(root/'pb_data/data.db')
   for got,want in [(event('1',op='sync'),'forbidden'),(event('1',secret='invalid'),'unauthorized'),(event('1','sub_other'),'ignored'),(event('1'),'processed'),(event('1'),'duplicate')]:
    print(prod,got);assert got==want
   assert db.execute('select status from merchant_dues').fetchone()[0]==('paga' if prod=='borali' else 'a_pagar')
   paystate='REFUNDED'
   assert event('2')=='processed'
   assert json.loads(db.execute('select snapshot from asaas_sandbox').fetchone()[0])['state']=='review'
   print(prod,'OK')
  finally:proc.terminate();proc.wait()
