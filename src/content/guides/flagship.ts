import type { Guide } from '../guide-schema'

const r = String.raw

export const guide: Guide = {
  slug: 'flagship',
  intro:
    "A flagship project is the one system you can discuss for an hour without running out of true things to say. This guide shows how to scope it so it is finishable, build a thin vertical slice first (API, database, container image, CI file), add the production properties that make it defensible (idempotent writes, a transactional outbox, health checks, measured load, a written cost and threat story), and then talk about it with evidence instead of adjectives. Every lab runs on a laptop in a throwaway directory, and the outputs shown come from running the commands in the guide.",
  readingMinutes: 70,
  sections: [
  {
    id: 'what-a-flagship-is',
    title: 'What a flagship project is for, and how to scope it',
    blocks: [
      { type: 'p', text: "A flagship project exists to give a reviewer something specific to probe. Interviewers do not grade the technology list; they pull on one thread and see whether you still hold evidence at the end of it. A project that is three services with ten tools can be shallow everywhere. A project with one service, one database and a written account of why each decision was made, what broke, and what you measured is deeper than it looks." },
      { type: 'p', text: "Scope it by a question, not by a stack. Pick a risky change you want to make cheap (shipping an order safely, retrying a payment, rolling back a bad deploy) and let the question choose the parts. I would start with one write path that has a real correctness problem, because correctness problems generate interview material: duplicates, lost events, ordering, partial failure." },
      {
        type: 'terms',
        items: [
          { term: 'Vertical slice', meaning: 'One thin path through every layer (API, database, build, deploy) that works end to end before any layer is made deep.' },
          { term: 'Idempotency key', meaning: 'A client-chosen token sent with a write so a retry of the same operation returns the first result instead of repeating the effect.' },
          { term: 'Transactional outbox', meaning: 'A table written in the same database transaction as the business row; a relay publishes its rows later, so the event cannot be lost or invented.' },
          { term: 'ADR', meaning: 'Architecture Decision Record: a short file with context, options considered, the decision and its consequences, written when the choice is made.' },
          { term: 'SLI / SLO', meaning: 'A service level indicator is a measured ratio of good events; an objective is the target for it over a window, for example 99.9 percent over 30 days.' },
          { term: 'Blast radius', meaning: 'How much breaks when one change or failure goes wrong. Small stacks, canaries and per-environment state all exist to shrink it.' },
        ],
      },
      { type: 'p', text: "Write the scope down before you code, as a file in the repo. Three lines of non-goals matter more than ten lines of goals, because they are what you will be asked about (why no Kubernetes, why no microservices) and the written answer is your defence." },
      { type: 'code', lang: 'text', caption: "A scope file small enough to keep honest. The non-goals and the success measures are the parts a reviewer will test; keep numbers as targets until you have measured them.", source: r`PROJECT: orders (flagship)
QUESTION: can a client retry an order create safely, and can we prove
          no event is lost when the process dies mid-request?
IN SCOPE: one API service, Postgres-class DB, outbox relay,
          Dockerfile, CI workflow, load test, cost + threat notes
NON-GOALS: multi-region, service mesh, custom auth server,
          a second service before the first one is measured
SUCCESS : 0 duplicate orders under N parallel retries
          0 lost events when relay is killed between publish and mark
          p99 under a stated bound at a stated request rate (measured)
ARTIFACTS: README + diagram, docs/adr/*.md, docs/cost.md,
          docs/threat-model.md, docs/postmortem-*.md` },
      { type: 'callout', tone: 'practice', title: 'In practice: decisions written down', text: "Michael Nygard's 2011 post that introduced ADRs and the adr-tools repository both recommend one short numbered file per decision, kept in the repo next to the code. The same habit is what lets you defend a choice months later without relying on memory." },
    ],
  },
  {
    id: 'lab-1-vertical-slice',
    title: 'Lab 1: Build the vertical slice (API and database) and make retries safe',
    blocks: [
      { type: 'p', text: "Goal: a working order API in under 100 lines, backed by a database, where twenty parallel retries of one request create exactly one order and one outbox row. The lab uses Python 3.12 standard library and SQLite so nothing needs installing; the same SQL shape (unique key, one transaction) carries over to Postgres unchanged in spirit." },
      { type: 'callout', tone: 'practice', title: 'Lab 1 logistics', text: "About 20 minutes. Needs Python 3.12 and a terminal. Work in a throwaway directory such as a fresh mktemp folder. Executed end to end; the output below is from those runs and request timings will differ on your machine." },
      { type: 'list', ordered: true, items: [
        "Create a directory and add the three files below: db.py, service.py and app.py.",
        "Read service.py first. Everything that matters is in create_order: one transaction holds the key row, the order row and the outbox row.",
        "Add test_slice.py, which starts the server and fires 20 identical requests from 20 threads.",
        "Run python3 test_slice.py and compare with the expected observation.",
        "Run naive_demo.py to see what the same race looks like without the transaction.",
      ] },
      { type: 'code', lang: 'python', caption: "db.py. Schema creation and WAL mode happen once at startup in init; per-request connections only call connect. Doing the PRAGMA on every request is a real bug, see Lab 3.", source: r`import sqlite3

SCHEMA = """
CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, customer TEXT NOT NULL, total INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS idempotency_keys (key TEXT PRIMARY KEY, request_hash TEXT NOT NULL, response TEXT);
CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY, topic TEXT NOT NULL, payload TEXT NOT NULL, published_at TEXT);
"""

def init(path):
    conn = sqlite3.connect(path, timeout=10, isolation_level=None)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.executescript(SCHEMA)
    conn.close()

def connect(path):
    return sqlite3.connect(path, timeout=10, isolation_level=None)` },
      { type: 'code', lang: 'python', caption: "service.py. BEGIN IMMEDIATE takes the write lock up front, so two requests with the same key cannot both pass the SELECT. The key, the order and the outbox row commit or roll back together. A key reused with a different body is a client bug and becomes a 409.", source: r`import hashlib, json

class KeyReuse(Exception):
    pass

def create_order(conn, key, body):
    request_hash = hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()
    conn.execute("BEGIN IMMEDIATE")
    try:
        row = conn.execute("SELECT request_hash, response FROM idempotency_keys WHERE key=?", (key,)).fetchone()
        if row:
            conn.execute("ROLLBACK")
            if row[0] != request_hash:
                raise KeyReuse(key)
            return json.loads(row[1]), True
        cur = conn.execute("INSERT INTO orders (customer,total) VALUES (?,?)", (body["customer"], body["total"]))
        order = {"id": cur.lastrowid, **body}
        conn.execute("INSERT INTO outbox (topic,payload) VALUES (?,?)", ("order.created", json.dumps({"id": order["id"]})))
        conn.execute("INSERT INTO idempotency_keys (key,request_hash,response) VALUES (?,?,?)", (key, request_hash, json.dumps(order)))
        conn.execute("COMMIT")
        return order, False
    except KeyReuse:
        raise
    except Exception:
        conn.execute("ROLLBACK")
        raise` },
      { type: 'code', lang: 'python', caption: "app.py. The boundary does the validation (type and range checks on the body, required header) and maps domain outcomes to status codes: 201 created, 200 replay, 409 key reuse, 422 bad body. /healthz is what the container and the orchestrator will probe.", source: r`import json, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from db import connect, init
from service import create_order, KeyReuse

class Handler(BaseHTTPRequestHandler):
    def _send(self, code, obj):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/healthz":
            return self._send(200, {"status": "ok"})
        self._send(404, {"error": "not found"})

    def do_POST(self):
        key = self.headers.get("Idempotency-Key")
        if self.path != "/orders" or not key:
            return self._send(400, {"error": "POST /orders with Idempotency-Key"})
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
            assert isinstance(body["customer"], str) and isinstance(body["total"], int) and body["total"] > 0
        except Exception:
            return self._send(422, {"error": "invalid body"})
        try:
            order, replay = create_order(connect(DB), key, body)
        except KeyReuse:
            return self._send(409, {"error": "key reused with different body"})
        self._send(200 if replay else 201, order)

    def log_message(self, *a):
        pass

DB = sys.argv[2] if len(sys.argv) > 2 else "orders.db"
if __name__ == "__main__":
    init(DB)
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8080), Handler).serve_forever()` },
      { type: 'code', lang: 'python', caption: "test_slice.py. Twenty threads send the same Idempotency-Key. The assertions are printed rather than asserted so you can read them; turn them into assert statements when this becomes the CI test.", source: r`import json, os, sqlite3, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request
db = os.path.join(tempfile.mkdtemp(), "t.db")
srv = subprocess.Popen([sys.executable, "app.py", "8099", db])
time.sleep(1)

def post(key, body):
    req = urllib.request.Request("http://127.0.0.1:8099/orders", json.dumps(body).encode(),
                                 {"Idempotency-Key": key, "Content-Type": "application/json"})
    try:
        r = urllib.request.urlopen(req)
        return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, json.load(e)

results = []
ts = [threading.Thread(target=lambda: results.append(post("k-1", {"customer": "ana", "total": 500}))) for _ in range(20)]
[t.start() for t in ts]
[t.join() for t in ts]
print("created:", sum(s == 201 for s, _ in results), "replays:", sum(s == 200 for s, _ in results))
print("reuse with other body:", post("k-1", {"customer": "bob", "total": 1})[0])
print("bad body:", post("k-2", {"customer": "x", "total": -5})[0])
print("health:", json.load(urllib.request.urlopen("http://127.0.0.1:8099/healthz")))
srv.terminate()
c = sqlite3.connect(db)
print("orders rows:", c.execute("select count(*) from orders").fetchone()[0], "outbox rows:", c.execute("select count(*) from outbox").fetchone()[0])
open("last_db.txt", "w").write(db)` },
      { type: 'code', lang: 'text', caption: "Expected observation (real output). One 201, nineteen replays, one order row and one outbox row. Reusing the key with another body is refused, a negative total is rejected at the boundary.", source: r`$ python3 test_slice.py
created: 1 replays: 19
reuse with other body: 409
bad body: 422
health: {'status': 'ok'}
orders rows: 1 outbox rows: 1` },
      { type: 'p', text: "**Break it on purpose.** Remove the transaction and check first, insert later, which is the version most people write on the first pass. The sleep stands in for any real delay between the check and the write (a network call, a slow query)." },
      { type: 'code', lang: 'python', caption: "naive_demo.py: check-then-insert with no lock and no unique constraint on the key. All twenty threads see no key, so all twenty insert.", source: r`import os, tempfile, threading, time
from db import connect, init

db = os.path.join(tempfile.mkdtemp(), "n.db")
init(db)

def naive_create(key):
    conn = connect(db)
    if conn.execute("SELECT 1 FROM idempotency_keys WHERE key=?", (key,)).fetchone():
        return
    time.sleep(0.05)
    conn.execute("INSERT INTO orders (customer,total) VALUES ('ana',500)")

ts = [threading.Thread(target=naive_create, args=("k-1",)) for _ in range(20)]
[t.start() for t in ts]
[t.join() for t in ts]
print("orders rows with check-then-insert:", connect(db).execute("select count(*) from orders").fetchone()[0])` },
      { type: 'code', lang: 'text', caption: "Real output: twenty customers charged once each for one click. The symptom is duplicates; the cause is that check and insert are two steps; the fix is one atomic claim (a unique key inserted inside the same transaction).", source: r`$ python3 naive_demo.py
orders rows with check-then-insert: 20` },
      { type: 'p', text: "Cleanup: the test writes its database under a temporary directory and terminates its own server. Delete the lab directory when finished; there is nothing else to undo." },
    ],
  },
  {
    id: 'outbox-theory',
    title: 'Why the outbox: dual writes, at-least-once delivery and idempotent consumers',
    blocks: [
      { type: 'p', text: "Saving an order and announcing it on a queue is two writes to two systems, and no transaction spans both. If the process dies after the commit and before the publish, the order exists and no consumer ever hears of it. If you publish first and the commit then fails, you announced an order that does not exist. Reordering the calls only chooses which failure you get." },
      { type: 'p', text: "The outbox removes the second system from the transaction. The business row and an outbox row are inserted in one local transaction, so the database guarantees both or neither. A separate relay later reads unpublished outbox rows, publishes them, and marks them sent. The broker only ever sees committed facts." },
      { type: 'code', lang: 'text', caption: "The two failure windows and where the outbox closes them. The relay can still crash between publish and mark, which is why delivery is at-least-once.", source: r`  naive:   BEGIN; INSERT order; COMMIT; --crash here--> PUBLISH   => event lost
  reverse: PUBLISH; --crash here--> BEGIN; INSERT order; COMMIT   => phantom event
  outbox:  BEGIN; INSERT order; INSERT outbox; COMMIT            => both or neither
           relay: SELECT unpublished -> PUBLISH -> --crash--> UPDATE published_at
                                                   (event sent twice: consumers dedupe)` },
      { type: 'p', text: "The price is duplicates. Because the relay can publish and then die before marking the row, it publishes again on restart. So every consumer must be idempotent: record processed event ids in the same transaction as its side effect, and skip ids it has seen. With several relay instances, a claim query keeps them from fighting over the same rows. In Postgres that is the clause below; SQLite has no row locks, so the lab uses a single relay and a write lock." },
      { type: 'code', lang: 'sql', caption: "Postgres relay claim: each relay locks a different batch, skipping rows another relay holds (documented in the SELECT locking clause). Order only matters per aggregate; for that, partition by order id or version the events.", source: r`BEGIN;
SELECT id, topic, payload
FROM outbox
WHERE published_at IS NULL
ORDER BY id
LIMIT 100
FOR UPDATE SKIP LOCKED;
-- publish each row to the broker, then:
UPDATE outbox SET published_at = now() WHERE id = ANY($1);
COMMIT;` },
      { type: 'callout', tone: 'practice', title: 'In practice: outbox versus change data capture', text: "microservices.io describes the transactional outbox with either a polling publisher or a log-tailing publisher. Log tailing (for example Debezium reading the database write-ahead log) avoids polling latency but adds infrastructure to run. For a one-person flagship, a polling relay is easier to defend; say that CDC is the next step if lag matters." },
    ],
  },
  {
    id: 'lab-2-outbox-relay',
    title: 'Lab 2: Run the outbox relay and kill it between publish and mark',
    blocks: [
      { type: 'p', text: "Goal: watch at-least-once delivery happen. You will run a relay that crashes after publishing but before marking the row, rerun it, and see the same event published twice, then none." },
      { type: 'callout', tone: 'practice', title: 'Lab 2 logistics', text: "About 10 minutes, directly after Lab 1 in the same directory (it reuses the database path Lab 1 saved in last_db.txt). Executed; the output is real." },
      { type: 'list', ordered: true, items: [
        "Add relay.py below. It claims unpublished rows under a write lock, publishes by printing, and marks rows sent.",
        "Run Lab 1's test_slice.py again so a database with one outbox row exists; its path is in last_db.txt.",
        "Run the relay with the --crash flag: it publishes row 1, then dies before marking it.",
        "Run the relay normally twice and count how many times row 1 was published in total.",
        "Write one sentence on what a consumer must do so the second publish is harmless.",
      ] },
      { type: 'code', lang: 'python', caption: "relay.py. The crash flag rolls back the mark, which is exactly what a process kill between publish and UPDATE does.", source: r`import sys
from db import connect

def run_once(conn, publish, crash_before_mark=False):
    conn.execute("BEGIN IMMEDIATE")
    rows = conn.execute("SELECT id, topic, payload FROM outbox WHERE published_at IS NULL ORDER BY id LIMIT 100").fetchall()
    for id_, topic, payload in rows:
        publish(id_, topic, payload)
        if crash_before_mark:
            conn.execute("ROLLBACK")
            raise SystemExit("crashed after publish, before mark")
        conn.execute("UPDATE outbox SET published_at=datetime('now') WHERE id=?", (id_,))
    conn.execute("COMMIT")
    return len(rows)

if __name__ == "__main__":
    pub = lambda i, t, p: print("published", i, t, p)
    crash = len(sys.argv) > 2 and sys.argv[2] == "--crash"
    print("sent:", run_once(connect(sys.argv[1]), pub, crash))` },
      { type: 'code', lang: 'bash', caption: "Run the crashing relay, then two normal runs against the database path saved by Lab 1.", source: r`DB=$(cat last_db.txt)
python3 relay.py $DB --crash
python3 relay.py $DB
python3 relay.py $DB` },
      { type: 'code', lang: 'text', caption: "Real output. Event 1 is published twice (once before the crash, once after restart) and never lost; the third run finds nothing. A consumer keyed on the event id applies it once.", source: r`published 1 order.created {"id": 1}
crashed after publish, before mark
published 1 order.created {"id": 1}
sent: 1
sent: 0` },
      { type: 'callout', tone: 'example', title: 'Debug this: the event that never arrives', text: "Symptom: orders exist in the database but the notification service never saw order 7. First check the outbox: if a row for order 7 exists with published_at null, the relay is stuck or down (look at the relay logs and lag). If the row is missing, the handler committed the order without writing the outbox row, which means someone published directly after commit. If the row is marked published but the consumer has no record, the fault is downstream: the broker or the consumer deduped it as already seen. The three cases need three different fixes, and the outbox table is what lets you tell them apart." },
      { type: 'p', text: "Cleanup: nothing to stop. The databases are in temporary directories; delete the lab folder when done." },
    ],
  },
  {
    id: 'container-and-ci',
    title: 'Packaging and the pipeline: Dockerfile, health check and CI file',
    blocks: [
      { type: 'p', text: "A slice is not finished until it can be built and checked by something other than your laptop. Two files do that: a Dockerfile that produces the image, and a CI workflow that runs the test and the build on every pull request. Keep both boring. The reviewer will ask what runs as which user, what happens when the process is unhealthy, and what the pipeline is allowed to touch." },
      { type: 'p', text: "Three habits are worth the lines they cost. Run as a non-root user, so a compromised process has fewer rights. Declare a HEALTHCHECK (and in Kubernetes, readiness and liveness probes pointing at the same endpoint), so unhealthy instances stop receiving traffic. Give the CI workflow the least permissions it needs; the default token should be read-only unless a job proves otherwise." },
      { type: 'code', lang: 'dockerfile', caption: "Dockerfile for the slice. A system user with a fixed numeric uid (so Kubernetes runAsNonRoot can verify it), a writable /data for the database file, and a health check that exercises the real endpoint. Not built in this guide's run: Docker was not available there, so treat the build as unverified.", source: r`FROM python:3.12-slim AS run
WORKDIR /app
RUN useradd --system --uid 10001 app && mkdir /data && chown app /data
COPY db.py service.py app.py relay.py ./
USER 10001
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=2s --retries=3 CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8080/healthz')"
CMD ["python", "app.py", "8080", "/data/orders.db"]` },
      { type: 'code', lang: 'yaml', caption: "CI workflow (.github/workflows/ci.yml). Read-only token, the same test the lab runs, then a container build. Checked only by parsing the YAML locally; it has not run on GitHub.", source: r`name: ci
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: python test_slice.py
      - run: docker build -t orders:ci .` },
      { type: 'code', lang: 'bash', caption: "Local checks that need no cloud: parse the workflow, then (where Docker is available) build and probe the container. Expect the YAML check to print the step keys and the container check to return the health JSON.", source: r`python3 -c "import yaml; d = yaml.safe_load(open('.github/workflows/ci.yml')); print('yaml ok', list(d['jobs']['test']['steps'][0]))"
docker build -t orders:ci .
docker run -d --name orders -p 8080:8080 orders:ci
curl -s localhost:8080/healthz
docker rm -f orders` },
      { type: 'code', lang: 'text', caption: "Real output of the YAML parse. The docker commands were not run in this guide's session, so you should see something like {\"status\": \"ok\"} from the curl, and docker ps showing the container as healthy after about ten seconds.", source: r`yaml ok ['uses']` },
      { type: 'callout', tone: 'practice', title: 'In practice: least privilege in CI', text: "GitHub's own Actions documentation recommends setting the GITHUB_TOKEN permissions block explicitly and granting only what a job needs, and pinning third-party actions to a full commit SHA because tags can move. The example above uses version tags for readability; for a flagship, pin the SHAs and say why in an ADR." },
    ],
  },
  {
    id: 'lab-3-load-and-debug',
    title: 'Lab 3: Measure it with a load test, then debug the failure it finds',
    blocks: [
      { type: 'p', text: "Goal: produce a number with a method behind it, and use the test to find a real bug. You will send a constant arrival rate of 50 requests per second for 5 seconds (an open workload: requests start on a schedule whether or not earlier ones finished) and report p50 and p99." },
      { type: 'callout', tone: 'practice', title: 'Lab 3 logistics', text: "About 15 minutes, same directory as Labs 1 and 2. Executed. The timings are machine-dependent and from a laptop with a throwaway SQLite file; they show method, not capacity." },
      { type: 'list', ordered: true, items: [
        "Add loadtest.py below: it starts the server, schedules 250 requests at 50 per second, and prints errors and percentiles.",
        "Run it three times and keep all three lines; one run is an anecdote.",
        "Now Break it on purpose: temporarily move the PRAGMA journal_mode=WAL line and the schema script from init into connect, so every request runs them, and rerun.",
        "Read the traceback from the server, find the line, and explain why concurrent requests collide.",
        "Restore init and connect as in Lab 1 and rerun to confirm the errors disappear.",
      ] },
      { type: 'code', lang: 'python', caption: "loadtest.py. Requests are launched at start + i/RATE regardless of completion, which avoids the closed-loop trap where a slow server slows the load and hides the problem. Each request has a fresh idempotency key so every one writes.", source: r`import json, os, subprocess, sys, tempfile, threading, time, urllib.request, uuid
db = os.path.join(tempfile.mkdtemp(), "l.db")
srv = subprocess.Popen([sys.executable, "app.py", "8098", db])
time.sleep(1)
lat, errs, RATE, SECONDS = [], [0], 50, 5

def one():
    req = urllib.request.Request("http://127.0.0.1:8098/orders", json.dumps({"customer": "a", "total": 1}).encode(),
                                 {"Idempotency-Key": str(uuid.uuid4())})
    t0 = time.perf_counter()
    try:
        urllib.request.urlopen(req).read()
    except Exception:
        errs[0] += 1
    lat.append((time.perf_counter() - t0) * 1000)

threads = []
start = time.perf_counter()
for i in range(RATE * SECONDS):
    time.sleep(max(0, start + i / RATE - time.perf_counter()))
    t = threading.Thread(target=one)
    t.start()
    threads.append(t)
[t.join() for t in threads]
srv.terminate()
lat.sort()
pct = lambda p: lat[int(len(lat) * p) - 1]
print(f"requests={len(lat)} errors={errs[0]} p50={pct(.5):.1f}ms p99={pct(.99):.1f}ms")` },
      { type: 'code', lang: 'text', caption: "Real output of three consecutive runs of the fixed version. Notice p99 varies several-fold between runs while p50 barely moves: tail latency on a laptop is noisy, so quote the range and the conditions, never a single run.", source: r`requests=250 errors=0 p50=1.5ms p99=7.0ms
requests=250 errors=0 p50=2.7ms p99=53.5ms
requests=250 errors=0 p50=3.0ms p99=78.2ms` },
      { type: 'code', lang: 'text', caption: "Real output from the broken first draft of this lab, where db.connect ran the PRAGMA on every request. One request in 250 failed. The server printed this traceback (trimmed to the lines that matter) and the client saw an error.", source: r`requests=250 errors=1 p50=2.8ms p99=5.7ms
...
  File ".../app.py", line 30, in do_POST
    order, replay = create_order(connect(DB), key, body)
  File ".../db.py", line 11, in connect
    conn.execute("PRAGMA journal_mode=WAL")
sqlite3.OperationalError: database is locked` },
      { type: 'callout', tone: 'example', title: 'Debug this: from symptom to cause to fix', text: "Symptom: 1 error in 250 requests, only under load, never in the single-request test. Cause: changing the journal mode and running schema statements need exclusive access, so a request doing that while another holds the write lock fails immediately even with a busy timeout in some states. Fix: do one-time setup once at startup (init), and keep per-request work to the transaction. Prevention: the load test is now a CI step with an error-rate threshold, because this class of bug is invisible to unit tests." },
      { type: 'p', text: "Cleanup: the script terminates its server; delete the temporary lab directory when you are done." },
    ],
  },
  {
    id: 'slos-and-release-safety',
    title: 'SLOs, burn-rate alerts and canary releases: making a bad deploy cheap',
    blocks: [
      { type: 'p', text: "Once the slice works, the next question a reviewer asks is how you would know it stopped working, and how a bad release is contained. The answer is to pick one indicator, set a target, and let both alerting and rollout decisions read the same number." },
      { type: 'p', text: "For the order API the SLI is the share of valid requests that return a non-5xx response within a latency bound. A 99.9 percent target over 30 days gives an error budget of 43,200 minutes times 0.001, which is 43.2 minutes of full outage. Alerting on the raw error rate is a poor trade: a low threshold pages on blips that cost nothing, a high one misses a slow leak. Burn rate is how many times faster than allowed you are spending the budget. A burn rate of 14.4 held for one hour spends 14.4 times 1 hour over 720 hours, which is 2 percent of the monthly budget, the classic fast-burn page in the Google SRE Workbook. A burn of 6 over six hours spends 5 percent and is a ticket-or-page tier." },
      { type: 'code', lang: 'yaml', caption: "Fast-burn page for a 99.9 percent SLO (allowed error ratio 0.001). The long window proves it is sustained; the short window lets the alert clear within minutes of recovery. Rule shape from the SRE Workbook; metric names depend on your instrumentation, and a renamed label silently disables the alert, so test it (see the troubleshooting section).", source: r`- alert: OrdersFastBurn
  expr: |
    (sum(rate(http_requests_total{service="orders",code=~"5.."}[5m])) / sum(rate(http_requests_total{service="orders"}[5m]))) > (14.4 * 0.001)
    and
    (sum(rate(http_requests_total{service="orders",code=~"5.."}[1h])) / sum(rate(http_requests_total{service="orders"}[1h]))) > (14.4 * 0.001)
  labels:
    severity: page` },
      { type: 'p', text: "The same SLI can gate a release. A canary sends a small share of traffic to the new version, queries the SLI for that slice, and aborts if it is breached. With Argo Rollouts that is a Rollout with steps plus an AnalysisTemplate backed by Prometheus (field names as of the Argo Rollouts v1alpha1 API; check the docs for your installed version). Two limits to say out loud: a canary needs enough traffic for the number to mean something, and code rollback does not undo a schema change, so migrations must be backward compatible (expand, then contract)." },
      { type: 'code', lang: 'yaml', caption: "Rollout steps and the analysis they reference. Failing closed matters: if the metrics backend is down, no data must mean no promotion, not a silent pass. Not run here (needs a cluster and Argo Rollouts installed), so it is shown for shape.", source: r`apiVersion: argoproj.io/v1alpha1
kind: Rollout
metadata:
  name: orders
spec:
  strategy:
    canary:
      steps:
        - setWeight: 10
        - pause: { duration: 5m }
        - analysis:
            templates:
              - templateName: success-rate
        - setWeight: 50
        - pause: { duration: 5m }
---
apiVersion: argoproj.io/v1alpha1
kind: AnalysisTemplate
metadata:
  name: success-rate
spec:
  metrics:
    - name: success-rate
      interval: 1m
      count: 5
      failureLimit: 1
      successCondition: result[0] >= 0.995
      provider:
        prometheus:
          address: http://prometheus.monitoring:9090
          query: |
            sum(rate(http_requests_total{service="orders",code!~"5.."}[2m]))
            /
            sum(rate(http_requests_total{service="orders"}[2m]))` },
      { type: 'callout', tone: 'example', title: 'Worked example: how long can a canary hurt users', text: "With a 10 percent first step, analysis every 1 minute and failureLimit 1, the rollout aborts after the second failed reading, so roughly 2 minutes of the canary slice. If the service takes 100 requests per second and the bad build fails every request, that is about 10 requests per second times 120 seconds, which is 1,200 failed requests, against a monthly budget of 100 rps times 2,592,000 seconds times 0.001, which is 259,200 allowed failures. The canary spends 1,200 of 259,200, about 0.46 percent of the budget. The point is the arithmetic of blast radius; these figures are illustrative, not measured." },
      { type: 'callout', tone: 'practice', title: 'In practice: ship by digest and verify at admission', text: "Sigstore Cosign signs and verifies images by digest because tags are mutable; admission controllers such as Kyverno can then refuse images not signed by your workflow identity. Authenticate CI to AWS with GitHub's OIDC token and a role trust policy conditioned on repository and branch, so no long-lived keys sit in secrets (both documented by GitHub and AWS). Signing proves where an image was built, not that the code is safe, so pair it with branch protection and scanning." },
    ],
  },
  {
    id: 'security-and-state',
    title: 'Security and infrastructure hygiene: default-deny, state and secrets',
    blocks: [
      { type: 'p', text: "Security claims are the easiest to puncture, so keep only the ones you verified. Threat modelling earns its place when it changes the system. Draw the data flow with trust boundaries (browser to ingress, ingress to service, service to database, CI to registry and cluster), walk STRIDE (spoofing, tampering, repudiation, information disclosure, denial of service, elevation of privilege) across each boundary, and write down what you fixed and what you accepted with a reason." },
      { type: 'p', text: "In Kubernetes the first control is default-deny network policy: select every pod and allow nothing, then add explicit allows. It only works if the CNI enforces NetworkPolicy, so test it with a pod that must fail to connect. The classic mistake is an ingress rule containing an empty entry, which allows everything." },
      { type: 'code', lang: 'yaml', caption: "Deny-all for a namespace (kubernetes.io NetworkPolicy). Note there are no ingress or egress rules, only policyTypes; adding ingress: [{}] would flip it to allow-all. Allow DNS egress and the specific service paths in separate policies. Not applied here (needs a cluster with an enforcing CNI).", source: r`apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny
  namespace: orders
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]` },
      { type: 'p', text: "Infrastructure code deserves the same small-blast-radius thinking. Split state per environment and per layer, store it remotely with encryption and locking (state can contain secrets), run plan on pull request and apply the reviewed plan, and run a scheduled plan with a detailed exit code to detect drift. Use plan-time policy checks for rules like no public buckets, because that is the cheapest place to fail." },
      { type: 'code', lang: 'bash', caption: "Drift check. terraform plan -detailed-exitcode returns 0 for no changes, 1 for error, 2 for changes. The script treats 1 as a failure too; the common bug is to treat any non-zero as drift. Not run here (no cloud account); the exit codes are from the Terraform CLI documentation.", source: r`#!/usr/bin/env bash
set +e
terraform plan -input=false -detailed-exitcode -out=drift.tfplan
code=$?
if [ "$code" -eq 2 ]; then echo "drift detected"; exit 1; fi
if [ "$code" -eq 1 ]; then echo "plan failed"; exit 2; fi
exit 0` },
      { type: 'p', text: "For secrets, keep them out of Git and out of images: pull from a secret store with workload identity (IRSA or EKS Pod Identity), rotate in the store, and remember that environment variables only change when a pod restarts, so mount as files or use a reloader. For browser login, prefer authorization code with PKCE; keep tokens out of JavaScript by using a small backend that holds them and gives the browser an HttpOnly, Secure, SameSite cookie, and pay for it with a session store and CSRF protection." },
      { type: 'code', lang: 'typescript', caption: "Retry with exponential backoff and full jitter. Without the random factor, every client that failed together retries at the same instants and hammers a recovering dependency. Only retry idempotent calls, which is exactly why the API takes an Idempotency-Key.", source: r`const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export async function withRetry<T>(fn: () => Promise<T>, max = 5): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn()
    } catch (err) {
      if (attempt >= max) throw err
      await sleep(Math.random() * 100 * 2 ** attempt)
    }
  }
}` },
    ],
  },
  {
    id: 'defending-it',
    title: 'Defending it: the pitch, the ADRs, the cost page and the postmortem',
    blocks: [
      { type: 'p', text: "The code is half the project. The other half is the evidence a reviewer can check in five minutes: a two-minute pitch, a decision log, a cost page and a failure write-up. Rehearse the pitch as context, constraint, decision, result, with numbers you measured. If you only have placeholders, say they are targets." },
      { type: 'code', lang: 'text', caption: "Pitch skeleton. Replace each X with a number from your own runs (such as the Lab 3 range) and keep the conditions in the sentence, so the claim survives the follow-up.", source: r`Context   : orders API; a retry must never double-charge, an order must never be silent
Constraint: one engineer, laptop-reproducible, rollback must not need a human
Decision  : idempotency key + transactional outbox, polling relay, canary on SLI
Result    : 20 parallel retries -> 1 order; relay killed mid-publish -> 0 lost events;
            p99 between X and Y ms at 50 rps over 3 runs (single machine, SQLite)
Regret    : load test came after the design; would run it in week 2` },
      { type: 'code', lang: 'text', caption: "One ADR, complete. The Consequences section is the part you will be asked about: write the costs, not just the benefits.", source: r`# ADR-003: Polling outbox relay instead of CDC
Status: accepted
Context: order create must publish order.created without a dual write.
Options: (a) publish after commit  (b) outbox + polling relay  (c) outbox + Debezium
Decision: (b). Lowest moving parts for one service; lag is a poll interval.
Consequences: at-least-once delivery, consumers must dedupe on event id;
  table needs cleanup of published rows; revisit CDC if p99 lag > 1s.` },
      { type: 'code', lang: 'text', caption: "Cost page skeleton. A total without a denominator hides efficiency, so report unit cost; pair every saving with the check that proved the SLO still held. All values are placeholders to fill from your own bill.", source: r`Component         $/month  share  note
Compute           X        ..     right-sized from usage, not requests
Database (HA)     X        ..     multi-AZ accepted on purpose
NAT + transfer    X        ..     VPC endpoints for ECR/S3 added
Observability     X        ..     14d retention, tail sampling
Unit cost         X per 1,000 orders   (recompute after each change)` },
      { type: 'code', lang: 'text', caption: "Blameless postmortem skeleton. Action items name an owner, a date and a change to the system; they never say be more careful.", source: r`Title: fast-burn alert did not fire during game day
Impact: detection delayed N min (expected M)
Timeline: T0 fault injected, T0+M expected page, T0+N noticed by hand
Contributing factors: label renamed code -> status_code in new instrumentation;
  dashboard used a different query than the alert
Actions: [ ] synthetic alert test in CI (owner, date)
         [ ] alert and dashboard share one recording rule (owner, date)` },
      { type: 'callout', tone: 'practice', title: 'In practice: why the written failure matters', text: "Google's SRE book and workbook treat postmortems as blameless and action-driven, and the SRE Workbook's alerting chapter is explicit that alerts are only trustworthy if they are tested. A flagship that includes one honest failure with a systemic fix is more convincing than one that claims nothing went wrong." },
      { type: 'p', text: "Honest scope: this guide did not run Kubernetes, Argo, Cosign, Terraform or a cloud account, so those snippets are for shape and are labelled as such. The labs that were run use Python and SQLite, which model the idempotency and outbox mechanics faithfully but not Postgres lock behaviour or real network latency. Where to go next: the Postgres concurrency, Kubernetes and observability guides, and the supply-chain guide for signing in depth." },
    ],
  },
  {
    id: 'field-troubleshooting',
    title: 'Field troubleshooting',
    blocks: [
      { type: 'callout', tone: 'example', title: 'Scenario 1: duplicate orders after a client retry', text: "Symptom: support reports a customer charged twice. First commands: look up both orders by customer and timestamp; check whether both requests carried the same Idempotency-Key in the access log; SELECT from the idempotency table for that key. Two orders with the same key means the claim was not atomic (check-then-insert, as in Lab 1). Two orders with different keys means the client generated a new key per retry. Fix: unique key inserted in the same transaction, and client keys created once per logical operation. Prevention: the parallel-retry test in CI." },
      { type: 'callout', tone: 'example', title: 'Scenario 2: downstream service missing events', text: "Symptom: notifications are missing for some orders. First commands: count outbox rows where published_at is null and read the oldest age; check relay logs for publish errors; compare the event id against the consumer's processed table. Old unpublished rows mean the relay is down or erroring; no outbox row means a code path skipped the outbox; published but not processed means a consumer or broker fault. Fix according to the case; prevention is an alert on oldest unpublished age." },
      { type: 'callout', tone: 'example', title: 'Scenario 3: errors only under load', text: "Symptom: a 1 in 250 failure rate at 50 rps and none in unit tests. First commands: run the load test and keep the server stderr; grep the traceback for the failing line; check lock or connection-pool metrics. A database is locked error at a line that runs per request points to setup work in the hot path (Lab 3); pool exhaustion errors point to connections sized per pod beyond the database limit. Fix: move one-time setup to startup, size pools against the database maximum, and add a pooler. Prevention: a load test with an error-rate threshold in CI." },
      { type: 'callout', tone: 'example', title: 'Scenario 4: the alert stayed silent', text: "Symptom: a fault was injected and nobody was paged. First commands: run the alert expression by hand in the metrics UI; list the label names on the metric; compare with the dashboard query. An expression that returns no series usually means a renamed label or metric, so the alert has been dead since the change. Fix the selector, share one recording rule between alert and dashboard, and prevent recurrence with a staging test that injects errors and asserts the alert fires." },
    ],
  },
  {
    id: 'syllabus-coverage',
    title: 'Where each flagship topic lives in this guide',
    blocks: [
      { type: 'p', text: "The practice chains for this topic cover eleven subjects. This table maps each to the section that teaches it, so you can see what is code you ran and what is shape-only." },
      { type: 'table', caption: 'Chain subject to guide section', head: ['Chain subject', 'Where', 'Evidence level'], rows: [
        ['The pitch, ADRs, regrets', 'Defending it; scope section', 'Templates'],
        ['EKS versus ECS, cost, PDBs', 'Defending it (cost page); security section notes', 'Trade-off prose, not run'],
        ['Transactional outbox', 'Outbox section; Lab 2', 'Run'],
        ['Canary on SLO', 'SLOs and release safety', 'Config shape, not run'],
        ['OIDC, SBOM, Cosign, admission', 'SLOs and release safety (practice note); CI section', 'Described, not run'],
        ['Terraform modules, state, drift', 'Security and state', 'Script shape, not run'],
        ['SLOs, burn rate, OpenTelemetry', 'SLOs and release safety', 'Arithmetic checked; tracing carried through outbox row as traceparent field (described only)'],
        ['Default-deny, secrets, threat model', 'Security and state', 'Manifest shape, not run'],
        ['Game day and failure stories', 'Defending it; troubleshooting scenario 4', 'Template'],
        ['Idempotency, retries, OAuth2', 'Lab 1; security and state (retry code)', 'Run (Lab 1); PKCE described'],
        ['Load tests and cost', 'Lab 3; defending it', 'Run (Lab 3)'],
      ] },
      { type: 'p', text: "Treat the not-run rows as your next labs: kind plus a default-deny policy, Terraform validate against a local provider, and a k6 script replacing the Python load generator are all laptop-sized." },
    ],
  },
  ],
  sources: [
    { title: 'Documenting Architecture Decisions (Michael Nygard)', url: 'https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions', note: 'Origin of the ADR format: context, decision, status, consequences.' },
    { title: 'Transactional outbox pattern (microservices.io)', url: 'https://microservices.io/patterns/data/transactional-outbox.html', note: 'Describes the dual-write problem and the outbox plus relay solution.' },
    { title: 'PostgreSQL docs: SELECT, locking clause (FOR UPDATE SKIP LOCKED)', url: 'https://www.postgresql.org/docs/current/sql-select.html', note: 'Reference for the claim query used by outbox relays.' },
    { title: 'Google SRE Workbook: Alerting on SLOs', url: 'https://sre.google/workbook/alerting-on-slos/', note: 'Source of multi-window multi-burn-rate alerting and the 14.4x fast-burn figure.' },
    { title: 'Dockerfile reference', url: 'https://docs.docker.com/reference/dockerfile/', note: 'Authoritative syntax for HEALTHCHECK, USER and multi-stage builds.' },
    { title: 'GitHub Actions workflow syntax', url: 'https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions', note: 'Reference for the CI file in the labs; the file is validated by YAML parsing only, not run on GitHub.' },
    { title: 'k6 thresholds', url: 'https://grafana.com/docs/k6/latest/using-k6/thresholds/', note: 'Pass/fail criteria on latency and error rate for load tests.' },
  ],
}
