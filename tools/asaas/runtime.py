"""Contrato HTTP em PocketBase descartável. Não lê chaves nem chama o Asaas."""

import json, os, secrets, shutil, socket, subprocess, tempfile, threading, time
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen

root = Path(__file__).resolve().parents[2]
pb = Path(shutil.which(os.environ.get("POCKETBASE_BIN", "pocketbase"))).resolve()
today = datetime.now(timezone(timedelta(hours=-3))).date()
following = (today.replace(day=28) + timedelta(days=4)).replace(day=1)
a, b = "storeabcdefghij", "storeklmnopqrst"
amount = secrets.randbelow(10000) + 1000
token, password = secrets.token_hex(32), secrets.token_hex(16)
customers, subs, payments = {}, {}, {}
writes = []


class Mock(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send(self, data, status=200):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

    def do_GET(self):
        path, query = urlsplit(self.path).path, parse_qs(urlsplit(self.path).query)
        if path == "/customers":
            rows = [
                r
                for r in customers.values()
                if r["externalReference"] == query["externalReference"][0]
            ]
        elif path == "/subscriptions":
            rows = [r for r in subs.values() if r["customer"] == query["customer"][0]]
        elif path == "/payments":
            rows = payments[query["subscription"][0]]
        else:
            ident = path.split("/")[-1]
            return self.send((customers if ident.startswith("cus_") else subs)[ident])
        self.send(dict(data=rows, hasMore=False))

    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        writes.append(self.path)
        store = data["externalReference"].split(":")[1]
        if self.path == "/customers":
            assert data["notificationDisabled"] and data["cpfCnpj"] == "0" * 11
            ident = "cus_" + store
            customers[ident] = dict(data, id=ident)
        else:
            assert self.path == "/subscriptions" and data["cycle"] == "MONTHLY"
            assert (
                data["billingType"] == "CREDIT_CARD"
                and "maxPayments" not in data
                and "split" not in data
            )
            assert data["value"] == amount / 100 and data["nextDueDate"] == str(today)
            ident = "sub_" + store
            subs[ident] = dict(data, id=ident, status="ACTIVE")
            payments[ident] = [
                dict(
                    id="pay_" + store,
                    subscription=ident,
                    customer=data["customer"],
                    value=data["value"],
                    status="PENDING",
                    dueDate=str(today),
                    invoiceUrl="https://sandbox.asaas.com/i/fixture",
                )
            ]
            if store == b:
                return self.send({}, 503)  # criada, resposta perdida
        self.send(dict(id=ident))

    def do_PUT(self):
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        sub = subs[self.path.split("/")[-1]]
        if data["status"] == "ACTIVE":
            assert data["nextDueDate"] == str(following)
        sub.update(data)
        self.send(sub)


server = HTTPServer(("127.0.0.1", 0), Mock)
threading.Thread(target=server.serve_forever, daemon=True).start()
with tempfile.TemporaryDirectory() as temp:
    work = Path(temp)
    hooks, migrations = work / "hooks", work / "migrations"
    shutil.copytree(root / "pocketbase/hooks", hooks)
    shutil.copytree(root / "pocketbase/migrations", migrations)
    hook = hooks / "asaas_sandbox.pb.js"
    code = hook.read_text().replace(
        "https://api-sandbox.asaas.com/v3/", f"http://127.0.0.1:{server.server_port}/"
    )
    assert "https://" not in code and "127.0.0.1" in code
    hook.write_text(code)
    # Apenas na cópia temporária. Exercita o relógio do próximo ciclo sem esperar um mês.
    (hooks / "fixture.pb.js").write_text("""
    routerAdd('POST','/test-access',e=>{
      const access=require(__hooks+'/borali-access.js')
      return e.json(200,{state:access.entitlement(e.app,e.auth.getString('store_id'),e.requestInfo().body.day)})
    },$apis.requireAuth())
    """)
    (migrations / "9999_fixture.js").write_text(
        """
    migrate(app=>{
      const create=(name,values)=>{
        const row=new Record(app.findCollectionByNameOrId(name))
        for(const k in values)row.set(k,values[k])
        app.save(row)
        return row
      }
      const city=create('cities',{name:'Fixture',slug:'fixture',state:'PA'})
      for(const id of ['STORE_A','STORE_B']){
        create('stores',{id,name:id,slug:id,city_id:city.id,status:'approved',is_active:true})
        for(const date of ['TODAY','FOLLOWING']){
          create('merchant_dues',{store_id:id,amount:AMOUNT,reference_month:date.slice(0,7),due_date:date+' 00:00:00.000Z',status:'a_pagar'})
        }
      }
      for(const name of ['STORE_A','STORE_B','admin','customer']){
        create('users',{email:name+'@example.invalid',password:'PASSWORD',role:name.startsWith('store')?'merchant':name,store_id:name.startsWith('store')?name:''})
      }
    },()=>{})
    """.replace("STORE_A", a)
        .replace("STORE_B", b)
        .replace("PASSWORD", password)
        .replace("AMOUNT", str(amount / 100))
        .replace("TODAY", str(today))
        .replace("FOLLOWING", str(following))
    )
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    env = {
        "BORALI_ASAAS_" + k: v
        for k, v in dict(
            MODE="sandbox",
            KEY="$aact_hmlg_" + secrets.token_hex(16),
            WEBHOOK_TOKEN=token,
            PRICE_CENTS=str(amount),
            TEST_DOCUMENTS=json.dumps({a: "0" * 11, b: "0" * 11}),
        ).items()
    }
    args = [
        str(pb),
        "serve",
        "--dir=data",
        "--hooksDir=hooks",
        "--migrationsDir=migrations",
        f"--http=127.0.0.1:{port}",
    ]

    def start():
        p = subprocess.Popen(args, cwd=temp, env=env, stdout=subprocess.DEVNULL)
        for _ in range(100):
            if p.poll() is not None:
                raise RuntimeError("PocketBase encerrou")
            try:
                urlopen(base + "/api/health", timeout=1).close()
                return p
            except URLError:
                time.sleep(0.05)
        p.terminate()
        raise TimeoutError()

    def request(path, auth="", body=None, status=200, secret="", method="POST"):
        req = Request(
            base + path,
            json.dumps(body or {}).encode(),
            {
                "Content-Type": "application/json",
                "Authorization": auth,
                "asaas-access-token": secret,
            },
            method=method,
        )
        try:
            res = urlopen(req, timeout=10)
        except HTTPError as ex:
            res = ex
        data = json.load(res)
        assert res.status == status, (
            path,
            res.status,
            status,
            data.get("state"),
            data.get("message"),
        )
        return data

    def call(action, *args, **kwargs):
        return request("/backend/v1/asaas/borali/" + action, *args, **kwargs)

    def login(name):
        return request(
            "/api/collections/users/auth-with-password",
            body=dict(identity=name + "@example.invalid", password=password),
        )["token"]

    def edit(auth, store, status):
        request(
            "/api/collections/stores/records/" + store,
            auth,
            dict(description="fixture"),
            status,
            method="PATCH",
        )

    def event(ident, secret=token, status=200, store=a):
        return call(
            "webhook",
            body=dict(
                id=ident,
                event="PAYMENT_RECEIVED",
                payment=dict(subscription="sub_" + store, status="RECEIVED"),
            ),
            secret=secret,
            status=status,
        )["state"]

    price = env.pop("BORALI_ASAAS_PRICE_CENTS")
    proc = start()
    try:
        assert call("subscribe", login(a), status=409)["state"] == "price_pending"
        assert not writes
    finally:
        proc.terminate()
        proc.wait()
    env["BORALI_ASAAS_PRICE_CENTS"] = price
    proc = start()
    try:
        one, two, admin, client = map(login, [a, b, "admin", "customer"])
        call("subscribe", status=403)
        call("subscribe", client, status=403)
        call("subscribe", one, dict(storeId=b), 403)
        assert not writes
        edit(one, a, 403)
        assert not call("subscribe", one)["allowed"]
        assert call("subscribe", one)["invoice"].endswith("/fixture")
        assert call("status", two)["state"] == "unlinked"
        assert call("subscribe", two, status=503)["state"] == "reconcile"
        assert call("sync", two)["state"] == "linked"
        assert writes == ["/customers", "/subscriptions"] * 2
        print("PASS cadastro, mensalidade, isolamento e recuperação sem POST duplicado")
        assert event("e1", "invalid", 401) == "unauthorized"
        assert event("e0", store="foreign") == "ignored"
        assert event("e1") == "processed"
        assert not call("status", one)["allowed"]
        row = payments["sub_" + a][0]
        row["status"] = "CONFIRMED"
        assert event("e2") == "processed"
        assert event("e2") == "duplicate"
        assert call("status", admin, dict(storeId=a))["allowed"]
        assert not call("status", two)["allowed"]
        edit(one, a, 200)
        for days, expected in enumerate(
            ["current", "grace", "grace", "grace", "overdue"]
        ):
            day = str(following + timedelta(days=days))
            assert request("/test-access", one, dict(day=day))["state"] == expected
        print(
            "PASS vencimento, três dias completos de carência e bloqueio no quarto dia"
        )
        if os.getenv("TEST_BROWSER") == "1":
            subprocess.run(
                ["node", "tools/asaas/panel.mjs"],
                cwd=root,
                check=True,
                env=dict(
                    os.environ,
                    TEST_PASS=password,
                    TEST_STORE=a,
                    TEST_OTHER=b,
                    VITE_ASAAS_SANDBOX="true",
                    VITE_POCKETBASE_URL=base,
                ),
            )
        edit(two, b, 403)
        call("cancel", two, dict(storeId=a), 403)
        assert not call("cancel", one)["allowed"]
        edit(one, a, 403)
        assert call("reactivate", admin, dict(storeId=a))["allowed"]
        print("PASS webhook autenticado, baixa, acesso, cancelamento e reativação")
        renewal = dict(row, id="pay_next", dueDate=str(following), status="OVERDUE")
        payments["sub_" + a].append(renewal)
        assert event("overdue") == "processed"
        late = dict(day=str(following + timedelta(days=4)))
        assert request("/test-access", one, late)["state"] == "overdue"
        renewal["status"] = "RECEIVED"
        assert event("renewed") == "processed"
        assert request("/test-access", one, late)["state"] == "active"
        third = (following.replace(day=28) + timedelta(days=4)).replace(day=1)
        payments["sub_" + a].append(
            dict(row, id="pay_third", dueDate=str(third), status="PENDING")
        )
        assert event("new_due") == "processed"
        assert request("/test-access", one, dict(day=str(third)))["state"] == "current"
        print(
            "PASS renovação, baixa após atraso e criação automática da próxima mensalidade"
        )
        row["customer"] = "cus_" + b
        assert event("e3", status=503) == "reconcile"
        row["customer"] = "cus_" + a
        row["status"] = "REFUNDED"
        assert event("e3") == "processed"
        assert call("status", one)["state"] == "review"
        edit(one, a, 403)
        proc.terminate()
        proc.wait()
        proc = start()
        assert event("e3") == "duplicate"
        sub = subs["sub_" + b]
        sub["status"] = "INACTIVE"
        body = dict(
            id="e4", event="SUBSCRIPTION_INACTIVATED", subscription=dict(id=sub["id"])
        )
        assert call("webhook", body=body, secret=token)["state"] == "processed"
        assert call("status", two)["state"] == "inactive"
        print("PASS divergência, estorno, repetição persistente após reinício")
    finally:
        proc.terminate()
        proc.wait()
        server.shutdown()
