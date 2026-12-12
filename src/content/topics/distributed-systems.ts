import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'distributed-systems',
  number: 4,
  title: 'Distributed systems',
  tier: 'Tier 1 · Foundations',
  emoji: '🕸️',
  blurb: 'Consistency, retries, idempotency, queues, outbox, sagas.',
  chains: [
    {
      id: 'ds-fallacies',
      title: 'What changes when a call crosses the network',
      level: 'warmup',
      setup:
        'You are interviewing for a backend role. The interviewer starts with the most basic question in the field and then pushes on what a timeout actually tells you.',
      steps: [
        {
          id: 'ds-fallacies-1',
          kind: 'open',
          interviewer:
            'You are splitting a monolith, and a function call is about to become an HTTP call to another service. What actually changes for the code that makes the call?',
          modelAnswer:
            "The big change is partial failure. In a single process, a call either returns or the whole process is dead, so I never have to wonder about the state of the callee. Over a network, the request can be lost, the server can be slow, the server can finish the work and the response can be lost, or the server can crash halfway. From the caller's side several of those look identical.\n\nThat is what the eight fallacies of distributed computing warn about: the network is reliable, latency is zero, bandwidth is infinite, the network is secure, topology doesn't change, there is one administrator, transport cost is zero, the network is homogeneous. Every one of them leaks into code as a missing timeout, a missing retry policy, or an assumption that an operation happened exactly once.\n\nSo the concrete changes are: every call gets a timeout and a deadline that propagates, I decide per call whether it is safe to retry, which usually means making the operation idempotent, I think about what the caller does when the dependency is slow or down, and I add metrics for latency and error rate per dependency. I would also stop assuming I can do a transaction across the two services.",
          keyPoints: [
            'Names partial failure as the core difference',
            'Distinguishes lost request, lost response, slow server and crashed server',
            'Mentions timeouts, retries and idempotency as the consequences',
            'Calls out that cross-service transactions are no longer free',
            'References at least a few of the fallacies (reliable network, zero latency)',
          ],
        },
        {
          id: 'ds-fallacies-2',
          kind: 'mcq',
          bridge:
            'Good, partial failure is the right framing. Let me make it concrete with a timeout.',
          interviewer:
            'Your service calls POST /transfers and the call times out after 2 seconds. What do you know about the transfer?',
          options: [
            {
              text: 'It did not happen, because the server never responded.',
              why: 'A missing response says nothing about whether the server did the work. The server may have committed and the response may have been lost or delayed.',
            },
            {
              text: 'It happened, because the request was sent successfully.',
              why: 'Sending is not the same as being received or processed; the request may have been dropped or still be queued.',
            },
            {
              text: 'Nothing: it may not have arrived, may still be running, or may have completed.',
              why: 'Correct. A timeout is an unknown outcome, which is why safe retries need idempotency and why you often need a way to query the final state.',
            },
            {
              text: 'It failed, so it is always safe to retry.',
              why: 'Retrying a non-idempotent operation after an unknown outcome is exactly how you double-charge a customer.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ds-fallacies-3',
          kind: 'oneword',
          bridge: 'Right, unknown outcome. Back to the fallacies for a second.',
          interviewer:
            'The first fallacy of distributed computing is "the network is ___". Fill in the word.',
          accepted: ['reliable', 'reliable.'],
          explanation:
            'The network is reliable is fallacy number one. Packets get dropped, connections reset and middleboxes time out idle connections, so every call needs a timeout and a failure plan.',
        },
        {
          id: 'ds-fallacies-4',
          kind: 'code-fill',
          bridge:
            'Fine. So show me the minimum you would put around a call like that in Python 3.12.',
          interviewer: 'Fill in the blank so this call is bounded to two seconds.',
          lang: 'python',
          template:
            'async def get_balance(client: httpx.AsyncClient, account_id: str) -> dict:\n    async with asyncio.___(2.0):\n        resp = await client.get(f"/accounts/{account_id}/balance")\n    resp.raise_for_status()\n    return resp.json()',
          blanks: [['timeout', 'asyncio.timeout']],
          explanation:
            'asyncio.timeout (Python 3.11+) cancels the enclosed awaits when the deadline passes and raises TimeoutError. Without a bound, a slow dependency holds your tasks and connections indefinitely.',
        },
      ],
      takeaway:
        'A network call has a third outcome beyond success and failure: unknown. Design every call with a timeout, a retry decision, and a way to learn the real outcome.',
    },

    {
      id: 'ds-clocks',
      title: 'Clocks, ordering and vector clocks',
      level: 'core',
      setup:
        'Two replicas accept writes for the same key. The interviewer wants to know how you decide which one wins and what you can trust about time.',
      steps: [
        {
          id: 'ds-clocks-1',
          kind: 'open',
          interviewer:
            'Two servers each record a write with time.time() and you resolve conflicts with last-write-wins on that timestamp. What can go wrong, and why can a wall clock not order events across machines?',
          modelAnswer:
            "Wall clocks on different machines are only loosely synchronized. NTP typically keeps them within some milliseconds on a good day, but it can be much worse, and clocks can step backwards when corrected, jump on leap seconds, or stall when a VM is paused. So if server A has a clock 50 ms ahead, a write that really happened later on server B can carry an earlier timestamp and silently lose.\n\nThe deeper point is that there is no global now. Two events on different machines that did not communicate have no meaningful physical order, and what I care about is causality: did one event possibly influence the other.\n\nFor durations on one machine I use the monotonic clock, never wall time. For ordering across machines I either use logical clocks, such as Lamport or vector clocks, or I accept a single writer, like a primary, to serialize writes. Spanner takes a third route, TrueTime, which exposes clock uncertainty and waits it out, but that needs special hardware. If I still use LWW, I accept that it drops concurrent writes and I would say so explicitly.",
          keyPoints: [
            'Clock skew and NTP corrections make timestamps unreliable across hosts',
            'LWW can silently drop a causally later write',
            'Monotonic clock for durations, not wall time',
            'Names logical or vector clocks, or a single serializing writer, as alternatives',
            'Frames the real goal as causality, not physical time',
          ],
        },
        {
          id: 'ds-clocks-2',
          kind: 'mcq',
          bridge: 'Good. You mentioned logical clocks, so let me check how precisely you know them.',
          interviewer: 'Which statement about Lamport timestamps is correct?',
          options: [
            {
              text: 'If L(a) < L(b), then a happened before b.',
              why: 'This is the converse, and it does not hold. Two concurrent events can still get different Lamport values.',
            },
            {
              text: 'If a happened before b, then L(a) < L(b), but the reverse is not guaranteed.',
              why: 'Correct. Lamport clocks are consistent with causality but cannot tell you whether two events are concurrent.',
            },
            {
              text: 'Lamport timestamps let you detect that two events were concurrent.',
              why: 'That is what vector clocks add. A single counter collapses concurrency into an arbitrary order.',
            },
            {
              text: 'Lamport timestamps are derived from NTP-synchronized wall time.',
              why: 'They are pure counters advanced on local events and message receipt; no physical time is involved.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ds-clocks-3',
          kind: 'oneword',
          bridge: 'Exactly. So what is the relationship between two events a vector clock can reveal that a Lamport clock cannot?',
          interviewer:
            'If neither of two events happened before the other, we call them what?',
          accepted: ['concurrent', 'concurrent events', 'concurrency'],
          explanation:
            'Concurrent events have incomparable vector clocks. A database like Dynamo-style stores surfaces them as siblings to be merged instead of silently picking a winner.',
        },
        {
          id: 'ds-clocks-4',
          kind: 'code-fill',
          bridge: 'Nice. Last bit, show me the receive rule of a Lamport clock.',
          interviewer:
            'Complete the update rule when a message arrives carrying the sender timestamp.',
          lang: 'python',
          template:
            'class LamportClock:\n    def __init__(self) -> None:\n        self.time = 0\n\n    def tick(self) -> int:\n        self.time += 1\n        return self.time\n\n    def receive(self, msg_time: int) -> int:\n        self.time = ___(self.time, msg_time) + ___\n        return self.time',
          blanks: [['max'], ['1']],
          explanation:
            'On receive you jump to the larger of the local and incoming values, then add one so the receive event is strictly after the send event.',
        },
      ],
      takeaway:
        'Wall clocks cannot order events across machines. Use monotonic clocks for durations, logical clocks for causality, and vector clocks when you need to detect concurrency.',
    },

    {
      id: 'ds-cap-pacelc',
      title: 'CAP and PACELC without the slogans',
      level: 'core',
      setup:
        'A classic question where candidates recite "pick two". The interviewer wants the accurate version and then real systems.',
      steps: [
        {
          id: 'ds-cap-pacelc-1',
          kind: 'open',
          interviewer:
            'Explain the CAP theorem the way you would to a new teammate. Please do not say "pick two of three".',
          modelAnswer:
            "CAP is about what a system does while a network partition is happening. Partitions are not optional in a distributed system, so it is not a menu where I choose two. The statement is: when a partition happens, a replicated system must choose between consistency, meaning linearizability, and availability, meaning every non-failing node still answers requests.\n\nIf I choose consistency, nodes that cannot reach a quorum refuse or error, so some clients see unavailability. If I choose availability, both sides keep serving, and they can diverge and need reconciliation later.\n\nTwo things people get wrong. First, the C here is linearizability, not the C of ACID. Second, outside of partitions CAP says nothing, and most of the time there is no partition. So I say a system is CP or AP only in terms of its behaviour during a partition, and for the rest of the time I look at the latency and consistency trade-off, which is what PACELC adds.\n\nIn practice I ask what the business wants during a partition: reject a payment, or accept it and fix later.",
          keyPoints: [
            'CAP is about behaviour during a partition, not a permanent label',
            'C means linearizability, A means every non-failing node responds',
            'Partitions are not optional, so it is not "pick two"',
            'Consistent choice means some requests fail, available choice means divergence',
            'Ties the choice back to business requirements',
          ],
        },
        {
          id: 'ds-cap-pacelc-2',
          kind: 'mcq',
          bridge: 'Good. Now what about the other 99.9 percent of the time when there is no partition?',
          interviewer:
            'A DynamoDB table is healthy, with no partition anywhere. You choose between an eventually consistent read and a strongly consistent read. Which trade-off is that?',
          options: [
            {
              text: 'Consistency versus availability, as in CAP.',
              why: 'CAP only describes behaviour during a partition. This choice exists in normal operation.',
            },
            {
              text: 'Latency and cost versus consistency, the "ELC" part of PACELC.',
              why: 'Correct. A strongly consistent read must reach the leader replica for that partition, costs about double the read capacity, and can be a bit slower; an eventually consistent read may hit any replica.',
            },
            {
              text: 'Durability versus throughput.',
              why: 'Both read types read durable data; the difference is whether you may see stale data, not whether it is durable.',
            },
            {
              text: 'Partition tolerance versus consistency.',
              why: 'Partition tolerance is not something you trade away; the network will partition regardless of your choice.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ds-cap-pacelc-3',
          kind: 'open',
          bridge:
            'Right, that is PACELC: if partitioned choose A or C, else choose latency or consistency. Let me ground it in systems you probably use.',
          interviewer:
            'Where do Postgres with read replicas, DynamoDB and S3 sit on the consistency spectrum, and what would you tell an application developer about each?',
          modelAnswer:
            "A single Postgres primary gives me strong consistency, and with serializable or at least proper transactions I get strong guarantees on that one node. As soon as I add asynchronous read replicas, reads from them are stale by the replication lag, so I can lose read-your-writes unless I route a user's reads to the primary shortly after their write, or use synchronous replication and pay write latency.\n\nDynamoDB reads are eventually consistent by default; I can ask for a strongly consistent read with `ConsistentRead`, which goes to the leader replica, costs more, and is not available on global secondary indexes. Across regions, global tables in the default eventual-consistency mode replicate asynchronously and resolve conflicts last-writer-wins; check your version for the newer strongly consistent multi-Region option.\n\nS3 has offered strong read-after-write consistency for object PUTs, overwrites, deletes and list operations since late 2020, so the old advice about eventual consistency on overwrite no longer applies.\n\nWhat I tell developers: assume stale reads whenever there is a replica or cache in the path, decide which reads must be fresh, and use the stronger option only there, because it costs latency and money.",
          keyPoints: [
            'Postgres primary is strong; async replicas lag and break read-your-writes',
            'DynamoDB eventually consistent default, ConsistentRead option, not on GSIs',
            'S3 is strongly consistent for read-after-write since 2020',
            'Practical guidance: choose freshness per read, not globally',
            'Mentions cost or latency of stronger reads',
          ],
        },
        {
          id: 'ds-cap-pacelc-4',
          kind: 'oneword',
          bridge: 'Good. Quick check that the acronym stuck.',
          interviewer:
            'In PACELC, if there is no partition (the "Else" case), the trade-off is between latency and what?',
          accepted: ['consistency'],
          explanation:
            'PACELC: if Partition, choose Availability or Consistency; Else, choose Latency or Consistency. Keeping replicas in sync costs round trips, so lower latency means weaker consistency.',
        },
      ],
      takeaway:
        'CAP describes what happens during a partition; PACELC adds the everyday latency versus consistency trade-off. Decide freshness per operation instead of labelling a whole system.',
    },

    {
      id: 'ds-consistency-models',
      title: 'Consistency models and read-your-writes',
      level: 'core',
      setup:
        'A user complains that a post vanished right after they created it. The interviewer walks you from the symptom to the model to the fix.',
      steps: [
        {
          id: 'ds-consistency-models-1',
          kind: 'mcq',
          interviewer:
            'A user submits a post, gets a 201, is redirected to the post page, and sees a 404. Reloading a second later works. Which guarantee is being violated?',
          options: [
            {
              text: 'Read-your-writes',
              why: 'Correct. The write went to the primary and the read hit a replica that had not applied it yet, so the user did not see their own write.',
            },
            {
              text: 'Durability',
              why: 'The post was not lost; it appears on reload, so it was durably stored.',
            },
            {
              text: 'Linearizable writes to the primary',
              why: 'Writes to a single primary are fine here. The anomaly is on the read path from a lagging replica.',
            },
            {
              text: 'Atomicity',
              why: 'The write was applied atomically; the issue is when it became visible to a different node.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ds-consistency-models-2',
          kind: 'open',
          bridge: 'Yes. Now place that in the full vocabulary so I can tell you know the differences.',
          interviewer:
            'Walk me through linearizable, sequential, causal and eventual consistency, and say where read-your-writes fits.',
          modelAnswer:
            "Linearizability is the strongest: every operation appears to take effect atomically at some point between its start and its end, and that order respects real time. If a write has returned, every later read anywhere sees it. It is what people usually mean by strong consistency, and it costs coordination.\n\nSequential consistency says there is one global order of operations that every process agrees on, and each process's own operations appear in program order, but that order need not respect real time. So a read can return slightly old data as long as everyone agrees on the ordering.\n\nCausal consistency only orders operations that are causally related. If I read A and then write B, nobody sees B before A, but unrelated writes can show up in different orders on different replicas. It is available under partitions, which makes it attractive.\n\nEventual consistency only promises that if writes stop, replicas converge. Read-your-writes is a session guarantee: it sits alongside monotonic reads and so on, and you can add it on top of an eventually consistent store, for example by pinning a session to a replica or passing a version token.",
          keyPoints: [
            'Linearizable respects real time and is the strongest',
            'Sequential has one agreed order but no real-time constraint',
            'Causal orders only causally related operations',
            'Eventual promises convergence only',
            'Read-your-writes is a session guarantee that can be layered on weaker stores',
          ],
        },
        {
          id: 'ds-consistency-models-3',
          kind: 'code-bug',
          bridge: 'Good. Here is the handler that caused the incident. Find the line.',
          interviewer: 'Which line makes the 404 after create possible?',
          code: {
            lang: 'python',
            source:
              'from fastapi import FastAPI\n\napp = FastAPI()\n\n@app.post("/posts", status_code=201)\nasync def create_post(body: PostIn) -> PostOut:\n    post = await primary.insert_post(body)\n    return post\n\n@app.get("/posts/{post_id}")\nasync def get_post(post_id: int) -> PostOut:\n    return await random.choice(replicas).fetch_post(post_id)',
          },
          bugLines: [12],
          explanation:
            'Reads are always sent to an arbitrary asynchronous replica, so a read right after a write can land on a replica that has not applied it yet. In production the failure rate tracks replication lag, which makes it intermittent and hard to reproduce. Route the author of a recent write to the primary, or wait for the replica to reach the write position.',
          fixedSource:
            'from fastapi import FastAPI, Request, Response\n\napp = FastAPI()\n\nREAD_YOUR_WRITES_WINDOW_S = 5\n\n@app.post("/posts", status_code=201)\nasync def create_post(body: PostIn, response: Response) -> PostOut:\n    post = await primary.insert_post(body)\n    response.set_cookie("last_write_at", str(time.time()), max_age=READ_YOUR_WRITES_WINDOW_S)\n    return post\n\n@app.get("/posts/{post_id}")\nasync def get_post(post_id: int, request: Request) -> PostOut:\n    last_write = float(request.cookies.get("last_write_at", 0))\n    source = primary if time.time() - last_write < READ_YOUR_WRITES_WINDOW_S else random.choice(replicas)\n    return await source.fetch_post(post_id)',
        },
        {
          id: 'ds-consistency-models-4',
          kind: 'open',
          bridge:
            'That works but a cookie with a window is a heuristic. Push me on the trade-offs.',
          interviewer:
            'What are the alternatives to the time-window cookie, and what would you measure to choose?',
          modelAnswer:
            "The time window is simple and cheap, but it is a guess: if replication lag exceeds the window I still serve stale data, and during a lag spike I'm sending more reads to the primary exactly when it is already busy.\n\nA more precise option is to return a position token, for example the write's WAL LSN in Postgres, and have the read path pick a replica whose replay position is at or beyond it, or fall back to the primary. That is exact but adds plumbing: clients carry the token, and I need to query replica positions.\n\nAnother option is synchronous or quorum replication for the write, so that replicas are current when I return. That makes every write slower and ties availability to replicas, so I would only do it for data where staleness is intolerable.\n\nI would also consider just reading from the primary for the small set of reads right after writes, and leaving everything else on replicas.\n\nWhat I would measure is replication lag percentiles, the fraction of reads routed to the primary, and the rate of read-after-write misses. I would start with the cookie and move to tokens only if lag is regularly larger than the window.",
          keyPoints: [
            'Time window is a heuristic that breaks under lag spikes',
            'Position token (LSN or version) gives exact read-your-writes',
            'Synchronous replication trades write latency and availability',
            'Measures replication lag and primary read share',
            'Gives a recommendation, not just options',
          ],
        },
      ],
      takeaway:
        'Stale reads from replicas are normal; read-your-writes is a session guarantee you must add deliberately, with a window, a position token, or primary reads after a write.',
    },

    {
      id: 'ds-raft-quorum',
      title: 'Consensus, Raft and quorums',
      level: 'deep',
      setup:
        'The interviewer asks how a cluster agrees on one value when machines fail, then probes quorum arithmetic and split brain.',
      steps: [
        {
          id: 'ds-raft-quorum-1',
          kind: 'open',
          interviewer:
            'Explain Raft at a conceptual level: how does a cluster elect a leader and replicate a log safely?',
          modelAnswer:
            "Raft splits consensus into leader election and log replication. Nodes are followers, candidates or the leader, and time is divided into terms, which are increasing numbers.\n\nA follower that hears no heartbeat from a leader for a randomized timeout becomes a candidate, increments the term and asks the others for votes. A node grants one vote per term, and only to a candidate whose log is at least as up to date as its own. A candidate that gets votes from a majority becomes leader. The randomized timeouts make split votes rare.\n\nThe leader takes client commands, appends them to its log and sends them to followers with AppendEntries. Once the entry is stored on a majority, it is committed, the leader applies it to the state machine and replies to the client. Followers learn the commit index through later messages.\n\nSafety comes from majorities overlapping: any two majorities share at least one node, so a newly elected leader must have collected a vote from someone who has every committed entry, and the log up-to-date check ensures it will not overwrite them.",
          keyPoints: [
            'Terms, randomized election timeout, majority vote',
            'Leader replicates via AppendEntries; commit when stored on a majority',
            'Up-to-date log check on voting',
            'Majority overlap is the reason committed entries survive leader change',
          ],
        },
        {
          id: 'ds-raft-quorum-2',
          kind: 'mcq',
          bridge: 'Good. Let me check the arithmetic, because people trip on it.',
          interviewer:
            'You run a six-node Raft cluster. How many node failures can it tolerate while still making progress?',
          options: [
            {
              text: '3',
              why: 'With 3 nodes down, only 3 of 6 remain, which is not a majority. A quorum of 6 is 4.',
            },
            {
              text: '2',
              why: 'Correct. A majority of 6 is 4, so you can lose 2. A five-node cluster tolerates the same 2 failures, so the sixth node adds cost without more fault tolerance.',
            },
            {
              text: '1',
              why: 'Too pessimistic: 4 of 6 is still a majority after losing two nodes.',
            },
            {
              text: '0, because the count is even.',
              why: 'Even sizes work; they just give no extra failure tolerance compared with the next smaller odd size.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ds-raft-quorum-3',
          kind: 'open',
          bridge:
            'Right, which is why people run 3 or 5. Now break the network, and tell me why anyone would use etcd or ZooKeeper instead of rolling their own.',
          interviewer:
            'A five-node cluster splits 2 and 3, and the old leader is on the side with 2. What happens, and why do systems like etcd and ZooKeeper exist?',
          modelAnswer:
            "The old leader on the minority side can still accept client requests, but it cannot get acknowledgements from a majority, so nothing it appends gets committed and clients stall or time out. On the majority side, followers stop hearing heartbeats, one times out, wins an election in a higher term, and starts committing. When the partition heals, the old leader sees a higher term, steps down, and discards its uncommitted entries to match the new leader's log. No committed data is lost and there are never two leaders able to commit at once.\n\nThat is why etcd, ZooKeeper and Consul exist. Consensus is hard to implement correctly and test, and many systems need just a little of it: who is the leader, who holds this lock, what is the current config. So I keep that small amount of coordination state in a consensus store and let my application be simple around it. Kubernetes uses etcd for cluster state for this reason.\n\nTwo cautions: they are for small, critical metadata, not bulk data, and a lock held through a lease needs fencing tokens, because a paused client can wake up still believing it holds the lock.",
          keyPoints: [
            'Minority leader cannot commit; majority elects a new leader in a higher term',
            'Old leader steps down and discards uncommitted entries on heal',
            'Consensus stores provide leader election, locks and config for other systems',
            'Warns against storing bulk data there',
            'Mentions fencing tokens for lease-based locks',
          ],
        },
        {
          id: 'ds-raft-quorum-4',
          kind: 'oneword',
          bridge: 'Last one.',
          interviewer:
            'What is the monotonically increasing number in Raft that lets nodes reject messages from a stale leader?',
          accepted: ['term', 'the term', 'raft term', 'term number'],
          explanation:
            'Every message carries the sender\'s term. A node that sees a higher term updates itself and steps down if needed, and rejects anything with a lower term. This is how a deposed leader is neutralized.',
        },
      ],
      takeaway:
        'Raft stays safe because any two majorities intersect, and terms depose stale leaders. Use a consensus store for small coordination state rather than writing your own.',
    },

    {
      id: 'ds-retry-storm',
      title: 'Retries, backoff and retry storms',
      level: 'core',
      setup:
        'A downstream service gets slow. The interviewer explores how retries help, how they hurt, and how to bound them.',
      steps: [
        {
          id: 'ds-retry-storm-1',
          kind: 'open',
          interviewer:
            'Your service calls an internal API that fails about 1 percent of the time with transient errors. How do you design the retry behaviour, and what goes wrong if you do it naively?',
          modelAnswer:
            "I retry only when it is safe and likely to help: connection errors, timeouts and 502, 503 or 429 responses, but not 400s or 404s, and only for idempotent operations or ones carrying an idempotency key.\n\nI use exponential backoff with jitter. Backoff alone makes all clients that failed together retry together, so you get synchronized waves. Full jitter, where the sleep is random between zero and the exponential cap, spreads them out. I cap attempts, usually two or three, and cap total elapsed time to the caller's deadline, since there is no point retrying after the user gave up.\n\nThe naive version, retrying immediately and forever, turns a brief blip into a retry storm: when the dependency is overloaded, retries add load, which makes more failures, which makes more retries. I add a per-client retry budget, for example allow retries up to ten percent of recent requests, and a circuit breaker.\n\nI would measure retry rate, attempts per request and the downstream's saturation, and alert when retries rise before errors do.",
          keyPoints: [
            'Retries only for transient errors and safe or idempotent operations',
            'Exponential backoff plus jitter, not backoff alone',
            'Cap attempts and total time against the caller deadline',
            'Retry budget or circuit breaker to prevent a storm',
            'Metrics on retry rate',
          ],
          code: {
            lang: 'python',
            caption: 'Retry with full jitter, per-attempt timeout and an overall deadline.',
            source:
              'import asyncio\nimport random\nimport time\nimport httpx\n\nRETRYABLE_STATUS = {429, 502, 503, 504}\n\nasync def call_with_retries(\n    client: httpx.AsyncClient,\n    method: str,\n    url: str,\n    *,\n    attempts: int = 3,\n    base: float = 0.1,\n    cap: float = 2.0,\n    deadline_s: float = 5.0,\n    **kwargs: object,\n) -> httpx.Response:\n    start = time.monotonic()\n    for attempt in range(attempts):\n        try:\n            resp = await client.request(method, url, timeout=1.0, **kwargs)\n            if resp.status_code not in RETRYABLE_STATUS:\n                return resp\n            error: Exception = httpx.HTTPStatusError("retryable", request=resp.request, response=resp)\n        except (httpx.TimeoutException, httpx.TransportError) as exc:\n            error = exc\n        sleep_s = random.uniform(0, min(cap, base * 2**attempt))\n        out_of_budget = time.monotonic() - start + sleep_s > deadline_s\n        if attempt == attempts - 1 or out_of_budget:\n            raise error\n        await asyncio.sleep(sleep_s)\n    raise RuntimeError("unreachable")',
          },
        },
        {
          id: 'ds-retry-storm-2',
          kind: 'code-bug',
          bridge: 'That is the design. Here is what a teammate wrote last year. Tell me what you would flag.',
          interviewer: 'This runs on the payment path. Which lines are the problem?',
          code: {
            lang: 'python',
            source:
              'import asyncio\nimport httpx\n\nasync def charge(client: httpx.AsyncClient, payload: dict) -> dict:\n    while True:\n        try:\n            resp = await client.post("/charges", json=payload)\n            resp.raise_for_status()\n            return resp.json()\n        except httpx.HTTPError:\n            await asyncio.sleep(1)',
          },
          bugLines: [5, 7, 11],
          explanation:
            'Line 5 retries forever, so an outage becomes an unbounded pile of looping tasks. Line 7 sends a non-idempotent POST with no idempotency key, so a timeout followed by a retry can charge twice. Line 11 sleeps a fixed second with no backoff or jitter, so all failed callers retry in lockstep and add steady load to a struggling service. Also, raise_for_status makes 4xx errors retryable, which will never succeed.',
          fixedSource:
            'import asyncio\nimport random\nimport uuid\nimport httpx\n\nasync def charge(client: httpx.AsyncClient, payload: dict) -> dict:\n    key = str(uuid.uuid4())\n    for attempt in range(3):\n        try:\n            resp = await client.post(\n                "/charges", json=payload, headers={"Idempotency-Key": key}, timeout=2.0\n            )\n            if resp.status_code < 500 and resp.status_code != 429:\n                resp.raise_for_status()\n                return resp.json()\n        except (httpx.TimeoutException, httpx.TransportError):\n            pass\n        if attempt == 2:\n            raise RuntimeError("charge failed after retries")\n        await asyncio.sleep(random.uniform(0, min(2.0, 0.1 * 2**attempt)))\n    raise RuntimeError("unreachable")',
        },
        {
          id: 'ds-retry-storm-3',
          kind: 'mcq',
          bridge:
            'Good catches. Now suppose each layer does a perfectly reasonable retry.',
          interviewer:
            'A request passes through a gateway, an orders service and a payments service. Each layer makes up to 3 attempts total against the next layer. The payments database is down. At worst, how many attempts hit the payments database for one user request?',
          options: [
            {
              text: '3, because only the last layer matters.',
              why: 'Retries multiply across layers; each upstream attempt triggers the downstream layer\'s own retries.',
            },
            {
              text: '9',
              why: 'That is 3 times 3, which counts only two layers of retry. Three layers multiply.',
            },
            {
              text: '27',
              why: 'Correct. 3 x 3 x 3. This amplification is why retries should usually happen at one layer, with budgets, and why deadlines must propagate.',
            },
            {
              text: '1, because the circuit breaker always opens first.',
              why: 'A breaker helps only if it is configured and trips; assuming it does hides the amplification problem.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ds-retry-storm-4',
          kind: 'code-fill',
          bridge: 'Right. Last thing: write the backoff formula yourself.',
          interviewer: 'Complete the full-jitter sleep calculation.',
          lang: 'python',
          template:
            'def backoff_s(attempt: int, base: float = 0.1, cap: float = 5.0) -> float:\n    return random.___(0, min(cap, base * 2 ** ___))',
          blanks: [['uniform'], ['attempt']],
          explanation:
            'Full jitter draws uniformly between zero and an exponentially growing cap. The randomness is what de-synchronizes clients; the exponent is the attempt number.',
        },
      ],
      takeaway:
        'Retry only safe operations, back off exponentially with jitter, bound attempts and total time, and watch for multiplication across layers. Unbounded or synchronized retries turn a blip into an outage.',
    },

    {
      id: 'ds-breakers-bulkheads',
      title: 'Slow dependencies: breakers, bulkheads, load shedding',
      level: 'core',
      setup:
        'The interviewer gives you the nastier failure: a dependency that is slow rather than down, and asks how you keep the rest of the system alive.',
      steps: [
        {
          id: 'ds-breakers-bulkheads-1',
          kind: 'open',
          interviewer:
            'Your checkout service calls the payment service. Payment is not down, it is just slow, with responses taking 30 seconds. What happens to checkout, and what do you put in place?',
          modelAnswer:
            "Slow is worse than down. A down service fails fast, but a slow one holds my connections, threads or coroutines for 30 seconds each. Under load, my pool fills with waiting calls, queues build, and soon checkout is unresponsive even for requests that never needed payment. The failure spreads upstream.\n\nFirst line of defence is a tight timeout based on the dependency's real latency percentiles, plus a deadline passed down. Then a circuit breaker: when the error or timeout rate crosses a threshold, it opens and calls fail immediately for a cool-down period, then it goes half-open and lets a few trial requests through. That gives the dependency room to recover and frees my resources.\n\nBulkheads limit how much of my capacity any one dependency can use, for example a separate connection pool or semaphore for payments, so that a slow payment service cannot starve other endpoints.\n\nAnd load shedding: when I am saturated, reject excess work early with a 503 rather than queueing it, so the requests I accept finish in time. I would decide the fallback with product: queue the order for later, or show a clear error.",
          keyPoints: [
            'Slow dependency exhausts pools and spreads failure',
            'Timeouts based on percentiles and deadline propagation',
            'Circuit breaker states: closed, open, half-open',
            'Bulkhead isolates resources per dependency',
            'Load shedding and a product-agreed fallback',
          ],
        },
        {
          id: 'ds-breakers-bulkheads-2',
          kind: 'oneword',
          bridge: 'Good. Let me check the breaker vocabulary.',
          interviewer:
            'In a circuit breaker, what is the state called where a few trial requests are allowed through to test whether the dependency has recovered?',
          accepted: ['half-open', 'half open', 'halfopen'],
          explanation:
            'Closed passes traffic, open rejects immediately, and half-open lets a limited number of probes through. Success closes the breaker, failure reopens it.',
        },
        {
          id: 'ds-breakers-bulkheads-3',
          kind: 'mcq',
          bridge: 'Right. Now distinguish the tools, because they solve different problems.',
          interviewer:
            'The payment service gets slow, and your /search endpoint on the same service starts timing out even though it never calls payments. Which mechanism most directly prevents that cross-contamination?',
          options: [
            {
              text: 'A circuit breaker on the payment client.',
              why: 'It helps once it trips, but until enough failures accumulate the shared pool is already filling, and it does not partition resources.',
            },
            {
              text: 'More aggressive retries on the payment client.',
              why: 'Retries add load and hold resources longer; they make the starvation worse.',
            },
            {
              text: 'A larger shared connection pool.',
              why: 'A bigger shared pool just delays exhaustion and lets payments consume even more.',
            },
            {
              text: 'A bulkhead: a separate, bounded pool or semaphore for payment calls.',
              why: 'Correct. It caps how much capacity payments can consume, so other endpoints keep their own resources.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'ds-breakers-bulkheads-4',
          kind: 'code-bug',
          bridge: 'Here is the actual handler from that service. What is wrong with it?',
          interviewer: 'Find the line that explains the incident.',
          code: {
            lang: 'python',
            source:
              'import requests\nfrom fastapi import FastAPI\n\napp = FastAPI()\n\n@app.get("/checkout/{order_id}")\nasync def checkout(order_id: str) -> dict:\n    resp = requests.post(PAYMENTS_URL, json={"order_id": order_id})\n    return resp.json()',
          },
          bugLines: [8],
          explanation:
            'requests has no default timeout, so a slow payments service blocks forever, and it is a synchronous call inside an async def, so it blocks the event loop and freezes every other request on that worker, including /search. Use an async client with an explicit timeout and a bounded semaphore, or run the call off the loop.',
          fixedSource:
            'import asyncio\nimport httpx\nfrom fastapi import FastAPI, HTTPException\n\napp = FastAPI()\npayments_slots = asyncio.Semaphore(20)\nclient = httpx.AsyncClient(timeout=httpx.Timeout(2.0))\n\n@app.get("/checkout/{order_id}")\nasync def checkout(order_id: str) -> dict:\n    if payments_slots.locked():\n        raise HTTPException(503, "payments busy")\n    async with payments_slots:\n        try:\n            resp = await client.post(PAYMENTS_URL, json={"order_id": order_id})\n        except httpx.TimeoutException:\n            raise HTTPException(504, "payments timeout")\n    return resp.json()',
        },
      ],
      takeaway:
        'A slow dependency is more dangerous than a dead one. Timeouts bound the damage, breakers stop calling a sick service, bulkheads isolate it, and load shedding protects the rest.',
    },

    {
      id: 'ds-idempotency',
      title: 'Idempotency and the myth of exactly-once',
      level: 'core',
      setup:
        'The interviewer starts from a double-charge incident and works down to exactly-once delivery.',
      steps: [
        {
          id: 'ds-idempotency-1',
          kind: 'open',
          interviewer:
            'A mobile client calls POST /payments, the connection drops before it sees the response, and it retries. How do you make sure the customer is charged once?',
          modelAnswer:
            "I make the operation idempotent with an idempotency key. The client generates a unique key per logical operation, usually a UUID, and sends it in an `Idempotency-Key` header on every attempt of that operation. The server stores the key with the outcome, and a repeat with the same key returns the stored response instead of charging again.\n\nThe important detail is making the claim atomic. I insert the key row first, protected by a unique constraint, and only the request that wins the insert proceeds to charge. A concurrent duplicate sees the conflict and either waits or gets a 409 while the first is in flight. A check-then-insert has a race where two requests both pass the check.\n\nI also store a hash of the request body, so reusing the same key with different parameters is rejected rather than silently returning the wrong result. Keys expire after some days. And when I call the card processor I forward my key, because the crash window between the charge and the stored result is only closed if the processor also deduplicates.",
          keyPoints: [
            'Client-generated key sent on every retry',
            'Server stores outcome keyed by it and replays the response',
            'Atomic claim through a unique constraint, not check-then-insert',
            'Handles in-flight duplicates and request-hash mismatch',
            'Forwards the key to the downstream processor',
          ],
          code: {
            lang: 'python',
            caption: 'Claim the key first with a unique constraint, then do the side effect.',
            source:
              '# CREATE TABLE idempotency_keys (\n#   key text PRIMARY KEY,\n#   request_hash text NOT NULL,\n#   response jsonb,\n#   created_at timestamptz NOT NULL DEFAULT now()\n# );\n\n@app.post("/payments")\nasync def create_payment(req: PaymentIn, idempotency_key: str = Header()) -> dict:\n    claimed = await db.fetch_one(\n        "INSERT INTO idempotency_keys (key, request_hash) VALUES (:k, :h) "\n        "ON CONFLICT (key) DO NOTHING RETURNING key",\n        {"k": idempotency_key, "h": hash_request(req)},\n    )\n    if claimed is None:\n        row = await db.fetch_one("SELECT request_hash, response FROM idempotency_keys WHERE key = :k", {"k": idempotency_key})\n        if row["request_hash"] != hash_request(req):\n            raise HTTPException(422, "key reused with different request")\n        if row["response"] is None:\n            raise HTTPException(409, "request in progress")\n        return row["response"]\n    result = await gateway.charge(req.amount, req.card_token, idempotency_key=idempotency_key)\n    await db.execute("UPDATE idempotency_keys SET response = :r WHERE key = :k", {"r": json.dumps(result), "k": idempotency_key})\n    return result',
          },
        },
        {
          id: 'ds-idempotency-2',
          kind: 'code-bug',
          bridge: 'Good. A colleague implemented it differently. Spot the flaw.',
          interviewer: 'Under concurrent duplicate requests this still double-charges. Which lines?',
          code: {
            lang: 'python',
            source:
              '@app.post("/payments")\nasync def create_payment(req: PaymentIn, idempotency_key: str = Header()) -> dict:\n    existing = await db.fetch_one("SELECT response FROM idempotency_keys WHERE key = :k", {"k": idempotency_key})\n    if existing:\n        return json.loads(existing["response"])\n    result = await gateway.charge(req.amount, req.card_token)\n    await db.execute("INSERT INTO idempotency_keys (key, response) VALUES (:k, :r)", {"k": idempotency_key, "r": json.dumps(result)})\n    return result',
          },
          bugLines: [3, 6, 7],
          explanation:
            'The check on line 3 and the insert on line 7 are separated by the charge on line 6. Two simultaneous requests both see no row, both charge, and the second insert either fails after the money moved or overwrites the first. Claim the key with an insert under a unique constraint before doing the side effect.',
          fixedSource:
            'claimed = await db.fetch_one(\n    "INSERT INTO idempotency_keys (key) VALUES (:k) ON CONFLICT (key) DO NOTHING RETURNING key",\n    {"k": idempotency_key},\n)\nif claimed is None:\n    raise HTTPException(409, "duplicate or in progress")\nresult = await gateway.charge(req.amount, req.card_token, idempotency_key=idempotency_key)',
        },
        {
          id: 'ds-idempotency-3',
          kind: 'mcq',
          bridge: 'Right. Zooming out to messaging: someone on your team says "the broker gives us exactly-once".',
          interviewer: 'How do you respond?',
          options: [
            {
              text: 'Agree: with acknowledgements, delivery is exactly once.',
              why: 'Acknowledgements can be lost, which forces the sender to redeliver when unsure. That gives at-least-once, not exactly-once.',
            },
            {
              text: 'Exactly-once delivery over an unreliable network is not achievable; you get at-least-once delivery plus idempotent processing for an exactly-once effect.',
              why: 'Correct. The sender cannot distinguish a lost message from a lost ack, so it must either risk loss or risk duplicates. Idempotent consumers make duplicates harmless.',
            },
            {
              text: 'It is achievable if you use TCP, since TCP is reliable.',
              why: 'TCP is reliable within one connection only; across reconnects, crashes and application-level retries, duplicates reappear.',
            },
            {
              text: 'At-most-once is the same as exactly-once if the broker is replicated.',
              why: 'Replication helps durability but at-most-once can still lose messages when a consumer crashes after acking.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ds-idempotency-4',
          kind: 'code-fill',
          bridge: 'So how does a consumer deduplicate safely?',
          interviewer:
            'Complete the dedupe insert, which runs in the same database transaction as the business update.',
          lang: 'sql',
          template:
            'INSERT INTO processed_messages (message_id)\nVALUES ($1)\n___ (message_id) DO NOTHING\n___ message_id;',
          blanks: [['ON CONFLICT'], ['RETURNING']],
          explanation:
            'If the insert returns a row, this is the first time we saw the message and we apply the effect; if it returns nothing, it is a duplicate and we skip. Doing it in the same transaction as the business change means the effect and the dedupe record commit together.',
        },
      ],
      takeaway:
        'Exactly-once delivery does not exist; at-least-once plus idempotent handling gives an exactly-once effect. Claim idempotency keys atomically with a unique constraint.',
    },

    {
      id: 'ds-messaging-queues-logs',
      title: 'SQS vs Kafka, ordering and poison messages',
      level: 'core',
      setup:
        'The interviewer asks you to choose a broker and then walks through ordering, offsets and failure handling.',
      steps: [
        {
          id: 'ds-messaging-queues-logs-1',
          kind: 'open',
          interviewer:
            'When would you pick SQS and when Kafka? Do not just say "Kafka is for big data".',
          modelAnswer:
            "The core difference is queue versus log. SQS is a queue: a consumer receives a message, it becomes invisible for a visibility timeout, and the consumer deletes it when done. Once deleted it is gone, there is no replay, and with standard queues ordering is best effort and delivery is at least once. It is fully managed and scales without me thinking about partitions, which makes it a good fit for task distribution and work queues.\n\nKafka is a partitioned, replicated, append-only log. Messages stay for a retention period regardless of consumption, and each consumer group tracks its own offset per partition. That gives me replay, many independent consumer groups reading the same stream, ordering within a partition, and high throughput. The cost is operations, partition planning, and the fact that parallelism is capped by partition count.\n\nSo for background jobs where each message is a unit of work, I reach for SQS, or SQS FIFO if I need ordering by group. For event streams that several services consume, that I may need to reprocess, or that feed analytics and CDC, I pick Kafka. I would also consider team experience and the operational budget.",
          keyPoints: [
            'Queue deletes on ack; log retains and consumers track offsets',
            'Kafka offers replay and multiple consumer groups',
            'Parallelism in Kafka is bounded by partitions',
            'SQS is managed and simple for work queues',
            'Mentions operational cost as a factor',
          ],
        },
        {
          id: 'ds-messaging-queues-logs-2',
          kind: 'mcq',
          bridge: 'Fair. Now the ordering requirement.',
          interviewer:
            'In Kafka, all events for one customer must be processed in order, but you need high throughput across customers. What do you do?',
          options: [
            {
              text: 'Use a topic with a single partition.',
              why: 'This gives total order but caps throughput at one consumer in the group, so it does not scale.',
            },
            {
              text: 'Produce with a random key to spread load evenly.',
              why: 'Events for the same customer would land on different partitions with no ordering between them.',
            },
            {
              text: 'Use the customer id as the message key so all of a customer\'s events go to the same partition.',
              why: 'Correct. Kafka orders within a partition, and the key hashes to a partition, so each customer is ordered while different customers proceed in parallel.',
            },
            {
              text: 'Add more consumers than partitions so each customer gets its own consumer.',
              why: 'Within a group a partition is assigned to at most one consumer, so extras sit idle, and it does nothing about key placement.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ds-messaging-queues-logs-3',
          kind: 'code-bug',
          bridge: 'Good. Here is a billing consumer that lost invoices during a deploy.',
          interviewer: 'What is wrong with it?',
          code: {
            lang: 'python',
            source:
              'from confluent_kafka import Consumer\n\nconsumer = Consumer({"bootstrap.servers": BROKERS, "group.id": "billing", "enable.auto.commit": False})\nconsumer.subscribe(["invoices"])\n\nwhile True:\n    msg = consumer.poll(1.0)\n    if msg is None or msg.error():\n        continue\n    consumer.commit(message=msg)\n    handle_invoice(msg.value())',
          },
          bugLines: [10],
          explanation:
            'The offset is committed before the work is done. If the process crashes or is killed during handle_invoice, the group resumes after that offset and the invoice is never processed: at-most-once behaviour for something that must not be lost. Commit after successful processing and make handle_invoice idempotent, since a crash between handling and committing will redeliver.',
          fixedSource:
            'while True:\n    msg = consumer.poll(1.0)\n    if msg is None or msg.error():\n        continue\n    handle_invoice(msg.value())\n    consumer.commit(message=msg)',
        },
        {
          id: 'ds-messaging-queues-logs-4',
          kind: 'open',
          bridge:
            'Right, commit after processing. Now one message always fails and consumer lag is growing.',
          interviewer:
            'One malformed message makes your consumer throw every time, and lag is climbing. What do you do, and how do you keep it from happening again?',
          modelAnswer:
            "That is a poison message. If I keep retrying it in place, it blocks the partition behind it in Kafka, or in SQS it reappears after each visibility timeout and wastes capacity. So I bound retries and move it aside: after N attempts, publish it to a dead-letter queue or topic along with the error and metadata, commit or delete it, and continue. In SQS I configure a redrive policy with `maxReceiveCount`, and the DLQ should have an alarm on its depth. For transient failures I can use a retry topic with delay, separate from the permanent-failure DLQ.\n\nThen I fix the cause, which might be a schema change or a bug, and redrive the DLQ messages after the fix, which only works because consumers are idempotent.\n\nFor lag in general, I look at backpressure: the producer should not outrun consumers forever. I measure consumer lag and age of the oldest message, scale consumers up to the partition count, apply rate limits or bounded in-flight work in the consumer, and consider shedding or pausing producers when queue age breaches an SLO. I would also validate schemas at the producer to stop bad messages at the source.",
          keyPoints: [
            'Identifies poison messages and bounded retries',
            'DLQ with metadata and an alarm on depth',
            'Separates transient retry from permanent failure',
            'Redrive after a fix, relying on idempotency',
            'Monitors lag and oldest message age, with backpressure',
          ],
          code: {
            lang: 'hcl',
            caption: 'SQS queue that moves a message to a DLQ after five failed receives.',
            source:
              'resource "aws_sqs_queue" "orders_dlq" {\n  name                      = "orders-dlq"\n  message_retention_seconds = 1209600\n}\n\nresource "aws_sqs_queue" "orders" {\n  name                       = "orders"\n  visibility_timeout_seconds = 60\n\n  redrive_policy = jsonencode({\n    deadLetterTargetArn = aws_sqs_queue.orders_dlq.arn\n    maxReceiveCount     = 5\n  })\n}',
          },
        },
      ],
      takeaway:
        'Queues delete on ack; logs retain and track offsets. Commit or delete only after processing, bound retries with a DLQ, and watch lag so backpressure is visible.',
    },

    {
      id: 'ds-outbox-saga',
      title: 'Outbox, sagas and event sourcing',
      level: 'deep',
      setup:
        'The interviewer starts with a service that writes to a database and publishes an event, and builds up to multi-service workflows.',
      steps: [
        {
          id: 'ds-outbox-saga-1',
          kind: 'open',
          interviewer:
            'Your order service saves an order in Postgres and then publishes an OrderCreated event to Kafka. Sometimes the event is missing. Why, and how do you fix it properly?',
          modelAnswer:
            "That is the dual-write problem. The database and the broker are two systems with no shared transaction, so if the process crashes after the commit and before the publish, the order exists and the event does not. Reversing the order is no better: publish first and the event can exist for an order that was never saved.\n\nThe fix is the transactional outbox. In the same database transaction that writes the order, I insert a row into an `outbox` table describing the event. Atomicity of that single transaction guarantees both or neither. A separate relay process reads unpublished outbox rows, publishes them to Kafka, and marks them published. Alternatively, change data capture such as Debezium tails the write-ahead log and publishes the outbox rows, which avoids polling.\n\nThe relay can crash after publishing and before marking, so delivery is at least once and consumers must be idempotent. Ordering per aggregate is preserved by publishing in outbox id order and keying by aggregate id.\n\nI would monitor outbox age of the oldest unpublished row and clean up published rows on a schedule.",
          keyPoints: [
            'Names the dual-write problem',
            'Outbox row written in the same transaction as the business data',
            'Relay or CDC publishes to the broker',
            'At-least-once, so idempotent consumers',
            'Monitors outbox lag and prunes old rows',
          ],
          code: {
            lang: 'sql',
            caption: 'Both inserts commit or neither does.',
            source:
              'BEGIN;\n\nINSERT INTO orders (id, customer_id, total_cents, status)\nVALUES (:order_id, :customer_id, :total_cents, \'created\');\n\nINSERT INTO outbox (aggregate_id, type, payload)\nVALUES (:order_id, \'OrderCreated\', :payload::jsonb);\n\nCOMMIT;',
          },
        },
        {
          id: 'ds-outbox-saga-2',
          kind: 'code-fill',
          bridge: 'Good. Now the relay. You run three replicas for availability.',
          interviewer:
            'Complete the poller query so the three relay instances do not block each other or publish the same rows concurrently.',
          lang: 'sql',
          template:
            'SELECT id, type, payload\nFROM outbox\nWHERE published_at IS NULL\nORDER BY id\nLIMIT 100\nFOR UPDATE ___ ___;',
          blanks: [['SKIP'], ['LOCKED']],
          explanation:
            'FOR UPDATE SKIP LOCKED lets each relay claim a different batch of rows without waiting on locks held by another. Note that with multiple relays, strict per-aggregate ordering needs extra care, such as partitioning rows by aggregate id.',
        },
        {
          id: 'ds-outbox-saga-3',
          kind: 'open',
          bridge:
            'Fine. Now widen the problem: a business flow that spans several services.',
          interviewer:
            'Placing an order reserves inventory, then charges the card, then books shipping. Payment fails after inventory was reserved. There is no distributed transaction. How do you handle that?',
          modelAnswer:
            "I use a saga: a sequence of local transactions, each in its own service, where each step has a compensating action that semantically undoes it. Reserve inventory, charge the card, book shipping; if the charge fails, I run the compensation for the steps already done, which here is release the inventory reservation.\n\nThere are two styles. In choreography, services react to each other's events, which is decentralized but the flow becomes hard to see and to change. In orchestration, a coordinator, such as a workflow engine or an order-saga service, drives the steps and compensations and persists its state. For anything with more than three steps or real business rules I prefer orchestration, because I can see where an order is stuck.\n\nCompensations are not rollbacks: the card might have been charged and need a refund, an email may already have gone out. They must be idempotent and retriable, because the compensation itself can fail or be delivered twice. Sagas also give up isolation, so other requests can see intermediate state, such as reserved stock, and I design for that with states like pending.\n\nI would test it by killing the coordinator at every step and checking that the saga resumes and ends consistent.",
          keyPoints: [
            'Saga is local transactions plus compensations',
            'Choreography versus orchestration trade-off',
            'Compensations are semantic, idempotent and retriable',
            'Lack of isolation means intermediate states are visible',
            'Test by failing at each step',
          ],
        },
        {
          id: 'ds-outbox-saga-4',
          kind: 'mcq',
          bridge: 'That covers coordination. Last, the one people name-drop without understanding.',
          interviewer: 'Which statement about event sourcing is accurate?',
          options: [
            {
              text: 'It means publishing domain events to Kafka after each database update.',
              why: 'That is event-driven integration. Event sourcing means the events themselves are the source of truth for state.',
            },
            {
              text: 'It removes the need for idempotent consumers because events are immutable.',
              why: 'Immutability of the log does not prevent duplicate delivery to projections or downstream consumers; idempotency is still needed.',
            },
            {
              text: 'Current state is derived by replaying an append-only sequence of events, and tables for queries are projections of that log.',
              why: 'Correct. You store facts as events, rebuild state by folding them, and build read models as projections, typically with snapshots to bound replay cost.',
            },
            {
              text: 'Events can be edited later to fix mistakes in history.',
              why: 'Events are immutable; you correct mistakes by appending compensating events, and schema changes need upcasting rather than edits.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'Never dual-write: use an outbox in the same transaction, and accept at-least-once delivery. Multi-service workflows are sagas with idempotent compensations, ideally orchestrated.',
    },

    {
      id: 'ds-hashing-replication',
      title: 'Consistent hashing, replication and gossip',
      level: 'deep',
      setup:
        'The interviewer moves to data distribution: how keys find their node, how copies are kept, and how nodes learn about each other.',
      steps: [
        {
          id: 'ds-hashing-replication-1',
          kind: 'open',
          interviewer:
            'You shard a cache across ten nodes using hash(key) mod 10. You add an eleventh. What happens, and how does consistent hashing help?',
          modelAnswer:
            "With modulo hashing, changing the node count changes the mapping for almost every key. Going from ten to eleven nodes remaps roughly ten out of eleven keys, so nearly the whole cache misses at once and the database behind it takes the full load, a stampede.\n\nConsistent hashing places both nodes and keys on a hash ring. A key belongs to the first node clockwise from its position. When I add a node, it takes over only the keys between it and its predecessor, around one over N of the keys, and removing a node only moves that node's keys to its successor.\n\nWith few nodes the ring is lumpy, so each physical node is placed at many points, called virtual nodes. That evens out load and lets me weight bigger machines with more vnodes, and when a node fails its load spreads across many others instead of dumping on one neighbour.\n\nFor replication, I can store each key on the next R distinct nodes along the ring. The trade-offs are that hot keys still land on one node, and the ring membership must be known by clients or routers. I would measure per-node load distribution and the cache hit rate during a node change.",
          keyPoints: [
            'Modulo remaps almost all keys on resize',
            'Ring: key goes to next node clockwise; only about 1/N keys move',
            'Virtual nodes smooth load and allow weighting',
            'Replication along the ring to next distinct nodes',
            'Notes hot keys remain a problem',
          ],
        },
        {
          id: 'ds-hashing-replication-2',
          kind: 'code-fill',
          bridge: 'Good. Show me the lookup.',
          interviewer: 'Complete the ring lookup, given a sorted list of vnode hashes.',
          lang: 'python',
          template:
            'import bisect\n\nclass HashRing:\n    def __init__(self, vnode_hashes: list[int], owners: dict[int, str]) -> None:\n        self.keys = sorted(vnode_hashes)\n        self.owners = owners\n\n    def node_for(self, key_hash: int) -> str:\n        idx = bisect.___(self.keys, key_hash) % ___(self.keys)\n        return self.owners[self.keys[idx]]',
          blanks: [['bisect_right', 'bisect', 'bisect_left'], ['len']],
          explanation:
            'bisect finds the first vnode at or after the key hash, and the modulo by the length wraps past the end of the ring back to index zero.',
        },
        {
          id: 'ds-hashing-replication-3',
          kind: 'mcq',
          bridge:
            'Right. Now replication, since you mentioned storing copies on the next nodes. Dynamo-style stores let you tune quorums.',
          interviewer:
            'With N=3 replicas, which setting guarantees that every read quorum overlaps the most recent successful write quorum?',
          options: [
            {
              text: 'W=1, R=1',
              why: 'A write on one replica and a read from a different one need not intersect; 1 + 1 is not greater than 3.',
            },
            {
              text: 'W=1, R=2',
              why: '1 + 2 = 3 is not greater than N, so a read of two replicas can miss the single replica that took the write.',
            },
            {
              text: 'W=2, R=1',
              why: '2 + 1 = 3 does not exceed N, so the one replica read could be the one that missed the write.',
            },
            {
              text: 'W=2, R=2',
              why: 'Correct. R + W > N means the sets must share at least one replica. This is not full linearizability though: sloppy quorums, concurrent writes and failed partial writes can still produce anomalies.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'ds-hashing-replication-4',
          kind: 'oneword',
          bridge: 'Good. Finally, how do those nodes learn who is alive without a central registry?',
          interviewer:
            'Which protocol, used by Cassandra and Consul among others, has each node periodically exchange state with a few random peers so that information spreads epidemically?',
          accepted: ['gossip', 'gossip protocol', 'epidemic protocol'],
          explanation:
            'Gossip spreads membership and failure information in roughly logarithmic rounds with bounded per-node traffic and no single point of failure. The trade-off is that views are only eventually consistent.',
        },
      ],
      takeaway:
        'Consistent hashing with virtual nodes limits data movement when the cluster changes. Quorums with R + W > N give overlap, and gossip spreads membership without a central coordinator.',
    },

    {
      id: 'ds-rate-limiting',
      title: 'Rate limiting: token bucket and sliding window',
      level: 'warmup',
      setup:
        'The interviewer asks you to protect an API from abusive clients and then pushes on doing it across multiple servers.',
      steps: [
        {
          id: 'ds-rate-limiting-1',
          kind: 'open',
          interviewer:
            'You need to rate limit an API at 100 requests per minute per user. Which algorithm do you pick, and why?',
          modelAnswer:
            "The usual choices are fixed window, sliding window, and token bucket. A fixed window counter is trivial but has a boundary problem: a user can send 100 requests at the end of one minute and 100 at the start of the next, so 200 in a couple of seconds. A sliding window log is exact but stores a timestamp per request, which is costly at scale. A sliding window counter approximates by weighting the previous window, which is cheap and good enough.\n\nMy default is the token bucket. A bucket holds up to a capacity of tokens and refills at a steady rate; each request takes a token. That allows short bursts up to the capacity while enforcing the average rate, which matches how real clients behave, and it needs only two numbers per user: tokens and last refill time.\n\nWhen limited, I return 429 with a `Retry-After` header. I would choose the burst capacity with product, and measure rejection rate per client and limiter latency. Where abusive load matters more, I also limit by IP and by API key separately.",
          keyPoints: [
            'Fixed window has the boundary burst problem',
            'Sliding window log is exact but memory heavy; counter approximates',
            'Token bucket allows bursts and enforces average rate with O(1) state',
            'Returns 429 with Retry-After',
            'Considers what key to limit on',
          ],
          code: {
            lang: 'python',
            caption: 'Single-process token bucket using a monotonic clock.',
            source:
              'import time\n\nclass TokenBucket:\n    def __init__(self, rate_per_s: float, capacity: int) -> None:\n        self.rate = rate_per_s\n        self.capacity = capacity\n        self.tokens = float(capacity)\n        self.last = time.monotonic()\n\n    def allow(self) -> bool:\n        now = time.monotonic()\n        self.tokens = min(self.capacity, self.tokens + (now - self.last) * self.rate)\n        self.last = now\n        if self.tokens >= 1:\n            self.tokens -= 1\n            return True\n        return False',
          },
        },
        {
          id: 'ds-rate-limiting-2',
          kind: 'code-bug',
          bridge:
            'That is for one process. We run twenty API pods, so a teammate moved the state to Redis. Review it.',
          interviewer: 'It over-admits under concurrency. Which lines?',
          code: {
            lang: 'python',
            source:
              'import time\n\nasync def allow(redis, key: str, rate: float, capacity: int) -> bool:\n    now = time.time()\n    tokens = float(await redis.hget(key, "tokens") or capacity)\n    last = float(await redis.hget(key, "ts") or now)\n    tokens = min(capacity, tokens + (now - last) * rate)\n    if tokens < 1:\n        return False\n    await redis.hset(key, mapping={"tokens": tokens - 1, "ts": now})\n    return True',
          },
          bugLines: [5, 6, 10],
          explanation:
            'The read on lines 5 and 6 and the write on line 10 are separate round trips, so concurrent requests from different pods read the same token count and each spends it: classic lost update, and the limit is exceeded. Lines 5 and 6 also trust each pod\'s wall clock via time.time, so skew between pods corrupts refill. Do the read-refill-spend as one atomic Lua script, using Redis TIME.',
          fixedSource:
            'LUA = """\nlocal rate = tonumber(ARGV[1])\nlocal capacity = tonumber(ARGV[2])\nlocal t = redis.call(\'TIME\')\nlocal now = tonumber(t[1]) + tonumber(t[2]) / 1000000\nlocal data = redis.call(\'HMGET\', KEYS[1], \'tokens\', \'ts\')\nlocal tokens = tonumber(data[1]) or capacity\nlocal last = tonumber(data[2]) or now\ntokens = math.min(capacity, tokens + (now - last) * rate)\nlocal allowed = 0\nif tokens >= 1 then\n  tokens = tokens - 1\n  allowed = 1\nend\nredis.call(\'HSET\', KEYS[1], \'tokens\', tokens, \'ts\', now)\nredis.call(\'EXPIRE\', KEYS[1], 120)\nreturn allowed\n"""\n\nasync def allow(redis, key: str, rate: float, capacity: int) -> bool:\n    return bool(await redis.eval(LUA, 1, key, rate, capacity))',
        },
        {
          id: 'ds-rate-limiting-3',
          kind: 'mcq',
          bridge: 'Good. Now the design trade-off of a central limiter.',
          interviewer:
            'Every request now makes a Redis call for limiting. Redis becomes slow or unreachable. What is the best default behaviour of the limiter?',
          options: [
            {
              text: 'Fail closed: reject all requests until Redis is back.',
              why: 'This turns a limiter outage into a full API outage; for most APIs the cure is worse than abuse for a few minutes.',
            },
            {
              text: 'Fail open with a short timeout, optionally falling back to a coarse local per-pod limit, and alert.',
              why: 'Correct for most public APIs. Bounded added latency, continued service, and a local fallback keeps rough protection. Security-sensitive endpoints such as login may reasonably fail closed.',
            },
            {
              text: 'Wait for Redis with no timeout so the limit stays exact.',
              why: 'Unbounded waiting ties up your request capacity and turns a slow Redis into a slow API.',
            },
            {
              text: 'Randomly accept half the requests.',
              why: 'It has no relationship to per-user limits and gives unpredictable behaviour for good and abusive clients alike.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ds-rate-limiting-4',
          kind: 'oneword',
          bridge: 'Last, the client side of the contract.',
          interviewer:
            'Which response header tells a throttled client how long to wait before trying again?',
          accepted: ['retry-after', 'retry after', 'Retry-After header'],
          explanation:
            'Retry-After, sent with 429 (or 503), gives seconds or a date. Well-behaved clients combine it with jittered backoff so they do not return in lockstep.',
        },
      ],
      takeaway:
        'Token bucket gives bursts plus an average rate with tiny state. Distributed limiting needs an atomic update in one place, plus a deliberate fail-open or fail-closed choice.',
    },
    {
      id: 'ds-leases-fencing',
      title: 'Distributed locks, leases and fencing tokens',
      level: 'deep',
      setup:
        'Two workers each believe they own the same job. The interviewer wants to know why a lock with a timeout is not enough.',
      steps: [
        {
          id: 'ds-leases-fencing-1',
          kind: 'open',
          interviewer:
            'Worker A takes a 30 second lock on a job, hits a long GC pause, and the lock expires. Worker B takes it and starts writing. Then A wakes up and writes too. How do you keep A from corrupting the data?',
          modelAnswer:
            "A lease only tells a process that it owned the lock at some moment. It cannot tell the process it still owns it when the write happens, because pauses, slow networks and clock jumps can happen between the check and the write. So no amount of tuning the TTL fixes this. The protection has to live at the resource being written.\n\nThat is a **fencing token**: every time the lock is granted the lock service hands out a number that only goes up. The client sends the token with every write, and the storage layer remembers the highest token it has seen and rejects anything lower. A wakes up holding token 33, the store has already seen 34 from B, and the write is refused.\n\nThis needs a lock service that can produce monotonic numbers, such as etcd's revision, a ZooKeeper sequence node, or a database sequence. A plain Redis `SET NX PX` lock has no such number, so I treat it as an efficiency tool for avoiding duplicate work, not for correctness.\n\nIf I can, I skip the lock entirely and use a conditional write: a version column and `UPDATE ... WHERE version = ?`, which gives the same guarantee with less machinery.",
          keyPoints: [
            'A lease cannot guarantee ownership at the moment of the write',
            'Fencing token: monotonically increasing number issued with the lock',
            'The resource rejects writes with a lower token than it has seen',
            'Needs etcd revision, ZooKeeper sequence or a DB sequence; plain Redis locks lack it',
            'Prefers a conditional write or version check when possible',
          ],
          code: {
            lang: 'sql',
            caption: 'The store enforces the fence: an older token cannot overwrite a newer one.',
            source:
              'UPDATE job_state\nSET result = :result, fence = :token\nWHERE job_id = :job_id\n  AND fence < :token;\n-- zero rows updated: a newer lock holder already wrote, so abort',
          },
        },
        {
          id: 'ds-leases-fencing-2',
          kind: 'mcq',
          bridge: 'Good. Which of these lock services can actually hand you a usable fencing token?',
          interviewer: 'You need a monotonically increasing number tied to each lock grant. Which source works?',
          options: [
            {
              text: 'A Redis SET NX PX lock whose value is a random UUID',
              why: 'A random value gives identity for safe release, but no ordering. The store cannot tell which holder is newer.',
            },
            {
              text: 'The client wall-clock time at the moment it acquired the lock',
              why: 'Clocks drift and step between machines, so a later holder can carry a smaller timestamp, which is the exact failure fencing is meant to prevent.',
            },
            {
              text: 'The etcd key revision (or a ZooKeeper sequential node number) from the lock acquisition',
              why: 'Correct. These come from a consensus-backed, totally ordered log, so every new grant gets a strictly larger number.',
            },
            {
              text: 'A per-process counter in the lock client',
              why: 'Each client counts independently, so two clients can produce overlapping or reversed numbers.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ds-leases-fencing-3',
          kind: 'code-bug',
          bridge: 'Fine. Even for a pure efficiency lock there is a classic mistake in how it is released. Here is the worker.',
          interviewer: 'Which line can release a lock that another worker now holds?',
          code: {
            lang: 'python',
            source:
              'def process(job_id: str) -> None:\n    key = f"lock:{job_id}"\n    if not redis.set(key, WORKER_ID, nx=True, ex=30):\n        return\n    result = slow_transform(load(job_id))\n    store.write(job_id, result)\n    redis.delete(key)',
          },
          bugLines: [7],
          explanation:
            'If slow_transform runs past 30 seconds the lock expires and another worker takes it; this unconditional delete then removes that worker lock. Release only if the stored value is still yours, with an atomic compare-and-delete (a small Lua script). That makes the release safe, but it does not make the write safe, so correctness still needs a fencing token or a conditional write.',
          fixedSource:
            'RELEASE = "if redis.call(\'get\', KEYS[1]) == ARGV[1] then return redis.call(\'del\', KEYS[1]) else return 0 end"\n\ndef process(job_id: str) -> None:\n    key = f"lock:{job_id}"\n    if not redis.set(key, WORKER_ID, nx=True, ex=30):\n        return\n    result = slow_transform(load(job_id))\n    store.write(job_id, result)\n    redis.eval(RELEASE, 1, key, WORKER_ID)',
        },
      ],
      takeaway:
        'A timeout lock cannot protect a write after a pause. Pass a fencing token and make the resource reject stale holders, or use a conditional write and skip the lock.',
    },

    {
      id: 'ds-kafka-consumers',
      title: 'Kafka consumer groups, lag and rebalances',
      level: 'core',
      setup:
        'A topic feeding the billing consumer is falling behind and the group keeps rebalancing. The interviewer wants the checks you run, not the glossary.',
      steps: [
        {
          id: 'ds-kafka-consumers-1',
          kind: 'open',
          interviewer:
            'Consumer lag on a 12 partition topic keeps growing, you have 20 consumers in the group, and the logs show a rebalance every few minutes. What do you check, and in what order?',
          modelAnswer:
            "First, parallelism: within one group a partition goes to at most one consumer, so with 12 partitions only 12 of the 20 consumers do work, and the other eight idle. Adding consumers past the partition count changes nothing.\n\nSecond, **per-partition lag** with `kafka-consumer-groups.sh --describe`. If lag is on one or two partitions, I have a hot key or a poison message, not a capacity problem. If it is even, processing is simply too slow per message.\n\nThird, the rebalance loop. A consumer that doesn't call `poll()` again within `max.poll.interval.ms`, five minutes by default, is evicted from the group, which triggers a rebalance, and the work it held is redelivered. Slow handlers, big `max.poll.records` batches or a stuck downstream call cause exactly this. The fix is smaller batches, faster or off-thread processing with care about offsets, and a longer interval if the work truly needs it.\n\nFor deploys, I use the cooperative sticky assignor and static membership with `group.instance.id`, so a restart does not reshuffle everything. Defaults vary by version, so I check the broker and client docs I'm on. I would alert on lag growth and time since last commit, not on lag alone.",
          keyPoints: [
            'Consumers beyond the partition count sit idle',
            'Per-partition lag distinguishes hot key or poison message from slow processing',
            'Exceeding max.poll.interval.ms evicts the consumer and triggers rebalances',
            'Smaller batches or faster handlers; cooperative assignor and static membership for deploys',
            'Alerts on lag trend and commit age, and checks version-specific defaults',
          ],
          code: {
            lang: 'bash',
            caption: 'Per-partition lag, current offset and owning consumer for one group.',
            source:
              'kafka-consumer-groups.sh --bootstrap-server broker:9092 --describe --group billing',
          },
        },
        {
          id: 'ds-kafka-consumers-2',
          kind: 'mcq',
          bridge: 'Good. Make sure the arithmetic is automatic.',
          interviewer: 'A group of 20 consumers subscribes to a 12 partition topic. How many consumers receive messages?',
          options: [
            {
              text: '20, because Kafka splits partitions into ranges between all consumers',
              why: 'Kafka never splits a single partition across consumers in one group; that is what preserves per-partition ordering.',
            },
            {
              text: '12, and the other 8 are idle standbys until a member leaves',
              why: 'Correct. Each partition is assigned to exactly one consumer in the group, so parallelism is capped by partition count. The idle ones take over when someone dies.',
            },
            {
              text: '6, because each consumer needs two partitions',
              why: 'There is no such minimum. One consumer can own one partition, or many.',
            },
            {
              text: '1, because only the group leader consumes',
              why: 'The group coordinator and the leader only manage assignment. Every assigned member consumes.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ds-kafka-consumers-3',
          kind: 'code-fill',
          bridge: 'Right. Here is the config we are about to ship to stop the rebalance loop.',
          interviewer: 'Fill in the two consumer settings: the one that bounds time between poll() calls, and the one that gives each pod a stable identity across restarts.',
          lang: 'text',
          template:
            'max.poll.records=100\n___=300000\n___=billing-consumer-3',
          blanks: [['max.poll.interval.ms'], ['group.instance.id']],
          explanation:
            'max.poll.interval.ms is the maximum gap between poll() calls before the consumer is considered stuck and removed from the group. group.instance.id turns on static membership, so a pod that restarts within the session timeout rejoins with its old partitions and does not trigger a rebalance for the whole group.',
        },
        {
          id: 'ds-kafka-consumers-4',
          kind: 'open',
          bridge: 'Say lag is even and the handler cannot go faster. Someone suggests simply adding partitions.',
          interviewer: 'What are the consequences of adding partitions to a live topic, and what would you do instead?',
          modelAnswer:
            "Adding partitions is possible but not free, and it cannot be undone because Kafka cannot reduce a topic's partition count. The bigger problem is ordering. The partition for a keyed message is a hash of the key modulo the partition count, so after the change the same customer id can map to a different partition. For a while, old and new messages for that key sit on different partitions and can be processed out of order. If consumers keep per-key state, it is now in the wrong place.\n\nSo before I add partitions I ask whether strict per-key ordering matters. If it does, I'd rather create a new topic with the right count and migrate producers and consumers deliberately, draining the old topic first. If ordering is irrelevant, adding partitions is fine.\n\nBetter still is to size partitions with headroom up front, based on target throughput divided by what one consumer can handle, rounded up generously. And I would look at the handler first: batching database writes, removing a synchronous downstream call, or moving heavy work to a queue often buys more than extra partitions.",
          keyPoints: [
            'Partition count cannot be reduced',
            'Key to partition mapping changes, breaking per-key ordering during the transition',
            'Consumer state per key can end up on the wrong consumer',
            'Alternative: new topic with planned migration',
            'Size with headroom and optimize the handler first',
          ],
        },
      ],
      takeaway:
        'Parallelism is capped by partitions, lag shape tells you hot key versus slow handler, and rebalances come from missing poll deadlines. Adding partitions breaks key ordering, so plan them up front.',
    },

  ],
}
