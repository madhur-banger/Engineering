import type { Block, Guide } from '../guide-schema'

const p = (text: string): Block => ({ type: 'p', text })
const code = (lang: Extract<Block, { type: 'code' }>['lang'], source: string, caption: string): Block => ({ type: 'code', lang, source, caption })
const list = (items: string[], ordered = false): Block => ({ type: 'list', ordered, items })
const table = (caption: string, head: string[], rows: string[][]): Block => ({ type: 'table', caption, head, rows })
const terms = (items: { term: string; meaning: string }[]): Block => ({ type: 'terms', items })
const callout = (tone: 'example' | 'practice' | 'warning' | 'note', title: string, text: string): Block => ({ type: 'callout', tone, title, text })

export const guide: Guide = {
  slug: 'agent-deploy',
  readingMinutes: 60,
  intro:
    "This is the chapter where your backend and infrastructure background pays off. Deploying an agent is not deploying a model: you do not host the model (unless you choose to). You host a long-running, stateful, side-effecting program that spends most of its life waiting on someone else's API. That one fact decides the architecture. An agent run takes tens of seconds to many minutes, so it cannot live inside a single web request; it goes on a queue, a worker runs the loop, state goes to a database, and progress streams back to the client. The chapter builds that architecture from zero, then covers server-sent events against WebSockets, why a plain function-as-a-service platform fits poorly (and how that has shifted), scaling workers on queue depth instead of CPU, model gateways, multi-tenancy, treating prompts, tools and model versions as deployable artifacts with eval gates and canaries, data handling, and when self-hosting with vLLM or Ollama earns its operational cost.\n\nEverything runnable is real and was run for this chapter: a FastAPI app with a queue, a worker and a resumable SSE stream, a queue-depth scaling function, a per-tenant admission controller, and a canary decision function with a pytest suite (including a mutation check showing the tests catch a broken threshold). The Terraform sketch for an SQS queue, ECS worker and autoscaling policy passed terraform validate, but it was not planned or applied, and it is a sketch rather than a module to copy. For the ECS and Terraform specifics the chapter leans on, see the AstriX infrastructure topic (astrix-infra-aws) in this app, which covers the real modules, roles, secrets and deployment behaviour in detail.",
  sections: [
    {
      id: 'why-deploy',
      title: '1. Why agents deploy differently, and where this sits in Agent = Model + Harness',
      blocks: [
        p("In the roadmap's framing, an agent is a model plus a harness. Deployment is the part of the harness that lives outside the process: where the loop runs, what survives a crash, how a user watches progress, who is allowed to spend how much, and how a change reaches production safely. The roadmap tags it High priority, and it is the topic where a Vertical 1 engineer has the largest head start over an AI-only engineer, because the problems are queues, timeouts, idempotency, quotas and rollouts."),
        p("What is different from an ordinary web service. First, a run is long: a research or coding agent can take minutes, with dozens of model calls and tool calls. Second, it is mostly waiting: while the model generates tokens or a tool call returns, your worker holds a connection and burns almost no CPU. Third, it has side effects: it sends emails, writes tickets, charges cards, and a retried run can repeat them. Fourth, its quality is statistical: a change to a prompt can make the service worse without a single exception. Each of those facts maps to a section of this chapter."),
        terms([
          { term: 'Run', meaning: "One execution of the agent loop for one request: possibly many model and tool calls, with its own id, state and event log." },
          { term: 'Queue', meaning: "A durable buffer of pending work between the API and the workers. Amazon SQS is the example used here. It decouples request rate from processing rate." },
          { term: 'Worker', meaning: "A process that pulls a run from the queue and executes the agent loop, writing state and events as it goes." },
          { term: 'Visibility timeout', meaning: "In SQS, how long a received message is hidden from other consumers. If the worker does not delete the message in time, it becomes visible again and is retried." },
          { term: 'Dead-letter queue (DLQ)', meaning: "A second queue that receives messages which failed too many times, so a poison run stops looping and can be inspected." },
          { term: 'SSE (server-sent events)', meaning: "A one-way streaming protocol over plain HTTP: the server keeps a response open and writes events. Browsers reconnect automatically and can resume from an event id." },
          { term: 'Model gateway', meaning: "One internal entry point for model calls that adds authentication, quotas, cost attribution, caching, fallbacks and logging." },
          { term: 'Canary', meaning: "Sending a small share of real traffic to a new version and comparing it with the old one before widening the rollout." },
          { term: 'Eval gate', meaning: "A CI check that runs a fixed set of test cases against a candidate change and blocks the merge if quality, cost or latency crosses a threshold." },
          { term: 'Multi-tenancy', meaning: "Serving many customers from one deployment while isolating their data, credentials, tools, rate limits and spend from each other." },
        ]),
      ],
    },
    {
      id: 'architecture',
      title: '2. The architecture: API, queue, workers, database, stream',
      blocks: [
        p("The shape the roadmap describes is the right default: an API layer, a queue, workers that run the agent loop, a database for state and history, and a streaming channel back to the client. Long-running agents should never run inside a single web request. Here is the reason in one sentence: an HTTP request has to finish before something upstream (a load balancer, a client, a proxy) gives up, and an agent run has no promise to finish in that time."),
        code('text', `        client                                     workers (autoscaled on queue depth)
          |  1. POST /runs  {task, tenant}           +-----------------------------+
          v                                          |  loop: receive run          |
   +-------------+  2. insert run row   +----------+ |   -> call model (via gateway)|
   |  API (FastAPI)|------------------->| Postgres | |   -> call tools             |
   |  auth, limits |  3. enqueue run id +----------+ |   -> append event, checkpoint|
   +-------------+------------+              ^       |  delete message when done   |
          |  202 {run_id}      v              |       +--------------+--------------+
          |              +-----------+  reads/writes                 |
          |              |  SQS queue |--------------------------------+
          |              |  + DLQ     |            4. events written to the database
          |              +-----------+
          |  5. GET /runs/{id}/events   (SSE; Last-Event-ID resumes)
          +<---------------------------------- API reads the event log and streams it`, "The five arrows to remember. The client never talks to a worker. The event log in the database is the single source of truth, so the stream can drop and resume and any API instance can serve it."),
        p("The key design choice is to make the database event log the contract between worker and client, not an in-memory channel. The worker appends events (status, token, tool_started, tool_finished, approval_needed, done) with an increasing sequence number. The API streams from that log. If the browser disconnects, it reconnects with the last sequence number it saw and gets exactly the rest. If the worker dies, another worker picks the run up and continues appending. If the API instance dies, another one serves the stream. Nothing depends on one process surviving."),
        p("Three queue behaviours decide whether this is correct. **At-least-once delivery.** SQS standard queues can deliver a message more than once, and AWS says so plainly, so a worker may see the same run twice. Therefore every side effect must be idempotent (a stable key derived from run id and step), and the run's state must say which steps already completed. **Visibility timeout.** The default is 30 seconds. If a run takes five minutes and the timeout is 30 seconds, the message reappears while the first worker is still working and a second worker starts a duplicate. Either set the timeout past your longest run or have the worker extend it with a heartbeat (the ChangeMessageVisibility action); the docs give a 12 hour maximum from first receipt. **Dead-letter queue.** A run that crashes its worker every time would otherwise loop forever; after a set number of receives it moves to the DLQ."),
        callout('practice', "In practice: what AWS documents for SQS-driven workers", "The Amazon SQS visibility timeout page says the default is 30 seconds, that you can extend it per message with ChangeMessageVisibility, that a heartbeat to extend it is a recommended pattern for variable processing time, that the maximum is 12 hours from first receipt (extending does not reset it), and that for work beyond that you should consider AWS Step Functions or smaller steps. It also states that standard queues are at-least-once, so a message can be delivered more than once during the visibility period, and recommends a dead-letter queue for repeated failures. (Source: Amazon SQS visibility timeout documentation, read December 2026.)"),
        callout('example', "Worked example: how many workers does a given load need", "Little's law says the average number of runs in progress equals arrival rate times average run duration. If 2 runs arrive per second and a run takes 45 s, then 2 x 45 = 90 runs are in progress on average. If one ECS task safely runs 4 runs concurrently (they are mostly waiting on the model), you need 90 / 4 = 22.5, so 23 tasks at steady state, plus headroom for bursts. The same arithmetic tells you the model-side concurrency you will ask for: 90 concurrent runs, each with a model call in flight for part of its time. Compare that with your provider's rate limits before you scale out, which is the subject of section 5."),
        p("What should not be in the worker: a long-lived in-memory plan that is lost on restart. The roadmap points to durable orchestration (topic 13) for exactly this: when runs have many steps, human approvals or waits of hours, a workflow engine such as Temporal, or checkpointed state in your own database, lets a run resume from its last step instead of from the beginning. A simple queue plus a checkpoint table is a good first version; reach for a workflow engine when you find yourself writing retry, timer and resume logic by hand."),
      ],
    },
    {
      id: 'streaming',
      title: '3. Streaming to clients: SSE versus WebSockets, with a runnable resumable stream',
      blocks: [
        p("The client needs three kinds of messages: tokens as they are generated (so the page does not look dead for a minute), tool progress (the agent is searching, the agent is running a query), and approval requests (the agent wants to send this email, allow or deny). The roadmap names the two transports: server-sent events and WebSockets."),
        p("SSE is a long-lived HTTP response with the content type text/event-stream. Per MDN, the stream is UTF-8 text, messages are separated by a blank line, and each message can carry event, data, id and retry fields; a line starting with a colon is a comment the client ignores. The browser's EventSource reconnects automatically after a drop, and the id of the last event becomes the Last-Event-ID the client sends back, so the server can resume. It is plain HTTP, so it passes through proxies, authenticates with the headers and cookies you already have, and needs no special server. It is one-way, server to client; commands from the client (cancel, approve) go as ordinary POST requests."),
        p("WebSockets give a full-duplex channel over one upgraded connection. That is the right tool when the client sends a continuous stream to the server (microphone audio for a voice agent, a live collaborative cursor). For an agent UI that is mostly watching a run and occasionally approving, it adds cost: you handle reconnection and resume yourself, sticky routing or a pub/sub layer, and heartbeats. My recommendation: default to SSE with POST commands, and use WebSockets when you genuinely have a high-rate client-to-server stream."),
        table("SSE versus WebSockets for agent UIs. The last column is my recommendation.", ["Concern", "SSE", "WebSockets", "Default"], [
          ["Direction", "Server to client", "Both", "SSE plus POST for commands"],
          ["Reconnect and resume", "Built into EventSource: id and Last-Event-ID", "You build it", "SSE"],
          ["Infrastructure", "Plain HTTP, works through standard proxies", "Needs upgrade support and often sticky routing or pub/sub", "SSE"],
          ["Browser connection limit", "About 6 per browser and domain on HTTP/1.1; negotiated, default 100 streams, on HTTP/2 (MDN)", "Not the same HTTP limit", "Serve over HTTP/2"],
          ["Binary and high-rate input", "Text only, no client stream", "Native", "WebSockets for voice and similar"],
        ]),
        p("Now the thing you can run. This is a FastAPI app with a stand-in queue (an asyncio queue where SQS would be), a worker coroutine with a fake model, an in-memory event log (where the Postgres events table would be), and a resumable SSE endpoint. The endpoint uses the SSE helpers in current FastAPI (EventSourceResponse and ServerSentEvent) and reads the Last-Event-ID header to resume."),
        code('python', `"""API + queue + worker + resumable SSE, all in one process for the demo.
Stand-ins: asyncio.Queue for SQS, a dict of lists for the Postgres events table."""
import asyncio, uuid
from collections.abc import AsyncIterable
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import FastAPI, Header, HTTPException
from fastapi.sse import EventSourceResponse, ServerSentEvent

QUEUE: asyncio.Queue = asyncio.Queue()
EVENTS: dict[str, list[dict]] = {}   # run_id -> ordered event log (seq = index + 1)
DONE: set[str] = set()

def emit(run_id: str, type_: str, data: dict) -> None:
    EVENTS[run_id].append({"type": type_, "data": data})

async def fake_model_tokens(prompt: str):
    for tok in f"Plan for '{prompt}': step one, step two, done.".split():
        await asyncio.sleep(0.01)
        yield tok + " "

async def worker() -> None:
    while True:
        run_id, prompt = await QUEUE.get()
        emit(run_id, "status", {"state": "running"})
        async for tok in fake_model_tokens(prompt):
            emit(run_id, "token", {"text": tok})
        emit(run_id, "done", {})
        DONE.add(run_id)
        QUEUE.task_done()

@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(worker())
    yield
    task.cancel()

app = FastAPI(lifespan=lifespan)

@app.post("/runs", status_code=202)
async def create_run(prompt: str) -> dict:
    run_id = uuid.uuid4().hex[:8]
    EVENTS[run_id] = []
    await QUEUE.put((run_id, prompt))
    return {"run_id": run_id}

@app.get("/runs/{run_id}/events", response_class=EventSourceResponse)
async def stream_events(run_id: str, last_event_id: Annotated[int | None, Header()] = None) -> AsyncIterable[ServerSentEvent]:
    if run_id not in EVENTS:
        raise HTTPException(404)
    sent = last_event_id or 0          # resume after the last seq the client confirmed
    while True:
        log = EVENTS[run_id]
        while sent < len(log):
            ev = log[sent]
            sent += 1
            yield ServerSentEvent(data=ev["data"], event=ev["type"], id=str(sent))
        if run_id in DONE and sent >= len(EVENTS[run_id]):
            return
        await asyncio.sleep(0.02)`, "app.py. The stream endpoint reads the log from the client's last confirmed sequence number. Notice that the worker and the stream never talk to each other directly: the event log is the only coupling."),
        code('python', `from fastapi.testclient import TestClient
from app import app

def read(client, url, headers=None, stop_after=None):
    out = []
    with client.stream("GET", url, headers=headers or {}) as r:
        ev = {}
        for line in r.iter_lines():
            if line == "":
                if ev: out.append(ev); ev = {}
                if stop_after and len(out) >= stop_after: break   # simulate the connection dropping
            elif ":" in line:
                k, v = line.split(":", 1); ev[k] = v.strip()
    return out

with TestClient(app) as client:
    run_id = client.post("/runs", params={"prompt": "book a haircut"}).json()["run_id"]
    url = f"/runs/{run_id}/events"
    first = read(client, url, stop_after=3)
    print("first connection (dropped after 3):", [(e["id"], e["event"]) for e in first])
    last_id = first[-1]["id"]
    rest = read(client, url, headers={"Last-Event-ID": last_id})
    print(f"reconnect with Last-Event-ID: {last_id}")
    print("second connection:", [(e["id"], e["event"]) for e in rest])
    ids = [int(e["id"]) for e in first + rest]
    print("no gaps, no duplicates:", ids == list(range(1, len(ids) + 1)), "| total events:", len(ids))
    text = "".join(__import__("json").loads(e["data"])["text"] for e in first + rest if e["event"] == "token")
    print("reassembled text:", text)`, "demo_sse.py. Opens the stream, drops it after three events, then reconnects with the last id and checks there are no gaps or duplicates."),
        code('text', `first connection (dropped after 3): [('1', 'status'), ('2', 'token'), ('3', 'token')]
reconnect with Last-Event-ID: 3
second connection: [('4', 'token'), ('5', 'token'), ('6', 'token'), ('7', 'token'), ('8', 'token'), ('9', 'token'), ('10', 'token'), ('11', 'token'), ('12', 'done')]
no gaps, no duplicates: True | total events: 12
reassembled text: Plan for 'book a haircut': step one, step two, done. `, "Real output (FastAPI 0.168.0, httpx 0.29.0, Python 3.12, in-process TestClient). The reconnect picked up at event 4, and the reassembled text is intact."),
        callout('warning', "The load balancer will cut an idle stream", "An Application Load Balancer closes connections that are idle longer than its idle timeout, which defaults to 60 seconds per the ALB documentation. An agent that is thinking or waiting on a slow tool can be silent for longer. Send a comment line (the FastAPI ServerSentEvent supports a comment field for exactly this, and the docs mention keep-alive pings to avoid proxy timeouts) every 15 to 20 seconds, or raise the idle timeout. Test with a deliberately slow tool, not with a quick demo."),
        p("Two more cautions. Do not stream raw model deltas straight from the provider through your API to the browser without the event log: you lose resume, and a refresh loses the whole run's visible history. And treat the event stream as untrusted output when it reaches the browser: tokens and tool results can contain model-written markup, so escape or sanitize before rendering."),
      ],
    },
    {
      id: 'serverless',
      title: '4. Why serverless is a poor fit on its own, and how that has shifted',
      blocks: [
        p("The roadmap says function timeouts and cold starts make Lambda a poor fit for long agent runs unless paired with a durable workflow engine. That is the right instinct, but the details have moved, so check the numbers instead of repeating folklore. The current AWS Lambda quotas page states a function timeout of 1,800 seconds (30 minutes), and up to 5,400 seconds (90 minutes) for Lambda Managed Instances functions invoked asynchronously or through most event sources. Synchronous request and response payloads are limited to 6 MB each, with streamed responses up to 200 MB. Default concurrency is 1,000 executions per region, with a scaling limit of 1,000 new execution environments per 10 seconds per function. The same page now also lists durable functions, with a documented quota of 30,000 durable operations per execution and up to a very large number of running executions."),
        p("So a 30-minute cap is no longer the argument by itself. The remaining arguments are structural, and they still hold."),
        list([
          "**A run can outlive any function limit.** An agent waiting on a human approval for two days, or retrying a flaky tool for hours, is a workflow, not an invocation. Something has to hold its state between steps: a durable execution feature, a workflow engine such as Temporal, or your own checkpoint table plus a queue.",
          "**You pay for waiting.** A function bills for wall-clock time while it is blocked on a model response. A worker handling four concurrent runs spends the same compute for four-way sharing, whereas four functions each bill their own idle time. For mostly-waiting workloads, shared long-running workers are often cheaper and always simpler to reason about (this depends on your traffic shape; do the arithmetic with your own numbers).",
          "**Streaming through a function is awkward.** Response streaming exists, but a client connection you hold open to push tokens and approvals is a natural fit for a long-lived process and an awkward fit for a short-lived one. The usual answer is a function or container for the API that only writes to the queue, and a separate streaming path that reads from the event log.",
          "**Cold starts and connection pools.** Cold starts hurt interactive first-token latency; and a database connection per concurrent function needs a pooling layer. AstriX's infrastructure topic makes the same point for its API: Lambda was a worse fit for connection-pooled Postgres and Redis clients, so it chose containers on Fargate.",
        ]),
        callout('practice', "In practice: what Lambda's quotas page now documents", "The Lambda quotas page I read lists the 30 minute (1,800 s) function timeout, 6 MB synchronous payloads, 200 MB streamed responses and a section on durable functions with 30,000 operations per execution and a 1 MB limit per durable operation payload. That is a meaningful change from the 15 minute limit that older advice quotes. It supports a more careful rule than the roadmap's one-liner: Lambda is a fine API front door and a fine tool executor for short steps, and a durable execution feature or workflow engine is what makes it viable for the whole run. I did not evaluate durable functions in practice. (Source: AWS Lambda quotas documentation, read December 2026.)"),
        p("My recommendation for a first deployment: run the API and the workers as containers (ECS on Fargate, in the AWS idiom used elsewhere in this app), put an SQS queue between them, and use Lambda for what it does best: short, event-triggered side work such as webhook receivers, scheduled cleanup and quick tool endpoints. Revisit when you have measured cost and run duration, not before."),
      ],
    },
    {
      id: 'scaling',
      title: '5. Scaling workers on queue depth, not CPU',
      blocks: [
        p("CPU is the wrong signal for an agent worker. A worker with four runs in progress, each waiting on a model response, can sit at 5 percent CPU while the queue grows. The signal that tracks the work is the backlog: how many runs are waiting, per worker. AWS describes exactly this as the backlog per instance approach for SQS: divide the queue length (ApproximateNumberOfMessages) by the number of running instances to get backlog per instance, and set the target to the acceptable backlog per instance, which is your acceptable latency divided by the average processing time per message. Their worked example: 10 instances and 1,500 messages gives a backlog of 150 per instance; with 0.1 s per message and a 10 s latency allowance, the acceptable backlog is 10 / 0.1 = 100, so the group scales out."),
        p("Agent runs are much longer than that example, so the acceptable backlog per worker is small. With a 45 s average run and a willingness to let a run wait up to 120 s before starting, the acceptable backlog per worker is 120 / 45, about 2.7 runs. Then you add the two things the AWS example does not need. First, count in-flight runs, because an agent worker is busy for a long time and the visible queue alone understates the load. Second, cap the result by what the model provider will let you do, because more workers than your quota allows only produce 429 errors."),
        code('python', `"""Desired worker count from queue depth, capped by the model-provider concurrency quota."""
import math

def desired_workers(visible: int, in_flight: int, secs_per_job: float, max_wait_s: float,
                    jobs_per_worker: int, provider_concurrency: int, min_workers: int = 1) -> int:
    """visible = waiting jobs, in_flight = jobs currently being worked.
    acceptable backlog per worker = max_wait / secs_per_job (the AWS 'backlog per instance' idea)."""
    acceptable_backlog_per_worker = max_wait_s / secs_per_job
    by_backlog = math.ceil(visible / acceptable_backlog_per_worker) + math.ceil(in_flight / jobs_per_worker)
    quota_cap = provider_concurrency // jobs_per_worker   # more workers than quota only produce 429s
    return max(min_workers, min(by_backlog, quota_cap))

if __name__ == "__main__":
    # 600 waiting, 20 running, 45 s per run, want to start within 120 s, 4 concurrent runs per task, 200 concurrent model calls allowed
    for visible in (0, 30, 600, 5000):
        n = desired_workers(visible, 20, 45, 120, 4, 200)
        print(f"visible={visible:>5} in_flight=20 -> desired workers {n}")
    print("acceptable backlog per worker:", 120 / 45)`, "scaling.py. The function a custom scaler would compute. The quota cap is the part people forget: concurrency is limited by what the provider allows, not by how many tasks you can launch."),
        code('text', `visible=    0 in_flight=20 -> desired workers 5
visible=   30 in_flight=20 -> desired workers 17
visible=  600 in_flight=20 -> desired workers 50
visible= 5000 in_flight=20 -> desired workers 50
acceptable backlog per worker: 2.6666666666666665`, "Real output. With 600 waiting runs the uncapped formula gives 225 + 5 = 230 workers, but a provider limit of 200 concurrent calls at 4 runs per worker caps it at 50."),
        callout('example', "Worked example: what the quota cap does to latency", "With a cap of 50 workers at 4 runs each, the fleet runs 200 runs at once. A burst of 600 runs at 45 s each drains in 600 / 200 x 45 = 135 s, which is just over the 120 s wait target. The target tracking policy would ask for far more capacity, the cap would refuse it, and the honest result is that the last runs wait about 135 s. Raising the quota, smoothing the burst with a priority queue, or telling users the expected wait are the only real remedies. Adding workers is not one of them."),
        p("The AWS autoscaling docs add two rules worth remembering. Application Auto Scaling target tracking works best with a metric that changes in inverse proportion to capacity (if you double capacity, the metric halves), which backlog per task satisfies and queue length alone does not. And when instances are removed, messages not yet processed return to the queue, with scale-in protection suggested for long-running queue workers. For ECS the equivalent is handling SIGTERM: stop taking new runs, finish or checkpoint the current step, and set the container stop timeout long enough, then rely on the visibility timeout and idempotency to recover anything lost. Scale in slowly (a long cooldown) because a premature scale-in during a long run is the expensive mistake."),
        callout('note', "Visible versus in-flight", "ApproximateNumberOfMessagesVisible counts messages waiting to be received. Messages a worker has received and not deleted are in flight and are counted separately. In the Terraform sketch below I use the visible count divided by running tasks, which is the form shown in the provider docs. For long runs, consider adding the in-flight count (a separate CloudWatch metric) to the numerator so that a fleet fully busy with long runs and an empty visible queue is not misread as idle. I have not tested which form behaves better under load."),
      ],
    },
    {
      id: 'terraform',
      title: '6. The Terraform, ECS and SQS sketch (validated, not applied)',
      blocks: [
        p("Below is a sketch of the worker side: an SQS queue with a dead-letter queue, a task role limited to the queue, an ECS Fargate task definition and service for the worker, and a target tracking policy that scales on backlog per task using metric math. It passed terraform init and terraform validate with the AWS provider at version 6.75.0, and terraform fmt formatted it. It was never planned or applied, and it deliberately omits the cluster, VPC, load balancer, API service, Postgres and logging, which are ordinary and covered elsewhere."),
        code('hcl', `terraform {
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
}

variable "cluster_arn" { type = string }
variable "cluster_name" { type = string }
variable "private_subnets" { type = list(string) }
variable "worker_sg_id" { type = string }
variable "worker_image" { type = string } # pinned by digest in CI, never :latest
variable "execution_role_arn" { type = string }

# --- queue: one message = one agent run -------------------------------------------------
resource "aws_sqs_queue" "runs_dlq" {
  name                      = "agent-runs-dlq"
  message_retention_seconds = 1209600 # 14 days to inspect poison runs
}

resource "aws_sqs_queue" "runs" {
  name                       = "agent-runs"
  visibility_timeout_seconds = 300 # worker heartbeats ChangeMessageVisibility for longer runs
  receive_wait_time_seconds  = 20  # long polling
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.runs_dlq.arn
    maxReceiveCount     = 3 # a run that crashes a worker 3 times stops being retried
  })
}

# --- worker role: least privilege, queue only ---------------------------------------------
data "aws_iam_policy_document" "assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "worker" {
  name               = "agent-worker-task"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

data "aws_iam_policy_document" "worker" {
  statement {
    actions   = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:ChangeMessageVisibility", "sqs:GetQueueAttributes"]
    resources = [aws_sqs_queue.runs.arn]
  }
}

resource "aws_iam_role_policy" "worker" {
  role   = aws_iam_role.worker.id
  policy = data.aws_iam_policy_document.worker.json
}

# --- worker service ---------------------------------------------------------------------
resource "aws_ecs_task_definition" "worker" {
  family                   = "agent-worker"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 512
  memory                   = 1024
  execution_role_arn       = var.execution_role_arn
  task_role_arn            = aws_iam_role.worker.arn
  container_definitions = jsonencode([{
    name        = "worker"
    image       = var.worker_image
    essential   = true
    environment = [{ name = "RUNS_QUEUE_URL", value = aws_sqs_queue.runs.url }]
    stopTimeout = 120 # SIGTERM -> finish or checkpoint the current step before SIGKILL
  }])
}

resource "aws_ecs_service" "worker" {
  name            = "agent-worker"
  cluster         = var.cluster_arn
  task_definition = aws_ecs_task_definition.worker.arn
  desired_count   = 1
  launch_type     = "FARGATE"

  network_configuration {
    subnets         = var.private_subnets
    security_groups = [var.worker_sg_id]
  }
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }
  lifecycle { ignore_changes = [desired_count] } # autoscaling owns this field
}

# --- scale on backlog per task, not CPU -----------------------------------------------
resource "aws_appautoscaling_target" "worker" {
  max_capacity       = 50 # derived from the provider concurrency quota, see the guide
  min_capacity       = 1
  resource_id        = "service/\${var.cluster_name}/\${aws_ecs_service.worker.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
}

resource "aws_appautoscaling_policy" "backlog_per_task" {
  name               = "backlog-per-task"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.worker.resource_id
  scalable_dimension = aws_appautoscaling_target.worker.scalable_dimension
  service_namespace  = aws_appautoscaling_target.worker.service_namespace

  target_tracking_scaling_policy_configuration {
    target_value       = 3 # about max_wait / seconds_per_run: 120 / 45 = 2.7, rounded up
    scale_in_cooldown  = 600
    scale_out_cooldown = 60

    customized_metric_specification {
      metrics {
        id          = "visible"
        label       = "Runs waiting"
        return_data = false
        metric_stat {
          stat = "Sum"
          metric {
            namespace   = "AWS/SQS"
            metric_name = "ApproximateNumberOfMessagesVisible"
            dimensions {
              name  = "QueueName"
              value = aws_sqs_queue.runs.name
            }
          }
        }
      }
      metrics {
        id          = "running"
        label       = "Running worker tasks"
        return_data = false
        metric_stat {
          stat = "Average"
          metric {
            namespace   = "ECS/ContainerInsights" # needs Container Insights enabled on the cluster
            metric_name = "RunningTaskCount"
            dimensions {
              name  = "ClusterName"
              value = var.cluster_name
            }
            dimensions {
              name  = "ServiceName"
              value = aws_ecs_service.worker.name
            }
          }
        }
      }
      metrics {
        id          = "backlog"
        label       = "Backlog per task"
        expression  = "visible / running"
        return_data = true
      }
    }
  }
}`, "main.tf, NOT APPLIED. The policy uses metric math (visible / running) with the Container Insights RunningTaskCount metric, which requires Container Insights to be enabled on the cluster. The autoscaling policy shape follows the AWS provider documentation's metric math example."),
        list([
          "**visibility_timeout_seconds = 300 with a heartbeat.** The worker extends the timeout per message while a run is alive. The queue default is 30 seconds, which would hand a live run to a second worker.",
          "**maxReceiveCount = 3.** A run that has been received three times without being deleted goes to the DLQ for inspection instead of retrying forever.",
          "**Task role with four SQS actions.** Least privilege for the queue. Anything else the worker needs (model access through the gateway, secrets, the database) gets its own scoped permission.",
          "**ignore_changes on desired_count.** Autoscaling owns the count. Without this, every apply would reset it.",
          "**Circuit breaker with rollback.** A new task definition that fails to start is rolled back. As the AstriX topic points out, this does not catch a release that starts fine and behaves badly, which is why section 8 exists.",
          "**Image pinned by digest.** The variable comment says CI passes a digest. A mutable latest tag means a replacement task during an autoscale could run different code from what the last deploy shipped.",
        ]),
        callout('practice', "In practice: the AstriX infrastructure topic covers the rest", "The AstriX infra topic (astrix-infra-aws) in this app walks the real Terraform for a Fargate service: nine modules, awsvpc networking, execution role versus task role, SSM parameters under a customer-managed key, GitHub Actions deploying through OIDC with no long-lived keys, rolling deployments at 100 percent minimum healthy and 200 percent maximum with a circuit breaker, and a caution about ignore_changes on container_definitions hiding edits. Read it for the specifics; this chapter only adds the queue, the worker and the backlog policy. One note from that topic carries over directly: the circuit breaker does not catch a bad release that still passes health checks. (Source: the AstriX 6 infrastructure topic in this app.)"),
        callout('practice', "In practice: what the provider docs show for queue scaling", "The AWS Terraform provider documentation for aws_appautoscaling_policy includes a target tracking example that uses metric math to divide an SQS queue size (ApproximateNumberOfMessagesVisible) by an ECS RunningTaskCount (from ECS/ContainerInsights) and returns the result as the scaling metric, which is what the sketch above follows. The same docs cover aws_sqs_queue redrive policies and the aws_ecs_service deployment_circuit_breaker block. (Source: Terraform AWS provider docs via Context7, read December 2026.)"),
      ],
    },
    {
      id: 'gateway',
      title: '7. Model gateways: LiteLLM, Portkey, and the cloud options',
      blocks: [
        p("A model gateway is one internal entry point for model calls. Without one, every service holds provider keys, implements its own retry and fallback, and nobody can answer how much did tenant X spend yesterday. With one, the application calls a stable alias (agent-main), and the gateway handles authentication, per-tenant quotas, cost attribution, caching, fallbacks and logging. It also gives you a place to switch models without redeploying the app, which section 8 depends on."),
        p("The roadmap names LiteLLM and Portkey, plus the cloud options AWS Bedrock, Google Vertex AI and Azure. Here is what I read about each, and what I did not."),
        list([
          "**LiteLLM** (open source, self-hosted proxy). Per its docs: one OpenAI-compatible endpoint for many providers; virtual keys per user, team or project, each with its own models, budgets and rate limits; spend tracking by key, team, user and tag; load balancing, fallbacks and retries; guardrails such as PII masking; logging to tools like Langfuse and Datadog. Virtual keys and budgets require a database. The router docs describe num_retries (rate-limit errors back off exponentially), a default simple-shuffle routing strategy, and per-deployment cooldowns (default 5 seconds) rather than per-model-group.",
          "**Portkey** (an AI gateway product). Per its AI Gateway page: fallbacks between providers and models, load balancing across keys to avoid rate limits, canary testing of new models in production, and simple and semantic caching. I did not find configuration details on the page I read, so check its Configs documentation.",
          "**Cloud gateways: Bedrock, Vertex AI, Azure.** These put models behind your cloud account's identity, billing, network controls and audit. For Bedrock, AWS's data protection page says each region has one model deployment account per model provider, operated by Bedrock, which model providers cannot access, so they do not see Bedrock logs or customer prompts and completions. That is a statement about Bedrock that I read; I did not read the Vertex or Azure equivalents, so check their data-use pages before assuming the same.",
        ]),
        code('yaml', `# litellm_config.yaml: schematic. Keys model_list / litellm_params / os.environ/ / router_settings.fallbacks
# are the shapes shown in LiteLLM's docs; model ids are placeholders.
model_list:
  - model_name: agent-main                 # the alias your app uses; never a provider model id
    litellm_params:
      model: "<provider>/<primary-model-id>"
      api_key: os.environ/PRIMARY_API_KEY
  - model_name: agent-backup
    litellm_params:
      model: "<other-provider>/<backup-model-id>"
      api_key: os.environ/BACKUP_API_KEY

router_settings:
  num_retries: 2
  fallbacks: [{"agent-main": ["agent-backup"]}]

# Virtual keys (one per tenant or service), with budgets and rate limits, need the proxy's database.
# Create them through the proxy's key API or admin UI; check the current docs for field names.`, "litellm_config.yaml, schematic and NOT RUN. The shapes (model_list, litellm_params, api_key: os.environ/..., router_settings with fallbacks and num_retries) follow LiteLLM's docs; model ids are placeholders because they change."),
        p("Trade-offs. A gateway is on the critical path of every call, so it must be as available as anything else you run: run several instances behind your load balancer, keep its database off the hot path where the product allows it, and decide whether it fails open or closed for budget checks. Its quota logic duplicates the provider's limits, so keep them consistent. Build versus buy: a thin internal wrapper that does keys, retries and logging is a day's work; a full gateway pays off when you need per-tenant budgets, many providers or many teams. My default for a single product is a managed or open-source gateway from the first day, because cost attribution is hard to retrofit."),
        callout('practice', "In practice: LiteLLM's key-limit controls", "LiteLLM's virtual keys docs describe upperbound_key_generate_params (caps on max_budget, budget_duration, tpm_limit and rpm_limit that a request to create a key cannot exceed; exceeding returns HTTP 400) and default_key_generate_params. That is the mechanism for stopping a tenant admin from minting an unlimited key. The docs state virtual keys need the proxy database. I read the page for the config shapes and did not run the proxy. (Source: LiteLLM virtual keys documentation, December 2026.)"),
      ],
    },
    {
      id: 'tenancy',
      title: '8. Multi-tenancy: isolation, limits and cost attribution',
      blocks: [
        p("If your agent serves more than one customer, every part of the system needs a tenant dimension. The roadmap's list is data, memory, tools, credentials, rate limits and cost tracking. Treat the tenant id as a first-class field on every row, every queue message, every trace and every metric, derived from the authenticated token and never from a request body field the caller controls."),
        table("Where tenant isolation lives. Each row is a place a leak or a noisy neighbour can come from.", ["Layer", "What isolation means", "Typical mechanism"], [
          ["Data", "A tenant's runs, files and history are invisible to others", "tenant_id on every row with enforced filters or row-level security; separate schemas or databases for strict customers"],
          ["Memory and retrieval", "Long-term memory and vector search never cross tenants", "Per-tenant namespaces or collections; tenant filter applied in the retrieval layer, not in the prompt"],
          ["Tools and credentials", "A tool call uses the tenant's credentials with the tenant's scopes", "Short-lived, per-tenant tokens fetched at call time; no shared admin token inside the agent"],
          ["Compute", "One tenant's burst cannot starve others", "Per-tenant concurrency caps, fair queueing or per-tier queues"],
          ["Model spend", "Each tenant has a budget and a bill", "Per-tenant keys at the gateway, usage metering tagged with tenant id"],
          ["Observability", "Traces and logs are tenant-tagged and access-controlled", "Tenant id as a span attribute; redaction before storage"],
        ]),
        p("The two failures that hurt most are the cross-tenant leak (a retrieval query without the tenant filter, a cache keyed only by the prompt) and the noisy neighbour (one tenant floods the queue and everyone waits). The leak is a correctness bug you prevent by making the tenant filter impossible to forget: put it in the data access layer and test it with a second tenant's data present. The noisy neighbour is an admission-control problem. Below is a small controller that decides, before a run is enqueued, whether the tenant has concurrency and budget left."),
        code('python', `"""Per-tenant admission control: a run is admitted only if the tenant has concurrency left and budget left."""
from dataclasses import dataclass, field

@dataclass
class Tenant:
    max_concurrent: int
    daily_budget_usd: float
    running: int = 0
    spent_usd: float = 0.0

@dataclass
class Admission:
    tenants: dict[str, Tenant] = field(default_factory=dict)

    def try_start(self, tenant_id: str, est_cost_usd: float) -> tuple[bool, str]:
        t = self.tenants[tenant_id]          # unknown tenant -> KeyError -> 401 upstream, never a default
        if t.running >= t.max_concurrent:
            return False, "429 tenant concurrency limit"
        if t.spent_usd + est_cost_usd > t.daily_budget_usd:
            return False, "402 daily budget exhausted"
        t.running += 1
        return True, "admitted"

    def finish(self, tenant_id: str, actual_cost_usd: float) -> None:
        t = self.tenants[tenant_id]
        t.running -= 1
        t.spent_usd += actual_cost_usd

if __name__ == "__main__":
    a = Admission({"acme": Tenant(2, 5.00), "globex": Tenant(10, 50.00)})
    # acme floods the queue; globex sends one run
    for i in range(4):
        print("acme  ", i, a.try_start("acme", 0.40))
    print("globex", 0, a.try_start("globex", 0.40))
    a.finish("acme", 1.90); a.finish("acme", 1.80)
    print("acme spent", a.tenants["acme"].spent_usd, "->", a.try_start("acme", 1.50))`, "tenant_limits.py. An unknown tenant raises KeyError rather than falling back to a default, because a silent default tenant is how data crosses boundaries. In production this state lives in a shared store with atomic updates, not a Python dict."),
        code('text', `acme   0 (True, 'admitted')
acme   1 (True, 'admitted')
acme   2 (False, '429 tenant concurrency limit')
acme   3 (False, '429 tenant concurrency limit')
globex 0 (True, 'admitted')
acme spent 3.7 -> (False, '402 daily budget exhausted')`, "Real output. acme floods the queue and is held at two concurrent runs, while globex is admitted. After acme's runs finish with a combined 3.70 spent, a 1.50 estimate would pass the 5.00 daily budget only if it fits: 3.70 + 1.50 = 5.20, so it is refused with a 402."),
        p("Rate limits come in layers: the tenant's own limit (what you promise them), your global limit (what your provider allows you), and a fairness policy between tenants when the global limit binds. A simple, effective version is a separate queue per priority tier with weighted polling, so a free-tier flood cannot delay a paying tenant. Cost attribution is the quieter requirement: record, per run, the tenant id, the model, input and output tokens (including cached tokens), tool costs and the version of the prompt bundle, so a bill and a regression can both be traced. The cost and routing topic (agent-cost-routing) goes deeper on unit economics."),
        callout('warning', "Tenant context must reach the tools", "The most common multi-tenant agent bug is not in the database layer. It is a tool that runs with the service's own credentials and trusts a tenant id the model supplied in its arguments. The model can be talked into passing another tenant's id. Resolve the tenant from the authenticated run context inside the tool, ignore any tenant argument from the model, and scope credentials to that tenant. The governance topic (agent-governance) covers delegated access and the confused-deputy problem in depth."),
      ],
    },
    {
      id: 'cicd',
      title: '9. CI/CD for prompts, tools and model versions: eval gates and canaries',
      blocks: [
        p("A prompt, a tool definition and a model version are all deployable artifacts that change behaviour without changing a line of application code. Treat them like code: version them, review them, test them, and release them through a pipeline with a way back. The roadmap's phrasing is to gate them with evals, canary them to a small share of traffic, and keep fast rollback."),
        p("The practical unit is a release bundle: one immutable manifest that pins the system prompt (by content hash), the tool schema version, the model alias and its pinned version, and the run parameters (temperature, step limit, cost cap). One bundle, one release id, one rollback target. You never change a prompt in place; you ship a new bundle. Because the model is reached through the gateway alias from section 7, a model change is also a bundle change, and it goes through the same gate."),
        code('yaml', `# release/manifest.yaml  (schematic: the idea is one immutable bundle, one id, one rollback target)
release_id: 2026-12-14-3
prompt:
  system: prompts/support_agent@sha256:<digest>
tools:
  schema_version: 7          # tool names, descriptions, JSON Schemas as deployed
model:
  alias: agent-main          # the gateway alias; the gateway maps it to a concrete model
  pinned: "<provider-model-id-and-date>"
params: { temperature: 0.2, max_steps: 12, max_cost_usd: 0.40 }
rollout:
  canary_percent: 10
  stickiness: conversation_id   # a conversation never switches versions mid-flight
  rollback_to: 2026-12-10-1`, "release/manifest.yaml, schematic. The point is one immutable bundle with a single id, and stickiness so a conversation never switches versions part way through."),
        p("The first gate is offline: run your eval set against the candidate in CI and fail the pull request if it is worse than main. The eval set comes from the evals topic (agent-evals) and Vertical 3: regression cases from past production failures, tool-use cases, and attack cases from the security topic. Gate on more than pass rate: also latency, cost per run, and tool error rate, because a prompt change that wins on quality by doubling cost is a decision, not a free win."),
        code('yaml', `# NOT RUN. Sketch of the gate. Step names and secrets are placeholders.
name: agent-release-gate
on:
  pull_request:
    paths: ["prompts/**", "tools/**", "release/manifest.yaml"]

jobs:
  evals:
    runs-on: ubuntu-latest
    permissions:
      id-token: write   # OIDC to AWS, no stored keys
      contents: read
    steps:
      - uses: actions/checkout@v4
      - run: pip install -r requirements-eval.txt
      - name: Run regression + attack cases against the candidate bundle
        run: python -m evals.run --manifest release/manifest.yaml --out results.json
      - name: Gate
        run: |
          python -m evals.gate results.json \\
            --min-pass-rate 0.92 \\
            --max-regression-vs-main 0.02 \\
            --max-p95-latency-s 45 \\
            --max-cost-per-run-usd 0.35
      - name: Upload results
        uses: actions/upload-artifact@v4
        with: { name: eval-results, path: results.json }`, "GitHub Actions sketch, NOT RUN. Thresholds are placeholders to set from your own baseline. OIDC (id-token permission) lets the job reach AWS without stored keys."),
        p("An offline gate is necessary and insufficient. Your eval set is a sample, production traffic is not, and some failures (a new tool schema confusing the model on real tenant data) only show up live. So the second gate is a canary: route a small share of real runs to the new bundle and compare it with the current one over the same window. Two details decide whether this works. **Stickiness**: assign by a stable hash of the conversation id so one conversation stays on one version, across workers and restarts. **A decision rule** written down before you start, so nobody argues from a graph afterwards."),
        code('python', `"""Canary decision for a new prompt/tool/model version: continue, promote, or rollback."""
from dataclasses import dataclass
from enum import Enum
from math import sqrt

class Decision(str, Enum):
    CONTINUE = "continue"
    PROMOTE = "promote"
    ROLLBACK = "rollback"

@dataclass(frozen=True)
class Arm:
    successes: int
    total: int
    @property
    def rate(self) -> float:
        return self.successes / self.total if self.total else 0.0

def decide(baseline: Arm, canary: Arm, *, min_canary: int = 200, max_canary: int = 2000,
           margin: float = 0.03, z: float = 1.645, hard_floor: float = 0.70) -> tuple[Decision, str]:
    """Rollback when the canary is confidently worse than baseline, or below an absolute floor.
    Promote only when it is confidently no worse than \`margin\` below baseline.
    One-sided normal approximation; fine for n in the hundreds, not for tiny samples."""
    if baseline.total == 0:
        raise ValueError("need baseline traffic to compare against")
    if canary.total >= 30 and canary.rate < hard_floor:
        return Decision.ROLLBACK, f"canary {canary.rate:.1%} below hard floor {hard_floor:.0%}"
    if canary.total < min_canary:
        return Decision.CONTINUE, f"only {canary.total} canary runs, need {min_canary}"
    diff = canary.rate - baseline.rate
    se = sqrt(baseline.rate * (1 - baseline.rate) / baseline.total + canary.rate * (1 - canary.rate) / canary.total)
    upper, lower = diff + z * se, diff - z * se
    if upper < 0:
        return Decision.ROLLBACK, f"canary worse: diff {diff:+.3f}, upper bound {upper:+.3f} < 0"
    if lower > -margin:
        return Decision.PROMOTE, f"non-inferior: diff {diff:+.3f}, lower bound {lower:+.3f} > -{margin}"
    if canary.total >= max_canary:
        return Decision.ROLLBACK, f"inconclusive after {canary.total} runs; do not ship what you cannot show is safe"
    return Decision.CONTINUE, f"inconclusive: diff {diff:+.3f}, bounds [{lower:+.3f}, {upper:+.3f}]"

def assign_version(conversation_id: str, canary_percent: int, salt: str = "release-2026-12-14-3") -> str:
    """Sticky split: the same conversation always lands on the same side, across workers and restarts.
    Python's built-in hash() is randomised per process, so use a stable digest."""
    import hashlib
    bucket = int(hashlib.sha256(f"{salt}:{conversation_id}".encode()).hexdigest(), 16) % 100
    return "canary" if bucket < canary_percent else "baseline"`, "canary.py. decide() compares the canary with the concurrent baseline using a one-sided normal approximation. The rules are ordered: absolute floor, then wait for samples, then rollback if confidently worse, then promote if confidently not worse by more than the margin, otherwise keep going until a maximum."),
        code('python', `import pytest
from canary import Arm, Decision, decide

BASE = Arm(1800, 2000)  # 90.0% success

def test_waits_for_enough_samples():
    d, why = decide(BASE, Arm(40, 50))
    assert d is Decision.CONTINUE and "need 200" in why

def test_rolls_back_when_confidently_worse():
    d, why = decide(BASE, Arm(168, 200))  # 84%: diff -0.06, upper bound about -0.016
    assert d is Decision.ROLLBACK and "upper bound" in why

def test_promotes_when_confidently_not_worse():
    d, _ = decide(BASE, Arm(1800, 2000), min_canary=200)  # identical, n large -> lower bound > -0.03
    assert d is Decision.PROMOTE

def test_small_noisy_dip_keeps_going_not_rollback():
    d, why = decide(BASE, Arm(176, 200))  # 88%: within noise at n=200
    assert d is Decision.CONTINUE and "inconclusive" in why

def test_hard_floor_beats_statistics():
    d, why = decide(BASE, Arm(20, 40))  # 50% with just 40 runs still trips the floor
    assert d is Decision.ROLLBACK and "hard floor" in why

def test_inconclusive_at_max_samples_rolls_back():
    d, _ = decide(Arm(900, 1000), Arm(1730, 2000), max_canary=2000, margin=0.005)
    assert d is Decision.ROLLBACK

def test_no_baseline_is_an_error():
    with pytest.raises(ValueError):
        decide(Arm(0, 0), Arm(10, 10))

from canary import assign_version

def test_assignment_is_sticky():
    assert all(assign_version("conv-42", 10) == assign_version("conv-42", 10) for _ in range(100))

def test_assignment_matches_percentage_roughly():
    share = sum(assign_version(f"conv-{i}", 10) == "canary" for i in range(20000)) / 20000
    assert 0.09 < share < 0.11

def test_zero_and_hundred_percent():
    assert assign_version("x", 0) == "baseline" and assign_version("x", 100) == "canary"`, "test_canary.py. Each test pins one rule. The noisy-dip test is the important one: a drop that is within noise must not trigger a rollback."),
        code('text', `test_canary.py::test_waits_for_enough_samples PASSED                     [ 10%]
test_canary.py::test_rolls_back_when_confidently_worse PASSED            [ 20%]
test_canary.py::test_promotes_when_confidently_not_worse PASSED          [ 30%]
test_canary.py::test_small_noisy_dip_keeps_going_not_rollback PASSED     [ 40%]
test_canary.py::test_hard_floor_beats_statistics PASSED                  [ 50%]
test_canary.py::test_inconclusive_at_max_samples_rolls_back PASSED       [ 60%]
test_canary.py::test_no_baseline_is_an_error PASSED                      [ 70%]
test_canary.py::test_assignment_is_sticky PASSED                         [ 80%]
test_canary.py::test_assignment_matches_percentage_roughly PASSED        [ 90%]
test_canary.py::test_zero_and_hundred_percent PASSED                     [100%]
============================== 10 passed in 0.07s ==============================`, "Real output of pytest -v (pytest 9.2.0, Python 3.12). 10 passed. I also ran a mutation check: changing the rollback condition from upper < 0 to upper < -0.5 made test_rolls_back_when_confidently_worse fail, so the suite does catch a broken threshold."),
        code('text', `baseline 1800/2000 = 90.0%
canary 40/50 -> continue  only 50 canary runs, need 200
canary 168/200 -> rollback  canary worse: diff -0.060, upper bound -0.016 < 0
canary 176/200 -> continue  inconclusive: diff -0.020, bounds [-0.059, +0.019]
canary 1800/2000 -> promote   non-inferior: diff +0.000, lower bound -0.016 > -0.03
canary 20/40 -> rollback  canary 50.0% below hard floor 70%`, "Real output of decide() for five canary situations against a baseline of 1,800 successes in 2,000 runs (90.0 percent)."),
        callout('example', "Worked example: the arithmetic behind the rollback", "Baseline: 1,800 of 2,000 succeeded, so p = 0.900. Canary: 168 of 200, so p = 0.840. The difference is 0.840 - 0.900 = -0.060. The standard error combines both arms: sqrt(0.9 x 0.1 / 2000 + 0.84 x 0.16 / 200) = sqrt(0.000045 + 0.000672) = sqrt(0.000717) = 0.0268. With z = 1.645 for a one-sided 95 percent bound, the upper bound of the difference is -0.060 + 1.645 x 0.0268 = -0.016. Even the optimistic end of the interval is below zero, so the canary is worse and the function rolls back. Contrast 176 of 200 (88 percent): the difference is -0.020 and the interval runs from -0.059 to +0.019, so it contains both a real regression and no change, and the right answer is to keep collecting data."),
        callout('warning', "Traffic decides whether canaries are possible", "To reach 200 canary runs at a 10 percent split you need 2,000 total runs. At 3,000 runs a day that takes about two thirds of a day; at 100 runs a day it takes 20 days, which is too slow to be a gate. Low-traffic systems should lean on offline evals, replay of recorded production runs against the candidate (shadow mode, where the candidate's output is not shown to users), and internal dogfooding, and use the canary mainly for catching catastrophic failures with the absolute floor. Also compare against a concurrent baseline, not last week's numbers, because the mix of tasks changes by day."),
        p("Rollback must be one command or a flag flip: point the rollout at the previous bundle id. Two traps. In-flight runs started on the old bundle should finish on it, so a run records its bundle id at start and uses it for the whole run. And a tool schema change can be incompatible with stored history from the old schema; version the schema and keep both readable until old runs drain. The observability topic (agent-observability) covers the traces that make a canary comparison possible; tag every run and span with the bundle id."),
        callout('practice', "In practice: what a gateway gives you for canaries", "Portkey's AI Gateway page lists canary testing of new models in production as a gateway feature, alongside fallbacks, load balancing and caching, and LiteLLM's router supports weighted deployments for load balancing. Whether you split in the gateway or in your own application, the principles above hold: sticky assignment, a pre-agreed decision rule, and a concurrent baseline. I read the feature lists; I did not run either product's canary mode. (Sources: Portkey AI Gateway docs, LiteLLM routing docs, read December 2026.)"),
      ],
    },
    {
      id: 'data-selfhost',
      title: '10. Data handling, and when to self-host with vLLM or Ollama',
      blocks: [
        p("Data handling is four questions you answer before launch. **Retention**: how long do you keep prompts, tool results, event logs and traces, and who can read them. **PII**: do you redact personal data before it reaches logs and traces, and do you need to redact it before it reaches the model. **Provider terms**: what does each model provider do with your data (storage, abuse monitoring, training use), and does your contract and plan match what you promised your customers. **Residency**: which region may the data be processed and stored in."),
        list([
          "**Redact at the edge of storage.** Run PII redaction before writing traces and logs, not after. Observability tools store what you send them, often for a long time.",
          "**Make retention a setting per tenant.** Enterprise customers will ask for zero or short retention, and a deletion API that actually removes runs, events, memories and vector entries.",
          "**Read the provider's data terms for each product you use.** For Bedrock, AWS's data protection page states model providers have no access to Bedrock logs or customer prompts and completions. That is one provider's statement, and terms differ by provider, plan and endpoint, so read the current ones; do not rely on a summary.",
          "**Pin regions.** If you promise EU-only processing, check that the model endpoint, the gateway, the log pipeline and any fallback provider all stay in region. A fallback to another provider silently breaks a residency promise.",
        ]),
        p("Self-hosting an open-weight model means you run the inference server instead of calling an API. The roadmap names vLLM and Ollama. vLLM's docs describe a library for LLM inference and serving with PagedAttention for efficient attention memory, continuous batching of incoming requests, chunked prefill and prefix caching, an OpenAI-compatible API server (plus Anthropic Messages API and gRPC support), and hardware support across NVIDIA and AMD GPUs and CPUs, with plugins for other accelerators. Ollama's docs describe running open models locally on your computer or using cloud models, with OpenAI and Anthropic compatible clients; I did not read about its concurrency behaviour, so check before assuming it suits multi-user serving. In practice Ollama is the easy local and development option and vLLM is the server people reach for under load."),
        code('bash', `# NOT RUN HERE (needs a GPU host). Command and URL from vLLM's quickstart.
vllm serve Qwen/Qwen2.5-1.5B-Instruct          # OpenAI-compatible server on http://localhost:8000
curl http://localhost:8000/v1/chat/completions -H "Content-Type: application/json" \\
  -d '{"model": "Qwen/Qwen2.5-1.5B-Instruct", "messages": [{"role": "user", "content": "Say hi"}]}'
# Put it behind your gateway as one more model_list entry, so the app never knows the difference.`, "vllm.sh, NOT RUN here (it needs a GPU host). The serve command and the OpenAI-compatible endpoint come from vLLM's quickstart; the model is the quickstart's small example."),
        p("When does it make sense. Four reasons are real. **Privacy or contract**: data must not leave your network, or a customer forbids third-party model providers. **Cost at scale**: very high steady volume on a model that a smaller open-weight model can handle. **Offline or edge**: no internet at the point of use. **Control**: a fine-tuned model, pinned forever, with no vendor deprecation schedule. Three reasons are weaker than they look: it is not automatically cheaper, it is not automatically more private if you then ship logs to a third party, and open-weight models trail frontier models on hard agentic tasks in a way you must measure on your own evals rather than assume."),
        callout('example', "Worked example: why utilization decides the economics", "A GPU node costs the same per month whether it serves a lot or a little. Suppose your traffic uses 20 percent of what the node can deliver. The cost per token is node cost divided by tokens actually served, so at 20 percent utilization each token costs three times what it would at 60 percent (60 / 20 = 3). Bursty agent traffic often sits at low utilization, which is the main reason self-hosting loses to a pay-per-token API at small scale: you pay for idle GPU. Break-even needs three numbers from you, not me: your real tokens per month, the monthly cost of the node plus the engineer time to run it, and the API's current price for a comparable model (check current pricing). If the API bill is below the node plus operations cost, stay on the API."),
        p("What self-hosting costs you in operations: GPU capacity planning and quota, model downloads and versioning, a serving stack to patch, monitoring of queue depth, KV-cache pressure and tail latency, autoscaling that takes minutes because models are large to load, a fallback when the node dies, and re-running your whole eval suite on each model change. The pragmatic pattern is to put the self-hosted server behind the same gateway as one more model alias, so the application does not know and the cost, limits and fallbacks apply uniformly; keep a hosted fallback for outages."),
      ],
    },
    {
      id: 'build-it',
      title: '11. Build it, debug it, and the five things to keep',
      blocks: [
        p("The syllabus use case: deploy your agent on AWS with Terraform with a FastAPI service, an SQS queue, an ECS worker, Postgres and SSE streaming to a React client; add per-tenant rate limits and cost tracking; run the eval suite as a GitHub Actions gate; and release a new prompt version as a 10 percent canary with automatic rollback if the success rate drops. Here is the order I would build it, with the check that proves each step."),
        list([
          "**Local first, with Docker Compose.** API, worker, Postgres and a local queue substitute (or LocalStack for SQS). Check: a run submitted through the API completes with the worker killed and restarted mid-run, and the final state is correct.",
          "**The event log and SSE.** Port the app.py pattern: events table with run id and sequence, SSE endpoint with Last-Event-ID. Check: drop the connection with the browser dev tools, reconnect, and confirm no gaps or duplicates. Add a keep-alive comment and test with a 90 second silent tool.",
          "**Idempotency and the DLQ.** Give every side-effecting tool an idempotency key from run id and step. Check: force a worker crash after a tool call, let the message reappear, and prove the effect happened once. Force a poison run and see it land in the DLQ after the third receive.",
          "**Terraform.** The queue, DLQ, worker service, API service, database and the backlog policy. Run terraform plan and read it; apply only to a throwaway environment. Check the AstriX infra topic for the roles, secrets and OIDC pieces. Check: a synthetic burst of 100 runs scales the worker count up and back down.",
          "**Gateway and tenants.** Route model calls through the gateway alias; create a key per tenant with a budget and rate limit; add the admission controller before enqueue. Check: a flooding tenant is limited while another tenant's latency is unchanged, and the spend report matches the sum of per-run costs.",
          "**The gate and the canary.** Add the eval workflow and the decision function. Check: a deliberately worse prompt fails the gate; a subtly worse one passes the gate and is rolled back by the canary using the absolute floor or the statistical rule; the rollback needs one flag flip.",
          "**Write up the numbers.** Latency from enqueue to first event, run duration percentiles, cost per run per tenant, scale-out time, and the incidents you caused deliberately.",
        ], true),
        p("A debugging walk-through on real-looking evidence. The complaint: some runs execute twice, and users see duplicated emails. Here are illustrative worker log lines (labelled as such)."),
        code('text', `ILLUSTRATIVE worker logs, not real data
10:02:11 worker-a  recv run=r_91 receive_count=1 visibility_timeout=30s
10:02:41 worker-b  recv run=r_91 receive_count=2 visibility_timeout=30s
10:02:44 worker-a  tool=send_email run=r_91 step=7 -> ok
10:02:58 worker-b  tool=send_email run=r_91 step=7 -> ok
10:03:10 worker-a  delete_message run=r_91
10:03:12 worker-b  delete_message run=r_91 (message already deleted)`, "Reading it. worker-a received the run at 10:02:11 with a 30 second visibility timeout and was still working at 10:02:41, so the message became visible and worker-b received it (receive_count=2). Both ran step 7."),
        p("The evidence shows the cause precisely. The run takes longer than the visibility timeout, the message reappeared at 10:02:41, and a second worker started a duplicate while the first was alive. The email was sent twice because the tool is not idempotent. There are two independent fixes and you want both: extend the visibility timeout with a heartbeat while a run is alive (or set it past the longest run), and give send_email an idempotency key from run id and step so a duplicate delivery is harmless. Then reproduce the failure with a test that shortens the visibility timeout and runs two workers, and keep it as a regression case."),
        callout('practice', "In practice: write the failure list", "The roadmap's flagship project advice applies here: publish a README with the architecture, an honest list of failures you hit, what you changed, and the numbers before and after. For this topic the credible entries are measured ones: the duplicate-run incident above, the burst that hit the provider quota cap, the SSE stream the load balancer cut at 60 seconds, and the canary that rolled back a prompt change. (Source: the AI Agents Roadmap, December 2026.)"),
        p("How it connects. The orchestration topic (agent-orchestration) is the next step when checkpoints and retries outgrow a queue. Observability (agent-observability) gives you the per-run traces and cost dashboards that canaries and tenant billing need. Reliability (agent-reliability) covers retries, timeouts and failover inside a run. Governance (agent-governance) covers agent identity, approvals and audit, which sit inside the tool layer. Sandboxing (agent-sandboxing) covers where untrusted code the agent writes runs. In your own projects, the Deep Research Agent is a good candidate to deploy this way: its durable graph already wants checkpoints and a queue, and its offline simulation harness can feed the eval gate."),
        list([
          "Never run an agent inside a web request. Queue it, run it in a worker, keep state and an event log in the database, and stream from the log.",
          "Assume every message is delivered twice and every worker can die mid-run: idempotent tools, a visibility timeout longer than a run (or a heartbeat), and a dead-letter queue.",
          "Scale workers on backlog per worker, count in-flight runs, and cap by the provider's concurrency quota. CPU tells you nothing.",
          "Prompts, tools and model versions are deployable artifacts: one immutable bundle, an eval gate, a sticky canary with a decision rule written beforehand, and a one-step rollback.",
          "Put tenant id in everything, route model calls through a gateway, redact before storing, and self-host only when privacy, scale or offline need justifies the operations cost you will actually pay.",
        ]),
      ],
    },
  ],
  sources: [
    { title: "AWS: Amazon SQS visibility timeout", url: "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html", note: "Opened. Default 30 s, ChangeMessageVisibility heartbeat, 12 hour maximum, at-least-once delivery, dead-letter queues." },
    { title: "AWS: Scaling based on Amazon SQS (backlog per instance)", url: "https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-using-sqs-queue.html", note: "Opened. Backlog per instance, acceptable backlog calculation and worked example, scale-in protection for long-running workers." },
    { title: "AWS: Target tracking scaling policies (Application Auto Scaling)", url: "https://docs.aws.amazon.com/autoscaling/application/userguide/application-auto-scaling-target-tracking.html", note: "Opened. Predefined and custom metrics, and the advice to pick a metric that changes inversely with capacity." },
    { title: "AWS: Lambda quotas", url: "https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html", note: "Opened. 1,800 s timeout, payload and streaming limits, concurrency and scaling limits, durable functions quotas." },
    { title: "AWS: Application Load Balancers (attributes)", url: "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/application-load-balancers.html", note: "Opened. idle_timeout.timeout_seconds default of 60 seconds." },
    { title: "AWS: Amazon Bedrock data protection", url: "https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html", note: "Opened. Model deployment accounts and the statement that model providers cannot access logs or prompts and completions." },
    { title: "MDN: Using server-sent events", url: "https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events", note: "Opened. Event stream format, id and retry fields, automatic reconnection, HTTP/1.1 six-connection limit versus HTTP/2." },
    { title: "FastAPI: server-sent events", url: "https://fastapi.tiangolo.com/tutorial/server-sent-events/", note: "Read through Context7 documentation excerpts. EventSourceResponse, ServerSentEvent fields (id, event, retry, comment) and Last-Event-ID resume." },
    { title: "Terraform AWS provider: aws_appautoscaling_policy, aws_sqs_queue, aws_ecs_service", url: "https://github.com/hashicorp/terraform-provider-aws/blob/main/website/docs/r/appautoscaling_policy.html.markdown", note: "Read through Context7 excerpts of the provider docs. Metric math target tracking example, SQS redrive policy, ECS deployment circuit breaker." },
    { title: "LiteLLM: AI Gateway overview", url: "https://docs.litellm.ai/docs/simple_proxy", note: "Opened. OpenAI-compatible gateway, virtual keys, budgets, spend tracking, fallbacks, guardrails; database requirement for keys." },
    { title: "LiteLLM: routing", url: "https://docs.litellm.ai/docs/routing", note: "Opened. Retries, fallbacks, routing strategies and cooldowns." },
    { title: "LiteLLM: reliability and fallbacks", url: "https://docs.litellm.ai/docs/proxy/reliability", note: "Opened. router_settings fallbacks and num_retries config shapes." },
    { title: "LiteLLM: virtual keys", url: "https://docs.litellm.ai/docs/proxy/virtual_keys", note: "Opened. upperbound_key_generate_params and default_key_generate_params." },
    { title: "Portkey: AI Gateway", url: "https://portkey.ai/docs/product/ai-gateway", note: "Opened. Fallbacks, load balancing, canary testing and caching as gateway features." },
    { title: "vLLM documentation", url: "https://docs.vllm.ai/en/latest/", note: "Opened. PagedAttention, continuous batching, OpenAI-compatible server, hardware support." },
    { title: "vLLM quickstart", url: "https://docs.vllm.ai/en/latest/getting_started/quickstart/", note: "Opened. vllm serve command and the OpenAI-compatible endpoint on port 8000." },
    { title: "Ollama documentation", url: "https://docs.ollama.com/", note: "Opened. Local and cloud models and OpenAI and Anthropic compatible clients; concurrency behaviour not covered by the page." },
  ],
}
