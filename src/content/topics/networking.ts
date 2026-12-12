import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'networking',
  number: 2,
  title: 'Networking',
  tier: 'Tier 1 · Foundations',
  emoji: '🌐',
  blurb: 'TCP, DNS, TLS, HTTP, load balancers, VPCs.',
  chains: [
    // ───────────────────────── A. TIME_WAIT ─────────────────────────
    {
      id: 'net-timewait',
      title: 'TIME_WAIT and ephemeral port exhaustion',
      level: 'warmup',
      setup:
        "You're interviewing for a backend platform role. The interviewer opens with a service that starts failing connections under load even though CPU and memory look fine.",
      steps: [
        {
          id: 'net-timewait-1',
          kind: 'open',
          interviewer:
            "A checkout service calls an internal pricing API about 3,000 times a second. Under load it starts throwing 'cannot assign requested address', and ss shows tens of thousands of sockets in TIME_WAIT. Walk me through what is happening and how you would fix it.",
          modelAnswer:
            "TCP closes with a FIN from each side. The side that closes first, the active closer, ends in TIME_WAIT for twice the maximum segment lifetime, about 60 seconds on Linux. It exists so that delayed packets from the old connection can't be mistaken for a new one on the same four-tuple, and so the last ACK can be retransmitted if it was lost.\n\nMy guess is that the service opens a fresh connection per request and closes it itself. Each connection pins one local ephemeral port for a minute, and the default range is roughly 28,000 ports. At 3,000 new connections per second to one destination IP and port, we burn through the range in about ten seconds and bind fails.\n\nThe real fix is **connection reuse**: keep-alive and a pooled HTTP client, so we open dozens of connections instead of thousands per second. Widening `ip_local_port_range` or spreading across more destination IPs only buys headroom. I would avoid `tcp_tw_recycle`, which was removed because it broke clients behind NAT. To verify, I'd watch the TIME_WAIT count from `ss -s` and the connection rate before and after.",
          keyPoints: [
            'TIME_WAIT sits on the side that closes first, for about 60 seconds on Linux',
            'Explains why it exists: stray segments and a lost final ACK',
            'Per-request connections pin ephemeral ports and exhaust the range',
            'Primary fix is keep-alive and connection pooling, not sysctl tuning',
            'Warns against tcp_tw_recycle or treating TIME_WAIT as a bug',
          ],
          code: {
            lang: 'bash',
            caption: 'Count TIME_WAIT sockets per destination and check the port range.',
            source:
              "ss -tan state time-wait | awk 'NR>1 {print $4}' | sort | uniq -c | sort -rn | head\ncat /proc/sys/net/ipv4/ip_local_port_range",
          },
        },
        {
          id: 'net-timewait-2',
          kind: 'mcq',
          bridge: "Good, you went straight to connection reuse. Let me check the underlying rule.",
          interviewer: 'Which end of a TCP connection is left holding the socket in TIME_WAIT?',
          options: [
            {
              text: 'Always the server, because it owns the listening port',
              why: 'The listening port is irrelevant. A server that closes first holds TIME_WAIT, but a client that closes first holds it instead.',
            },
            {
              text: 'Always the client, because it picked the ephemeral port',
              why: 'Clients often end up there because they close first, but this is a consequence of who closes, not a rule about roles.',
            },
            {
              text: 'Whichever side sends the first FIN (the active closer)',
              why: 'Correct. The active closer receives the peer FIN last and must linger to re-ACK it if needed, so it holds TIME_WAIT.',
            },
            {
              text: 'Both sides, for the same duration',
              why: 'Only the active closer enters TIME_WAIT. The passive closer goes through CLOSE_WAIT and LAST_ACK and then frees its socket.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'net-timewait-3',
          kind: 'code-fill',
          bridge: 'Right. Now show me the two commands you would run on the box to confirm the diagnosis.',
          interviewer: 'Fill in the blanks to count sockets in TIME_WAIT and to read the ephemeral port range sysctl.',
          lang: 'bash',
          template: 'ss -tan state ___ | wc -l\nsysctl net.ipv4.___',
          blanks: [['time-wait', 'timewait', 'time_wait'], ['ip_local_port_range']],
          explanation:
            'ss accepts a state filter, and time-wait is the keyword for it. The ephemeral range lives in net.ipv4.ip_local_port_range as a low and high port. Comparing the TIME_WAIT count to the size of that range tells you how close you are to exhaustion.',
        },
        {
          id: 'net-timewait-4',
          kind: 'code-bug',
          bridge: "Confirmed. Here is the client code the team wrote. Find the line causing the churn.",
          interviewer: 'This Node helper is called for every price lookup. Which line creates the connection churn you just diagnosed?',
          code: {
            lang: 'typescript',
            source:
              "import https from 'node:https'\n\nexport function getPrice(sku: string): Promise<string> {\n  return new Promise((resolve, reject) => {\n    const agent = new https.Agent({ keepAlive: false })\n    https.get('https://pricing.internal/v1/' + sku, { agent }, (res) => {\n      let body = ''\n      res.on('data', (c) => (body += c))\n      res.on('end', () => resolve(body))\n    }).on('error', reject)\n  })\n}",
          },
          bugLines: [5],
          explanation:
            'A new Agent with keepAlive false is built on every call, so each lookup opens and closes its own TCP connection and leaves a TIME_WAIT behind. The agent should be created once at module level with keepAlive true and a bounded maxSockets, so connections are pooled and reused.',
          fixedSource:
            "import https from 'node:https'\n\nconst agent = new https.Agent({ keepAlive: true, maxSockets: 50 })\n\nexport function getPrice(sku: string): Promise<string> {\n  return new Promise((resolve, reject) => {\n    https.get('https://pricing.internal/v1/' + sku, { agent }, (res) => {\n      let body = ''\n      res.on('data', (c) => (body += c))\n      res.on('end', () => resolve(body))\n    }).on('error', reject)\n  })\n}",
        },
      ],
      takeaway:
        'TIME_WAIT is normal and sits on the active closer. A pile of them means you are opening too many short-lived connections, so pool and reuse rather than tune the kernel.',
    },

    // ───────────────────────── B. Congestion control ─────────────────────────
    {
      id: 'net-congestion',
      title: 'Slow start, retransmits and congestion control',
      level: 'deep',
      setup:
        "The interviewer is a senior network engineer. They want to see whether you understand why a TCP connection's throughput depends on its age and on packet loss.",
      steps: [
        {
          id: 'net-congestion-1',
          kind: 'open',
          interviewer:
            'Your team copies 50 MB artifacts between regions over a fresh TCP connection each time, with about 80 ms round-trip time, and transfers are far slower than the link capacity. Explain why, and what you would change.',
          modelAnswer:
            "TCP doesn't know the path capacity, so it probes. A new connection starts with a small congestion window, historically 10 segments, and in **slow start** it roughly doubles the window every round trip until it hits a threshold or sees loss. After that it grows linearly. With 80 ms RTT every doubling costs 80 ms, so a short transfer on a fresh connection spends most of its life ramping up and never reaches line rate.\n\nThroughput is also bounded by window divided by RTT. If the receive window or socket buffers are small, a high-latency link stays underused even with no loss, which is the bandwidth-delay product problem.\n\nMy changes would be: **reuse warm connections** with keep-alive or HTTP/2, so cwnd is already grown; use parallel streams or ranged requests for big objects; and check buffer sizes and window scaling. If loss is the issue, I'd consider BBR instead of loss-based CUBIC. I'd measure with `ss -ti` for cwnd, rtt and retransmits, and compare transfer time on cold and warm connections before touching any sysctl.",
          keyPoints: [
            'Slow start grows cwnd exponentially per round trip, then linearly',
            'Fresh short connections never reach full rate on high-RTT paths',
            'Throughput is bounded by window over RTT (bandwidth-delay product)',
            'Fix by reusing connections, parallelism, and checking buffers',
            'Measures with ss -ti before and after',
          ],
          code: {
            lang: 'bash',
            caption: 'Inspect the live congestion window, RTT and retransmit counters for a destination.',
            source: 'ss -tin dst 10.20.0.15 | grep -E "cwnd|rtt|retrans"',
          },
        },
        {
          id: 'net-congestion-2',
          kind: 'mcq',
          bridge: 'Yes, that matches what I see in practice. Now how does TCP react when it does lose packets?',
          interviewer:
            'A sender detects loss in two different ways. Which one is the more severe signal, causing the congestion window to collapse and slow start to restart?',
          options: [
            {
              text: 'Three duplicate ACKs',
              why: 'Duplicate ACKs show later segments are still arriving, so the network is mostly working. The sender fast-retransmits and typically only reduces cwnd rather than restarting from one segment.',
            },
            {
              text: 'A retransmission timeout (RTO) with no ACK at all',
              why: 'Correct. Total silence suggests heavy loss or a stalled path, so the sender retransmits and drops cwnd to its minimum, then re-enters slow start.',
            },
            {
              text: 'An ECN congestion mark on a packet',
              why: 'ECN is an early warning from a router that has queued packets without dropping them. Senders reduce their rate in response, but nothing has been lost.',
            },
            {
              text: 'Receiving a zero-length ACK',
              why: 'A plain ACK carrying no data is normal traffic and signals nothing about congestion. A zero receive window would be flow control, a different mechanism.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'net-congestion-3',
          kind: 'oneword',
          bridge: 'Exactly. One more name I want to hear from you.',
          interviewer:
            "Name the Google-developed congestion control algorithm that estimates bottleneck bandwidth and round-trip time instead of treating packet loss as its main signal.",
          accepted: ['bbr', 'tcp bbr'],
          explanation:
            'BBR models the path by estimating bottleneck bandwidth and minimum RTT, so it can sustain throughput on lossy or long-haul links where loss-based algorithms like CUBIC back off too aggressively. It is selectable on Linux via net.ipv4.tcp_congestion_control.',
        },
        {
          id: 'net-congestion-4',
          kind: 'code-fill',
          bridge: 'Good. Last, show me how you would look at it on a Linux host.',
          interviewer: 'Fill in the blanks to show per-socket TCP internals for one peer, and to read which congestion control algorithm is active.',
          lang: 'bash',
          template: 'ss -tn ___ dst 10.20.0.15\nsysctl net.ipv4.___',
          blanks: [['-i', 'i', '-ti', '-tni'], ['tcp_congestion_control']],
          explanation:
            'ss -i prints per-socket TCP internals such as cwnd, rtt, retrans and the algorithm in use. The active algorithm is in net.ipv4.tcp_congestion_control, while tcp_available_congestion_control lists what the kernel has loaded.',
        },
      ],
      takeaway:
        'Throughput on a TCP connection is earned over time through slow start and lost to retransmits, so warm, reused connections and sensible buffers usually matter more than any single sysctl.',
    },

    // ───────────────────────── C. Nagle / delayed ACK / UDP ─────────────────────────
    {
      id: 'net-nagle',
      title: 'Nagle, delayed ACK and when to pick UDP',
      level: 'deep',
      setup:
        "A latency-sensitive RPC service shows a suspicious 40 ms floor on some calls. The interviewer wants to see if you recognise the classic cause.",
      steps: [
        {
          id: 'net-nagle-1',
          kind: 'open',
          interviewer:
            "An internal RPC client sends a small header and then a small body in two separate writes. Median latency is 1 ms, but a chunk of calls take almost exactly 40 ms. What's going on?",
          modelAnswer:
            "That is the Nagle plus delayed-ACK interaction. Nagle's algorithm says that while there is unacknowledged data in flight, a sender holds back further small segments until the ACK arrives or it has a full segment, to avoid flooding the network with tiny packets. On the receiving side, delayed ACK waits briefly, around 40 ms on Linux, hoping to piggyback the ACK on response data.\n\nThe header write goes out immediately. The body write is small and the header is unacknowledged, so Nagle holds it. The server hasn't got a full request, so it has nothing to respond with and sits on the delayed ACK. Each side waits for the other until the ACK timer fires. That's the 40 ms.\n\nFixes, in order: **coalesce the header and body into one write**, or use `writev`, so there's nothing to hold back. Then set `TCP_NODELAY` on latency-sensitive sockets. Most RPC and HTTP libraries do this by default. I'd confirm with a packet capture showing the gap between the two segments and the ACK.",
          keyPoints: [
            'Nagle holds small writes while earlier data is unacknowledged',
            'Delayed ACK on the receiver waits around 40 ms hoping to piggyback',
            'Two small writes plus a waiting peer produces a fixed stall',
            'Fix by coalescing writes and setting TCP_NODELAY',
            'Confirms with a packet capture',
          ],
        },
        {
          id: 'net-nagle-2',
          kind: 'code-bug',
          bridge: 'Right. Here is the client wrapper the team shipped to fix it, and the latency is unchanged. Why?',
          interviewer: 'The engineer says they disabled Nagle in this helper, but the 40 ms stalls are still there. Which line is wrong?',
          code: {
            lang: 'python',
            source:
              "import socket\n\ndef open_rpc(host: str, port: int) -> socket.socket:\n    s = socket.create_connection((host, port))\n    s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 0)\n    return s\n\ndef call(s: socket.socket, header: bytes, body: bytes) -> bytes:\n    s.sendall(header)\n    s.sendall(body)\n    return s.recv(4096)",
          },
          bugLines: [5],
          explanation:
            'TCP_NODELAY set to 0 leaves Nagle enabled. It needs to be 1 to disable the algorithm. The two sends could also be combined into one sendall(header + body), which avoids tiny packets regardless of the option.',
          fixedSource:
            "import socket\n\ndef open_rpc(host: str, port: int) -> socket.socket:\n    s = socket.create_connection((host, port))\n    s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)\n    return s\n\ndef call(s: socket.socket, header: bytes, body: bytes) -> bytes:\n    s.sendall(header + body)\n    return s.recv(4096)",
        },
        {
          id: 'net-nagle-3',
          kind: 'mcq',
          bridge: 'Correct. Different angle: sometimes TCP itself is the wrong tool.',
          interviewer: 'Which of these workloads is the best fit for UDP rather than TCP?',
          options: [
            {
              text: 'A bank transfer API call',
              why: 'Money movement needs reliable, ordered delivery. Losing or reordering a message is unacceptable, so use TCP, usually with TLS on top.',
            },
            {
              text: 'Cloning a git repository',
              why: 'Bulk transfer of data that must arrive complete and in order is exactly what TCP provides.',
            },
            {
              text: 'A live voice call where a late packet is useless',
              why: 'Correct. A retransmitted audio frame arrives too late to play, so waiting for it only adds delay. UDP lets the application skip the lost frame and move on.',
            },
            {
              text: 'Replicating database writes to a standby',
              why: 'Replication streams must arrive complete and in order or the standby diverges, so reliable transport is required.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'net-nagle-4',
          kind: 'open',
          bridge: "Good. Push that further: when would you actually build on UDP in production?",
          interviewer:
            'A teammate proposes sending application metrics as UDP datagrams from every pod to a collector. Defend or reject the idea, and say what you would watch.',
          modelAnswer:
            "For metrics I'd accept it, with eyes open. UDP is connectionless: no handshake, no retransmission, no ordering, no congestion control. That fits fire-and-forget telemetry like StatsD, where the sender must never block the request path and losing a few datagrams hardly changes a graph. A TCP connection per pod would add state, and a slow collector could back-pressure the app.\n\nThe costs are real. Drops are silent, so counters can undercount, and with no congestion control a burst can overload the collector or the network. Datagrams above the path MTU get fragmented, and a lost fragment loses the whole datagram, so I'd keep payloads under roughly 1,400 bytes and batch within that. There's also no authentication or encryption by default.\n\nI'd watch the collector's receive-buffer drops, using `netstat -su` for receive errors, and compare client-side sent counts to collector counts. If we can't tolerate gaps, for example for billing metrics, I'd use TCP or a durable queue. QUIC is the example of building reliability back on UDP when you want both.",
          keyPoints: [
            'UDP has no handshake, retransmit, ordering or congestion control',
            'Fits fire-and-forget telemetry where the sender must never block',
            'Names silent loss and fragmentation above path MTU as risks',
            'Keeps datagrams small and watches receive-buffer drops',
            'Switches to TCP or a queue when gaps are not acceptable',
          ],
          code: {
            lang: 'python',
            caption: 'Fire-and-forget StatsD-style emit. Keep each datagram well under the MTU.',
            source:
              "import socket\n\nsock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)\n\ndef incr(name: str) -> None:\n    sock.sendto((name + ':1|c').encode(), ('metrics.internal', 8125))",
          },
        },
      ],
      takeaway:
        'A fixed 40 ms stall usually means Nagle meeting delayed ACK, so write whole messages at once and set TCP_NODELAY. Choose UDP only when late data is worthless and loss is tolerable.',
    },

    // ───────────────────────── D. DNS resolution ─────────────────────────
    {
      id: 'net-dns-resolution',
      title: 'DNS resolution and record types',
      level: 'warmup',
      setup:
        "A classic warm-up: the interviewer asks you to explain what happens between typing a hostname and getting an IP, with an eye on what you would debug.",
      steps: [
        {
          id: 'net-dns-resolution-1',
          kind: 'open',
          interviewer:
            'Your service calls api.partner.example.com. Walk me through everything that happens to resolve that name, and where caching comes into it.',
          modelAnswer:
            "The application asks the OS stub resolver, which checks its local cache and `/etc/hosts`, then sends the query to the configured **recursive resolver**, for example the VPC resolver or a corporate one. If the recursive resolver has the answer cached and the TTL hasn't expired, it replies immediately.\n\nOtherwise it does the iterative work itself. It asks a root server, which refers it to the `.com` TLD servers, which refer it to the zone's **authoritative** name servers listed in NS records. The authoritative server holds the actual data and returns the A or AAAA record, or a CNAME that restarts the lookup for the target name. The recursive resolver caches each step for its TTL and returns the answer.\n\nThe interesting production bits: caching happens at several layers, in the app runtime, the OS, the recursive resolver, and sometimes a sidecar. TTL is a hint that some layers stretch. Negative answers like NXDOMAIN are cached too. When debugging I query the authoritative server directly to see the truth, then the recursive one to see what clients see, and compare TTLs.",
          keyPoints: [
            'Stub resolver then recursive resolver then root, TLD, authoritative',
            'Distinguishes recursive (does the work, caches) from authoritative (holds the data)',
            'CNAME chains restart the lookup for the target name',
            'Caching at multiple layers, governed by TTL, including negative caching',
            'Debugs by querying authoritative and recursive servers separately',
          ],
          code: {
            lang: 'bash',
            caption: 'Compare what the authoritative server says with what your resolver returns.',
            source:
              "dig +short NS partner.example.com\ndig @ns1.partner.example.com api.partner.example.com A +norecurse\ndig api.partner.example.com A",
          },
        },
        {
          id: 'net-dns-resolution-2',
          kind: 'mcq',
          bridge: "Solid. You mentioned CNAMEs, so here's the classic gotcha.",
          interviewer: 'Why can you not put a CNAME record at the zone apex, such as example.com itself?',
          options: [
            {
              text: 'Browsers refuse to follow a CNAME for a bare domain',
              why: 'This is not a client-side restriction. The rule is in the DNS data model itself, and clients would never get the chance.',
            },
            {
              text: 'A CNAME cannot coexist with other record types at the same name, and the apex must carry SOA and NS records',
              why: 'Correct. A CNAME says this name is an alias for another and forbids other data at that name. The apex always has SOA and NS, so the two conflict.',
            },
            {
              text: 'CNAME records are limited to subdomains by the TLD registry',
              why: 'Registries do not police record types inside your zone. The conflict is structural, not a registry policy.',
            },
            {
              text: 'Apex records are not allowed to have a TTL',
              why: 'Every record, including apex ones, has a TTL. It plays no role in this restriction.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'net-dns-resolution-3',
          kind: 'oneword',
          bridge: 'Right, which is why providers invented ALIAS-style records. Quick vocabulary check.',
          interviewer:
            'Which DNS record type maps a service name to both a hostname and a port, and is used by systems like Kubernetes headless services and some SIP and database discovery?',
          accepted: ['srv', 'srv record'],
          explanation:
            'An SRV record carries priority, weight, port and target host, so clients can discover where a service lives and on which port, with simple load spreading via weight. A, AAAA and CNAME records carry no port information.',
        },
        {
          id: 'net-dns-resolution-4',
          kind: 'code-fill',
          bridge: 'Good. Finally, show me the two dig invocations you reach for first.',
          interviewer: 'Fill in the blanks to trace resolution from the root servers down, and to ask specifically for the CNAME record.',
          lang: 'bash',
          template: 'dig +___ api.partner.example.com\ndig api.partner.example.com ___ +short',
          blanks: [['trace'], ['CNAME']],
          explanation:
            'dig +trace walks the delegation chain from the roots through the TLD to the authoritative servers, showing exactly where an answer or delegation breaks. Passing the record type CNAME asks for that type only, and +short trims the output.',
        },
      ],
      takeaway:
        'Resolution is stub to recursive to authoritative with caching at every layer. When debugging, ask the authoritative server directly and compare it with what your resolver returns.',
    },

    // ───────────────────────── E. DNS TTL, routing, failover ─────────────────────────
    {
      id: 'net-dns-routing',
      title: 'TTLs, Route 53 routing policies and DNS failover',
      level: 'core',
      setup:
        "The interviewer is probing production judgment: cutting traffic over with DNS and understanding why it never switches as fast as you expect.",
      steps: [
        {
          id: 'net-dns-routing-1',
          kind: 'open',
          interviewer:
            "You're migrating an API from one load balancer to another using DNS. It's currently at a 24-hour TTL. How do you plan the cutover so you can move quickly and roll back safely?",
          modelAnswer:
            "The old TTL is the constraint, because resolvers may cache the old answer for up to a day after I change it. So I plan in stages. Days ahead, I **lower the TTL**, to 60 seconds for example, and wait at least the old TTL so every cache has picked up the short one. Only then does the cutover itself become fast.\n\nFor the move I'd avoid a hard flip. With Route 53 I'd use **weighted records**, sending 1 percent, then 10, 50 and 100 percent to the new load balancer, watching error rate and latency at each step. Rollback is changing the weight back, which takes effect within the low TTL.\n\nCaveats I'd mention: some resolvers and client runtimes ignore or stretch TTLs, and long-lived connections keep talking to the old IP regardless, so the old load balancer has to stay up and serving until traffic drains. After the migration I'd raise the TTL again, since very low TTLs raise query volume and make a DNS outage hurt more. I'd track requests on both sides to know when old traffic reaches zero.",
          keyPoints: [
            'Lowers TTL ahead of time and waits out the old TTL',
            'Uses weighted routing for a gradual, reversible shift',
            'Knows some resolvers and clients ignore TTL, and connections persist',
            'Keeps the old target running until traffic drains',
            'Raises TTL again afterwards',
          ],
          code: {
            lang: 'hcl',
            caption: 'Two weighted records with a short TTL. Shift the weights to move traffic.',
            source:
              'resource "aws_route53_record" "api_old" {\n  zone_id        = aws_route53_zone.main.zone_id\n  name           = "api.example.com"\n  type           = "CNAME"\n  ttl            = 60\n  set_identifier = "old-alb"\n  records        = [aws_lb.old.dns_name]\n\n  weighted_routing_policy {\n    weight = 90\n  }\n}\n\nresource "aws_route53_record" "api_new" {\n  zone_id        = aws_route53_zone.main.zone_id\n  name           = "api.example.com"\n  type           = "CNAME"\n  ttl            = 60\n  set_identifier = "new-alb"\n  records        = [aws_lb.new.dns_name]\n\n  weighted_routing_policy {\n    weight = 10\n  }\n}',
          },
        },
        {
          id: 'net-dns-routing-2',
          kind: 'mcq',
          bridge: 'Good plan. Now say the product wants users in Europe and Asia to land on the region that answers fastest.',
          interviewer: 'Which Route 53 routing policy directs each user to the region with the lowest network latency?',
          options: [
            {
              text: 'Weighted',
              why: 'Weighted splits traffic by fixed proportions regardless of where the user is or how fast the region responds.',
            },
            {
              text: 'Failover',
              why: 'Failover sends traffic to a primary and only moves to a secondary when health checks fail. It does not optimise for latency.',
            },
            {
              text: 'Geolocation',
              why: 'Geolocation routes by the physical location of the user, for example country, which is useful for compliance or content but is not the same as lowest latency.',
            },
            {
              text: 'Latency-based',
              why: 'Correct. Route 53 uses its measurements of latency between users networks and AWS regions to answer with the region expected to be fastest.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'net-dns-routing-3',
          kind: 'code-bug',
          bridge: 'Right. Now for resilience, here is the failover record someone wrote. It does not fail over in time. Why?',
          interviewer: 'During a primary outage, some users keep hitting the dead IP for hours even though the health check turned red. Which line is the problem?',
          code: {
            lang: 'hcl',
            source:
              'resource "aws_route53_record" "api_primary" {\n  zone_id         = aws_route53_zone.main.zone_id\n  name            = "api.example.com"\n  type            = "A"\n  ttl             = 86400\n  set_identifier  = "primary"\n  records         = [aws_eip.primary.public_ip]\n  health_check_id = aws_route53_health_check.primary.id\n\n  failover_routing_policy {\n    type = "PRIMARY"\n  }\n}',
          },
          bugLines: [5],
          explanation:
            'A 24-hour TTL lets resolvers cache the primary answer for a day. Route 53 can switch its answer within seconds of the health check failing, but cached clients will not ask again until the TTL expires. Failover records need a short TTL, such as 30 to 60 seconds.',
          fixedSource:
            'resource "aws_route53_record" "api_primary" {\n  zone_id         = aws_route53_zone.main.zone_id\n  name            = "api.example.com"\n  type            = "A"\n  ttl             = 60\n  set_identifier  = "primary"\n  records         = [aws_eip.primary.public_ip]\n  health_check_id = aws_route53_health_check.primary.id\n\n  failover_routing_policy {\n    type = "PRIMARY"\n  }\n}',
        },
        {
          id: 'net-dns-routing-4',
          kind: 'open',
          bridge: "That's it. Which brings us to the joke: it's always DNS. Give me a real example.",
          interviewer:
            'After a failover, most clients recovered within a minute but a few services kept calling the dead IP for 30 minutes. How do you find out why?',
          modelAnswer:
            "I'd first prove what DNS is actually returning, then find who is not honouring it. From an affected host I'd run `dig` against the authoritative server and against the resolver the host uses, and compare the answers and remaining TTL. If both are correct and fresh, the stale data is inside the client.\n\nThe usual suspects are runtime or library caches: a JVM or an HTTP client that resolves once at startup or caches longer than the TTL, a connection pool holding long-lived keep-alive connections to the old IP so no new lookup ever happens, or a sidecar or local caching resolver with its own minimum TTL. Negative caching of a failed lookup can also pin a bad answer for a while.\n\nTo confirm I'd look at the established connections with `ss -tn dst <old-ip>` from the affected processes. If connections are still open to the old IP, DNS is innocent and the fix is connection lifetime limits or reconnect-on-error. If new lookups return the old IP, it's resolver or runtime caching and I'd set explicit cache limits there. Afterwards I'd add a failover drill so we find this before an outage.",
          keyPoints: [
            'Compares authoritative and local resolver answers to isolate the layer',
            'Checks runtime caches, pools and sidecars that ignore TTL',
            'Recognises long-lived connections never re-resolve',
            'Confirms with ss on the affected process',
            'Proposes connection lifetime limits and a failover drill',
          ],
          code: {
            lang: 'bash',
            caption: 'Is the problem DNS, or an old connection that never re-resolved?',
            source:
              "dig @ns-123.awsdns-45.com api.example.com A +norecurse\ndig api.example.com A\nss -tnp dst 203.0.113.10",
          },
        },
      ],
      takeaway:
        'DNS cutovers are only as fast as the TTL and the least obedient cache, so lower TTLs in advance, shift gradually, and remember that long-lived connections never re-resolve.',
    },

    // ───────────────────────── F. TLS 1.3 handshake ─────────────────────────
    {
      id: 'net-tls-handshake',
      title: 'TLS 1.3 handshake, SNI and certificate trust',
      level: 'core',
      setup:
        "The interviewer wants a precise explanation of how a secure connection is established and how you would inspect one from the command line.",
      steps: [
        {
          id: 'net-tls-handshake-1',
          kind: 'open',
          interviewer:
            "Explain what happens on the wire between a client opening a TCP connection to https://api.example.com and the first encrypted application byte. Include how the client decides to trust the server.",
          modelAnswer:
            "After the TCP handshake, the client sends a **ClientHello** with its supported cipher suites, a key share for an ephemeral Diffie-Hellman exchange, and the SNI hostname. In TLS 1.3 the server can answer in one message flight: ServerHello with its key share, then its certificate and a signature over the handshake, all already encrypted. Both sides derive the session keys from the shared secret, so the client can send its first application data after one round trip. That's down from two in TLS 1.2.\n\nTrust comes from the certificate chain. The server sends its leaf certificate and any intermediates, and the client builds a path up to a root CA it already trusts in its trust store. It checks signatures, validity dates, that the hostname matches the certificate's subject alternative names, and optionally revocation. The signature over the handshake proves the server holds the private key.\n\nBecause the key exchange is ephemeral, a later key leak doesn't decrypt recorded traffic, which is forward secrecy. Resumption can cut the cost on repeat connections, and 0-RTT early data trades some replay protection for speed, so I'd only allow it for idempotent requests.",
          keyPoints: [
            'ClientHello with key share and SNI, server replies and finishes in one flight',
            'One round trip before application data in TLS 1.3',
            'Client validates chain to a trusted root, dates, and hostname match',
            'Ephemeral key exchange gives forward secrecy',
            'Mentions resumption and 0-RTT replay caveat',
          ],
        },
        {
          id: 'net-tls-handshake-2',
          kind: 'mcq',
          bridge: 'Good. You said SNI. Why does the client send it?',
          interviewer: 'What problem does Server Name Indication solve?',
          options: [
            {
              text: 'It tells the server which hostname the client wants, so one IP address can serve many certificates',
              why: 'Correct. The hostname is sent in the ClientHello, before any certificate is chosen, so the server can pick the right one. Without it, a shared IP could only present a single default certificate.',
            },
            {
              text: 'It lets the client verify the certificate revocation status',
              why: 'Revocation is checked using CRLs or OCSP, a separate mechanism that has nothing to do with SNI.',
            },
            {
              text: 'It encrypts the hostname so on-path observers cannot see it',
              why: 'Plain SNI is sent in the clear. Hiding it requires Encrypted Client Hello, which is a separate extension.',
            },
            {
              text: 'It negotiates which TLS version the connection will use',
              why: 'Version negotiation uses the supported versions extension. SNI carries only the server name.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'net-tls-handshake-3',
          kind: 'oneword',
          bridge: 'Exactly. Now consider the case where the server also wants to authenticate the client.',
          interviewer:
            'What is the abbreviated name for TLS where both the client and the server present certificates and verify each other?',
          accepted: ['mtls', 'mutual tls', 'mutual', 'two way tls', 'twowaytls'],
          explanation:
            'In mutual TLS the server requests a client certificate and validates it against a trusted CA, giving cryptographic client identity at the connection layer. Service meshes and zero-trust setups use it to authenticate workloads without passwords or API keys.',
        },
        {
          id: 'net-tls-handshake-4',
          kind: 'code-fill',
          bridge: 'Good. Show me how you would check all of this from a shell.',
          interviewer: 'Fill in the blanks to send the SNI hostname and to force a TLS 1.3 handshake while inspecting the chain.',
          lang: 'bash',
          template:
            'openssl s_client -connect api.example.com:443 -___ api.example.com -___ -showcerts </dev/null',
          blanks: [['servername'], ['tls1_3']],
          explanation:
            'openssl s_client needs -servername to send SNI, otherwise a server hosting many certificates may return a default one. -tls1_3 restricts the handshake to TLS 1.3, and -showcerts prints every certificate the server sent, which reveals a missing intermediate.',
        },
      ],
      takeaway:
        'TLS 1.3 gets you to encrypted data in one round trip, with trust built from a chain to a known root and the hostname checked against the certificate. SNI is what lets many certificates share one IP.',
    },

    // ───────────────────────── G. Termination, passthrough, cert failures ─────────────────────────
    {
      id: 'net-tls-operations',
      title: 'TLS termination, passthrough and certificate failures',
      level: 'deep',
      setup:
        "The conversation moves from protocol to operations: where TLS ends in your architecture and how certificates fail in production.",
      steps: [
        {
          id: 'net-tls-operations-1',
          kind: 'open',
          interviewer:
            "Your load balancer can either terminate TLS or pass it through to the backends. Which would you choose for a typical internal web service, and what changes if compliance requires encryption all the way to the pod?",
          modelAnswer:
            "For most services I'd **terminate at the load balancer**. It holds the certificate, often from ACM, which handles issuance and renewal, and because it sees plaintext HTTP it can do path and host routing, WAF rules, header injection and good access logs. Backends are simpler and certificate management is centralised.\n\nThe cost is that traffic past the load balancer is unencrypted unless I add a second hop. When compliance demands end-to-end encryption, I have two options. One is **re-encryption**: terminate at the load balancer, then open a new TLS connection to the backend, which keeps layer 7 features but means managing certificates on every backend, even private-CA ones. The other is **passthrough** at layer 4 with an NLB. The LB forwards bytes untouched, backends own the certificate, and the LB sees only IP and port (SNI-based routing needs a proxy like HAProxy or Envoy), so no WAF, no path routing and no X-Forwarded-For header.\n\nI'd pick re-encryption if I still need layer 7 features, and passthrough or mTLS through a mesh if I need the backend to see client certificates. Either way I'd monitor certificate expiry centrally and alert well ahead of renewal.",
          keyPoints: [
            'Termination centralises certs and enables layer 7 features',
            'Plaintext past the LB unless re-encrypted',
            'Re-encryption keeps L7 routing but needs certs on backends',
            'Passthrough means the LB sees only bytes (at most SNI, with an SNI-aware proxy), so no path routing or WAF',
            'Mentions monitoring certificate expiry',
          ],
        },
        {
          id: 'net-tls-operations-2',
          kind: 'code-bug',
          bridge: 'Fair trade-offs. Now a common shortcut I see when an internal CA is involved.',
          interviewer: 'A teammate says they hit a certificate error calling an internal service and made it work. Which line should you push back on in review?',
          code: {
            lang: 'python',
            source:
              'import requests\n\ndef fetch_ledger(account_id: str) -> dict:\n    session = requests.Session()\n    session.verify = False\n    resp = session.get("https://ledger.internal/accounts/" + account_id, timeout=3)\n    resp.raise_for_status()\n    return resp.json()',
          },
          bugLines: [5],
          explanation:
            'Setting verify to False disables certificate validation, so any on-path attacker can impersonate the service and read or alter the traffic. The right fix is to trust the internal CA by pointing verify at its bundle, or install the CA into the system trust store.',
          fixedSource:
            'import requests\n\ndef fetch_ledger(account_id: str) -> dict:\n    session = requests.Session()\n    session.verify = "/etc/ssl/certs/internal-ca.pem"\n    resp = session.get("https://ledger.internal/accounts/" + account_id, timeout=3)\n    resp.raise_for_status()\n    return resp.json()',
        },
        {
          id: 'net-tls-operations-3',
          kind: 'mcq',
          bridge: 'Agreed. And another one that wastes hours.',
          interviewer:
            'A site loads fine in Chrome, but curl and a Java client fail with "unable to get local issuer certificate". What is the most likely cause?',
          options: [
            {
              text: 'The root CA is too new for the browser to trust',
              why: 'A browser failing would be the symptom if the root were missing. Here the browser works, so the trust anchor is fine.',
            },
            {
              text: 'The server sends only its leaf certificate and omits the intermediate',
              why: 'Correct. Browsers can often fetch a missing intermediate on their own or have it cached, while curl and Java require the server to send the full chain.',
            },
            {
              text: 'TLS 1.3 is not supported by curl',
              why: 'curl supports TLS 1.3 in any modern build, and a protocol problem would produce a handshake failure, not an issuer error.',
            },
            {
              text: 'SNI is disabled on the server',
              why: 'Without SNI the server would typically return a default certificate with a hostname mismatch, which is a different error.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'net-tls-operations-4',
          kind: 'open',
          bridge: "Right. Last scenario: this is how outages actually happen.",
          interviewer:
            "A certificate expired on a Saturday and took the payments API down for an hour. What do you put in place so it never happens again?",
          modelAnswer:
            "Expiry outages are a process failure, so I'd fix the process in layers. First, **automate renewal** so no human is in the loop: ACM for load balancers, cert-manager with ACME for Kubernetes, and short-lived certificates so a broken renewal shows up in weeks, not years.\n\nSecond, **monitor independently of the automation**. Renewal can silently fail, so I'd run an external probe that connects to every public and internal endpoint and records the days to expiry of the certificate it actually receives, then alert at, say, 30, 14 and 7 days with escalating severity. That catches the cases where the new certificate was issued but never deployed, or an unmanaged one sits behind an old load balancer.\n\nThird, keep an **inventory**, because the one that bites is the forgotten certificate on a legacy host or a client certificate for an internal mTLS link. Finally I'd rehearse renewal and have a runbook, including how to deploy an emergency certificate quickly. I'd measure it as the minimum days of remaining validity across the fleet.",
          keyPoints: [
            'Automates renewal with ACM or cert-manager and short lifetimes',
            'Monitors the certificate actually served, independent of the renewal system',
            'Alerts at graded thresholds before expiry',
            'Maintains an inventory including client and internal certificates',
            'Has a runbook and tracks minimum days remaining',
          ],
          code: {
            lang: 'bash',
            caption: 'Days until the served certificate expires, usable in a probe.',
            source:
              "echo | openssl s_client -connect api.example.com:443 -servername api.example.com 2>/dev/null | openssl x509 -noout -enddate",
          },
        },
      ],
      takeaway:
        'Pick termination for L7 features and re-encrypt or pass through when compliance needs it. Most certificate outages are expiry or a missing intermediate, so automate and probe what is actually served.',
    },

    // ───────────────────────── H. HTTP versions ─────────────────────────
    {
      id: 'net-http-versions',
      title: 'HTTP/1.1, HTTP/2 and HTTP/3',
      level: 'core',
      setup:
        "The interviewer asks about how the HTTP protocol versions differ and what that means for a service that makes lots of small calls.",
      steps: [
        {
          id: 'net-http-versions-1',
          kind: 'open',
          interviewer:
            'Compare HTTP/1.1, HTTP/2 and HTTP/3 for me. What problem does each generation solve, and what would you check before enabling HTTP/2 for an internal service?',
          modelAnswer:
            "HTTP/1.1 gives persistent connections, so keep-alive avoids a handshake per request. But on one connection requests are answered strictly in order, so a slow response blocks everything behind it: **head-of-line blocking** at the application layer. Browsers worked around it by opening about six connections per host.\n\nHTTP/2 multiplexes many independent streams over a single TCP connection, with binary framing and header compression. That removes application-level blocking and the need for many connections. But it all rides on one TCP stream, so a single lost packet stalls every stream until it is retransmitted: head-of-line blocking at the transport layer.\n\nHTTP/3 runs over **QUIC** on UDP. Streams are independent at the transport, so loss on one doesn't stall the others, and it integrates TLS 1.3 and supports connection migration across networks.\n\nBefore enabling HTTP/2 internally I'd check that every hop supports it, since a proxy may downgrade; that load balancing still spreads load, because long-lived multiplexed connections can pin traffic to few backends; and that stream limits and timeouts are set. I'd measure latency and connection counts before and after rather than assuming a gain.",
          keyPoints: [
            'HTTP/1.1 keep-alive but in-order responses cause head-of-line blocking',
            'HTTP/2 multiplexes streams on one TCP connection',
            'TCP-level head-of-line blocking remains under packet loss',
            'HTTP/3 uses QUIC over UDP with independent streams',
            'Checks hop support, load balancing with long-lived connections, and measures',
          ],
        },
        {
          id: 'net-http-versions-2',
          kind: 'mcq',
          bridge: 'Good, you mentioned the transport-level problem. Test it.',
          interviewer: 'On a lossy mobile network, why can HTTP/2 still stall every in-flight request when one packet is dropped?',
          options: [
            {
              text: 'HTTP/2 serialises requests like HTTP/1.1 does',
              why: 'HTTP/2 interleaves streams as frames, so it does not serialise requests. That was HTTP/1.1 behaviour.',
            },
            {
              text: 'Header compression must be rebuilt after any loss',
              why: 'Header compression state is tied to the ordered stream, but the stall comes from delivery, not from rebuilding the compression table.',
            },
            {
              text: 'All streams share one TCP connection, and TCP delivers bytes in order, so a lost segment holds back everything behind it',
              why: 'Correct. TCP will not hand later data to the application until the missing segment is retransmitted, and all HTTP/2 streams ride on that one byte stream.',
            },
            {
              text: 'The server limits HTTP/2 to one request in flight per connection',
              why: 'It is the opposite: HTTP/2 allows many concurrent streams, and the server advertises a maximum rather than one.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'net-http-versions-3',
          kind: 'oneword',
          bridge: 'Exactly. And what does HTTP/3 build on to avoid it?',
          interviewer: 'Which UDP-based transport protocol carries HTTP/3?',
          accepted: ['quic'],
          explanation:
            'QUIC provides reliable, encrypted, multiplexed streams over UDP, with per-stream loss recovery so one lost packet only delays the stream it belongs to. It also folds the TLS 1.3 handshake into connection setup.',
        },
        {
          id: 'net-http-versions-4',
          kind: 'code-fill',
          bridge: 'Good. Show me how you would confirm which version a server actually negotiates.',
          interviewer: 'Fill in the blanks to request HTTP/2 and print the protocol version curl actually used.',
          lang: 'bash',
          template: "curl -s -o /dev/null --___ -w '%{___}\\n' https://api.example.com/",
          blanks: [['http2'], ['http_version']],
          explanation:
            'The --http2 flag asks curl to negotiate HTTP/2, typically via ALPN during the TLS handshake. The -w variable http_version prints what was actually used, which shows silent downgrades to HTTP/1.1 by a proxy or load balancer.',
        },
      ],
      takeaway:
        'Each HTTP generation removed one head-of-line blocking layer: HTTP/2 at the application, HTTP/3 over QUIC at the transport. Always verify what was actually negotiated end to end.',
    },

    // ───────────────────────── I. HTTP caching headers ─────────────────────────
    {
      id: 'net-http-caching',
      title: 'Cache-Control, ETag and proxy headers',
      level: 'core',
      setup:
        "A frontend and platform conversation: how headers decide what gets cached, and what you can trust when a request passes through proxies.",
      steps: [
        {
          id: 'net-http-caching-1',
          kind: 'open',
          interviewer:
            'You serve a single-page app: an index.html, hashed JS and CSS bundles, and a JSON API behind a CDN. Which Cache-Control headers do you set on each, and why?',
          modelAnswer:
            "I split by whether the URL changes when the content does. The bundles have content hashes in the filenames, so a given URL never changes. Those get `Cache-Control: public, max-age=31536000, immutable`, a year, so browsers and the CDN never re-ask.\n\nThe `index.html` is the opposite: its URL is fixed but it points at new bundle hashes on each deploy. I give it `Cache-Control: no-cache`, which doesn't mean don't cache. It means store it but **revalidate before use**, via `ETag` and `If-None-Match`, so users get a tiny 304 when nothing changed and fresh HTML right after a deploy. `no-store` is for genuinely sensitive responses that must not be kept at all.\n\nFor the JSON API it depends on the data. Public, read-mostly data can take a short `max-age` plus `stale-while-revalidate` at the CDN. Per-user data needs `private`, so a shared cache never stores it, and I must set `Vary` correctly if the response differs by header, or the CDN can serve one user's variant to another. I'd check hit ratio at the CDN and look for accidental cache fragmentation from query strings.",
          keyPoints: [
            'Hashed assets get a long max-age with immutable',
            'index.html uses no-cache with validators so deploys are picked up',
            'Distinguishes no-cache (revalidate) from no-store (never keep)',
            'Uses private and Vary correctly for per-user or varying responses',
            'Watches CDN hit ratio',
          ],
          code: {
            lang: 'text',
            caption: 'Header sets per resource type.',
            source:
              "/assets/app.4f9c1b.js   Cache-Control: public, max-age=31536000, immutable\n/index.html            Cache-Control: no-cache   ETag: \"7d2a\"\n/api/me                Cache-Control: private, no-store",
          },
        },
        {
          id: 'net-http-caching-2',
          kind: 'mcq',
          bridge: 'Good. Walk through what the browser does when it holds a stale copy with an ETag.',
          interviewer:
            'A browser has a cached response whose freshness expired, and it has an ETag. What happens on the next request if the resource has not changed?',
          options: [
            {
              text: 'It sends If-None-Match with the ETag, and the server replies 304 Not Modified with no body, so the browser reuses its copy',
              why: 'Correct. This conditional request saves the body transfer while still confirming freshness with the origin.',
            },
            {
              text: 'It sends If-Modified-Since only, and the server must resend the full body',
              why: 'If-Modified-Since is the date-based validator, used when there is a Last-Modified header, and it too yields a 304 when unchanged. It does not require resending the body.',
            },
            {
              text: 'It drops the cached copy and issues a normal request, since stale entries are discarded',
              why: 'Stale entries are not discarded. They are kept precisely so they can be revalidated cheaply.',
            },
            {
              text: 'It returns the stale copy without contacting the server until the user refreshes',
              why: 'Once the freshness lifetime is over, the browser must revalidate unless stale-while-revalidate or a similar directive allows serving stale.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'net-http-caching-3',
          kind: 'code-bug',
          bridge: 'Right. Here is the Express config the team shipped. Users complain they do not see new releases until they hard refresh.',
          interviewer: 'Which line causes users to be stuck on old releases?',
          code: {
            lang: 'typescript',
            source:
              "import express from 'express'\nimport path from 'node:path'\n\nconst app = express()\nconst dist = path.join(__dirname, 'dist')\n\napp.use(express.static(dist, {\n  setHeaders: (res) => res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'),\n}))\n\napp.listen(3000)",
          },
          bugLines: [8],
          explanation:
            'The callback applies a one-year immutable policy to every file, including index.html, whose URL never changes. Browsers keep the old HTML for a year and never learn about the new hashed bundles. HTML should be no-cache, and only fingerprinted assets should be immutable.',
          fixedSource:
            "import express from 'express'\nimport path from 'node:path'\n\nconst app = express()\nconst dist = path.join(__dirname, 'dist')\n\napp.use(express.static(dist, {\n  setHeaders: (res, file) => res.setHeader('Cache-Control', file.endsWith('.html') ? 'no-cache' : 'public, max-age=31536000, immutable'),\n}))\n\napp.listen(3000)",
        },
        {
          id: 'net-http-caching-4',
          kind: 'open',
          bridge: 'Good. Different headers now: what you can and cannot trust once a proxy is in the path.',
          interviewer:
            "Your Express app sits behind an ALB and rate-limits by client IP using the X-Forwarded-For header, but every request seems to come from the load balancer's address. Someone suggests app.set('trust proxy', true). Is that safe?",
          modelAnswer:
            "The symptom is right: without proxy awareness, the socket's remote address is the load balancer. The proxy appends the real client IP to `X-Forwarded-For`, and the app can read it, but only if it knows how many hops to trust.\n\n`trust proxy` set to `true` is the dangerous option. It trusts the leftmost entry, and that is a value the client controls, because a client can send its own `X-Forwarded-For: 1.2.3.4` and the ALB appends to it. An attacker could spoof any IP, dodge rate limits, or pin them on someone else.\n\nThe safe setup is to **trust exactly the number of proxy hops I operate**: `app.set('trust proxy', 1)` for one ALB, so Express takes the address added by the nearest trusted proxy. Better still, restrict backend security groups so only the load balancer can reach the app, so nobody bypasses the proxy and sends the header directly.\n\nI'd test by sending a forged header through the real path and checking the app logs the real source address, not the forged one. Also note `Host` and `X-Forwarded-Proto` get the same trust treatment.",
          keyPoints: [
            'The proxy appends the client IP to X-Forwarded-For',
            'trust proxy true trusts a client-controlled value and allows spoofing',
            'Trust exactly the number of hops you control',
            'Restricts network access so only the proxy can reach the app',
            'Tests with a forged header through the real path',
          ],
          code: {
            lang: 'typescript',
            caption: 'One trusted hop: the ALB. req.ip is then the address the ALB observed.',
            source:
              "import express from 'express'\n\nconst app = express()\napp.set('trust proxy', 1)\n\napp.get('/whoami', (req, res) => {\n  res.json({ ip: req.ip, proto: req.protocol })\n})",
          },
        },
      ],
      takeaway:
        'Cache by whether the URL changes with the content: immutable for hashed assets and revalidate for the HTML. Treat forwarded headers as untrusted except for the exact proxy hops you run.',
    },

    // ───────────────────────── J. LB L4 vs L7 ─────────────────────────
    {
      id: 'net-lb-layers',
      title: 'L4 vs L7 load balancing, health checks and draining',
      level: 'core',
      setup:
        "The interviewer asks you to choose and configure AWS load balancers for a new service, then probes deployment behaviour.",
      steps: [
        {
          id: 'net-lb-layers-1',
          kind: 'open',
          interviewer:
            'You are putting a new HTTP API, plus a separate TCP-based game server, behind AWS load balancers. How do you choose between an ALB and an NLB, and what do you configure so deploys do not drop requests?',
          modelAnswer:
            "The ALB is layer 7. It terminates HTTP, routes by host, path, header or query, handles HTTP/2 and WebSockets, integrates with WAF and Cognito, and passes the client address in `X-Forwarded-For`. That's my default for the HTTP API. The NLB is layer 4: it forwards TCP, UDP or TLS connections with very low latency, handles huge connection volumes, and offers static IPs per AZ, which suits the game server and anything that needs allow-listing by IP or a non-HTTP protocol. It can't route on paths.\n\nFor safe deploys, three settings matter. **Health checks** must test something meaningful, such as a `/healthz` that verifies the app can serve, with sensible thresholds so a flapping instance isn't pulled in and out. **Connection draining**, called deregistration delay in AWS, lets in-flight requests finish before a target is removed. The default is long, 300 seconds, so I'd tune it to the real request length. And the app must handle SIGTERM by stopping new work and finishing current requests.\n\nI'd verify with a deploy under steady load and check for 5xx spikes in the LB metrics.",
          keyPoints: [
            'ALB: L7 routing, WAF, HTTP/2, X-Forwarded-For',
            'NLB: L4, static IPs, non-HTTP protocols, high throughput',
            'Meaningful health checks with sensible thresholds',
            'Connection draining or deregistration delay tuned to request length',
            'App handles SIGTERM, verified by a deploy under load',
          ],
        },
        {
          id: 'net-lb-layers-2',
          kind: 'mcq',
          bridge: 'Good. A quick scenario to check the routing side.',
          interviewer:
            'Requests to /api must go to service A and /web to service B, behind one hostname and one load balancer. Which fits?',
          options: [
            {
              text: 'An NLB with two listeners',
              why: 'An NLB works at layer 4 and never reads the HTTP path, so it cannot split traffic by URL. Listeners are distinguished by port, not path.',
            },
            {
              text: 'An ALB with listener rules that match the path and forward to separate target groups',
              why: 'Correct. Path-based routing is a core layer 7 ALB feature, with each rule pointing at its own target group.',
            },
            {
              text: 'A Route 53 weighted record',
              why: 'DNS resolves names to addresses and cannot see the request path, so it cannot route by URL.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'net-lb-layers-3',
          kind: 'oneword',
          bridge: 'Right. And during a deploy, what is the mechanism that protects in-flight requests?',
          interviewer:
            "What is the general term for letting a target finish its in-flight requests while receiving no new ones before it is removed from the load balancer?",
          accepted: ['connection draining', 'draining', 'deregistration delay', 'drain', 'connection drain'],
          explanation:
            'Connection draining, called deregistration delay on AWS target groups, stops sending new requests to a deregistering target but gives existing ones time to complete. Without it, a rolling deploy cuts off active requests and produces 5xx errors.',
        },
        {
          id: 'net-lb-layers-4',
          kind: 'code-fill',
          bridge: 'Good. Show me how that looks in Terraform.',
          interviewer: 'Fill in the blanks to set the draining time and add a health check block on the target group.',
          lang: 'hcl',
          template:
            'resource "aws_lb_target_group" "app" {\n  name     = "app"\n  port     = 8080\n  protocol = "HTTP"\n  vpc_id   = var.vpc_id\n\n  ___ = 30\n\n  ___ {\n    path    = "/healthz"\n    matcher = "200"\n  }\n}',
          blanks: [['deregistration_delay'], ['health_check']],
          explanation:
            'deregistration_delay is the attribute that controls how many seconds a deregistering target keeps draining, and its default is 300. health_check is the nested block where the path, matcher, interval and thresholds are configured.',
        },
      ],
      takeaway:
        'Choose ALB for HTTP routing and features, NLB for raw TCP, UDP and static IPs. Safe deploys need real health checks, a drain period matched to request length, and an app that handles SIGTERM.',
    },

    // ───────────────────────── K. 502 from idle timeout, sticky sessions ─────────────────────────
    {
      id: 'net-lb-502',
      title: 'Random 502s, idle timeouts and sticky sessions',
      level: 'deep',
      setup:
        "A production-debugging round. The interviewer describes a symptom that stumps many people and watches your method.",
      steps: [
        {
          id: 'net-lb-502-1',
          kind: 'open',
          interviewer:
            "An ALB in front of a Node service returns a trickle of 502s, maybe 0.1 percent of requests, with no pattern and no errors in the app logs. Traffic is low overnight and it seems worse then. How do you track it down?",
          modelAnswer:
            "No app errors plus a trickle of 502s that is worse at low traffic strongly suggests an **idle timeout mismatch**. The ALB reuses persistent connections to targets and closes idle client-side connections after its idle timeout, 60 seconds by default. If the app closes keep-alive connections sooner, Node's default is only 5 seconds, then the ALB can send a request on a connection the backend has just closed. The request lands on a closed socket, and the ALB reports 502. Low traffic means connections sit idle longer, so more of them are reused right at the wrong moment.\n\nTo confirm, I'd look at ALB access logs and the metric for target connection errors and the 502 count, check that the ELB status is 502 with an empty target status, and read the Node server's keepAliveTimeout. A packet capture on the target would show the FIN arriving just before a request.\n\nThe fix is to make the **backend's idle timeout longer than the load balancer's**, for example 65 seconds against 60, and in Node raise `headersTimeout` above it too. Then I'd watch that the 502 rate goes to zero.",
          keyPoints: [
            'Low-volume 502s with no app errors suggests keep-alive timing',
            'ALB idle timeout is 60 seconds by default; Node keepAliveTimeout defaults to 5 seconds',
            'A request sent on a connection the backend just closed yields 502',
            'Confirms with ALB logs, metrics, and a capture showing FIN before the request',
            'Fix: backend idle timeout greater than the LB idle timeout',
          ],
        },
        {
          id: 'net-lb-502-2',
          kind: 'code-bug',
          bridge: 'That is the one. Here is the server code. Find the line.',
          interviewer: 'Which line is the cause of the 502s?',
          code: {
            lang: 'typescript',
            source:
              "import http from 'node:http'\n\nconst server = http.createServer((req, res) => {\n  res.end('ok')\n})\n\nserver.keepAliveTimeout = 5_000\nserver.listen(8080)",
          },
          bugLines: [7],
          explanation:
            'A 5 second keepAliveTimeout closes idle connections long before the ALB 60 second idle timeout, so the ALB can reuse a connection the server has already closed. Set it above the load balancer timeout, for example 65 seconds, and keep headersTimeout above that.',
          fixedSource:
            "import http from 'node:http'\n\nconst server = http.createServer((req, res) => {\n  res.end('ok')\n})\n\nserver.keepAliveTimeout = 65_000\nserver.headersTimeout = 66_000\nserver.listen(8080)",
        },
        {
          id: 'net-lb-502-3',
          kind: 'mcq',
          bridge: 'Good. While we are on status codes, make sure you can tell the ALB failures apart.',
          interviewer:
            'The ALB successfully connects to a target, sends the request, and the target never replies before the ALB idle timeout. Which status does the client see?',
          options: [
            {
              text: '502 Bad Gateway',
              why: 'ALB uses 502 when the target closes the connection unexpectedly or returns a malformed response, not when it simply takes too long.',
            },
            {
              text: '503 Service Unavailable',
              why: 'ALB returns 503 when no healthy targets are available to receive the request.',
            },
            {
              text: '504 Gateway Timeout',
              why: 'Correct. The target accepted the connection but did not respond within the idle timeout, which ALB reports as a gateway timeout.',
            },
            {
              text: '400 Bad Request',
              why: 'A 400 indicates the client sent a malformed request, which is not a target-side timeout.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'net-lb-502-4',
          kind: 'open',
          bridge: "Exactly. Last one: product asked you to turn on sticky sessions because the app keeps carts in memory.",
          interviewer:
            'Should you enable sticky sessions on the load balancer? What are the downsides and what would you do instead?',
          modelAnswer:
            "I'd push back on it. Sticky sessions, via a load balancer cookie, pin a user to one target so in-memory state keeps working. It's a cheap bandage, but it undermines the properties you scale for.\n\nLoad becomes uneven because a few heavy users or long sessions stick to one instance while others idle, so autoscaling reacts to averages that hide hot spots. Deploys and scale-in become painful: when an instance is replaced or fails, every session pinned to it is lost, so users lose carts at random. New instances also receive little traffic until sessions churn, so scale-out helps slowly. And it makes failure handling harder to reason about.\n\nI'd instead make the app **stateless** and move session data to a shared store such as Redis or DynamoDB with a TTL, or into a signed token for small data. Then any instance can serve any request, rolling deploys are invisible, and the load balancer can use round robin or least outstanding requests.\n\nIf we truly can't change the app yet, I'd accept stickiness with a short duration as a stopgap, with a ticket to remove it, and monitor per-target load skew.",
          keyPoints: [
            'Stickiness pins users to one target via a cookie',
            'Causes uneven load and weakens autoscaling',
            'Instance loss or deploy drops pinned sessions',
            'Better: stateless app with shared session store or signed token',
            'Accepts stickiness only as a time-boxed stopgap while monitoring skew',
          ],
        },
      ],
      takeaway:
        'Sporadic 502s with no app errors usually mean the backend closes idle connections sooner than the load balancer. Keep the backend timeout longer, and prefer stateless apps over sticky sessions.',
    },

    // ───────────────────────── L. VPC design ─────────────────────────
    {
      id: 'net-vpc-design',
      title: 'VPC design: subnets, routing, NAT and endpoints',
      level: 'core',
      setup:
        "A design round. The interviewer asks you to lay out the network for a new production workload and justify the costs.",
      steps: [
        {
          id: 'net-vpc-design-1',
          kind: 'open',
          interviewer:
            "Design the VPC for a new web application: an internet-facing load balancer, app servers, and a database. It needs to span two availability zones and may later connect to other networks. Walk me through the layout.",
          modelAnswer:
            "I'd start with **CIDR planning**, because it's hard to change later. I'd choose a block that won't overlap with other VPCs, on-prem or partner ranges we might connect, for example a /16 out of 10.0.0.0/8, and carve it into subnets with room to grow. AWS reserves five addresses in every subnet, so very small subnets waste space.\n\nPer AZ, I'd have three tiers. **Public subnets** hold the ALB and NAT gateways; their route table sends `0.0.0.0/0` to an Internet Gateway. **Private app subnets** have no direct inbound path, and their default route goes to a NAT gateway in the same AZ, so servers can fetch updates and call APIs but aren't reachable from the internet. **Private data subnets** hold the database with no internet route at all.\n\nI'd put a NAT gateway per AZ so an AZ failure doesn't remove egress for the other, accepting the cost, and add **VPC endpoints** to keep AWS traffic off the NAT. Security groups reference each other by tier: ALB to app to database. I'd keep it in Terraform and enable Flow Logs from day one.",
          keyPoints: [
            'Plans non-overlapping CIDR with room to grow',
            'Public, private app and private data tiers across two AZs',
            'Public route table goes to the IGW; private goes to a NAT gateway',
            'One NAT per AZ for resilience, balanced against cost',
            'Security groups chained by tier; Flow Logs enabled',
          ],
          code: {
            lang: 'hcl',
            caption: 'Subnet carving with cidrsubnet, one public and one private subnet per AZ.',
            source:
              'locals {\n  azs = ["eu-west-1a", "eu-west-1b"]\n}\n\nresource "aws_subnet" "public" {\n  count                   = length(local.azs)\n  vpc_id                  = aws_vpc.main.id\n  cidr_block              = cidrsubnet(aws_vpc.main.cidr_block, 8, count.index)\n  availability_zone       = local.azs[count.index]\n  map_public_ip_on_launch = false\n}\n\nresource "aws_subnet" "private_app" {\n  count             = length(local.azs)\n  vpc_id            = aws_vpc.main.id\n  cidr_block        = cidrsubnet(aws_vpc.main.cidr_block, 8, count.index + 10)\n  availability_zone = local.azs[count.index]\n}',
          },
        },
        {
          id: 'net-vpc-design-2',
          kind: 'mcq',
          bridge: 'Good. Let me check the definition you leaned on.',
          interviewer: 'What actually makes a subnet public in AWS?',
          options: [
            {
              text: 'Instances in it are assigned public IP addresses',
              why: 'A public IP alone is useless without a route to an Internet Gateway, so this is not the defining property.',
            },
            {
              text: 'Its name or tag contains the word public',
              why: 'Names and tags are only labels. AWS decides reachability from routing, not from naming.',
            },
            {
              text: 'Its route table has a route to an Internet Gateway',
              why: 'Correct. The route to an IGW is what makes a subnet public. Instances also need public or elastic IPs and permissive security groups to be reachable.',
            },
            {
              text: 'Its network ACL allows all inbound traffic',
              why: 'A permissive NACL is necessary for traffic to flow but does not create a path to the internet. Routing decides that.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'net-vpc-design-3',
          kind: 'code-fill',
          bridge: 'Right. Now the private subnets: show me the default route.',
          interviewer: 'Fill in the blanks to send all internet-bound traffic from the private route table through a NAT gateway.',
          lang: 'hcl',
          template:
            'resource "aws_route" "private_default" {\n  route_table_id = aws_route_table.private_a.id\n  ___            = "0.0.0.0/0"\n  ___            = aws_nat_gateway.a.id\n}',
          blanks: [['destination_cidr_block'], ['nat_gateway_id']],
          explanation:
            'aws_route takes the destination in destination_cidr_block, and the target is selected by a specific argument. For a NAT gateway it is nat_gateway_id, whereas an Internet Gateway uses gateway_id. The NAT itself must live in a public subnet.',
        },
        {
          id: 'net-vpc-design-4',
          kind: 'open',
          bridge: 'Good. The bill arrives next month, and NAT is the line item everyone is surprised by. What do you do?',
          interviewer:
            'The finance team notices the NAT gateway is one of the largest networking charges. Why, and how do you reduce it without compromising the design?',
          modelAnswer:
            "A NAT gateway has two charges: an hourly fee per gateway, and a per-GB data processing fee on everything that flows through it. With one per AZ, the hourly part is fixed, but the per-GB part scales with traffic. The usual surprise is that heavy AWS-internal traffic, such as pulling container images from ECR or reading S3, goes out through the NAT and is charged per GB for no good reason.\n\nSo first I'd find where the bytes go, using VPC Flow Logs or NAT gateway metrics grouped by destination. Then the main lever is **VPC endpoints**. Gateway endpoints for S3 and DynamoDB are free and route that traffic privately, so that's the first thing I'd add. Interface endpoints, for ECR, CloudWatch Logs, STS and similar, cost an hourly fee per endpoint per AZ plus per-GB, but they're often cheaper than NAT data processing for high volume. I'd check the numbers before assuming.\n\nOther moves: cache or mirror images and packages, and in non-production environments run a single shared NAT or use scheduled teardown, accepting lower resilience. I'd keep per-AZ NAT in production, since a cross-AZ dependency adds both risk and cross-AZ data charges.",
          keyPoints: [
            'NAT cost is hourly plus per-GB processing',
            'Finds the biggest destinations with Flow Logs or NAT metrics',
            'Gateway endpoints for S3 and DynamoDB are free',
            'Interface endpoints have their own cost, so compare before adopting',
            'Single NAT in non-prod only; keeps per-AZ NAT in production',
          ],
          code: {
            lang: 'hcl',
            caption: 'A free gateway endpoint that keeps S3 traffic off the NAT.',
            source:
              'resource "aws_vpc_endpoint" "s3" {\n  vpc_id            = aws_vpc.main.id\n  service_name      = "com.amazonaws.eu-west-1.s3"\n  vpc_endpoint_type = "Gateway"\n  route_table_ids   = aws_route_table.private[*].id\n}',
          },
        },
      ],
      takeaway:
        'A subnet is public because of its route to an IGW, nothing else. Plan CIDRs once, run per-AZ NAT in production, and use VPC endpoints to cut the biggest NAT cost.',
    },

    // ───────────────────────── M. Security groups vs NACLs and flow logs ─────────────────────────
    {
      id: 'net-sg-nacl',
      title: 'Security groups, NACLs and VPC Flow Logs',
      level: 'core',
      setup:
        "The interviewer shifts to access control inside the VPC and, importantly, how you diagnose a blocked connection.",
      steps: [
        {
          id: 'net-sg-nacl-1',
          kind: 'open',
          interviewer:
            "Explain the difference between security groups and network ACLs. If I only had time to configure one properly, which would you pick and why?",
          modelAnswer:
            "A **security group** is attached to an elastic network interface, so it's per instance, pod ENI or load balancer. It's stateful: if I allow inbound traffic on a port, the reply is automatically allowed regardless of outbound rules. It supports allow rules only, anything not allowed is denied, and a rule can reference another security group instead of a CIDR.\n\nA **network ACL** sits at the subnet boundary. It's stateless, so return traffic needs its own rule, which means opening ephemeral ports in the other direction. It has numbered rules evaluated in order with both allow and deny, and a default that is usually allow-all.\n\nIf I could do only one, I'd do security groups. They're finer-grained, stateful and easy to reason about, and referencing the ALB's group from the app's group and the app's group from the database's expresses the architecture directly, with no IP lists to maintain. NACLs are a coarse backstop: I'd use them for blanket subnet-level denies, such as blocking a bad CIDR, not for normal access control, because stateless rules are an easy source of subtle one-way failures.",
          keyPoints: [
            'Security groups are per ENI, stateful, allow-only',
            'Can reference other security groups, not just CIDRs',
            'NACLs are per subnet, stateless, ordered allow and deny rules',
            'Stateless return traffic needs ephemeral port rules',
            'Prefers security groups, with NACLs as a coarse backstop',
          ],
        },
        {
          id: 'net-sg-nacl-2',
          kind: 'oneword',
          bridge: 'Good. Finish the sentence.',
          interviewer: 'Security groups are stateful. Network ACLs are what, in terms of connection tracking?',
          accepted: ['stateless'],
          explanation:
            'NACLs do not track connections, so every packet is judged on its own against the rules, and replies need explicit allow rules. This is why NACL misconfigurations often cause one-way traffic that looks fine in one direction.',
        },
        {
          id: 'net-sg-nacl-3',
          kind: 'code-bug',
          bridge: "Right. Here's a database security group from a pull request. What would you flag?",
          interviewer: 'The database should only accept connections from the application tier. Which line is the problem?',
          code: {
            lang: 'hcl',
            source:
              'resource "aws_security_group" "db" {\n  name   = "orders-db"\n  vpc_id = aws_vpc.main.id\n\n  ingress {\n    from_port   = 5432\n    to_port     = 5432\n    protocol    = "tcp"\n    cidr_blocks = ["10.0.0.0/8"]\n  }\n}',
          },
          bugLines: [9],
          explanation:
            'Allowing all of 10.0.0.0/8 lets any host in the VPC, and any peered or connected private network, reach the database. Reference the application tier security group instead, so only instances carrying that group can connect, and the rule stays correct as IPs change.',
          fixedSource:
            'resource "aws_security_group" "db" {\n  name   = "orders-db"\n  vpc_id = aws_vpc.main.id\n\n  ingress {\n    from_port       = 5432\n    to_port         = 5432\n    protocol        = "tcp"\n    security_groups = [aws_security_group.app.id]\n  }\n}',
        },
        {
          id: 'net-sg-nacl-4',
          kind: 'open',
          bridge: 'Good. Now the debugging side: connections between two tiers just time out.',
          interviewer:
            "A new service in a private subnet can't reach the database. It just hangs and times out. How do you use VPC Flow Logs to work out which control is blocking it?",
          modelAnswer:
            "A hang with no refusal usually means packets are being dropped silently, not rejected by the host. So I'd go to Flow Logs rather than guess. I'd query for the source and destination addresses and the database port over the last few minutes, ideally in CloudWatch Logs Insights or Athena.\n\nThe record has an `action` of ACCEPT or REJECT. A REJECT on the database's network interface for the inbound flow means a security group or NACL denied it, and Flow Logs don't say which. If the inbound shows ACCEPT but there's no matching return, I suspect asymmetry: a stateless NACL blocking the reply on ephemeral ports, or a route problem on the return path. If I see no record at all on the destination interface, the packet never arrived, so I'd check route tables, the peering or Transit Gateway route, and whether the source is actually sending.\n\nTo split security group from NACL I'd check the security group's inbound rules for the app's group first, since that's the most common error, then the subnet NACLs. Pairing this with `curl -v` or `nc -vz` from the client confirms the fix. I'd also record the symptom and cause in a runbook.",
          keyPoints: [
            'A silent hang points to a drop, not a refusal',
            'Queries Flow Logs by source, destination and port',
            'REJECT means SG or NACL, but logs do not say which',
            'ACCEPT inbound without a reply points to NACL or return route issues',
            'No record at the destination points to routing',
          ],
          code: {
            lang: 'text',
            caption: 'Default-format Flow Log line: version, account, eni, src, dst, srcport, dstport, protocol, packets, bytes, start, end, action, status.',
            source:
              '2 123456789012 eni-0a1b2c3d 10.0.1.5 10.0.20.9 44321 5432 6 10 840 1700000000 1700000060 REJECT OK',
          },
        },
      ],
      takeaway:
        'Security groups are stateful, per ENI and reference each other, so make them your primary control. A timeout means a silent drop, and Flow Logs show where, though not which control did it.',
    },

    // ───────────────────────── N. VPC connectivity ─────────────────────────
    {
      id: 'net-vpc-connectivity',
      title: 'Peering, Transit Gateway and overlapping CIDRs',
      level: 'deep',
      setup:
        "The company is growing from one VPC to many accounts. The interviewer wants you to choose how they connect.",
      steps: [
        {
          id: 'net-vpc-connectivity-1',
          kind: 'open',
          interviewer:
            'We have eight VPCs across several accounts and expect thirty. They all need to reach a shared-services VPC, and some need to reach on-prem. Do we use VPC peering or Transit Gateway?',
          modelAnswer:
            "At eight going to thirty, I'd use **Transit Gateway**. Peering is a one-to-one link and it isn't transitive. If A peers with B and B with C, A can't reach C through B. To connect everything you'd need a full mesh, roughly n times n minus one over two peerings, which is hundreds at thirty VPCs, each with route entries to maintain in every VPC. It's also not a route to on-prem through a peer.\n\nTransit Gateway is a hub: each VPC attaches once, and routing between attachments is controlled by TGW route tables. That also gives me segmentation, for example prod and dev in separate route tables so they can both reach shared services but not each other, and it attaches to VPN or Direct Connect for on-prem.\n\nThe trade-offs are cost and latency. TGW charges per attachment per hour plus per GB processed, and traffic takes an extra hop, whereas peering has no hourly fee and the lowest latency, with data charges only for cross-AZ or cross-region traffic. So I'd still use a direct peering for one or two very high-volume pairs, and TGW for the general fabric. Either way, the CIDRs must not overlap, and I'd manage that with an IP address plan.",
          keyPoints: [
            'Peering is point to point and non-transitive',
            'Full-mesh peering scales quadratically in links and routes',
            'Transit Gateway is hub and spoke with route-table segmentation and on-prem attachments',
            'TGW costs per attachment and per GB, and adds a hop',
            'Peering stays reasonable for a few high-volume pairs; CIDRs must not overlap',
          ],
        },
        {
          id: 'net-vpc-connectivity-2',
          kind: 'mcq',
          bridge: 'Good. Let me test the transitivity point with a concrete case.',
          interviewer:
            'VPC A is peered with VPC B, and VPC B is peered with VPC C. There is no peering between A and C. Can an instance in A reach an instance in C?',
          options: [
            {
              text: 'Yes, B forwards traffic automatically between its two peers',
              why: 'Peering never forwards traffic from one peer to another, so B cannot act as a transit hop for A and C.',
            },
            {
              text: 'No, because VPC peering is not transitive; A would need its own peering with C or a Transit Gateway',
              why: 'Correct. Traffic must be to or from the peered VPC itself. Routing through B to reach C is not allowed.',
            },
            {
              text: 'Yes, as long as the route tables in A point at B',
              why: 'Adding routes does not help. The peering connection only carries traffic destined to the peer VPC, and edge-to-edge routing through it is not supported.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'net-vpc-connectivity-3',
          kind: 'oneword',
          bridge: 'Right. One word for the property that is missing.',
          interviewer: 'VPC peering is not ____: traffic cannot hop through one peer to reach another. Fill in the word.',
          accepted: ['transitive', 'transitivity'],
          explanation:
            'Peering is a direct relationship between two VPCs only. Transitive routing, where one network relays traffic between two others, requires a hub such as Transit Gateway.',
        },
        {
          id: 'net-vpc-connectivity-4',
          kind: 'open',
          bridge: 'Good. Last, the problem that makes all of this painful.',
          interviewer:
            'A newly acquired company uses 10.0.0.0/16, the same range as one of our VPCs, and both must reach a shared service. What are your options?',
          modelAnswer:
            "Overlapping CIDRs break routing at the root, because a route table can't send 10.0.0.0/16 both locally and to the other network. Peering and Transit Gateway both require non-overlapping ranges, so I can't just connect them.\n\nMy preference would be to **renumber** one side. It's disruptive, since it means rebuilding subnets, but it's the only fix that leaves a clean, simple network for the long term, and it's cheapest if the acquired VPC is small or still being migrated anyway.\n\nIf renumbering isn't possible soon, I'd isolate the overlap behind a controlled boundary. With **PrivateLink**, the shared service is exposed through an endpoint service and consumers reach it via an interface endpoint inside their own VPC, so addresses never need to be routable across the two networks; it works with overlapping ranges, and it limits exposure to one service. Another option is a NAT or proxy layer that translates one side's addresses into a unique range, which works but adds complexity and breaks things that embed IPs.\n\nI'd also fix the cause: an IP address plan, centrally allocated, so the next acquisition or account gets a unique block from the start.",
          keyPoints: [
            'Overlapping CIDRs cannot be routed with peering or TGW',
            'Renumbering is the clean long-term fix',
            'PrivateLink exposes a single service without routable address space',
            'NAT or proxy translation is a workable but fragile workaround',
            'Prevents recurrence with a central IP address plan',
          ],
        },
      ],
      takeaway:
        'Peering is simple and cheap but not transitive, so it does not scale to many VPCs. Use Transit Gateway as the hub, plan CIDRs centrally, and use PrivateLink when ranges overlap.',
    },

    // ───────────────────────── O. Debugging toolkit ─────────────────────────
    {
      id: 'net-debug-toolkit',
      title: 'Debugging connectivity with dig, curl and tcpdump',
      level: 'core',
      setup:
        "The final round is practical. The interviewer describes a broken connection and wants you to work down the layers, with commands.",
      steps: [
        {
          id: 'net-debug-toolkit-1',
          kind: 'open',
          interviewer:
            'A service in a private subnet intermittently times out calling https://api.partner.example.com. Nothing was deployed. Walk me through how you would debug it from the affected host, layer by layer.',
          modelAnswer:
            "I'd go bottom to top and isolate one layer at a time, since each tool answers one question. First **DNS**: `dig api.partner.example.com` from the host, checking it resolves, how fast, and to which IPs; slow or flapping answers show up here. Then **routing and reachability**: confirm the route table path to the NAT gateway, and test the TCP port directly with `nc -vz ip 443`, which separates network from application and TLS problems.\n\nIf TCP connects, I check **TLS** with `openssl s_client -servername`, looking for handshake failures or an expired or incomplete chain. Then **HTTP** with `curl -v`, and I use `-w` timing variables to see which phase is slow: name lookup, connect, TLS or first byte.\n\nIf the pattern is intermittent, I capture packets with `tcpdump` on the host. SYNs with no SYN-ACK means something drops before the server: security group, NACL, route, or NAT port exhaustion. An immediate RST means nothing is listening or a firewall is rejecting. A connection that establishes and then stalls points at retransmits, MTU, or the server side.\n\nI'd also check NAT gateway metrics for port allocation errors and Flow Logs for rejects, and write the symptom and cause in a notes file.",
          keyPoints: [
            'Works bottom to top: DNS, reachability, TLS, HTTP',
            'Uses nc or curl to separate network from TLS from application',
            'Uses curl timing variables to find the slow phase',
            'Interprets tcpdump patterns: SYN without SYN-ACK vs RST vs stall',
            'Checks NAT metrics and Flow Logs, records symptom to cause',
          ],
          code: {
            lang: 'bash',
            caption: 'One probe per layer, in order.',
            source:
              "dig +short api.partner.example.com\nnc -vz 203.0.113.10 443\nopenssl s_client -connect 203.0.113.10:443 -servername api.partner.example.com </dev/null\ncurl -sv https://api.partner.example.com/health -o /dev/null",
          },
        },
        {
          id: 'net-debug-toolkit-2',
          kind: 'code-fill',
          bridge: 'Good method. Let me see the commands. First, bypass DNS to test one specific backend.',
          interviewer: 'Fill in the blanks to force curl to use a specific IP for the hostname, and to capture only port 443 traffic with no name resolution.',
          lang: 'bash',
          template:
            'curl -sv --___ api.partner.example.com:443:203.0.113.10 https://api.partner.example.com/ -o /dev/null\nsudo tcpdump -i any -nn ___ 443 and host 203.0.113.10',
          blanks: [['resolve'], ['port', 'tcp port']],
          explanation:
            'curl --resolve pins a hostname and port to an IP while keeping the real hostname for SNI and the Host header, so you can test one backend without touching DNS. In tcpdump, -nn disables name and port resolution and the port primitive filters on port number.',
        },
        {
          id: 'net-debug-toolkit-3',
          kind: 'mcq',
          bridge: 'Good. Now read the output of curl timing.',
          interviewer:
            'You use curl -w with timing variables. Which variable isolates time spent on DNS lookup, rather than including later phases?',
          options: [
            {
              text: 'time_connect',
              why: 'time_connect is cumulative from the start, so it includes DNS lookup plus the TCP handshake. Subtract time_namelookup to isolate the handshake.',
            },
            {
              text: 'time_namelookup',
              why: 'Correct. It measures the time from the start until name resolution completed, so it is just the DNS phase.',
            },
            {
              text: 'time_starttransfer',
              why: 'This marks the time to first byte and includes DNS, connect, TLS and server processing, so it cannot isolate DNS.',
            },
            {
              text: 'time_total',
              why: 'time_total is the whole transfer duration and mixes every phase together.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'net-debug-toolkit-4',
          kind: 'open',
          bridge: "That's the one. Final question: you captured packets. What do the patterns tell you?",
          interviewer:
            'Your tcpdump shows the client sending SYN packets repeatedly with no SYN-ACK coming back. Another case shows an immediate RST. What does each pattern suggest and how do you narrow it down?',
          modelAnswer:
            "SYNs retransmitted with no reply mean the packets are being dropped or not delivered. A SYN-ACK that never returns could mean the SYN never arrived, or arrived and the reply was lost. That points at a silent block: a **security group** or **NACL** dropping it, a missing or wrong **route**, a blackhole route, or a NAT problem. Silent drops are what firewalls do by default, which is why you see timeouts rather than errors.\n\nAn immediate **RST** is an active refusal: the host was reached, but nothing is listening on that port, or a device chose to reject. That points at the app not running or bound to the wrong interface, a wrong port, or a firewall configured to reject rather than drop.\n\nTo narrow it down, I'd capture on both ends if I can. If the server's capture sees the SYN but no reply, the problem is the host or its security group. If the server never sees it, it's between us: routes, NACLs, NAT. Flow Logs on both network interfaces give the same view without access to the box. I'd record each as symptom to cause in notes so the next incident is faster.",
          keyPoints: [
            'Repeated SYN with no reply means a silent drop',
            'Lists security group, NACL, route and NAT as candidates',
            'Immediate RST means reached but refused or nothing listening',
            'Captures on both ends, or uses Flow Logs, to find where it stops',
            'Keeps a symptom to cause notes file',
          ],
          code: {
            lang: 'bash',
            caption: 'Show only SYNs and resets for one peer.',
            source:
              "sudo tcpdump -i any -nn 'host 203.0.113.10 and port 443 and (tcp[tcpflags] & (tcp-syn|tcp-rst) != 0)'",
          },
        },
      ],
      takeaway:
        'Debug connectivity one layer at a time with a tool per question. A silent timeout means a drop somewhere in the path, while an immediate RST means the host answered and said no.',
    },
    // ───────────────────────── P. MTU and PMTUD ─────────────────────────
    {
      id: 'net-mtu-pmtud',
      title: 'MTU, MSS and the path MTU black hole',
      level: 'deep',
      setup:
        'A classic that eats days: small requests work, large ones hang, and ping looks healthy. The interviewer wants to see if you think of packet size.',
      steps: [
        {
          id: 'net-mtu-pmtud-1',
          kind: 'open',
          interviewer:
            'Since a VPN tunnel was added between two networks, health checks and small API calls work, but uploads and large responses hang. TLS handshakes to some hosts stall after the ClientHello. ping works. What is your theory and how do you prove it?',
          modelAnswer:
            "That pattern, small packets fine and large ones silently dying, is an MTU problem. The tunnel adds header overhead, so the path MTU is smaller than the usual 1500 bytes. Normally a router that can't forward a packet with the Don't Fragment bit set sends back an ICMP 'fragmentation needed' message, and the sender lowers its segment size. That's path MTU discovery. If a firewall or security group drops that ICMP, the sender never learns, keeps sending full-size packets, and they vanish: a **PMTUD black hole**. The TCP handshake and small requests work because they fit, and the large TLS server certificate flight is exactly what doesn't.\n\nTo prove it, I ping with the DF bit set and a chosen payload: `ping -M do -s 1472 host` should pass on a 1500 MTU path, since 1472 plus 28 bytes of headers is 1500. I step the size down until it passes, which gives me the real path MTU, and `tracepath` can show where it drops.\n\nFixes: allow ICMP type 3 code 4 through, which is the right one, and clamp the TCP MSS on the tunnel so endpoints never send oversized segments. Lowering the interface MTU is the blunt option. I'd re-test with a large transfer afterwards.",
          keyPoints: [
            'Small works, large hangs, ping fine: suspect MTU',
            'Tunnels and overlays reduce the path MTU below 1500',
            'PMTUD depends on ICMP fragmentation-needed reaching the sender; filtering it creates a black hole',
            'Proves with ping -M do and a payload size; 1472 plus 28 equals 1500',
            'Fixes: allow the ICMP type, clamp MSS, or lower interface MTU',
          ],
          code: {
            lang: 'bash',
            caption: 'Find the largest unfragmented payload, and clamp MSS on a Linux gateway.',
            source:
              'ping -c 3 -M do -s 1472 10.20.0.15\ntracepath 10.20.0.15\n\nsudo iptables -t mangle -A FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu',
          },
        },
        {
          id: 'net-mtu-pmtud-2',
          kind: 'code-fill',
          bridge: 'That is the theory I wanted. Now do the arithmetic and the command.',
          interviewer: 'Fill in the ping flag value that forbids fragmentation, and the largest payload that fits in a 1500 byte MTU (20 byte IP header, 8 byte ICMP header).',
          lang: 'bash',
          template: 'ping -c 3 -M ___ -s ___ 10.20.0.15',
          blanks: [['do'], ['1472']],
          explanation:
            'On Linux, -M do sets the Don\'t Fragment bit, so an oversized packet is dropped and reported instead of being fragmented. The payload is 1500 minus 20 for the IP header and 8 for the ICMP header, which is 1472. If that fails and a smaller size passes, the path MTU is below 1500.',
        },
        {
          id: 'net-mtu-pmtud-3',
          kind: 'mcq',
          bridge: 'Right. A security engineer proposes blocking all ICMP at the perimeter to reduce attack surface.',
          interviewer: 'Which ICMP message must still be allowed for path MTU discovery to work?',
          options: [
            {
              text: 'Echo request and echo reply (ping)',
              why: 'These support diagnostics but play no part in discovering the path MTU.',
            },
            {
              text: 'Time exceeded',
              why: 'This is what traceroute relies on, to report an expired TTL. It does not carry MTU information.',
            },
            {
              text: 'Destination unreachable, fragmentation needed (type 3, code 4)',
              why: 'Correct. A router sends this when a packet with DF set is too big, and it states the next-hop MTU. For IPv6 the equivalent is Packet Too Big, and it must never be filtered.',
            },
            {
              text: 'Redirect',
              why: 'Redirects advise a better next hop for routing and have nothing to do with packet size.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'net-mtu-pmtud-4',
          kind: 'oneword',
          bridge: 'Good. And the workaround on the tunnel itself rewrites a TCP option in the SYN.',
          interviewer: 'Which TCP option, negotiated in the handshake, tells the peer the largest segment you will accept?',
          accepted: ['mss', 'maximum segment size', 'tcp mss'],
          explanation:
            'The MSS option, maximum segment size, is advertised in the SYN. A gateway that clamps it lowers the value so both ends send segments that fit through the tunnel, avoiding the need for working PMTUD at all.',
        },
      ],
      takeaway:
        'Small works and large hangs means MTU. Prove it with ping -M do, allow ICMP fragmentation-needed, and clamp MSS on tunnels.',
    },

    // ───────────────────────── Q. Kubernetes DNS ─────────────────────────
    {
      id: 'net-k8s-dns',
      title: 'Kubernetes DNS: ndots, CoreDNS and conntrack',
      level: 'deep',
      setup:
        'Services in a cluster show random 5 second latency spikes and occasional "temporary failure in name resolution". The interviewer asks how you would narrow it down.',
      steps: [
        {
          id: 'net-k8s-dns-1',
          kind: 'open',
          interviewer:
            'Pods in your cluster see occasional 5 second delays and sporadic name resolution failures when calling external APIs. CoreDNS looks healthy. What do you suspect and what do you check?',
          modelAnswer:
            "Three things, in order of how often I've seen them. First, the **search path and ndots**. A pod's resolv.conf by default has `ndots:5` and several search domains, so a name with fewer than five dots, like `api.partner.example.com`, is tried with each cluster suffix first, such as `.svc.cluster.local`, before the name as written. With A and AAAA queries that is many lookups, mostly NXDOMAIN, for every new connection. That multiplies load on CoreDNS and adds latency.\n\nSecond, **CoreDNS capacity**: CPU throttling, too few replicas, or high cache miss rates. I'd check its request duration and error metrics and the pod's CPU limits.\n\nThird, the **conntrack race** on UDP: parallel A and AAAA queries from one socket can hit a kernel race, depending on kernel version, where a packet is dropped and the client waits out its 5 second timeout. `conntrack -S` showing insert_failed on the node is the sign.\n\nMitigations: use fully qualified names with a trailing dot for hot external hosts, lower `ndots` to 2 for workloads that mostly call external names, run NodeLocal DNSCache so queries stay on the node, scale CoreDNS, and reuse connections so you resolve less often. I'd measure DNS latency from a pod before and after.",
          keyPoints: [
            'ndots:5 plus search domains multiplies queries for external names',
            'CoreDNS capacity, throttling and cache miss rate',
            'UDP conntrack race can cause 5 second timeouts, kernel dependent',
            'Mitigations: FQDN with trailing dot, lower ndots, NodeLocal DNSCache, scale CoreDNS',
            'Reuse connections to resolve less; measure from inside a pod',
          ],
          code: {
            lang: 'yaml',
            caption: 'Per-pod resolver tuning. Keep dnsPolicy ClusterFirst so cluster service names still resolve.',
            source:
              'spec:\n  dnsPolicy: ClusterFirst\n  dnsConfig:\n    options:\n      - name: ndots\n        value: "2"\n  containers:\n    - name: api\n      image: registry.example.com/api:1.4',
          },
        },
        {
          id: 'net-k8s-dns-2',
          kind: 'code-bug',
          bridge: 'Good. A teammate tried to cut DNS overhead by changing the policy, and now the app cannot find its own database service.',
          interviewer: 'Which line broke in-cluster service discovery?',
          code: {
            lang: 'yaml',
            source:
              'spec:\n  dnsPolicy: Default\n  dnsConfig:\n    options:\n      - name: ndots\n        value: "2"\n  containers:\n    - name: api\n      image: registry.example.com/api:1.4',
          },
          bugLines: [2],
          explanation:
            'Despite the name, dnsPolicy Default is not the default; it makes the pod inherit the node resolver configuration, which knows nothing about cluster.local, so service names like orders-db.prod.svc stop resolving. The real default is ClusterFirst. Keep ClusterFirst and tune behaviour through dnsConfig options.',
          fixedSource:
            'spec:\n  dnsPolicy: ClusterFirst\n  dnsConfig:\n    options:\n      - name: ndots\n        value: "2"\n  containers:\n    - name: api\n      image: registry.example.com/api:1.4',
        },
        {
          id: 'net-k8s-dns-3',
          kind: 'mcq',
          bridge: 'Fixed. Now check your reading of the search path.',
          interviewer: 'With ndots:5, what does the resolver do first when a pod looks up api.partner.example.com (three dots)?',
          options: [
            {
              text: 'Queries the name as written, and only falls back to search domains on failure',
              why: 'That happens only when the name has at least ndots dots, or ends with a trailing dot. Three dots is fewer than five.',
            },
            {
              text: 'Appends each search domain in turn, such as .default.svc.cluster.local, and tries the bare name last',
              why: 'Correct. A name with fewer dots than ndots is treated as possibly relative, so the search list is tried first. Each miss is an extra round trip, which is why a trailing dot or a lower ndots helps.',
            },
            {
              text: 'Switches to TCP because the name is long',
              why: 'Transport choice depends on response size or truncation, not on name length.',
            },
            {
              text: 'Asks only CoreDNS for AAAA and skips A records',
              why: 'Resolvers normally ask for both A and AAAA, which is part of why the query count multiplies.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'net-k8s-dns-4',
          kind: 'oneword',
          bridge: 'Last piece. Which add-on would you deploy so most lookups never leave the node?',
          interviewer: 'What is the Kubernetes add-on called that runs a DNS cache on every node to reduce CoreDNS load and conntrack pressure?',
          accepted: ['nodelocal dnscache', 'node local dns cache', 'nodelocaldns', 'node local dns', 'nodelocal dns cache', 'nodelocal dns', 'nodelocal'],
          explanation:
            'NodeLocal DNSCache runs a caching agent as a DaemonSet on each node, so pods query a local address and misses go upstream to CoreDNS, which cuts latency and avoids many conntrack entries for UDP DNS.',
        },
      ],
      takeaway:
        'Random DNS delays in Kubernetes are usually ndots search-path amplification, CoreDNS limits or the UDP conntrack race. Use FQDNs, tune ndots, and add NodeLocal DNSCache.',
    },

  ],
}
