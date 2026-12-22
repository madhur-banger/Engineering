import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "distributed-systems",
  "intro": "This guide explains how distributed systems fail and what engineers do about it, and shows each idea running on a laptop. You will learn why a timeout means unknown outcome, why wall clocks cannot order events, what CAP, PACELC and the consistency models really say, how quorums and Raft stay safe, how to retry without causing a storm, how breakers and bulkheads contain a slow dependency, why exactly-once delivery is really at-least-once plus idempotency, how queues and Kafka logs differ, and how the outbox, sagas and fencing tokens keep data correct without distributed transactions. Every concept section ends in a script or query with its real output, and four labs run against a throwaway Postgres container or a seeded simulator so you can break each mechanism on purpose. It does not cover CRDTs, two-phase commit in depth, Kafka transactions, or running consensus clusters in production; the last section points to where to go next.",
  "readingMinutes": 85,
  "sections": [
    {
      "id": "partial-failure",
      "title": "A call that crosses a network has three outcomes",
      "blocks": [
        {
          "type": "p",
          "text": "Inside one process a function call either returns or the process is dead, so you never wonder what state the callee is in. Put a network between caller and callee and that certainty is gone. The request can be lost on the way, the server can be slow, the server can finish the work and the response can be lost, or the server can crash halfway through. From the caller's chair, several of those look identical: nothing came back. This is **partial failure**, and almost everything in this guide is a technique for living with it."
        },
        {
          "type": "p",
          "text": "A timeout therefore does not mean the operation failed. It means the outcome is unknown. That single sentence explains why retries need idempotency, why queues redeliver, why two services cannot share a transaction for free, and why most of the vocabulary below exists. The classic list of the eight fallacies of distributed computing (the network is reliable, latency is zero, bandwidth is infinite, the network is secure, topology does not change, there is one administrator, transport cost is zero, the network is homogeneous) is a list of ways code quietly assumes the old certainty is still there. Each one shows up in a codebase as a missing timeout, a missing retry policy, or an assumption that something happened exactly once."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Partial failure",
              "meaning": "Some components fail while others keep running, and the caller cannot tell which. The defining difficulty of distributed systems."
            },
            {
              "term": "Unknown outcome",
              "meaning": "The state after a timeout: the operation may not have arrived, may still be running, or may have completed."
            },
            {
              "term": "Idempotent operation",
              "meaning": "An operation that has the same effect whether it runs once or many times. Setting a value is idempotent; adding to a balance is not."
            },
            {
              "term": "At-least-once delivery",
              "meaning": "The sender repeats a message until it is acknowledged, so the receiver may see it more than once."
            },
            {
              "term": "Linearizability",
              "meaning": "Every operation appears to take effect atomically at one point between its start and its end, in an order that respects real time."
            },
            {
              "term": "Quorum",
              "meaning": "A subset of replicas large enough (usually a majority) that any two quorums share at least one member."
            },
            {
              "term": "Fencing token",
              "meaning": "A number that increases with each lock grant and is checked by the resource being written, so stale holders are rejected."
            },
            {
              "term": "Saga",
              "meaning": "A business transaction made of local transactions in several services, each with a compensating action that semantically undoes it."
            }
          ]
        },
        {
          "type": "p",
          "text": "Here is the problem in 30 lines. A client calls `transfer` on a flaky server. Twenty percent of requests are lost before they arrive, and twenty percent of responses are lost after the work is done. The client does the natural thing and retries up to five times until it sees `ok`. The script runs 10,000 independent transfers of 10 from an account holding 100 and counts how many times each one was applied."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as unknown_outcome.py. The server applies the debit before it decides whether to lose the response, which is the whole bug: the client cannot see that line.",
          "source": "import random\n\nrandom.seed(7)\n\nclass Server:\n    def __init__(self):\n        self.balance = 100\n\n    def transfer(self, amount, p_lost_request=0.2, p_lost_response=0.2):\n        if random.random() < p_lost_request:\n            return \"timeout\"          # never arrived\n        self.balance -= amount        # work happened\n        if random.random() < p_lost_response:\n            return \"timeout\"          # done, but the caller never hears\n        return \"ok\"\n\ndef naive_client(server, amount):\n    for attempt in range(1, 6):\n        if server.transfer(amount) == \"ok\":\n            return attempt\n    return None\n\noutcomes = {\"applied_once\": 0, \"applied_twice_or_more\": 0, \"never\": 0}\nfor _ in range(10_000):\n    s = Server()\n    naive_client(s, 10)\n    debited = (100 - s.balance) // 10\n    key = \"never\" if debited == 0 else \"applied_once\" if debited == 1 else \"applied_twice_or_more\"\n    outcomes[key] += 1\nprint(outcomes)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (Python 3.12, seed 7, so it repeats exactly). About one transfer in five was applied twice or more because the retry arrived after the original had already succeeded. Two never applied at all.",
          "source": "{'applied_once': 8003, 'applied_twice_or_more': 1995, 'never': 2}"
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "What this does and does not show",
          "text": "The simulation uses fixed loss rates so the numbers are reproducible; real loss rates are much lower. The shape is what matters. Any non-zero loss of responses, multiplied by enough traffic, produces double-applied operations, and a double charge is the usual way a team finds out."
        }
      ]
    },
    {
      "id": "clocks",
      "title": "Clocks and ordering: why wall time cannot order events",
      "blocks": [
        {
          "type": "p",
          "text": "Two machines each have a clock, and the two clocks disagree. NTP keeps them within some milliseconds on a good day, can be much worse on a bad one, can step backwards when corrected, and a paused virtual machine can stall a clock entirely. So when two replicas accept writes for the same key and you resolve the conflict with last-write-wins on `time.time()`, the winner is whichever machine's clock runs fast, not whichever write happened last. The losing write disappears with no error and no log line."
        },
        {
          "type": "p",
          "text": "The fix is to stop asking when something happened and ask what could have influenced what. Event A **happened before** event B if they are on the same machine with A first, or A is the sending of a message that B receives, or there is a chain of such steps. If neither happened before the other, the events are **concurrent**: no information flowed between them, and there is no meaningful physical order to recover. For durations on one machine use the monotonic clock (`time.monotonic()`), which never goes backwards. For ordering across machines use logical clocks, or put a single writer in front of the data."
        },
        {
          "type": "p",
          "text": "A **Lamport clock** is one counter per node. Tick it on every local event, attach it to every message, and on receive set it to `max(local, received) + 1`. The guarantee runs one way: if A happened before B then L(A) < L(B). The reverse does not hold, so a Lamport timestamp cannot tell you that two events were concurrent. A **vector clock** keeps one counter per node. Compare two vectors entry by entry: if every entry of X is less than or equal to Y's, X happened before Y; if neither dominates, the events are concurrent. Dynamo-style stores use this to detect conflicting writes and surface them as siblings for the application to merge, instead of silently picking a winner."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as clocks.py. The first part is last-write-wins with a 50 ms slow clock; the rest builds vector clocks and a Lamport counter so you can compare their verdicts.",
          "source": "# True order: A writes at t=1000 ms, B writes at t=1030 ms. B's clock runs 50 ms slow.\nwrite_a = {\"ts\": 1000 + 0,  \"value\": \"from-A\"}\nwrite_b = {\"ts\": 1030 - 50, \"value\": \"from-B\"}\nwinner = max(write_a, write_b, key=lambda w: w[\"ts\"])\nprint(\"LWW keeps:\", winner[\"value\"], \"- B wrote last, so B's write was silently dropped\")\n\nclass Vector(dict):\n    def tick(self, node):\n        self[node] = self.get(node, 0) + 1\n\n    def merge(self, other, node):\n        for k, v in other.items():\n            self[k] = max(self.get(k, 0), v)\n        self.tick(node)\n\ndef compare(x, y):\n    keys = set(x) | set(y)\n    le = all(x.get(k, 0) <= y.get(k, 0) for k in keys)\n    ge = all(x.get(k, 0) >= y.get(k, 0) for k in keys)\n    return \"equal\" if le and ge else \"before\" if le else \"after\" if ge else \"CONCURRENT\"\n\na, b = Vector(), Vector()\na.tick(\"A\")\nb.merge(a, \"B\")                       # B read A's write before writing\nprint(\"B read A first:\", dict(a), \"vs\", dict(b), \"->\", compare(a, b))\n\nc, d = Vector(), Vector()\nc.tick(\"A\")\nd.tick(\"B\")                           # neither saw the other\nprint(\"no contact:    \", dict(c), \"vs\", dict(d), \"->\", compare(c, d))\n\nclass Lamport:\n    def __init__(self):\n        self.t = 0\n\n    def tick(self):\n        self.t += 1\n\nx, y = Lamport(), Lamport()\nfor _ in range(5):\n    x.tick()\ny.tick()\nprint(f\"Lamport: x={x.t}, y={y.t}: concurrent events, but the numbers look ordered\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. LWW kept the older write. The vector clock says B's write came after A's when B had read A first, and CONCURRENT when neither had seen the other. The Lamport numbers 5 and 1 look ordered even though the two events never communicated.",
          "source": "LWW keeps: from-A - B wrote last, so B's write was silently dropped\nB read A first: {'A': 1} vs {'A': 1, 'B': 1} -> before\nno contact:     {'A': 1} vs {'B': 1} -> CONCURRENT\nLamport: x=5, y=1: concurrent events, but the numbers look ordered"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What systems do about it",
          "text": "Google Spanner does not hide clock error. Its TrueTime API returns an interval of uncertainty and the database waits out that interval before committing, which needs GPS and atomic clocks in the datacenter. Most teams cannot do that, so the practical advice is: use database-assigned sequence numbers or a single primary for ordering, use version columns for optimistic concurrency, and if you keep LWW, say out loud that it drops concurrent writes."
        }
      ]
    },
    {
      "id": "consistency",
      "title": "CAP, PACELC and consistency models, with a replica-lag demo",
      "blocks": [
        {
          "type": "p",
          "text": "CAP is about what a replicated system does while a network partition is happening. Partitions are not optional, so it is not a menu where you pick two. The statement is: during a partition you choose between **consistency** (here meaning linearizability, not the C of ACID) and **availability** (every non-failing node still answers). Choose consistency and nodes that cannot reach a quorum refuse requests. Choose availability and both sides keep serving and later need reconciliation. CAP says nothing about the 99.9% of the time there is no partition. **PACELC** covers that: if Partition, choose Availability or Consistency; Else, choose Latency or Consistency. Keeping replicas in sync costs round trips, so lower latency means weaker guarantees even on a healthy network."
        },
        {
          "type": "p",
          "text": "The consistency models form a ladder. **Linearizable**: once a write returns, every later read anywhere sees it, and the order respects real time. The strongest, and it costs coordination. **Sequential**: everyone agrees on one global order and each client's own operations stay in program order, but that order need not match real time. **Causal**: operations that are causally related are seen in order everywhere; unrelated ones may differ per replica. It stays available under partitions, which makes it attractive. **Eventual**: if writes stop, replicas converge. That is the whole promise."
        },
        {
          "type": "p",
          "text": "**Read-your-writes** is not a rung on that ladder. It is a session guarantee: after you write, your own later reads see the write. It sits next to monotonic reads (you never see time go backwards) and you can add it on top of an eventually consistent store. The symptom is the familiar one: the user submits a post, gets a 201, is redirected to the post page and sees a 404, then reloads and it works. The write went to the primary; the read hit a replica that had not applied it yet."
        },
        {
          "type": "p",
          "text": "There are three ways to fix it. A short-lived cookie that sends the author's reads to the primary for a few seconds is cheap but a guess: if replication lag exceeds the window you serve stale data anyway. A position token is exact: return the write's log position (a Postgres LSN, for example), and the read path uses a replica only if its replay position has reached the token, else the primary. Synchronous replication makes replicas current before the write returns, at the cost of write latency and availability tied to replicas. I would start with the cookie and move to tokens only when measured lag regularly exceeds the window. The script below models a replica that applies writes three ticks late."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as replica_lag.py. `token` is the log position returned by the write; the replica serves the read only if it has applied at least that many entries.",
          "source": "LAG_TICKS = 3\n\nclass Primary:\n    def __init__(self):\n        self.log = []                       # (written_at_tick, key, value)\n\n    def write(self, now, key, value):\n        self.log.append((now, key, value))\n        return len(self.log)                # position token, like a Postgres LSN\n\n    def read(self, key):\n        return next((v for _, k, v in reversed(self.log) if k == key), None)\n\nclass Replica:\n    def __init__(self, primary):\n        self.primary = primary\n        self.applied = 0\n\n    def catch_up(self, now):\n        while self.applied < len(self.primary.log) and self.primary.log[self.applied][0] + LAG_TICKS <= now:\n            self.applied += 1\n\n    def read(self, key):\n        return next((v for _, k, v in reversed(self.primary.log[: self.applied]) if k == key), None)\n\ndef run(strategy):\n    primary = Primary()\n    replica = Replica(primary)\n    misses = 0\n    for i in range(10):\n        now = i * 10\n        token = primary.write(now, f\"post{i}\", \"hello\")\n        now += 1                            # the redirect lands one tick later\n        replica.catch_up(now)\n        if strategy == \"replica only\" or replica.applied >= token:\n            got = replica.read(f\"post{i}\")\n        else:\n            got = primary.read(f\"post{i}\")  # replica behind the token: use the primary\n        misses += got is None\n    return misses\n\nfor strategy in (\"replica only\", \"token check\"):\n    print(f\"{strategy:13s} read-after-write misses: {run(strategy)}/10\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Reading from the lagging replica right after every write misses 10 of 10; checking the token and falling back to the primary misses none.",
          "source": "replica only  read-after-write misses: 10/10\ntoken check   read-after-write misses: 0/10"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Per-service behaviour worth knowing",
          "text": "A single Postgres primary gives strong guarantees on that node; asynchronous read replicas lag by replication delay, so you lose read-your-writes unless you route around it. In DynamoDB, reads are eventually consistent by default and a strongly consistent read is an option on the request, but it is not available on global secondary indexes. Check both against the current DynamoDB documentation for your setup before depending on them."
        }
      ]
    },
    {
      "id": "consensus",
      "title": "Consensus, Raft and quorum arithmetic",
      "blocks": [
        {
          "type": "p",
          "text": "Consensus is how a group of machines agrees on one value, such as who the leader is or what the next log entry is, while some of them fail. Raft splits the problem in two. **Leader election**: time is divided into numbered **terms**. A follower that hears no heartbeat for a randomized election timeout becomes a candidate, increments the term and asks for votes. Each node votes once per term, and only for a candidate whose log is at least as up to date as its own. A majority of votes makes a leader. **Log replication**: the leader appends client commands to its log and sends them to followers. Once an entry is stored on a majority it is committed, applied, and acknowledged to the client."
        },
        {
          "type": "p",
          "text": "Safety comes from one fact about majorities: any two majorities of the same cluster share at least one node. A newly elected leader needed votes from a majority, so at least one voter has every committed entry, and the up-to-date check stops a node that lacks committed entries from winning. Terms depose stale leaders. Every message carries the sender's term; a node that sees a higher term updates itself and steps down, and a node rejects anything carrying a lower one. The Raft paper recommends a conservative election timeout of 150 to 300 ms for a typical LAN deployment, with the timeout drawn at random from that interval so split votes are rare."
        },
        {
          "type": "p",
          "text": "Quorum arithmetic is where people slip. A majority of n nodes is `n // 2 + 1`, and the cluster tolerates `n - majority` failures. Six nodes need four, so they tolerate two failures: the same as five nodes. The sixth machine adds cost and a slightly larger quorum without adding fault tolerance, which is why people run three or five. For Dynamo-style stores with N replicas, a write quorum W and a read quorum R, the rule is R + W > N, which forces every read set to overlap every write set. The script checks that claim exhaustively instead of trusting it."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as quorum.py. The first table enumerates every possible write set and read set for each (N, W, R) and asks whether they always intersect.",
          "source": "from itertools import combinations\n\ndef overlaps_always(n, w, r):\n    reps = range(n)\n    return all(set(ws) & set(rs) for ws in combinations(reps, w) for rs in combinations(reps, r))\n\nprint(\"N  W  R  R+W>N  every read set meets every write set\")\nfor n, w, r in [(3,1,1),(3,1,2),(3,2,1),(3,2,2),(5,3,3),(6,4,3)]:\n    print(f\"{n}  {w}  {r}  {str(r+w>n):5s}   {overlaps_always(n,w,r)}\")\n\nprint()\nprint(\"Raft cluster size -> majority -> failures tolerated\")\nfor n in range(1, 8):\n    maj = n // 2 + 1\n    print(f\"n={n} majority={maj} tolerates={n - maj}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Only the rows where R + W > N are guaranteed to overlap. Note 6 nodes tolerating 2 failures, same as 5.",
          "source": "N  W  R  R+W>N  every read set meets every write set\n3  1  1  False   False\n3  1  2  False   False\n3  2  1  False   False\n3  2  2  True    True\n5  3  3  True    True\n6  4  3  True    True\n\nRaft cluster size -> majority -> failures tolerated\nn=1 majority=1 tolerates=0\nn=2 majority=2 tolerates=0\nn=3 majority=2 tolerates=1\nn=4 majority=3 tolerates=1\nn=5 majority=3 tolerates=2\nn=6 majority=4 tolerates=2\nn=7 majority=4 tolerates=3"
        },
        {
          "type": "p",
          "text": "The second script is a model of a partition, not an implementation of Raft: no timers, no network, just terms, votes and a log, enough to watch the safety argument play out. Five nodes, leader A in term 1, and the network splits into {A, B} and {C, D, E}."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as raft_min.py. `grant_vote` encodes the two rules: reject lower terms, and vote only for a candidate whose log is at least as long as yours.",
          "source": "class Node:\n    def __init__(self, name):\n        self.name, self.term, self.voted_for, self.log = name, 0, {}, []\n\n    def grant_vote(self, candidate, term):\n        if term < self.term:\n            return False\n        self.term = max(self.term, term)\n        free = self.voted_for.get(term) in (None, candidate.name)\n        if free and len(candidate.log) >= len(self.log):\n            self.voted_for[term] = candidate.name\n            return True\n        return False\n\ndef replicate(leader, reachable, entry):\n    leader.log.append(entry)\n    acks = 1\n    for follower in reachable:\n        if follower.term <= leader.term:\n            follower.log.append(entry)\n            acks += 1\n    return acks\n\nA, B, C, D, E = (Node(n) for n in \"ABCDE\")\nfor n in (A, B, C, D, E):\n    n.term = 1\nCLUSTER, MAJORITY = 5, 3\n\nprint(\"A leads term 1. Network splits into {A,B} and {C,D,E}.\")\nacks = replicate(A, [B], \"x=1\")\nprint(f\"A appends x=1: {acks} acks of {CLUSTER}, committed = {acks >= MAJORITY}\")\n\nC.term = 2\nvotes = 1 + sum(v.grant_vote(C, 2) for v in (D, E))\nprint(f\"C times out, term 2: {votes} votes, leader = {votes >= MAJORITY}\")\nacks = replicate(C, [D, E], \"x=2\")\nprint(f\"C appends x=2: {acks} acks, committed = {acks >= MAJORITY}\")\n\nprint(f\"heal: A (term {A.term}) sees term {C.term}, steps down, adopts C's log\")\nA.term, A.log, B.term, B.log = C.term, list(C.log), C.term, list(C.log)\nprint(\"A log:\", A.log, \"-> uncommitted x=1 discarded\")\nprint(\"old leader's term-1 AppendEntries accepted by C:\", 1 >= C.term)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The minority-side leader cannot reach three acks, so x=1 is never committed. The majority side elects C in term 2 and commits x=2. After healing, A adopts C's log and the uncommitted x=1 is gone.",
          "source": "A leads term 1. Network splits into {A,B} and {C,D,E}.\nA appends x=1: 2 acks of 5, committed = False\nC times out, term 2: 3 votes, leader = True\nC appends x=2: 3 acks, committed = True\nheal: A (term 1) sees term 2, steps down, adopts C's log\nA log: ['x=2'] -> uncommitted x=1 discarded\nold leader's term-1 AppendEntries accepted by C: False"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Why etcd and ZooKeeper exist",
          "text": "Consensus is hard to implement and test, and most systems need only a little of it: who is the leader, who holds this lock, what is the current config. So you keep that small amount of state in a consensus store and make the rest of the application simple around it. Kubernetes keeps cluster state in etcd for this reason. These stores are for small critical metadata, not bulk data, and a lock built on a lease still needs a fencing token, covered in the leases section."
        }
      ]
    },
    {
      "id": "retries",
      "title": "Timeouts, retries, backoff and jitter",
      "blocks": [
        {
          "type": "p",
          "text": "Every network call needs a timeout, because without one a slow dependency holds your connection and your task forever. Pick the timeout from the dependency's measured latency percentiles, not from a round number, and pass a **deadline** down the call chain so a downstream service does not keep working on a request the user abandoned. Google's SRE book warns that deadlines several orders of magnitude longer than the mean request latency are usually bad, and that failing fast when a backend is down beats holding threads until the deadline."
        },
        {
          "type": "p",
          "text": "Retries are the second tool and the more dangerous one. Retry only when it is safe and likely to help: connection errors, timeouts, 429, 502, 503 and 504, and only for operations that are idempotent or carry an idempotency key. Never retry a 400 or a 404; the answer will not change. Use exponential backoff so repeated failures wait longer, and add **jitter**, randomness in the wait, because backoff alone makes every client that failed together retry together. With full jitter the sleep is a random number between zero and the exponential cap. Cap attempts (two or three is usual) and cap total elapsed time at the caller's deadline."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as backoff.py. `exponential` is the cap for each attempt; `full_jitter` draws uniformly below it. Three clients that failed together land on three different schedules.",
          "source": "import random\n\nrandom.seed(3)\nBASE, CAP = 0.1, 2.0\n\ndef exponential(attempt):\n    return min(CAP, BASE * 2 ** attempt)\n\ndef full_jitter(attempt):\n    return random.uniform(0, exponential(attempt))\n\nprint(\"attempt  exponential  full jitter, three clients\")\nfor attempt in range(6):\n    samples = \"  \".join(f\"{full_jitter(attempt):5.2f}s\" for _ in range(3))\n    print(f\"{attempt:7d}  {exponential(attempt):9.2f}s  {samples}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (seed 3). The exponential column is identical for everyone. The jittered columns differ, which is what spreads the retries over time.",
          "source": "attempt  exponential  full jitter, three clients\n      0       0.10s   0.02s   0.05s   0.04s\n      1       0.20s   0.12s   0.13s   0.01s\n      2       0.40s   0.01s   0.33s   0.10s\n      3       0.80s   0.19s   0.80s   0.38s\n      4       1.60s   1.34s   0.76s   1.02s\n      5       2.00s   0.30s   1.27s   1.74s"
        },
        {
          "type": "p",
          "text": "The third danger is multiplication. If a gateway, an orders service and a payments service each make up to three attempts against the next layer, one user request can produce 3 x 3 x 3 = 27 attempts against the payments database when it is down. AWS's Builders' Library gives a worse example of the same effect, a database load increase of 243x, and recommends retrying at a single layer for most operations. It also describes limiting retries locally with a token bucket, which the AWS SDK adopted in 2016: retries are free while tokens remain, then proceed at a fixed rate. Google SRE recommends a per-client retry budget and the same single-layer discipline. Lab 4 below lets you watch all of this in a simulation."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What the large providers do",
          "text": "AWS (Builders' Library, Timeouts, retries and backoff with jitter) and Google (SRE book, Addressing Cascading Failures) both recommend randomized exponential backoff, capped attempts, and a retry budget or token bucket so retries cannot snowball. Both say to avoid retrying at every layer. Start with those defaults, then measure retry rate and attempts per request, and alert when retries rise before errors do."
        }
      ]
    },
    {
      "id": "slow-dependencies",
      "title": "Slow is worse than down: bulkheads, breakers and load shedding",
      "blocks": [
        {
          "type": "p",
          "text": "A dead dependency fails fast. A slow one holds your connections, threads or coroutines for as long as the timeout allows. Under load your pool fills with waiting calls, queues build, and soon an endpoint that never calls the slow dependency is unresponsive too, because it shares the pool. The failure spreads upstream. Three mechanisms contain it, and they solve different problems."
        },
        {
          "type": "list",
          "items": [
            "A **bulkhead** caps how much capacity one dependency can use: a separate connection pool or semaphore for payments, so a slow payments service cannot starve search. It prevents cross-contamination from the first request.",
            "A **circuit breaker** watches recent failures and, past a threshold, opens: calls fail immediately for a cool-down, then it goes half-open and lets a few probes through. Success closes it, failure reopens it. It frees your resources and gives the dependency room to recover.",
            "**Load shedding** rejects excess work early with a 503 instead of queueing it, so the requests you do accept finish in time. Google's SRE book says failing early and cheaply is preferred, for example when too many requests are in flight."
          ]
        },
        {
          "type": "p",
          "text": "The script below uses a shared pool of ten slots. Thirty payment calls arrive that each take one second (the slow dependency), and twenty cheap searches arrive over the next 400 ms. In the first mode everything shares the pool. In the second, payments get a bulkhead of four slots and anything beyond that is shed. In the third a breaker also trips after three timeouts. Durations are scaled down (a one-second stall stands in for thirty) so it finishes quickly."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as bulkhead.py. In `bulkhead` modes `pay_pool.locked()` is the load-shedding check: if all four payment slots are busy the request is rejected immediately instead of waiting.",
          "source": "import asyncio, statistics, time\n\nSLOW, FAST, POOL = 1.0, 0.01, 10\n\nasync def call(sem, duration, timeout=None):\n    t0 = time.perf_counter()\n    try:\n        async with sem:\n            await asyncio.wait_for(asyncio.sleep(duration), timeout)\n        return time.perf_counter() - t0, \"ok\"\n    except asyncio.TimeoutError:\n        return time.perf_counter() - t0, \"timeout\"\n\nclass Breaker:\n    def __init__(self, threshold=3):\n        self.failures, self.threshold = 0, threshold\n\n    @property\n    def open(self):\n        return self.failures >= self.threshold\n\nasync def scenario(mode):\n    shared = asyncio.Semaphore(POOL)\n    pay_pool = asyncio.Semaphore(4) if mode != \"shared pool\" else shared\n    breaker = Breaker()\n    results = {\"payments\": [], \"search\": []}\n\n    async def pay():\n        if mode != \"shared pool\" and pay_pool.locked():\n            results[\"payments\"].append((0, \"shed 503\")); return\n        if mode == \"bulkhead+breaker\" and breaker.open:\n            results[\"payments\"].append((0, \"breaker open\")); return\n        timeout = 0.3 if mode == \"bulkhead+breaker\" else None\n        d, r = await call(pay_pool, SLOW, timeout)\n        breaker.failures = breaker.failures + 1 if r == \"timeout\" else 0\n        results[\"payments\"].append((d, r))\n\n    async def search():\n        results[\"search\"].append(await call(shared, FAST))\n\n    tasks = []\n    for i in range(30):                      # 30 payments arrive, then searches trickle in\n        tasks.append(asyncio.create_task(pay()))\n    await asyncio.sleep(0.05)\n    for i in range(20):\n        tasks.append(asyncio.create_task(search()))\n        await asyncio.sleep(0.02)\n    await asyncio.gather(*tasks)\n    lat = sorted(d for d, _ in results[\"search\"])\n    outcome = {}\n    for _, r in results[\"payments\"]:\n        outcome[r] = outcome.get(r, 0) + 1\n    print(f\"{mode:17s} search median {statistics.median(lat)*1000:6.0f} ms  max {lat[-1]*1000:6.0f} ms   payments: {outcome}\")\n\nasync def main():\n    for mode in (\"shared pool\", \"bulkhead\", \"bulkhead+breaker\"):\n        await scenario(mode)\n\nasyncio.run(main())"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output; timings are machine-dependent but the gap is not. With a shared pool the median search waits about 2.8 seconds behind payments. With a bulkhead it takes about 11 ms, and 26 of 30 payments are shed with a 503.",
          "source": "shared pool       search median   2769 ms  max   2963 ms   payments: {'ok': 30}\nbulkhead          search median     11 ms  max     11 ms   payments: {'shed 503': 26, 'ok': 4}\nbulkhead+breaker  search median     11 ms  max     11 ms   payments: {'shed 503': 26, 'timeout': 4}"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Know what you traded",
          "text": "Shedding 26 of 30 payment calls here is the correct behaviour for the system and a bad outcome for those users. Agree the fallback with product before the incident: queue the order for later, or show a clear error. A bulkhead size is a capacity decision, so base it on the dependency's real concurrency, not on a guess."
        }
      ]
    },
    {
      "id": "idempotency",
      "title": "Idempotency and the myth of exactly-once",
      "blocks": [
        {
          "type": "p",
          "text": "Take the double-charge incident from the first section. A mobile client calls `POST /payments`, the connection drops before it sees the response, and it retries. The fix is an **idempotency key**: the client generates a unique key per logical operation (a UUID is typical) and sends it in an `Idempotency-Key` header on every attempt. The server stores the key with the outcome, and a repeat returns the stored response instead of charging again. Stripe's API is the reference design: for API v1 it saves the status code and body of the first request made with a key and returns them for retries, removes keys after at least 24 hours, accepts keys up to 255 characters, and errors if a retry's parameters differ from the original."
        },
        {
          "type": "p",
          "text": "The detail that separates a working implementation from a broken one is atomicity. If the handler checks whether the key exists, charges the card, then inserts the key, two concurrent duplicates both pass the check and both charge. The claim must come first, as a single statement that only one request can win: insert the key under a unique constraint with `ON CONFLICT DO NOTHING RETURNING key`. The winner proceeds to charge. A loser sees no row returned and either waits or returns 409 while the first is in flight, or replays the stored response once it exists. Store a hash of the request body too, so reusing a key with different parameters is rejected, and forward your key to the card processor, because the crash window between charging and storing the result is only closed if the processor also deduplicates."
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "Save as claim.sql and run it with psql against any Postgres. The first insert returns a row, so that caller owns the key. The second returns none, so it is a duplicate. `in_flight` is true because no response has been stored yet.",
          "source": "CREATE TABLE idempotency_keys (key text PRIMARY KEY, request_hash text NOT NULL, response jsonb);\n\nINSERT INTO idempotency_keys (key, request_hash) VALUES ('order-1001', 'h1')\nON CONFLICT (key) DO NOTHING RETURNING key;\n\nINSERT INTO idempotency_keys (key, request_hash) VALUES ('order-1001', 'h1')\nON CONFLICT (key) DO NOTHING RETURNING key;\n\nSELECT key, request_hash = 'h1' AS same_request, response IS NULL AS in_flight\nFROM idempotency_keys WHERE key = 'order-1001';"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real psql 16.15 output (statements echoed with -e). One row for the winner, zero rows for the duplicate. Lab 1 does this with ten concurrent threads.",
          "source": "CREATE TABLE idempotency_keys (key text PRIMARY KEY, request_hash text NOT NULL, response jsonb);\nCREATE TABLE\nINSERT INTO idempotency_keys (key, request_hash) VALUES ('order-1001', 'h1')\nON CONFLICT (key) DO NOTHING RETURNING key;\n    key     \n------------\n order-1001\n(1 row)\n\nINSERT 0 1\nINSERT INTO idempotency_keys (key, request_hash) VALUES ('order-1001', 'h1')\nON CONFLICT (key) DO NOTHING RETURNING key;\n key \n-----\n(0 rows)\n\nINSERT 0 0\nSELECT key, request_hash = 'h1' AS same_request, response IS NULL AS in_flight\nFROM idempotency_keys WHERE key = 'order-1001';\n    key     | same_request | in_flight \n------------+--------------+-----------\n order-1001 | t            | t\n(1 row)"
        },
        {
          "type": "p",
          "text": "Now zoom out to messaging, where someone will tell you a broker gives exactly-once. Over an unreliable network, the sender cannot distinguish a lost message from a lost acknowledgement, so it must either risk loss or risk duplicates. At-most-once risks loss. At-least-once risks duplicates. **Exactly-once delivery** is not achievable; what you can build is at-least-once delivery plus idempotent processing, which gives an exactly-once **effect**. A consumer deduplicates by inserting the message id into a `processed_messages` table in the same transaction as the business change, so the effect and the dedupe record commit together."
        },
        {
          "type": "table",
          "caption": "Delivery semantics and what the consumer must do",
          "head": [
            "Semantics",
            "How it works",
            "Failure mode",
            "Consumer duty"
          ],
          "rows": [
            [
              "At-most-once",
              "Acknowledge or commit first, then process",
              "Crash after ack loses the message",
              "None, but only for data you can lose"
            ],
            [
              "At-least-once",
              "Process first, then acknowledge",
              "Crash before ack redelivers",
              "Be idempotent"
            ],
            [
              "Exactly-once effect",
              "At-least-once plus dedupe in one transaction",
              "Dedupe table grows without pruning",
              "Insert message id with the business write"
            ]
          ]
        }
      ]
    },
    {
      "id": "queues-logs",
      "title": "Queues, logs, poison messages and Kafka consumer groups",
      "blocks": [
        {
          "type": "p",
          "text": "A **queue** and a **log** are different data structures. SQS is a queue: a consumer receives a message, it becomes invisible for a visibility timeout (30 seconds by default per the SQS docs, adjustable per queue or per message, up to 12 hours from first receipt), and the consumer deletes it when done. If it does not delete before the timeout, the message reappears. Once deleted it is gone, so there is no replay. Standard queues are at-least-once with best-effort ordering; FIFO queues order within a message group. Kafka is a partitioned, replicated, append-only log. Messages stay for a retention period regardless of consumption, and each consumer group tracks its own offset per partition, which gives replay, many independent readers, and ordering within a partition."
        },
        {
          "type": "p",
          "text": "My rule: for background jobs where each message is a unit of work, choose the queue, because it is managed and you stop thinking about partitions. For event streams that several services consume, that you may need to reprocess, or that feed analytics and change data capture, choose the log, and budget for operating it. The cost of the log is partition planning, because parallelism inside a group is capped by partition count."
        },
        {
          "type": "p",
          "text": "A **poison message** is one that fails every time. Retried in place it blocks the partition behind it in Kafka, or reappears after every visibility timeout in SQS and wastes capacity. The cure is a bounded retry count and a dead-letter destination: after N receives, move the message aside with the error and metadata, continue, and alarm on the dead-letter depth. SQS does this with a redrive policy and `maxReceiveCount`. The script below rebuilds that in Postgres so you can see every moving part: `FOR UPDATE SKIP LOCKED` lets three workers each claim a different row without waiting (the Postgres docs say it suits queue-like tables but gives an inconsistent view, so it is not for general queries), `invisible_until` is the visibility timeout, and `receives` is the receive count."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as queue_pg.py (needs `pip install psycopg[binary]` and a Postgres on port 55499; Lab 1 shows the container command). Job 3 is malformed and always fails. The worker handling job 5 skips the acknowledgement on its first receive, as if it had crashed.",
          "source": "import threading, time\nimport psycopg\n\nDSN = \"postgresql://postgres:lab@localhost:55499/lab\"\nVISIBILITY_S, MAX_RECEIVES = 1.0, 3\nCRASH_ONCE = {5}                  # job 5: the worker dies mid-job on its first receive\n\nCLAIM = \"\"\"\nUPDATE jobs SET receives = receives + 1, invisible_until = now() + make_interval(secs => %s)\nWHERE id = (SELECT id FROM jobs\n            WHERE status = 'ready' AND invisible_until <= now()\n            ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)\nRETURNING id, payload, receives\"\"\"\n\ndef setup():\n    with psycopg.connect(DSN, autocommit=True) as c:\n        c.execute(\"DROP TABLE IF EXISTS jobs\")\n        c.execute(\"\"\"CREATE TABLE jobs (id serial PRIMARY KEY, payload text, status text DEFAULT 'ready',\n                     receives int DEFAULT 0, invisible_until timestamptz DEFAULT now())\"\"\")\n        for i in range(1, 9):\n            c.execute(\"INSERT INTO jobs (payload) VALUES (%s)\", (\"MALFORMED\" if i == 3 else f\"job-{i}\",))\n\ndef worker(name, log):\n    with psycopg.connect(DSN, autocommit=True) as c:\n        idle = 0\n        while idle < 12:\n            row = c.execute(CLAIM, (VISIBILITY_S,)).fetchone()\n            if row is None:\n                idle += 1; time.sleep(0.2); continue\n            idle = 0\n            job_id, payload, receives = row\n            if job_id in CRASH_ONCE and receives == 1:\n                log.append(f\"{name} crashed holding job {job_id}\"); continue   # never acks\n            if payload == \"MALFORMED\":\n                if receives >= MAX_RECEIVES:\n                    c.execute(\"UPDATE jobs SET status = 'dead' WHERE id = %s\", (job_id,))\n                    log.append(f\"{name} moved job {job_id} to the dead-letter state after {receives} receives\")\n                continue                                                         # fail: let it reappear\n            c.execute(\"UPDATE jobs SET status = 'done' WHERE id = %s\", (job_id,))\n\nsetup()\nlog = []\nts = [threading.Thread(target=worker, args=(f\"w{i}\", log)) for i in range(3)]\n[t.start() for t in ts]; [t.join() for t in ts]\nprint(*sorted(log), sep=\"\\n\")\nwith psycopg.connect(DSN) as c:\n    for row in c.execute(\"SELECT id, payload, status, receives FROM jobs ORDER BY id\"):\n        print(row)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (Postgres 16.15). Job 3 was received three times then moved to the dead state. Job 5 shows two receives: the first worker never acknowledged, the row reappeared after the one-second timeout, and another claim finished it.",
          "source": "w0 crashed holding job 5\nw0 moved job 3 to the dead-letter state after 3 receives\n(1, 'job-1', 'done', 1)\n(2, 'job-2', 'done', 1)\n(3, 'MALFORMED', 'dead', 3)\n(4, 'job-4', 'done', 1)\n(5, 'job-5', 'done', 2)\n(6, 'job-6', 'done', 1)\n(7, 'job-7', 'done', 1)\n(8, 'job-8', 'done', 1)"
        },
        {
          "type": "p",
          "text": "Kafka consumer groups add one rule that explains most operational surprises: within a group, each partition goes to at most one consumer. With 12 partitions and 20 consumers, 12 work and 8 sit idle. Keyed messages go to the partition `murmur2(key) % numPartitions` (that is what the Java client's built-in partitioner computes), so all events for one customer land on one partition and stay ordered. The simulation uses crc32 instead of murmur2, which changes which partition a key lands on and nothing about the arithmetic."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as partitions.py. Three experiments: how many consumers are busy, what a hot key does to per-partition backlog, and what happens to key placement when you grow the topic from 12 to 16 partitions.",
          "source": "import zlib\nfrom collections import Counter\n\ndef partition(key, n):\n    return zlib.crc32(key.encode()) % n\n\nprint(\"-- 20 consumers, 12 partitions, one group --\")\nconsumers = [f\"c{i}\" for i in range(20)]\nassignment = {p: consumers[p % len(consumers)] for p in range(12)}\nprint(\"busy:\", len(set(assignment.values())), \"idle:\", len(consumers) - len(set(assignment.values())))\n\nprint(\"\\n-- lag shape: one hot key --\")\nevents = [f\"cust-{i % 50}\" for i in range(1000)] + [\"cust-7\"] * 3000\nlag = Counter(partition(k, 12) for k in events)\nprint(\"backlog per partition:\", [lag[p] for p in range(12)])\n\nprint(\"\\n-- growing 12 -> 16 partitions --\")\nkeys = [f\"cust-{i}\" for i in range(10_000)]\nmoved = sum(partition(k, 12) != partition(k, 16) for k in keys)\nprint(f\"{100 * moved / len(keys):.0f}% of keys now map to a different partition\")\nkey = next(k for k in keys if partition(k, 12) != partition(k, 16))\nprint(f\"{key}: events 1-3 on partition {partition(key, 12)}, events 4-6 on partition {partition(key, 16)}\")\nprint(\"two partitions, two consumers: event 4 can be handled before event 3\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. One partition holds 3,060 events while the others hold 40 to 140: that shape means a hot key, not too little capacity. After growing to 16 partitions, 75% of keys map elsewhere, and cust-1's later events land on a different partition from its earlier ones.",
          "source": "-- 20 consumers, 12 partitions, one group --\nbusy: 12 idle: 8\n\n-- lag shape: one hot key --\nbacklog per partition: [80, 100, 60, 140, 80, 80, 120, 40, 80, 80, 3060, 80]\n\n-- growing 12 -> 16 partitions --\n75% of keys now map to a different partition\ncust-1: events 1-3 on partition 7, events 4-6 on partition 3\ntwo partitions, two consumers: event 4 can be handled before event 3"
        },
        {
          "type": "p",
          "text": "The lag shape tells you what to do. Even lag means the handler is too slow per message: batch the writes, remove a synchronous downstream call, or move heavy work out. Lag on one or two partitions means a hot key or a poison message. A rebalance every few minutes means consumers miss their poll deadline: in the Kafka client source, `max.poll.interval.ms` defaults to 300000 (five minutes) and `max.poll.records` to 500, so a slow handler on a 500-record batch gets evicted from the group and the work is redelivered. Fix it with smaller batches, faster handlers, or a longer interval if the work truly needs it. For deploys, static membership (`group.instance.id`) lets a restarted pod rejoin with its old partitions. Check the defaults for the broker and client version you run."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Per-partition lag, current offset and owning consumer for one group. Not run here (no Kafka broker was started); the table below shows the shape of the output, not captured values.",
          "source": "kafka-consumer-groups.sh --bootstrap-server broker:9092 --describe --group billing"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "You should see something like this: one row per partition. Look for one partition whose LAG dwarfs the rest (hot key), or CONSUMER-ID blank for partitions with nobody assigned (mid-rebalance).",
          "source": "GROUP    TOPIC     PARTITION  CURRENT-OFFSET  LOG-END-OFFSET  LAG   CONSUMER-ID\nbilling  invoices  0          10412           10412           0     consumer-1-...\nbilling  invoices  10         88210           91270           3060  consumer-4-..."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Adding partitions is a one-way door",
          "text": "Kafka cannot reduce a topic's partition count, and growing it remaps keys, as the output above shows, so per-key ordering breaks during the transition and per-key consumer state ends up in the wrong place. If ordering matters, create a new topic with the right count and migrate. Better still, size with headroom up front: target throughput divided by what one consumer handles, rounded up generously."
        }
      ]
    },
    {
      "id": "outbox-saga",
      "title": "Outbox, sagas and event sourcing",
      "blocks": [
        {
          "type": "p",
          "text": "The order service saves an order in Postgres and then publishes `OrderCreated` to Kafka. Sometimes the event is missing. This is the **dual-write problem**: the database and the broker are two systems with no shared transaction, so a crash between the commit and the publish leaves an order with no event. Reversing the order is no better, since you can publish an event for an order that never saved. The fix is the **transactional outbox**. In the same database transaction that writes the order, insert a row into an `outbox` table describing the event. Atomicity of that one transaction gives you both or neither. A separate relay reads unpublished rows, publishes them, and marks them published. Change data capture (Debezium tailing the write-ahead log) does the same without polling."
        },
        {
          "type": "p",
          "text": "The relay can crash after publishing and before marking, so delivery is at-least-once and consumers must be idempotent. The microservices.io pattern description makes the same point: the relay may publish more than once, so consumers track processed message ids. With several relays, `FOR UPDATE SKIP LOCKED` lets each claim a different batch, but strict per-aggregate ordering then needs extra care, such as routing rows by aggregate id. Monitor the age of the oldest unpublished row and prune published rows on a schedule."
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "Save as atomic.sql. The first transaction rolls back, and neither the order nor its event exists. The second commits, and both do. That pairing is the entire guarantee.",
          "source": "CREATE TABLE orders (id int PRIMARY KEY, total_cents int);\nCREATE TABLE outbox (id bigserial PRIMARY KEY, aggregate_id int, type text, published_at timestamptz);\n\nBEGIN;\nINSERT INTO orders VALUES (1, 4200);\nINSERT INTO outbox (aggregate_id, type) VALUES (1, 'OrderCreated');\nROLLBACK;\nSELECT (SELECT count(*) FROM orders) AS orders, (SELECT count(*) FROM outbox) AS outbox_rows;\n\nBEGIN;\nINSERT INTO orders VALUES (2, 4200);\nINSERT INTO outbox (aggregate_id, type) VALUES (2, 'OrderCreated');\nCOMMIT;\nSELECT (SELECT count(*) FROM orders) AS orders, (SELECT count(*) FROM outbox) AS outbox_rows;"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real psql output. After ROLLBACK both counts are 0; after COMMIT both are 1. Lab 2 adds the relay and crash injection.",
          "source": "CREATE TABLE\nCREATE TABLE\nBEGIN\nINSERT 0 1\nINSERT 0 1\nROLLBACK\n orders | outbox_rows \n--------+-------------\n      0 |           0\n(1 row)\nBEGIN\nINSERT 0 1\nINSERT 0 1\nCOMMIT\n orders | outbox_rows \n--------+-------------\n      1 |           1\n(1 row)"
        },
        {
          "type": "p",
          "text": "A business flow across services (reserve inventory, charge the card, book shipping) cannot use one transaction. A **saga** is a sequence of local transactions, each with a compensating action that semantically undoes it. If the charge fails, run the compensation for steps already done: release the inventory reservation. Choreography has services react to each other's events, which is decentralised but makes the flow hard to see. Orchestration puts a coordinator in charge, persisting its state, and I prefer it beyond three steps because you can see where an order is stuck. Compensations are not rollbacks: a card may need a refund, an email may already be sent. They must be idempotent and retriable, because a compensation can fail or be delivered twice. Sagas also give up isolation, so other requests can see intermediate state; design states such as `pending` for that."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as saga.py. The `World` object stands in for everything that survives a crash: each service's data and the saga log. `crash_at=n` kills the run after the n-th side effect but before it is logged, the worst window.",
          "source": "import copy\n\nclass Crash(Exception):\n    pass\n\nclass World:\n    \"\"\"Everything here survives a crash: it stands in for each service's database and the saga log.\"\"\"\n    def __init__(self):\n        self.reserved, self.charged, self.shipped = set(), set(), set()\n        self.saga_log = {}                    # order_id -> list of completed step names\n\nSTEPS = [  # (name, action, compensation)\n    (\"reserve\", lambda w, o: w.reserved.add(o), lambda w, o: w.reserved.discard(o)),\n    (\"charge\",  lambda w, o: w.charged.add(o),  lambda w, o: w.charged.discard(o)),   # refund\n    (\"ship\",    lambda w, o: w.shipped.add(o),  lambda w, o: w.shipped.discard(o)),\n]\n\ndef run(world, order, crash_at=None, ship_fails=False):\n    \"\"\"crash_at: crash after this many side effects, before the log records them (the nasty window).\"\"\"\n    done = world.saga_log.setdefault(order, [])\n    if done == [\"compensated\"]:\n        return \"compensated\"\n    effects = 0\n    for name, action, _ in STEPS:\n        if name in done:\n            continue\n        if name == \"ship\" and ship_fails:\n            return compensate(world, order)\n        action(world, order)                   # idempotent: set.add twice is harmless\n        effects += 1\n        if crash_at == effects:\n            raise Crash(f\"crashed after {name}, before logging it\")\n        done.append(name)\n    return \"completed\"\n\ndef compensate(world, order):\n    for name, _, undo in reversed(STEPS):\n        undo(world, order)                     # idempotent: discard of a missing item is harmless\n    world.saga_log[order] = [\"compensated\"]\n    return \"compensated\"\n\ndef state(w, o):\n    return f\"reserved={o in w.reserved} charged={o in w.charged} shipped={o in w.shipped}\"\n\nprint(\"-- happy path with a crash at each point, then resume --\")\nfor crash_at in (None, 1, 2, 3):\n    w = World()\n    try:\n        run(w, \"o1\", crash_at=crash_at)\n        outcome = \"no crash, completed\"\n    except Crash as e:\n        outcome = f\"{e}; resume -> {run(w, 'o1')}\"\n    print(f\"crash_at={crash_at}: {outcome:60s} {state(w, 'o1')}\")\n\nprint(\"\\n-- crash after the charge, and when the saga resumes shipping fails --\")\nw = World()\ntry:\n    run(w, \"o2\", crash_at=2, ship_fails=True)\nexcept Crash:\n    pass\nprint(\"after crash:   \", state(w, \"o2\"))\nprint(\"resume:        \", run(w, \"o2\", ship_fails=True), state(w, \"o2\"))\nprint(\"run it again:  \", run(w, \"o2\", ship_fails=True), state(w, \"o2\"))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. A crash after any of the three steps resumes to a completed order with no duplicate effects, because every action is idempotent. In the failure case, the resumed saga hits the shipping failure, runs the compensations in reverse, and a second run changes nothing.",
          "source": "-- happy path with a crash at each point, then resume --\ncrash_at=None: no crash, completed                                          reserved=True charged=True shipped=True\ncrash_at=1: crashed after reserve, before logging it; resume -> completed reserved=True charged=True shipped=True\ncrash_at=2: crashed after charge, before logging it; resume -> completed reserved=True charged=True shipped=True\ncrash_at=3: crashed after ship, before logging it; resume -> completed   reserved=True charged=True shipped=True\n\n-- crash after the charge, and when the saga resumes shipping fails --\nafter crash:    reserved=True charged=True shipped=False\nresume:         compensated reserved=False charged=False shipped=False\nrun it again:   compensated reserved=False charged=False shipped=False"
        },
        {
          "type": "p",
          "text": "**Event sourcing** is a different idea that people name-drop alongside these. Instead of storing current state, you store an append-only sequence of events as the source of truth, derive current state by folding them, and build query tables as projections. Snapshots bound replay cost. Events are immutable: you correct a mistake by appending a compensating event, and schema changes need upcasting, not edits. Publishing events to Kafka after a database update is event-driven integration, which is not the same thing. Immutability does not remove the need for idempotent consumers, since projections still see redelivery."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as eventsourcing.py. The fold, a snapshot shortcut, and a correction appended rather than an edit of event 5.",
          "source": "from dataclasses import dataclass\nfrom functools import reduce\n\n@dataclass(frozen=True)\nclass Event:\n    seq: int\n    type: str\n    amount: int = 0\n\nlog = [Event(1, \"Opened\"), Event(2, \"Deposited\", 500), Event(3, \"Withdrew\", 200),\n       Event(4, \"Deposited\", 50), Event(5, \"Withdrew\", 100)]\n\ndef apply(balance, e):\n    if e.type == \"Deposited\": return balance + e.amount\n    if e.type == \"Withdrew\":  return balance - e.amount\n    return balance\n\nstate = 0\nfor e in log:\n    state = apply(state, e)\nprint(\"fold of all events:\", state)\n\nsnapshot = (3, 300)                              # (last seq folded, balance) saved earlier\nfrom_snapshot = snapshot[1]\nfor e in (e for e in log if e.seq > snapshot[0]):\n    from_snapshot = apply(from_snapshot, e)\nprint(\"snapshot at seq 3 + replay of 4..5:\", from_snapshot)\n\nlog.append(Event(6, \"Deposited\", 90))            # seq 5 should have been 10: append a correction, never edit\nprint(\"after the correcting event:\", reduce(apply, log, 0))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Folding all events and folding from a snapshot at sequence 3 both give 250. The correcting event moves it to 340 without touching history.",
          "source": "fold of all events: 250\nsnapshot at seq 3 + replay of 4..5: 250\nafter the correcting event: 340"
        }
      ]
    },
    {
      "id": "sharding-gossip",
      "title": "Consistent hashing, replication and gossip",
      "blocks": [
        {
          "type": "p",
          "text": "Shard a cache across ten nodes with `hash(key) mod 10`, then add an eleventh. The mapping changes for almost every key: about ten out of eleven remap, nearly the whole cache misses at once, and the database behind it takes the full load. **Consistent hashing** places both nodes and keys on a ring of hash values. A key belongs to the first node clockwise from its position. Adding a node takes over only the keys between it and its predecessor, around one over N, and removing a node moves only that node's keys to its successor."
        },
        {
          "type": "p",
          "text": "With few nodes the ring is lumpy, so each physical node is placed at many points, called **virtual nodes**. That evens out load, lets you weight bigger machines with more vnodes, and spreads a failed node's load over many neighbours instead of dumping it on one. For replication, store each key on the next R distinct nodes along the ring. Hot keys still land on one node, and clients or routers must know the ring membership."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as ring.py. The lookup is `bisect_right` on the sorted vnode hashes with wraparound. It compares modulo hashing against rings with 1 and with 200 virtual nodes per server.",
          "source": "import bisect, hashlib, statistics\n\ndef h(s):\n    return int(hashlib.md5(s.encode()).hexdigest(), 16)\n\nKEYS = [f\"user:{i}\" for i in range(100_000)]\n\ndef modulo_owner(key, n):\n    return h(key) % n\n\nclass Ring:\n    def __init__(self, nodes, vnodes):\n        self.points = sorted((h(f\"{n}#{v}\"), n) for n in nodes for v in range(vnodes))\n        self.hashes = [p for p, _ in self.points]\n\n    def owner(self, key):\n        i = bisect.bisect_right(self.hashes, h(key)) % len(self.points)\n        return self.points[i][1]\n\nmoved = sum(modulo_owner(k, 10) != modulo_owner(k, 11) for k in KEYS)\nprint(f\"modulo 10 -> 11 nodes: {100 * moved / len(KEYS):.1f}% of keys move\")\n\nfor vnodes in (1, 200):\n    before = Ring([f\"n{i}\" for i in range(10)], vnodes)\n    after = Ring([f\"n{i}\" for i in range(11)], vnodes)\n    moved = sum(before.owner(k) != after.owner(k) for k in KEYS)\n    load = {}\n    for k in KEYS:\n        load[after.owner(k)] = load.get(after.owner(k), 0) + 1\n    ideal = len(KEYS) / 11\n    print(f\"ring vnodes={vnodes:3d}: {100 * moved / len(KEYS):4.1f}% move (ideal {100/11:.1f}%), \"\n          f\"busiest node {max(load.values()) / ideal:.2f}x ideal, quietest {min(load.values()) / ideal:.2f}x\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (MD5, 100,000 keys). Modulo moves 90.8% of keys. A ring with one point per node moves about the right amount but is badly unbalanced (busiest node 2.4x its fair share, quietest 0.06x). With 200 vnodes it moves 9.5%, near the ideal 9.1%, and load is within 12% above and 17% below fair.",
          "source": "modulo 10 -> 11 nodes: 90.8% of keys move\nring vnodes=  1: 12.2% move (ideal 9.1%), busiest node 2.40x ideal, quietest 0.06x\nring vnodes=200:  9.5% move (ideal 9.1%), busiest node 1.12x ideal, quietest 0.83x"
        },
        {
          "type": "p",
          "text": "Nodes also need to know who is alive without a central registry. **Gossip** has each node periodically exchange state with a few random peers, so information spreads like an epidemic: the number of rounds grows roughly with the logarithm of the cluster size, per-node traffic stays bounded, and there is no single point of failure. The cost is that views are only eventually consistent. Cassandra and Consul use gossip-style membership."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as gossip.py. Each round, every informed node tells one random peer. Twenty runs per cluster size, reporting the fastest and slowest.",
          "source": "import random\n\ndef rounds_to_converge(n, seed):\n    rnd = random.Random(seed)\n    informed = {0}\n    rounds = 0\n    while len(informed) < n:\n        for node in list(informed):\n            informed.add(rnd.randrange(n))      # each informed node tells one random peer\n        rounds += 1\n    return rounds\n\nfor n in (10, 100, 1000, 10000):\n    runs = [rounds_to_converge(n, s) for s in range(20)]\n    print(f\"n={n:5d}: {min(runs)}-{max(runs)} rounds (20 runs)\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Growing the cluster 1000x (10 to 10,000 nodes) only adds about 17 rounds, which is why gossip scales.",
          "source": "n=   10: 4-10 rounds (20 runs)\nn=  100: 10-16 rounds (20 runs)\nn= 1000: 16-21 rounds (20 runs)\nn=10000: 21-26 rounds (20 runs)"
        }
      ]
    },
    {
      "id": "ratelimit-leases",
      "title": "Rate limiting, leases and fencing tokens",
      "blocks": [
        {
          "type": "p",
          "text": "To limit an API to 100 requests per minute per user, you choose among three algorithms. A **fixed window** counter is trivial but has a boundary problem: 100 requests at the end of one minute and 100 at the start of the next gives 200 in a moment. A **sliding window log** is exact but stores a timestamp per request. A **token bucket** holds up to a capacity of tokens that refill at a steady rate; each request takes one. It allows short bursts up to the capacity while enforcing the average rate, and it needs two numbers per user. It is my default. When limited, return 429 with a `Retry-After` header and let well-behaved clients combine it with jittered backoff."
        },
        {
          "type": "p",
          "text": "Moving the state to Redis for twenty API pods introduces a classic bug: the read, the refill calculation and the write are separate round trips, so concurrent requests read the same token count and each spends it. The fix is one atomic step, usually a Lua script that also uses Redis `TIME` instead of each pod's wall clock. Decide deliberately what happens when the limiter is unreachable: for most public APIs fail open with a short timeout and a local fallback limit, and for login endpoints fail closed is reasonable. The script models the lost update with threads and a lock standing in for the atomic script."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as ratelimit.py. Part one compares fixed window and token bucket across a window boundary. Part two runs 8 threads x 25 requests against a capacity of 50, with and without the lock.",
          "source": "import threading, time\n\nclass FixedWindow:\n    def __init__(self, limit, window_s=60):\n        self.limit, self.window_s, self.counts = limit, window_s, {}\n\n    def allow(self, now):\n        window = int(now // self.window_s)\n        self.counts[window] = self.counts.get(window, 0) + 1\n        return self.counts[window] <= self.limit\n\nclass TokenBucket:\n    def __init__(self, rate_per_s, capacity):\n        self.rate, self.capacity, self.tokens, self.last = rate_per_s, capacity, float(capacity), 0.0\n\n    def allow(self, now):\n        self.tokens = min(self.capacity, self.tokens + (now - self.last) * self.rate)\n        self.last = now\n        if self.tokens >= 1:\n            self.tokens -= 1\n            return True\n        return False\n\nfw, tb = FixedWindow(100), TokenBucket(100 / 60, 100)\ndef burst(limiter, start, n=100, spread=0.05):\n    return sum(limiter.allow(start + spread * i / n) for i in range(n))\n\ntb.last = 59.9\nprint(\"burst of 100 requests at t=59.90-59.95 s:  fixed window\", burst(fw, 59.9), \"| token bucket\", burst(tb, 59.9))\nprint(\"burst of 100 requests at t=60.00-60.05 s:  fixed window\", burst(fw, 60.0), \"| token bucket\", burst(tb, 60.0))\nprint(\"-> fixed window let 200 through within a tenth of a second; the limit says 100 per minute\")\n\nclass UnsafeBucket:\n    \"\"\"Read, decide, write as separate steps, like two Redis round trips.\"\"\"\n    def __init__(self, capacity):\n        self.tokens = capacity\n\n    def allow(self):\n        have = self.tokens                          # round trip 1\n        time.sleep(0.001)                           # network\n        if have < 1:\n            return False\n        self.tokens = have - 1                      # round trip 2\n        return True\n\nclass SafeBucket(UnsafeBucket):\n    lock = threading.Lock()                         # stands in for a Lua script running atomically\n\n    def allow(self):\n        with self.lock:\n            return super().allow()\n\nfor cls in (UnsafeBucket, SafeBucket):\n    bucket, admitted = cls(50), []\n    def client():\n        for _ in range(25):\n            admitted.append(bucket.allow())\n    ts = [threading.Thread(target=client) for _ in range(8)]\n    [t.start() for t in ts]; [t.join() for t in ts]\n    print(f\"{cls.__name__:13s} capacity 50, 200 attempts, admitted {sum(admitted)}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The fixed window admitted 100 requests at 59.90 s and another 100 at 60.00 s. The bucket admitted the first burst and none of the second. Without atomicity all 200 attempts were admitted against a capacity of 50; with it exactly 50 were. The unsafe count is forced by a 1 ms sleep between read and write, so exact numbers will vary on a real system but the over-admission will not.",
          "source": "burst of 100 requests at t=59.90-59.95 s:  fixed window 100 | token bucket 100\nburst of 100 requests at t=60.00-60.05 s:  fixed window 100 | token bucket 0\n-> fixed window let 200 through within a tenth of a second; the limit says 100 per minute\nUnsafeBucket  capacity 50, 200 attempts, admitted 200\nSafeBucket    capacity 50, 200 attempts, admitted 50"
        },
        {
          "type": "p",
          "text": "The same shape of bug appears in distributed locks. Worker A takes a 30-second lock, hits a long GC pause, and the lock expires. Worker B takes it and starts writing. A wakes up still believing it owns the lock and writes too. A lease only tells a process that it owned the lock at some moment; it cannot say it still owns it at the instant of the write, because pauses, slow networks and clock jumps can fall between the check and the write. Tuning the TTL cannot fix this. Martin Kleppmann's analysis of Redlock walks through exactly this sequence."
        },
        {
          "type": "p",
          "text": "The protection has to live at the resource. A **fencing token** is a number that increases with every lock grant. The client sends it with each write, and the store remembers the highest token it has seen and rejects lower ones. This needs a source of monotonic numbers: an etcd revision, a ZooKeeper sequence node, or a database sequence. A plain Redis `SET NX PX` lock with a random value gives identity but no ordering, so treat it as an efficiency tool for avoiding duplicate work, not a correctness tool. And when you can, skip the lock entirely: a version column and `UPDATE ... WHERE version = ?` gives the same guarantee with less machinery. Lab 3 demonstrates this against Postgres."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What to take from Kleppmann",
          "text": "In his write-up of the Redlock debate, Kleppmann shows five Redis nodes granting the same lock to two clients after a stop-the-world pause, and concludes that only resource-side fencing prevents it. Treat any timeout-based lock as advisory unless the thing it protects checks a token."
        }
      ]
    },
    {
      "id": "lab-1-idempotency",
      "title": "Lab 1: Double charge, then the atomic claim",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 1 at a glance",
          "text": "About 20 minutes. Needs Docker, Python 3.12 and a free port 55499. Run end to end, with the real output shown below. Everything happens in a throwaway container and directory."
        },
        {
          "type": "p",
          "text": "Goal: reproduce the double charge with ten concurrent duplicate requests, then fix it by claiming the idempotency key with a unique constraint before doing the side effect. You will see ten charges before the fix and exactly one after."
        },
        {
          "type": "list",
          "items": [
            "Create a working directory, a virtualenv with psycopg, and a Postgres container using the setup commands below.",
            "Save the script as `code/idempotency_pg.py`. It simulates ten simultaneous retries of one payment, each in its own thread and connection, with a 50 ms sleep standing in for the card processor.",
            "Run `./venv/bin/python code/idempotency_pg.py check-then-insert` and read the count of rows in `charges`.",
            "Run `./venv/bin/python code/idempotency_pg.py claim-first` and compare.",
            "Do the Break it on purpose step below, then the cleanup."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Setup. Port 55499 avoids clashing with a Postgres you may already run. The credentials are for this throwaway container only.",
          "source": "mkdir ds-lab && cd ds-lab && mkdir code\npython3 -m venv venv && ./venv/bin/pip install \"psycopg[binary]\"\ndocker run -d --rm --name dslab-pg -p 55499:5432 \\\n  -e POSTGRES_PASSWORD=lab -e POSTGRES_DB=lab postgres:16"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The whole lab. In `check-then-insert` mode the handler reads, charges, then writes, with the card call between the check and the write. In `claim-first` mode the insert comes first and `RETURNING` tells the caller whether it won.",
          "source": "import sys, threading, time\nimport psycopg\n\nDSN = \"postgresql://postgres:lab@localhost:55499/lab\"\nMODE = sys.argv[1]                      # \"check-then-insert\" or \"claim-first\"\nKEY = \"order-1001\"\n\ndef setup():\n    with psycopg.connect(DSN, autocommit=True) as c:\n        c.execute(\"DROP TABLE IF EXISTS idempotency_keys, charges\")\n        c.execute(\"CREATE TABLE idempotency_keys (key text PRIMARY KEY, response text)\")\n        c.execute(\"CREATE TABLE charges (id serial PRIMARY KEY, key text, amount_cents int)\")\n\ndef charge_card(conn):\n    time.sleep(0.05)                    # the slow call to the payment processor\n    conn.execute(\"INSERT INTO charges (key, amount_cents) VALUES (%s, 5000)\", (KEY,))\n\ndef handler(results):\n    with psycopg.connect(DSN, autocommit=True) as c:\n        if MODE == \"check-then-insert\":\n            if c.execute(\"SELECT 1 FROM idempotency_keys WHERE key = %s\", (KEY,)).fetchone():\n                results.append(\"replayed\"); return\n            charge_card(c)\n            try:\n                c.execute(\"INSERT INTO idempotency_keys VALUES (%s, 'ok')\", (KEY,))\n                results.append(\"charged\")\n            except psycopg.errors.UniqueViolation:\n                results.append(\"charged, then key insert failed\")\n        else:\n            won = c.execute(\"INSERT INTO idempotency_keys (key) VALUES (%s) ON CONFLICT DO NOTHING RETURNING key\", (KEY,)).fetchone()\n            if not won:\n                results.append(\"duplicate rejected (409)\"); return\n            charge_card(c)\n            c.execute(\"UPDATE idempotency_keys SET response = 'ok' WHERE key = %s\", (KEY,))\n            results.append(\"charged\")\n\nsetup()\nresults = []\nthreads = [threading.Thread(target=handler, args=(results,)) for _ in range(10)]\n[t.start() for t in threads]; [t.join() for t in threads]\nwith psycopg.connect(DSN) as c:\n    n = c.execute(\"SELECT count(*) FROM charges\").fetchone()[0]\nfor outcome in sorted(set(results)):\n    print(f\"{results.count(outcome):2d} x {outcome}\")\nprint(f\"rows in charges: {n}  (customer charged {n} x $50)\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output, check-then-insert. All ten requests passed the check before any wrote the key, so the customer was charged ten times. Nine of the ten then failed to store the key, after the money had moved.",
          "source": " 1 x charged\n 9 x charged, then key insert failed\nrows in charges: 10  (customer charged 10 x $50)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output, claim-first. One request won the claim and charged; nine were rejected as duplicates.",
          "source": " 1 x charged\n 9 x duplicate rejected (409)\nrows in charges: 1  (customer charged 1 x $50)"
        },
        {
          "type": "p",
          "text": "Break it on purpose: in `claim-first` mode, change the handler so the loser path also calls `charge_card(c)` before returning (simulating a developer who thinks a duplicate should still try the charge, just in case). Run it again. The charge count now equals the number of requests, whatever the constraint says, because the constraint only guards the key row, not the side effect. Symptom: many charges but one key row. Cause: the side effect is not gated on the claim result. Fix: only the caller whose insert returned a row may perform the side effect."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup. Removes the container and the working directory.",
          "source": "docker rm -f dslab-pg\ncd .. && rm -r ds-lab"
        }
      ]
    },
    {
      "id": "lab-2-outbox",
      "title": "Lab 2: Outbox, relay crash and consumer dedupe",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 2 at a glance",
          "text": "About 25 minutes. Reuses the Postgres container and virtualenv from Lab 1 (run its setup again if you cleaned up). Run end to end, real output below."
        },
        {
          "type": "p",
          "text": "Goal: see the dual-write loss, then see the outbox fix it, then see the price (duplicate deliveries) and the consumer-side dedupe that pays it. The broker is a Python list, so the lab isolates the database behaviour."
        },
        {
          "type": "list",
          "items": [
            "Save the script as `code/outbox_pg.py`. Read `create_order_dual_write`, `create_order_outbox`, `relay_once` and `consume` before running.",
            "Run `./venv/bin/python code/outbox_pg.py`.",
            "Find the dual-write result: one order row, zero events on the broker.",
            "Find the relay crash: two events published but two outbox rows still unpublished, because the relay died before marking them.",
            "After the restart, count events on the broker (four, two of them duplicates) and `stock_reserved` rows (two).",
            "Do the Break it on purpose step, then clean up."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The `with c.transaction()` block in `create_order_outbox` is the atomic pair. `relay_once` raises after publishing and before the UPDATE, which rolls back the claim so the rows are published again on restart.",
          "source": "import psycopg\n\nDSN = \"postgresql://postgres:lab@localhost:55499/lab\"\nbroker = []                                   # stands in for Kafka: an append-only list\n\nclass Crash(Exception):\n    pass\n\ndef setup(c):\n    c.execute(\"DROP TABLE IF EXISTS orders, outbox, processed_messages, stock_reserved\")\n    c.execute(\"CREATE TABLE orders (id int PRIMARY KEY, total_cents int)\")\n    c.execute(\"CREATE TABLE outbox (id bigserial PRIMARY KEY, aggregate_id int, type text, published_at timestamptz)\")\n    c.execute(\"CREATE TABLE processed_messages (message_id bigint PRIMARY KEY)\")\n    c.execute(\"CREATE TABLE stock_reserved (order_id int, n int)\")\n\ndef create_order_dual_write(c, order_id, crash):\n    c.execute(\"INSERT INTO orders VALUES (%s, 4200)\", (order_id,))\n    if crash:\n        raise Crash(\"process killed between the commit and the publish\")\n    broker.append((\"OrderCreated\", order_id))\n\ndef create_order_outbox(c, order_id):\n    with c.transaction():\n        c.execute(\"INSERT INTO orders VALUES (%s, 4200)\", (order_id,))\n        c.execute(\"INSERT INTO outbox (aggregate_id, type) VALUES (%s, 'OrderCreated')\", (order_id,))\n\ndef relay_once(c, crash_before_mark=False):\n    with c.transaction():\n        rows = c.execute(\"\"\"SELECT id, aggregate_id, type FROM outbox WHERE published_at IS NULL\n                            ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED\"\"\").fetchall()\n        for msg_id, agg, typ in rows:\n            broker.append((msg_id, typ, agg))\n        if crash_before_mark:\n            raise Crash(\"relay killed after publishing, before marking\")\n        c.execute(\"UPDATE outbox SET published_at = now() WHERE id = ANY(%s)\", ([r[0] for r in rows],))\n\ndef consume(c, message):\n    msg_id, _, order_id = message\n    with c.transaction():\n        first = c.execute(\"INSERT INTO processed_messages VALUES (%s) ON CONFLICT DO NOTHING RETURNING 1\", (msg_id,)).fetchone()\n        if first:\n            c.execute(\"INSERT INTO stock_reserved VALUES (%s, 1)\", (order_id,))\n\nwith psycopg.connect(DSN, autocommit=True) as c:\n    setup(c)\n    print(\"-- dual write, crash between commit and publish --\")\n    try:\n        create_order_dual_write(c, 1, crash=True)\n    except Crash as e:\n        print(\"crash:\", e)\n    print(\"orders rows:\", c.execute(\"SELECT count(*) FROM orders\").fetchone()[0], \"| events on broker:\", len(broker))\n\n    print(\"\\n-- outbox, relay crashes after publishing --\")\n    create_order_outbox(c, 2)\n    create_order_outbox(c, 3)\n    try:\n        relay_once(c, crash_before_mark=True)\n    except Crash as e:\n        print(\"crash:\", e)\n    print(\"events on broker:\", len(broker), \"| unpublished outbox rows:\", c.execute(\"SELECT count(*) FROM outbox WHERE published_at IS NULL\").fetchone()[0])\n    relay_once(c)\n    print(f\"after relay restart, events on broker: {len(broker)} (duplicates: {len(broker) - len(set(broker))})\")\n    for m in broker:\n        consume(c, m)\n    print(\"stock_reserved rows:\", c.execute(\"SELECT count(*) FROM stock_reserved\").fetchone()[0], \"(2 orders were created through the outbox)\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. No order is lost and no event is lost, but each event is delivered twice. The consumer's `ON CONFLICT DO NOTHING RETURNING 1` made the stock effect happen once per order.",
          "source": "-- dual write, crash between commit and publish --\ncrash: process killed between the commit and the publish\norders rows: 1 | events on broker: 0\n\n-- outbox, relay crashes after publishing --\ncrash: relay killed after publishing, before marking\nevents on broker: 2 | unpublished outbox rows: 2\nafter relay restart, events on broker: 4 (duplicates: 2)\nstock_reserved rows: 2 (2 orders were created through the outbox)"
        },
        {
          "type": "p",
          "text": "Break it on purpose: in `consume`, replace `if first:` with `if True:` so the dedupe record is written but never checked. Run the script again. The broker still shows four events, but now `stock_reserved` has four rows: every order reserved stock twice. Symptom: inventory drifts down with no matching orders. Cause: at-least-once delivery met a consumer that was not idempotent. Fix: gate the effect on the result of the dedupe insert, in the same transaction."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output with the check disabled (last two lines). Same deliveries, double effect.",
          "source": "after relay restart, events on broker: 4 (duplicates: 2)\nstock_reserved rows: 4 (2 orders were created through the outbox)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "docker rm -f dslab-pg"
        }
      ]
    },
    {
      "id": "lab-3-fencing",
      "title": "Lab 3: A paused worker and the fencing token",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 3 at a glance",
          "text": "About 15 minutes. Same container and virtualenv as Lab 1. Run end to end, real output below."
        },
        {
          "type": "p",
          "text": "Goal: reproduce the stale-lock-holder overwrite without fencing, then block it with a token checked by the database. The pause is a `sleep` longer than the lease TTL; the token comes from a Postgres sequence."
        },
        {
          "type": "list",
          "items": [
            "Save the script as `code/fencing_pg.py`. Note `acquire` hands out a lease only if none is live and returns `nextval` of a sequence as the token.",
            "Run `./venv/bin/python code/fencing_pg.py unfenced`. Find the final row and see whose result survived.",
            "Run `./venv/bin/python code/fencing_pg.py fenced` and compare the `row updated` count on A's write.",
            "Read the `UPDATE` in `write` for both modes and spot the single extra predicate.",
            "Do the Break it on purpose step, then clean up."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The only difference between the two modes is `AND fence < %s` on the update. The store, not the client, decides which holder is current.",
          "source": "import sys, time\nimport psycopg\n\nDSN = \"postgresql://postgres:lab@localhost:55499/lab\"\nFENCED = sys.argv[1] == \"fenced\"\nLEASE_S = 1.0\n\nwith psycopg.connect(DSN, autocommit=True) as c:\n    c.execute(\"DROP TABLE IF EXISTS job_state, lease; DROP SEQUENCE IF EXISTS fence_seq\")\n    c.execute(\"CREATE SEQUENCE fence_seq\")\n    c.execute(\"CREATE TABLE lease (name text PRIMARY KEY, holder text, expires_at timestamptz)\")\n    c.execute(\"CREATE TABLE job_state (job_id int PRIMARY KEY, result text, fence bigint NOT NULL DEFAULT 0)\")\n    c.execute(\"INSERT INTO job_state (job_id) VALUES (1)\")\n\n    def acquire(holder):\n        row = c.execute(\"\"\"INSERT INTO lease AS l (name, holder, expires_at) VALUES ('job-1', %s, now() + make_interval(secs => %s))\n                           ON CONFLICT (name) DO UPDATE SET holder = EXCLUDED.holder, expires_at = EXCLUDED.expires_at\n                           WHERE l.expires_at < now() RETURNING holder\"\"\", (holder, LEASE_S)).fetchone()\n        return c.execute(\"SELECT nextval('fence_seq')\").fetchone()[0] if row else None\n\n    def write(holder, token, result):\n        if FENCED:\n            cur = c.execute(\"UPDATE job_state SET result = %s, fence = %s WHERE job_id = 1 AND fence < %s\", (result, token, token))\n        else:\n            cur = c.execute(\"UPDATE job_state SET result = %s, fence = %s WHERE job_id = 1\", (result, token))\n        print(f\"{holder} writes {result!r} with token {token}: {cur.rowcount} row updated\")\n\n    token_a = acquire(\"A\")\n    print(\"A holds the lease, token\", token_a, \"... then A freezes (GC pause) past the lease TTL\")\n    time.sleep(LEASE_S + 0.3)\n    token_b = acquire(\"B\")\n    print(\"B acquires the expired lease, token\", token_b)\n    write(\"B\", token_b, \"result-from-B\")\n    print(\"A wakes up, still believing it holds the lock\")\n    write(\"A\", token_a, \"result-from-A\")\n    print(\"final row:\", c.execute(\"SELECT result, fence FROM job_state\").fetchone())"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output, unfenced. A, which lost its lease, overwrote B's newer result.",
          "source": "A holds the lease, token 1 ... then A freezes (GC pause) past the lease TTL\nB acquires the expired lease, token 2\nB writes 'result-from-B' with token 2: 1 row updated\nA wakes up, still believing it holds the lock\nA writes 'result-from-A' with token 1: 1 row updated\nfinal row: ('result-from-A', 1)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output, fenced. A's write updated 0 rows and B's result stands.",
          "source": "A holds the lease, token 1 ... then A freezes (GC pause) past the lease TTL\nB acquires the expired lease, token 2\nB writes 'result-from-B' with token 2: 1 row updated\nA wakes up, still believing it holds the lock\nA writes 'result-from-A' with token 1: 0 row updated\nfinal row: ('result-from-B', 2)"
        },
        {
          "type": "p",
          "text": "Break it on purpose: in fenced mode, generate A's token at the moment it writes instead of at acquisition, for example by calling `nextval('fence_seq')` inside `write`. Run it again. A now receives a token larger than B's and its stale write is accepted, because the token no longer reflects the order of lock grants. Symptom: fencing enabled but stale overwrite still happens. Cause: the token was not issued by the lock service at grant time. Fix: the token must travel with the grant and be sent unchanged."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "docker rm -f dslab-pg"
        }
      ]
    },
    {
      "id": "lab-4-retry-storm",
      "title": "Lab 4: Retry storm in a simulator",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 4 at a glance",
          "text": "About 20 minutes. Python 3.12 only, no containers. Run end to end; the simulation is seeded so your output should match exactly."
        },
        {
          "type": "p",
          "text": "Goal: watch immediate retries, jittered retries and a retry budget respond to a five-tick capacity collapse. The server serves 100 requests per tick, offered load is 90 new requests per tick, and capacity drops to 20 for ticks 10 to 14. Rejected requests retry up to six attempts depending on policy."
        },
        {
          "type": "list",
          "items": [
            "Save the script as `retry_storm.py` and run `python3 retry_storm.py`.",
            "Read the four rows. Compare peak offered load (the worst tick) with the baseline of 90.",
            "Read `gave up`: requests that exhausted retries. Read `overload ends at tick`: when offered load last exceeded capacity.",
            "Do the Break it on purpose step: raise `BASE_LOAD` and run again.",
            "Compare the retry multiplication line at the bottom to your own architecture's layer count."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Each policy decides when a rejected request returns. The budget variant allows only 9 retries per tick, 10% of the new-request rate.",
          "source": "import random\n\nBASE_LOAD = 90          # new requests per tick (90% utilisation)\nCAPACITY = 100          # requests the server finishes per tick\nBLIP = range(10, 15)    # five ticks where capacity collapses to 20\nTICKS = 80\nMAX_ATTEMPTS = 6\n\ndef full_jitter(attempt, base=2, cap=16):\n    return 1 + random.randint(0, min(cap, base * 2 ** attempt))\n\ndef simulate(policy, seed=1):\n    random.seed(seed)\n    retries_due = {}\n    gave_up = attempts_sent = peak = recovered_at = 0\n    for tick in range(TICKS):\n        offered = [1] * BASE_LOAD + retries_due.pop(tick, [])\n        capacity = 20 if tick in BLIP else CAPACITY\n        random.shuffle(offered)\n        rejected = offered[capacity:]\n        attempts_sent += len(offered)\n        peak = max(peak, len(offered))\n        if tick >= BLIP.stop and len(offered) > CAPACITY:\n            recovered_at = tick + 1\n        budget = BASE_LOAD // 10            # retry budget: 10% of the new-request rate\n        for attempt in rejected:\n            if policy == \"none\" or attempt >= MAX_ATTEMPTS:\n                gave_up += 1\n            elif policy == \"immediate\":\n                retries_due.setdefault(tick + 1, []).append(attempt + 1)\n            elif policy == \"jitter\":\n                retries_due.setdefault(tick + full_jitter(attempt), []).append(attempt + 1)\n            elif budget > 0:                # jitter + budget\n                budget -= 1\n                retries_due.setdefault(tick + full_jitter(attempt), []).append(attempt + 1)\n            else:\n                gave_up += 1\n    return gave_up, attempts_sent, peak, recovered_at\n\nprint(f\"{'policy':14s} {'gave up':>8s} {'attempts':>9s} {'peak offered':>13s} {'overload ends at tick':>22s}\")\nfor policy in (\"none\", \"immediate\", \"jitter\", \"jitter+budget\"):\n    gave_up, attempts, peak, ends = simulate(policy)\n    print(f\"{policy:14s} {gave_up:8d} {attempts:9d} {peak:13d} {ends:22d}\")\n\nlayers, attempts = 3, 3\nprint(f\"\\nattempts reaching the database per user request: {attempts}**{layers} = {attempts ** layers}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (seed 1). Immediate retries peak at 440 offered requests per tick against capacity 100, almost five times the real load. Full jitter peaks at 202 and rescues every request, but overload lasts longer because retries are spread out rather than gone. The budget caps the peak near 101 and ends the overload fastest, at the price of 322 requests given up.",
          "source": "policy          gave up  attempts  peak offered  overload ends at tick\nnone                350      7200            90                      0\nimmediate           167     10284           440                     33\njitter                0      8904           202                     47\njitter+budget       322      7246           101                     17\n\nattempts reaching the database per user request: 3**3 = 27"
        },
        {
          "type": "p",
          "text": "Break it on purpose: change `BASE_LOAD = 90` to `98` so the system has almost no headroom, and rerun. Symptom: with immediate retries or jitter alone, offered load is still above capacity at tick 77 or 80, when the simulation ends, long after the five-tick blip. Cause: with only 2 spare slots per tick the backlog of retries cannot drain while new requests keep arriving, so the failure sustains itself. Fix: the budget row, which recovers at tick 27 by refusing to add load, plus capacity headroom and load shedding."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output with BASE_LOAD = 98 (first five lines). Two policies never recover within the 80 ticks.",
          "source": "policy          gave up  attempts  peak offered  overload ends at tick\nnone                390      7840            98                      0\nimmediate           264     14177           488                     77\njitter               27     12601           203                     80\njitter+budget       361      7935           108                     27"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run command and cleanup. Nothing else to remove.",
          "source": "python3 retry_storm.py\nrm retry_storm.py"
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting",
      "blocks": [
        {
          "type": "p",
          "text": "Four scenarios in the shape you meet them on call. The commands are standard tools run against your own systems; the outputs described are what you should expect to see, not captured transcripts."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 1: Users see a 404 right after creating a post",
          "text": "Symptom: 201 on create, 404 on the redirect, fine on reload, rate varies through the day. First commands: on the primary run `SELECT application_name, replay_lag FROM pg_stat_replication;`, then check which backend the GET handler used (a log field or response header), then look at replication lag on the replica with `SELECT now() - pg_last_xact_replay_timestamp();`. You should see lag of hundreds of milliseconds or more, and the failing GETs are the ones that went to a replica. Root cause: reads after a write are sent to an asynchronous replica. Fix: route a session's reads to the primary for a short window, or use a position token. Prevention: a metric for read-after-write misses and an alert on replication lag percentiles."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 2: Consumer lag grows and the group rebalances every few minutes",
          "text": "Symptom: lag climbs, logs show a rebalance every few minutes. First commands: `kafka-consumer-groups.sh --bootstrap-server broker:9092 --describe --group billing` for per-partition lag and owners, a grep of consumer logs for the max poll interval warning, and a timing histogram of your handler. If lag is even across partitions and handler p99 is near the poll interval, the handler is too slow for the batch size; if one partition dominates, check for a hot key or a poison message. Root cause: gaps between `poll()` calls exceed `max.poll.interval.ms`, so the consumer is evicted and work is redelivered. Fix: smaller `max.poll.records`, faster handler, longer interval if justified, static membership for deploys. Prevention: alert on lag trend and time since last commit."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 3: Orders exist but downstream never heard about them",
          "text": "Symptom: support finds orders with no shipment. First commands: `SELECT count(*), min(created_at) FROM outbox WHERE published_at IS NULL;` (if your outbox has a created_at column), check the relay's process list or pod status, and search relay logs for publish errors. A growing unpublished count with an old minimum means the relay is stopped or failing; zero unpublished rows with missing downstream effects points to the consumer or to a code path that writes orders without writing to the outbox. Root cause is either relay failure or a dual-write path someone added later. Fix: restart or repair the relay and route every order write through the transactional function. Prevention: alert on the age of the oldest unpublished row."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 4: A dependency is slow and unrelated endpoints time out",
          "text": "Symptom: /search times out though it never calls payments, which is slow. First commands: check in-flight request counts per outbound client in metrics, `ss -tn state established | wc -l` on a pod to see connection counts, and a thread or task dump to see where workers wait. You should see most workers parked in the payments call. Root cause: a shared pool with no bulkhead and a missing or very long timeout. Fix: set a timeout from payments' latency percentiles, add a bounded semaphore for payments, and shed with 503 when it is full. Prevention: a load test that makes one dependency slow and checks that unrelated endpoints stay fast."
        },
        {
          "type": "p",
          "text": "This guide does not cover Paxos variants beyond Raft's ideas, CRDTs, distributed transactions with two-phase commit in depth, Kafka transactions and exactly-once producer semantics, or the operational details of running etcd, ZooKeeper or Kafka clusters. It also uses simulations for clocks, Raft, gossip and hashing; they model the arithmetic and the safety argument, not the full protocols, and you should not copy them into production."
        },
        {
          "type": "p",
          "text": "To go deeper, read the Raft paper end to end, then implement the leader election and log replication from its figure 2 in a language you like. Read Kleppmann's Designing Data-Intensive Applications chapters on replication, consistency and consensus. Then take Lab 2 and Lab 3 and rebuild them against a real broker and a real etcd, and make each fail in ways the simulations here cannot."
        },
        {
          "type": "list",
          "items": [
            "Re-run Lab 1 with 100 threads and a real network hop between app and database, and chart the number of 409 responses.",
            "Extend `saga.py` with a compensation that itself fails half the time, and add retry with backoff.",
            "Start a three-node Postgres or etcd setup in Docker, partition it with `docker network disconnect`, and observe what each node does."
          ]
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "AWS Builders' Library: Timeouts, retries and backoff with jitter",
      "url": "https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter",
      "note": "Opened. Source for retry amplification across layers (the 243x example), single-layer retries and the local token-bucket retry limit added to the AWS SDK in 2016."
    },
    {
      "title": "Google SRE book: Addressing Cascading Failures",
      "url": "https://sre.google/sre-book/addressing-cascading-failures/",
      "note": "Opened. Randomized exponential backoff, retry budgets, load shedding definition, deadlines versus mean latency."
    },
    {
      "title": "Stripe API reference: Idempotent requests",
      "url": "https://docs.stripe.com/api/idempotent_requests",
      "note": "Opened. Key length, 24-hour expiry for API v1, saved response replay, parameter mismatch error."
    },
    {
      "title": "Martin Kleppmann: How to do distributed locking",
      "url": "https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html",
      "note": "Opened. Process-pause example and fencing tokens."
    },
    {
      "title": "Amazon SQS visibility timeout",
      "url": "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html",
      "note": "Opened. 30-second default, 12-hour maximum, dead-letter queue guidance, FIFO message groups."
    },
    {
      "title": "microservices.io: Transactional outbox",
      "url": "https://microservices.io/patterns/data/transactional-outbox.html",
      "note": "Opened. Problem statement, duplicate publishing by the relay, idempotent consumers."
    },
    {
      "title": "Ongaro and Ousterhout: In Search of an Understandable Consensus Algorithm (extended version)",
      "url": "https://raft.github.io/raft.pdf",
      "note": "Opened (text extracted from the PDF). Election timeout recommendation of 150 to 300 ms, terms, randomized timeouts."
    },
    {
      "title": "PostgreSQL 16 docs: SELECT, the locking clause",
      "url": "https://www.postgresql.org/docs/16/sql-select.html",
      "note": "Opened. SKIP LOCKED suits queue-like tables but gives an inconsistent view of the data."
    },
    {
      "title": "Apache Kafka source: ConsumerConfig.java",
      "url": "https://github.com/apache/kafka/blob/trunk/clients/src/main/java/org/apache/kafka/clients/consumer/ConsumerConfig.java",
      "note": "Read from the trunk branch via raw.githubusercontent.com. max.poll.interval.ms default 300000, max.poll.records default 500. The BuiltInPartitioner in the same repo computes murmur2(key) modulo the partition count. The docs site could not be fetched, so check defaults against your version."
    }
  ]
}
