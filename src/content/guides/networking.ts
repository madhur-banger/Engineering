import type { Block, Guide } from '../guide-schema'

const r = String.raw
const p = (text: string): Block => ({ type: 'p', text })
const code = (lang: Extract<Block, { type: 'code' }>['lang'], caption: string, source: string): Block => ({ type: 'code', lang, caption, source })
const callout = (tone: Extract<Block, { type: 'callout' }>['tone'], title: string, text: string): Block => ({ type: 'callout', tone, title, text })
const list = (items: string[], ordered = false): Block => ({ type: 'list', ordered, items })

const MEASURED = 'Output from Docker Desktop (kernel 6.12.54-linuxkit). Timings depend on the machine; the shape does not.'

export const guide: Guide = {
  slug: 'networking',
  intro:
    "This guide teaches the network stack the way an operator meets it: a TCP connection from SYN to TIME_WAIT, why a young connection is slow, what Nagle and delayed ACKs do to a 1 ms RPC, how a name becomes an address and why DNS changes never land on time, what a TLS handshake proves and how certificates fail, what HTTP/2 and caching headers change, how load balancers behave during a deploy, how a VPC is laid out, and why a packet one byte too big can vanish. Every concept ends in a command you can run in a throwaway Linux container. Four labs make you break things: port exhaustion, an expired and an incomplete certificate, a 502 from an idle timeout, and an MTU black hole. It does not cover BGP, IPv6, QUIC internals, service meshes or the AWS-only pieces you cannot run on a laptop.",
  readingMinutes: 85,
  sections: [
    // ───────────────────────── 1 ─────────────────────────
    {
      id: 'mental-model',
      title: 'The mental model: layers, packets and one throwaway lab',
      blocks: [
        p("A network is a set of agreements about how to wrap bytes. Your program writes to a socket. The kernel cuts the bytes into TCP segments, wraps each in an IP packet with source and destination addresses, wraps that in a frame for the next hop, and a card puts it on a wire. Each router strips the frame, reads the destination address, picks the next hop from its routing table and re-wraps the packet. Nothing in the middle reads your bytes. Nearly every production problem is one layer lying to another: an application that believes a connection is open when the peer closed it, a router that silently drops a packet it should have rejected, a cache that outlives the fact it cached."),
        p("Four layers carry the weight here. **Link and IP** move a packet across hops. **TCP** (and UDP beside it) turns packets into a byte stream or loose datagrams. **TLS** makes the stream private with an authenticated peer. **HTTP** gives it request and response structure. DNS sits beside them, turning names into the addresses IP needs. When something fails, ask which layer first. A name that does not resolve is DNS. A connect that hangs is IP or a firewall. A connect refused instantly is TCP with nobody listening. A handshake that aborts is TLS. A 502 is HTTP, but its root cause may be any layer below."),
        {
          type: 'terms',
          items: [
            { term: 'Packet and segment', meaning: 'A packet is the IP-level unit with source and destination addresses. A TCP segment is the chunk of a byte stream carried inside one packet.' },
            { term: 'Ephemeral port', meaning: 'A short-lived source port the kernel picks for an outgoing connection, from a configured range (32768 to 60999 by default on Linux).' },
            { term: 'RTT', meaning: 'Round-trip time: how long a packet and its reply take. It sets the floor for any exchange that needs an answer before continuing.' },
            { term: 'MTU and MSS', meaning: 'MTU is the largest IP packet a link carries (1500 bytes on ordinary Ethernet). MSS is the largest TCP payload per segment, normally MTU minus 40 bytes of headers.' },
            { term: 'Recursive and authoritative DNS server', meaning: 'An authoritative server holds the records for a zone. A recursive resolver does the lookup work for clients and caches the answers.' },
            { term: 'SNI', meaning: 'Server Name Indication: the hostname a TLS client sends in its first message so one IP address can present many certificates.' },
            { term: 'NAT', meaning: 'Network address translation: a router rewrites addresses on packets so many private hosts share one public address.' },
          ],
        },
        p("The labs need a real Linux kernel with the networking tools installed, and you want to break it without consequences. One privileged container does it: it has its own network namespace, so `tc`, `iptables` and `ip link` change only that container, and `ip netns` inside it lets us build whole toy networks later. Docker on a Mac runs a small Linux VM and every container shares its kernel, so all numbers below come from that VM. `--privileged` is acceptable here because the container is disposable and holds nothing; do not copy the flag into anything you deploy."),
        code('dockerfile', 'Save as Dockerfile in an empty working directory. Every tool used in this guide is in this one image.', r`FROM debian:bookworm-slim
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    iproute2 tcpdump dnsutils curl openssl netcat-openbsd python3 iputils-ping iputils-tracepath \
    iptables dnsmasq nginx libnginx-mod-stream procps ca-certificates conntrack`),
        code('bash', 'Build the image, then start one long-lived privileged container with the working directory mounted at /lab. All later files are saved in that directory on your host and run inside the container.', r`docker build -t netlab .
docker run -d --name lab --privileged -v "$PWD":/lab -w /lab netlab sleep infinity
docker exec lab sh -c 'ip -brief addr show eth0; ip route; ss -s | head -2; uname -r'`),
        code('text', 'Real output. The container has one interface, a default route through the Docker bridge, and a TCP socket summary. MEASURED_NOTE'.replace('MEASURED_NOTE', MEASURED), r`eth0@if24        UP             172.17.0.2/16
default via 172.17.0.1 dev eth0
172.17.0.0/16 dev eth0 proto kernel scope link src 172.17.0.2
Total: 5
TCP:   17 (estab 0, closed 17, orphaned 0, timewait 0)
6.12.54-linuxkit`),
      ],
    },

    // ───────────────────────── 2 ─────────────────────────
    {
      id: 'tcp',
      title: 'TCP: the handshake, the states and TIME_WAIT',
      blocks: [
        p("TCP gives two programs a reliable, ordered byte stream over an unreliable packet network. It does that with sequence numbers (every byte has one), acknowledgements (the receiver says which bytes arrived), retransmission (the sender resends what is not acknowledged in time) and windows (the receiver and the network each limit how much may be in flight). A connection exists only as state in the two endpoints' kernels. The routers in between know nothing about it, which is why a NAT device or a firewall has to invent its own tracking table, and why that table can expire while both endpoints still think the connection is open."),
        p("Opening takes three packets. The client sends a **SYN** with a random initial sequence number and its options (maximum segment size, window scale, timestamps, SACK). The server answers **SYN-ACK**, acknowledging the client's number and offering its own. The client sends an **ACK**, and data can flow. The cost is one round trip before the first request byte leaves, which is why connection reuse matters so much on a long path. Closing is separate for each direction: each side sends a **FIN** when it has no more to send, and the other side acknowledges it. A **RST** is the abrupt version: it says this connection does not exist or is aborted."),
        p("Reading `ss` output is mostly reading the state column, so it pays to know the states. `LISTEN` is a server waiting. `SYN-SENT` is a client whose SYN has no answer yet, and a pile of these means the peer or the path is not answering. `ESTABLISHED` is normal. The side that closes first goes `FIN-WAIT-1`, then `FIN-WAIT-2` once its FIN is acknowledged; the side that receives that FIN goes `CLOSE-WAIT` and stays there until its own application calls close. Many sockets in `CLOSE-WAIT` are always an application bug: the program was told the peer left and never closed its end. The first closer finishes in `TIME-WAIT`."),
        code('bash', 'Capture one HTTP request on the loopback interface. tcpdump -S prints absolute sequence numbers; -nn disables name lookups. Run the server, then the capture with a delayed client in the same shell.', r`docker exec lab sh -c '
python3 -m http.server 9000 --bind 127.0.0.1 >/dev/null 2>&1 &
sleep 1
(sleep 1; curl -s -o /dev/null -H "Connection: close" http://127.0.0.1:9000/) &
tcpdump -nn -i lo -S -c 11 "tcp port 9000" 2>&1 | tail -n +3 | cut -c1-165'`),
        code('text', 'Real output, trimmed to the interesting columns. Line 1 to 3 are the handshake: [S], [S.] (SYN-ACK) and [.] (ACK). Line 4 carries the 97-byte request ([P.] is push plus ack). The client, not the server, sends the first [F.], so the client will hold TIME_WAIT. ' + MEASURED, r`IP 127.0.0.1.50854 > 127.0.0.1.9000: Flags [S],  seq 3463009042, win 65495, options [mss 65495,sackOK,TS val 1960774215 ecr 0,nop,wscale 7]
IP 127.0.0.1.9000 > 127.0.0.1.50854: Flags [S.], seq 275868408, ack 3463009043, win 65483, options [mss 65495,sackOK,TS ...,wscale 7]
IP 127.0.0.1.50854 > 127.0.0.1.9000: Flags [.],  ack 275868409, win 512
IP 127.0.0.1.50854 > 127.0.0.1.9000: Flags [P.], seq 3463009043:3463009140, ack 275868409, length 97
IP 127.0.0.1.9000 > 127.0.0.1.50854: Flags [.],  ack 3463009140
IP 127.0.0.1.9000 > 127.0.0.1.50854: Flags [P.], seq 275868409:275868564, length 155
IP 127.0.0.1.9000 > 127.0.0.1.50854: Flags [P.], seq 275868564:275869404, length 840
IP 127.0.0.1.50854 > 127.0.0.1.9000: Flags [F.], seq 3463009140, ack 275869404
IP 127.0.0.1.9000 > 127.0.0.1.50854: Flags [F.], seq 275869404, ack 3463009141`),
        p("**TIME_WAIT** is the state people fear and should understand. The first closer keeps its socket for 60 seconds after the final ACK (Linux fixes this) so a lost last ACK can be answered and a delayed duplicate cannot be mistaken for data on a new connection with the same source and destination addresses and ports. It costs a few hundred bytes and is not a leak. It becomes a problem when a client opens a new connection per request to one destination, because each pins a local ephemeral port for a minute. With the default range of 32768 to 60999 (28,232 ports) that is roughly 470 new connections per second per destination, and the error is `EADDRNOTAVAIL`, shown by most runtimes as `cannot assign requested address`."),
        callout('example', 'Worked example: when does a client run out of ports', "Range 32768 to 60999 gives 60999 - 32768 + 1 = 28,232 ports. Each closed connection holds its port for 60 s. Sustainable rate to one destination = 28,232 / 60 = 470 new connections per second. A checkout service making 3,000 calls per second with one connection each needs 3,000 x 60 = 180,000 ports in TIME_WAIT, about 6.4 times what exists, and runs dry after 28,232 / 3,000 = 9.4 seconds. Pooling 50 keep-alive connections instead uses 50 ports in total. Widening the range to 1024-65535 only moves the limit from 470 to about 1,075 per second (64,512 / 60), which is why reuse, not tuning, is the fix."),
        p("Two more failure shapes are worth telling apart on sight, because they look alike from the application. When a host is reachable and nothing listens on the port, the kernel answers a SYN with a **RST** and the client sees `connection refused` immediately. When a firewall or a security group **drops** the SYN, nothing comes back, the client retransmits the SYN at 1 s, then 3 s, then 7 s, and the application sees a timeout after its connect timeout. Refused means a host answered and said no. Timed out means a silence you have to explain."),
        code('bash', 'Compare a closed port with a dropped port. The iptables rule is added and removed inside the lab container only.', r`docker exec lab sh -c '
iptables -A INPUT -p tcp --dport 9999 -j DROP
timeout 4 tcpdump -nn -l -i lo "tcp port 9998 or tcp port 9999" 2>/dev/null > /tmp/rst.txt &
sleep 0.5
for p in 9998 9999; do curl -s -o /dev/null --connect-timeout 3 -w "port $p curl exit=%{exitcode}\n" http://127.0.0.1:$p/; done
sleep 4
sed -E "s/^[0-9:.]+ IP //; s/, (seq|ack|win|options).*//" /tmp/rst.txt
iptables -D INPUT -p tcp --dport 9999 -j DROP'`),
        code('text', 'Real output. Exit 7 is curl for connection refused, exit 28 is a timeout. Port 9998 gets an immediate RST ([R.]); port 9999 gets three SYNs and silence. ' + MEASURED, r`port 9998 curl exit=7
port 9999 curl exit=28
127.0.0.1.36558 > 127.0.0.1.9998: Flags [S]
127.0.0.1.9998 > 127.0.0.1.36558: Flags [R.]
127.0.0.1.45200 > 127.0.0.1.9999: Flags [S]
127.0.0.1.45200 > 127.0.0.1.9999: Flags [S]
127.0.0.1.45200 > 127.0.0.1.9999: Flags [S]`),
        p("The other state to recognise is `CLOSE-WAIT`. A server that accepts connections and never closes them (the classic leak is keeping every socket in a list) leaves the server side in `CLOSE-WAIT` and each hung-up client in `FIN-WAIT-2`, indefinitely. File descriptors leak with them until the process hits its open-file limit. The fix is in the server code, not in a sysctl: `ss -tan | awk 'NR>1{print $1}' | sort | uniq -c` shows the state counts."),
      ],
    },

    // ───────────────────────── 3 ─────────────────────────
    {
      id: 'throughput',
      title: 'Why a young connection is slow: congestion control, Nagle, UDP and packet size',
      blocks: [
        p("TCP does not know how fast the path is, so it probes. A new connection starts with a small **congestion window** (cwnd), the segments allowed in flight unacknowledged. RFC 6928 recommends an initial window of 10 segments, at most 14,600 bytes, and Linux uses 10. In **slow start** the window doubles every round trip until a threshold or loss; then it grows gently. Three duplicate ACKs trigger a fast retransmit and a smaller cut; a retransmission timeout (silence) collapses the window and restarts slow start. Linux also defaults `tcp_slow_start_after_idle` to 1, so an idle keep-alive connection pays the ramp-up again. Consequences: a short transfer on a fresh connection spends most of its life ramping up, and one connection's ceiling is its window divided by RTT, so a long path with a small window leaves the link idle. The window that fills a path is the **bandwidth-delay product**."),
        callout('example', 'Worked example: filling an 80 ms path', "A 1 Gbit/s link with 80 ms RTT holds 1,000,000,000 bits/s x 0.080 s = 80,000,000 bits = 10 MB in flight, about 6,900 segments of 1,448 bytes. Slow start from 10 segments doubles each RTT: 10, 20, 40, 80, 160, 320, 640, 1,280, 2,560, 5,120, 10,240. Ten doublings, so about 800 ms before the window fills the pipe. A receive window capped at 128 KB limits the same path to 131,072 bytes / 0.080 s = 1.6 MB/s (13 Mbit/s) however fast the link is."),
        p("To see it, we add 40 ms of delay on the loopback interface in each direction with `tc netem` (so the RTT is about 88 ms, as the ping below confirms), set the loopback MTU to 1500 so segments are realistic, and serve a 5 MB file with nginx. Then we sample the server's cwnd while a client downloads it."),
        code('text', 'Save as static.conf. A minimal nginx that serves /srv on 127.0.0.1:9300.', r`daemon off;
pid /tmp/static.pid;
error_log /tmp/static-error.log;
events {}
http {
  access_log off;
  server {
    listen 127.0.0.1:9300;
    root /srv;
  }
}`),
        code('bash', 'Set up the delay, serve the file, then compare fresh connections with a reused one. ip tcp_metrics flush and tcp_no_metrics_save stop the kernel from carrying the previous connection\'s congestion history into the next one.', r`docker exec lab sh -c '
ip link set dev lo mtu 1500
tc qdisc add dev lo root netem delay 40ms limit 100000
ping -c 2 -i 0.3 127.0.0.1 | tail -1
mkdir -p /srv && head -c 5000000 /dev/urandom > /srv/blob.bin
(nginx -c /lab/static.conf >/dev/null 2>&1 &); sleep 1
sysctl -w net.ipv4.tcp_no_metrics_save=1 >/dev/null
URL=http://127.0.0.1:9300/blob.bin
for i in 1 2 3; do ip tcp_metrics flush; curl -s -o /dev/null -w "fresh connection: %{time_total}s\n" $URL; done
F="-s -o /dev/null -w new_connections=%{num_connects}_total=%{time_total}s\n $URL"
ip tcp_metrics flush; curl $F --next $F --next $F'`),
        code('text', 'Real output. The round trip is 88 ms. Each fresh 5 MB download takes 2.3 to 3.5 seconds, while the second and third request on the same connection take 0.17 s, because the window is already open. The first request on the shared connection (1.49 s) still pays slow start. Timings are machine-dependent; the cold versus warm gap is the lesson.', r`rtt min/avg/max/mdev = 88.072/88.296/88.521/0.224 ms
fresh connection: 2.355668s
fresh connection: 3.476534s
fresh connection: 2.330658s
new_connections=1_total=1.489760s
new_connections=0_total=0.165856s
new_connections=0_total=0.169561s`),
        p("**Nagle's algorithm** attacks the opposite problem: tiny packets. While any sent data is unacknowledged, the sender holds back further small writes until the ACK arrives or it has a full segment. The receiver's **delayed ACK** waits up to about 40 ms hoping to piggyback the acknowledgement on response data. Combine them with a client that sends a small header, then a small body, in two writes. The header goes out. The body is held by Nagle because the header is unacknowledged. The server has an incomplete request, so it has nothing to send back, so it sits on its delayed ACK. Each side waits for the other until the ACK timer fires. The result is a latency floor of almost exactly 40 ms on calls that should take a fraction of a millisecond."),
        code('python', 'Save as nagle_server.py. A request is exactly 20 bytes (a header and a body); the server replies only when it has all of it.', r`import socket

srv = socket.socket()
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
srv.bind(("127.0.0.1", 9200))
srv.listen()
while True:
    conn, _ = srv.accept()
    with conn:
        while True:
            # A request is a 10 byte header line plus a 10 byte body line.
            data = b""
            while len(data) < 20:
                chunk = conn.recv(4096)
                if not chunk:
                    break
                data += chunk
            if len(data) < 20:
                break
            conn.sendall(b"ok\n")`),
        code('python', 'Save as nagle_client.py. Three variants: default (Nagle on, two writes), TCP_NODELAY (two writes), and one coalesced write. The first five calls are skipped because Linux ACKs a new connection eagerly.', r`import socket, statistics, sys, time

variant = sys.argv[1]  # nagle | nodelay | coalesced
s = socket.create_connection(("127.0.0.1", 9200))
if variant == "nodelay":
    s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
header, body = b"HEADER-001", b"BODY-00001"
lat = []
for _ in range(30):
    t = time.perf_counter()
    if variant == "coalesced":
        s.sendall(header + body)
    else:
        s.sendall(header)
        s.sendall(body)
    s.recv(16)
    lat.append((time.perf_counter() - t) * 1000)
lat = lat[5:]  # skip the connection's quick-ACK warm-up
print(f"{variant:10s} median={statistics.median(lat):6.2f} ms  max={max(lat):6.2f} ms")`),
        code('bash', 'Remove the netem delay first so the numbers are not polluted, then run the three variants.', r`docker exec lab sh -c 'tc qdisc del dev lo root; ip link set dev lo mtu 65536; pkill nginx; true'
docker exec -d lab python3 /lab/nagle_server.py; sleep 1
docker exec lab sh -c 'for v in nagle nodelay coalesced; do python3 /lab/nagle_client.py $v; done'`),
        code('text', 'Real output. Nagle plus delayed ACK produces a 43 ms median on a call whose real cost is 0.07 ms, a 600-fold slowdown. TCP_NODELAY and writing the message in one piece both remove it. Fix the write pattern first (one write, or writev); set TCP_NODELAY as well on latency-sensitive sockets. ' + MEASURED, r`nagle      median= 43.56 ms  max= 46.46 ms
nodelay    median=  0.08 ms  max=  0.09 ms
coalesced  median=  0.07 ms  max=  0.07 ms`),
        p("**UDP** is the other transport. It adds ports and a checksum to IP and nothing else: no handshake, no retransmission, no ordering, no congestion control. That is the right trade for data that is worthless when late (voice, game state, a metrics datagram) and the reason QUIC is built on it, adding its own reliability and encryption on top. The costs are silent. A sender cannot tell whether anyone received its datagram, and a receiver that falls behind drops packets with no error to the sender. The script below sends 2,000 StatsD-style datagrams to a receiver with a 4 KB buffer that is not reading fast enough."),
        code('python', 'Save as udp_loss.py. sendto never raises, whatever the receiver does. ', r`import socket

rx = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
rx.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4096)  # a tiny buffer, like a collector that fell behind
rx.bind(("127.0.0.1", 8125))
tx = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)

sent = 2000
for i in range(sent):
    tx.sendto(b"checkout.requests:1|c", ("127.0.0.1", 8125))  # never raises, whatever the receiver does

rx.setblocking(False)
got = 0
while True:
    try:
        rx.recv(2048); got += 1
    except BlockingIOError:
        break
print(f"sent={sent} received={got} silently_lost={sent-got}")
`),
        code('bash', 'Run it and read the kernel counters the sender never sees. nstat -n resets the baseline first.', r`docker exec lab sh -c 'nstat -n; python3 /lab/udp_loss.py; nstat | grep UdpRcvbufErrors'`),
        code('text', 'Real output. 1,990 of 2,000 datagrams vanished and the sender saw nothing. The only evidence is UdpRcvbufErrors on the receiving host: watch that counter on any UDP collector. ' + MEASURED, r`sent=2000 received=10 silently_lost=1990
UdpRcvbufErrors                 1990               0.0`),
        p("The last piece is **packet size**. Ethernet's MTU is 1500 bytes; TCP subtracts 40 bytes of headers and advertises an MSS of 1460 (less with options such as timestamps, which is why ss reports mss:1448 on the 1500-byte loopback used above). If the path contains a smaller MTU, such as a VPN or overlay, senders rely on **path MTU discovery** (RFC 1191): a router that cannot forward a Don't Fragment packet drops it and returns ICMP Destination Unreachable code 4 (fragmentation needed) with the next-hop MTU, and the sender shrinks its segments. Lab 4 filters that message and watches transfers hang. The quick check is a DF ping: payload plus 28 bytes of headers must fit, so 1472 on a 1500 link."),
      ],
    },

    // ───────────────────────── 4 ─────────────────────────
    {
      id: 'dns',
      title: 'DNS: resolution, records, caching and why cutovers never land on time',
      blocks: [
        p("IP routes to numbers, people use names, and DNS connects them. Your program calls the C library or its own runtime resolver, a **stub resolver**, which checks `/etc/hosts` and its cache, then asks a configured **recursive resolver** (the VPC resolver, a corporate server, a public one). The recursive resolver does the real work: with no cached answer it asks a **root server**, which refers it to the top-level domain servers (`.com`), which refer it to the zone's **authoritative** servers, named in `NS` records. The authoritative server answers, and the recursive resolver caches the answer for its TTL. Incidents come from the caches: application runtime, OS, sidecar and recursive resolver each may hold an answer longer than you think."),
        {
          type: 'table',
          caption: 'The record types you will meet. Everything in DNS is a record with a name, a type, a TTL and data.',
          head: ['Type', 'Maps', 'Notes'],
          rows: [
            ['A / AAAA', 'name to an IPv4 / IPv6 address', 'Several records for one name give simple round-robin spreading; resolvers may reorder them.'],
            ['CNAME', 'name to another name', 'An alias. Lookup restarts at the target. Cannot coexist with any other record at the same name.'],
            ['NS', 'zone to its authoritative servers', 'Delegation: how a parent zone points at a child zone.'],
            ['SRV', 'service name to host, port, priority, weight', 'Used for discovery where the port is not fixed, including Kubernetes headless services.'],
          ],
        },
        p("The **CNAME at the zone apex** restriction trips everyone once. A CNAME says this name is only an alias, so no other data may exist at that name. The apex of `example.com` must carry `SOA` and `NS` records, so it cannot also be a CNAME. DNS providers work around it with proprietary ALIAS or flattened records (Route 53 calls them alias records) that return the target's addresses as plain A records. **Negative answers are cached too**: an NXDOMAIN is remembered for the zone's SOA minimum, so a record you create seconds after someone looked it up may stay invisible for minutes."),
        p("To watch this work without depending on the internet, we run two small DNS servers inside the lab container. One is the authoritative server for a fake zone `lab.test` on 127.0.0.2. The other is a recursive caching resolver on 127.0.0.1 that forwards everything to the first. dnsmasq's `auth-ttl` sets the TTL on authoritative answers (the default is 600 seconds). `local=/cluster.local/` makes the resolver answer NXDOMAIN itself for names under `cluster.local`, standing in for a Kubernetes DNS server later in this section."),
        code('text', 'Save as auth.conf: the authoritative server for lab.test.', r`no-resolv
no-hosts
bind-interfaces
listen-address=127.0.0.2
auth-server=ns1.lab.test,127.0.0.2
auth-zone=lab.test,127.0.0.0/8
auth-ttl=30
host-record=api.lab.test,10.0.0.5
host-record=api.partner.lab.test,10.0.0.7
cname=www.lab.test,api.lab.test
srv-host=_http._tcp.lab.test,api.lab.test,8080,10,60
txt-record=lab.test,"v=lab1"`),
        code('text', 'Save as cache.conf: the recursive caching resolver. log-queries writes every query it receives to a file, which we use later to count lookups.', r`no-resolv
no-hosts
bind-interfaces
listen-address=127.0.0.1
server=127.0.0.2
cache-size=1000
log-queries
log-facility=/tmp/cache.log
local=/cluster.local/`),
        code('bash', 'Start both servers and ask the authoritative server directly for each record type, then ask the cache three times, four seconds apart.', r`docker exec lab sh -c '
dnsmasq -C /lab/auth.conf --pid-file=/tmp/auth.pid
dnsmasq -C /lab/cache.conf --pid-file=/tmp/cache.pid; sleep 1
dig @127.0.0.2 api.lab.test A +noall +answer
dig @127.0.0.2 lab.test NS +noall +answer
dig @127.0.0.2 lab.test SOA +noall +answer
dig @127.0.0.2 www.lab.test A +noall +answer
dig @127.0.0.2 _http._tcp.lab.test SRV +noall +answer
echo "--- via the caching resolver, 4 s apart"
for i in 1 2 3; do dig @127.0.0.1 api.lab.test A +noall +answer; sleep 4; done'`),
        code('text', 'Real output. The CNAME answer includes the target record, which is how one query resolves a chain. The SRV data reads priority 10, weight 60, port 8080, target api.lab.test. Through the cache the TTL counts down 30, 26, 22: the resolver is serving its stored copy, not asking again.', r`api.lab.test.		30	IN	A	10.0.0.5
lab.test.		30	IN	NS	ns1.lab.test.
lab.test.		30	IN	SOA	ns1.lab.test. hostmaster.ns1.lab.test. 1797759494 1200 180 1209600 30
www.lab.test.		30	IN	CNAME	api.lab.test.
api.lab.test.		30	IN	A	10.0.0.5
_http._tcp.lab.test.	30	IN	SRV	10 60 8080 api.lab.test.
--- via the caching resolver, 4 s apart
api.lab.test.		30	IN	A	10.0.0.5
api.lab.test.		26	IN	A	10.0.0.5
api.lab.test.		22	IN	A	10.0.0.5`),
        p("Now the production half. A DNS change takes effect for each client only when that client's cache expires, and the slowest cache wins. So a cutover is planned in stages. Days before, **lower the TTL** (60 seconds, say) and wait at least the old TTL so every cache has picked up the short one. Then change the record. Afterwards, raise the TTL again, because a very low TTL multiplies query volume and makes a DNS provider outage hurt sooner. The demo moves `api.lab.test` from 10.0.0.5 to 10.0.0.9 while the resolver has the old answer cached."),
        code('bash', 'Warm the cache, move the record on the authoritative side, then watch the resolver keep returning the old answer until its TTL expires. kill and restart is how dnsmasq reloads host-record lines.', r`docker exec lab sh -c '
dig @127.0.0.1 api.lab.test A +noall +answer
sed -i "s/10.0.0.5/10.0.0.9/" /lab/auth.conf; kill $(cat /tmp/auth.pid); sleep 1
dnsmasq -C /lab/auth.conf --pid-file=/tmp/auth.pid; sleep 1
echo "authoritative now says:"; dig @127.0.0.2 api.lab.test A +noall +answer
echo "resolver says:"; dig @127.0.0.1 api.lab.test A +noall +answer
until [ "$(dig @127.0.0.1 api.lab.test A +short)" = "10.0.0.9" ]; do sleep 2; done
echo "resolver after the TTL expires:"; dig @127.0.0.1 api.lab.test A +noall +answer'`),
        code('text', 'Real output from this sequence. The authoritative server already returns the new address while the resolver still serves 10.0.0.5 with its remaining TTL counting down. Clients behind that resolver stay on the old address until it expires; with a 24-hour TTL that would be a day.', r`api.lab.test.		12	IN	A	10.0.0.5
authoritative now says:
api.lab.test.		30	IN	A	10.0.0.9
resolver says:
api.lab.test.		10	IN	A	10.0.0.5
resolver after the TTL expires:
api.lab.test.		30	IN	A	10.0.0.9`),
        p("For gradual shifts, managed DNS offers **routing policies**. Route 53 (per its documentation) has simple, weighted (move 1, 10, 50, 100 percent to a new load balancer), latency-based, failover (switch to a secondary when a health check fails) and geolocation routing. Their common limit is the client side: an answer changes in seconds, but resolvers cache it for the TTL, and **long-lived connections never ask DNS again**. A pooled HTTP client keeps talking to the old address until the connection ends, and runtimes add their own caches (the JVM has a configurable DNS cache TTL). A failover record needs a TTL of tens of seconds; with 24 hours, clients stay on the dead address for a day. When a failover looks stuck, compare dig @authoritative +norecurse with the local resolver's answer, then run ss -tnp dst OLD_IP to see whether a process still holds a connection."),
        p("**DNS inside Kubernetes** adds a multiplier. A pod's `/etc/resolv.conf` has a search list (`prod.svc.cluster.local svc.cluster.local cluster.local`) and `options ndots:5`, as the Kubernetes documentation shows. A name with fewer dots than `ndots` is tried with each search suffix first, so `api.partner.example.com` triggers three NXDOMAIN lookups before the one that works, on every new connection. Mitigations: a trailing dot (absolute name), a lower `ndots` for workloads that mostly call external names, and NodeLocal DNSCache, which per the Kubernetes documentation avoids DNAT and connection tracking for pod DNS and so reduces conntrack races and UDP timeouts. `dnsPolicy: Default` is not the default (ClusterFirst is); it inherits the node resolver and breaks cluster names."),
        code('bash', 'Count the queries one lookup costs under ndots:5, with a trailing dot, and under ndots:2. /etc/resolv.conf is rewritten with printf because it is a bind mount that cannot be replaced by sed -i.', r`docker exec lab sh -c '
cat /etc/resolv.conf > /tmp/resolv.conf.orig
q() { : > /tmp/cache.log; getent ahosts "$1" >/dev/null; grep -E "query\[" /tmp/cache.log | sed "s/^.*dnsmasq.*: //"; }
printf "nameserver 127.0.0.1\nsearch prod.svc.cluster.local svc.cluster.local cluster.local\noptions ndots:5\n" > /etc/resolv.conf
echo "--- ndots:5"; q api.partner.lab.test
echo "--- trailing dot"; q api.partner.lab.test.
printf "nameserver 127.0.0.1\nsearch prod.svc.cluster.local svc.cluster.local cluster.local\noptions ndots:2\n" > /etc/resolv.conf
echo "--- ndots:2"; q api.partner.lab.test
cat /tmp/resolv.conf.orig > /etc/resolv.conf'`),
        code('text', 'Real output. Under ndots:5 one lookup becomes four queries and three of them are wasted. A trailing dot or ndots:2 sends exactly one. (This container asked for A records only; a dual-stack pod would send AAAA queries as well.)', r`--- ndots:5
query[A] api.partner.lab.test.prod.svc.cluster.local from 127.0.0.1
query[A] api.partner.lab.test.svc.cluster.local from 127.0.0.1
query[A] api.partner.lab.test.cluster.local from 127.0.0.1
query[A] api.partner.lab.test from 127.0.0.1
--- trailing dot
query[A] api.partner.lab.test from 127.0.0.1
--- ndots:2
query[A] api.partner.lab.test from 127.0.0.1`),
        code('yaml', 'Per-pod resolver tuning in Kubernetes (not run here; field names follow the Pod DNS documentation). Keep dnsPolicy ClusterFirst.', r`spec:
  dnsPolicy: ClusterFirst
  dnsConfig:
    options:
      - name: ndots
        value: "2"`),
      ],
    },

    // ───────────────────────── 5 ─────────────────────────
    {
      id: 'tls',
      title: 'TLS: what the handshake proves, how certificates fail, and where it terminates',
      blocks: [
        p("TLS makes a TCP stream private and tells the client who is on the other end. Symmetric keys derived in the handshake give secrecy and integrity. A certificate signed by a **certificate authority** (CA) says this public key belongs to this name. The client trusts it if it can build a chain to a root CA in its trust store, every signature checks, the dates are valid, and the hostname it asked for matches a subject alternative name."),
        p("In **TLS 1.3** (RFC 8446) the ClientHello already carries the client's key share for an ephemeral Diffie-Hellman exchange, its cipher suites and the SNI hostname. The server replies in one flight: its key share (both sides can now compute the secret), then its certificate, a signature over the handshake proving it holds the private key, and Finished, all encrypted. The client verifies and sends Finished, and application data flows one round trip after TCP's, down from two in TLS 1.2. Because the exchange is ephemeral, stealing the server key later does not decrypt recorded traffic: **forward secrecy**. The RFC also defines **0-RTT** early data and states that it is not forward secret and may be replayed, so only idempotent requests belong in it."),
        p("**SNI** exists because the hostname is not in the TCP connection, only in the HTTP request, and TLS must pick a certificate before any HTTP is decrypted. The client puts the name in the ClientHello and the server chooses the certificate; without it a shared IP can present only its default. SNI is in clear text unless Encrypted Client Hello is used. **Mutual TLS** adds a certificate in the other direction, making the client's identity cryptographic; service meshes use it to authenticate workloads without shared secrets."),
        p("We build a small PKI inside the lab: a root CA, an intermediate CA signed by it, two server certificates for `a.lab.test` and `b.lab.test` signed by the intermediate, and one certificate deliberately back-dated so it is already expired. `openssl ca` is used for the last one because it accepts explicit start and end dates. Everything is throwaway; the keys never leave the lab directory."),
        code('bash', 'Save as gen-pki.sh. The chain is root -> intermediate -> leaf, the way public CAs issue, so we can later serve it correctly and incorrectly.', r`#!/bin/sh
# Builds root -> intermediate -> leaf chains for a.lab.test and b.lab.test,
# an already-expired leaf, and a client certificate. Throwaway keys only.
set -eu
mkdir -p /lab/pki && cd /lab/pki
EC="-newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes"

openssl req -x509 $EC -keyout root.key -out root.crt -subj "/CN=Lab Root CA" -days 3650 \
  -addext "basicConstraints=critical,CA:true" -addext "keyUsage=critical,keyCertSign,cRLSign"

openssl req -new $EC -keyout int.key -out int.csr -subj "/CN=Lab Intermediate CA"
printf "basicConstraints=critical,CA:true,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\n" > int.ext
openssl x509 -req -in int.csr -CA root.crt -CAkey root.key -CAcreateserial -days 1825 -extfile int.ext -out int.crt

leaf() { # name
  name=$1
  openssl req -new $EC -keyout "$name.key" -out "$name.csr" -subj "/CN=$name"
  printf "subjectAltName=DNS:%s\nbasicConstraints=CA:false\nextendedKeyUsage=serverAuth\n" "$name" > "$name.ext"
  openssl x509 -req -in "$name.csr" -CA int.crt -CAkey int.key -CAcreateserial -days 90 -extfile "$name.ext" -out "$name.crt" 2>/dev/null
  cat "$name.crt" int.crt > "$name.fullchain.crt"
}
leaf a.lab.test
leaf b.lab.test

# Expired leaf: openssl ca lets us back-date the validity window.
mkdir -p ca && : > ca/index.txt && echo 01 > ca/serial
cat > ca.cnf <<CNF
[ca]
default_ca = lab
[lab]
dir = /lab/pki/ca
database = \$dir/index.txt
new_certs_dir = \$dir
serial = \$dir/serial
default_md = sha256
policy = any
copy_extensions = copy
[any]
commonName = supplied
CNF
openssl req -new $EC -keyout old.key -out old.csr -subj "/CN=old.lab.test" -addext "subjectAltName=DNS:old.lab.test"
openssl ca -batch -config ca.cnf -cert int.crt -keyfile int.key -in old.csr -out old.crt \
  -startdate 20250101000000Z -enddate 20250102000000Z -notext 2>/dev/null
cat old.crt int.crt > old.fullchain.crt
ls`),
        code('text', 'Save as tls.conf. One nginx, three listeners: 8443 serves two certificates chosen by SNI (and HTTP/2, used in the next section); 8444 omits the intermediate; 8445 serves the expired certificate. nginx 1.22 still defaults ssl_protocols to include TLS 1.2 and below, so TLS 1.3 is enabled explicitly (the nginx documentation lists TLSv1.2 TLSv1.3 as the default from 1.23.4).', r`daemon off;
pid /tmp/tls.pid;
error_log /tmp/tls-error.log;
events {}
http {
  access_log off;
  ssl_protocols TLSv1.2 TLSv1.3;
  server {
    listen 8443 ssl http2 default_server;
    server_name a.lab.test;
    ssl_certificate /lab/pki/a.lab.test.fullchain.crt;
    ssl_certificate_key /lab/pki/a.lab.test.key;
    location / { return 200 "hello from a.lab.test\n"; }
  }
  server {
    listen 8443 ssl http2;
    server_name b.lab.test;
    ssl_certificate /lab/pki/b.lab.test.fullchain.crt;
    ssl_certificate_key /lab/pki/b.lab.test.key;
    location / { return 200 "hello from b.lab.test\n"; }
  }
  # Misconfigured on purpose: leaf only, no intermediate sent.
  server {
    listen 8444 ssl;
    server_name a.lab.test;
    ssl_certificate /lab/pki/a.lab.test.crt;
    ssl_certificate_key /lab/pki/a.lab.test.key;
    location / { return 200 "leaf only\n"; }
  }
  server {
    listen 8445 ssl;
    server_name old.lab.test;
    ssl_certificate /lab/pki/old.fullchain.crt;
    ssl_certificate_key /lab/pki/old.key;
    location / { return 200 "expired\n"; }
  }
}`),
        code('bash', 'Generate the PKI, make the names resolve to loopback, start nginx, and ask for each certificate by SNI. The no-SNI request shows the default server. The third command prints the chain the server actually sends.', r`docker exec lab sh /lab/gen-pki.sh >/dev/null 2>&1
docker exec lab sh -c 'echo "127.0.0.1 a.lab.test b.lab.test old.lab.test" >> /etc/hosts; (nginx -c /lab/tls.conf >/dev/null 2>&1 &); sleep 1
cd /lab/pki
for h in a.lab.test b.lab.test; do echo | openssl s_client -connect 127.0.0.1:8443 -servername $h -CAfile root.crt 2>/dev/null | grep -E "^subject|Verify return"; done
echo "--- no SNI"
echo | openssl s_client -connect 127.0.0.1:8443 -noservername -CAfile root.crt 2>/dev/null | grep -E "subject="
echo "--- chain as sent"
echo | openssl s_client -connect 127.0.0.1:8443 -servername a.lab.test -showcerts 2>/dev/null | grep -E "^ *[0-9] s:|^ *i:"'`),
        code('text', 'Real output. The same IP and port present two different certificates depending on SNI, and verification succeeds because the server sends the intermediate along with the leaf. Without SNI the server falls back to its default_server. Reading the chain: certificate 0 is issued (i:) by the intermediate, certificate 1 by the root, which the client already holds.', r`subject=CN = a.lab.test
    Verify return code: 0 (ok)
subject=CN = b.lab.test
    Verify return code: 0 (ok)
--- no SNI
subject=CN = a.lab.test
--- chain as sent
 0 s:CN = a.lab.test
   i:CN = Lab Intermediate CA
 1 s:CN = Lab Intermediate CA
   i:CN = Lab Root CA`),
        code('bash', 'Look at the TLS 1.3 handshake itself. -msg prints each message type; the filter keeps the handshake types. Then force older versions and show what the client and server negotiate.', r`docker exec lab sh -c 'cd /lab/pki
echo | openssl s_client -connect 127.0.0.1:8443 -servername a.lab.test -tls1_3 -CAfile root.crt -msg 2>/dev/null | grep -E "Handshake" | sed "s/\[length.*\]//"
echo "--- summary"
echo | openssl s_client -connect 127.0.0.1:8443 -servername a.lab.test -tls1_3 -CAfile root.crt 2>/dev/null | grep -E "Cipher is|Peer sig|Server Temp"
echo "--- forcing older versions"
echo | openssl s_client -connect 127.0.0.1:8443 -servername a.lab.test -tls1_2 2>/dev/null | grep -E "Protocol  "
echo | openssl s_client -connect 127.0.0.1:8443 -servername a.lab.test -tls1_1 2>&1 | grep -iE "alert" | head -1 | cut -c1-120'`),
        code('text', 'Real output. The server flight is ServerHello, then EncryptedExtensions, Certificate, CertificateVerify and Finished, all in one go; the key exchange is X25519 and the signature is ECDSA. TLS 1.1 is rejected with alert 70 (protocol version) because the server allows only 1.2 and 1.3.', r`>>> TLS 1.3, Handshake , ClientHello
<<< TLS 1.3, Handshake , ServerHello
<<< TLS 1.3, Handshake , EncryptedExtensions
<<< TLS 1.3, Handshake , Certificate
<<< TLS 1.3, Handshake , CertificateVerify
<<< TLS 1.3, Handshake , Finished
--- summary
Peer signature type: ECDSA
Server Temp Key: X25519, 253 bits
New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
--- forcing older versions
    Protocol  : TLSv1.2
20B04882FFFF0000:error:0A00042E:SSL routines:ssl3_read_bytes:tlsv1 alert protocol version:../ssl/record/rec_layer_s3.c:1602:SSL alert number 70`),
        p("Now operations. **Termination at the load balancer** is the default: the balancer holds the certificate (on AWS often issued by ACM), sees plaintext HTTP, and can route, apply a WAF and log; the price is plaintext behind it. When compliance demands encryption to the pod, either **re-encrypt** (terminate, then open a new TLS connection to the backend, keeping layer 7 features but needing a certificate on every backend) or **pass through** at layer 4 (end-to-end mTLS is possible, but you lose path routing, WAF and a trustworthy client address)."),
        p("Certificates fail in three boring ways. They **expire**, the most common cause of a sudden total outage. They are served **incomplete**: the leaf without the intermediate, which browsers often repair by fetching it, so the site works in Chrome while curl, Java and Python fail. Or the **name does not match**. Each shows a distinct error."),
        code('bash', 'Connect to the broken endpoints and read the errors. 8444 omits the intermediate, 8445 is expired. The expiry probe at the end is the one you would run from a monitor: -checkend N exits non-zero if the certificate expires within N seconds.', r`docker exec lab sh -c 'cd /lab/pki
echo "--- leaf only (8444)"
echo | openssl s_client -connect 127.0.0.1:8444 -servername a.lab.test -CAfile root.crt 2>/dev/null | grep -E "Verification|Verify return"
curl -sS -o /dev/null --cacert root.crt https://a.lab.test:8444/ 2>&1 | head -1
echo "--- expired (8445)"
echo | openssl s_client -connect 127.0.0.1:8445 -servername old.lab.test -CAfile root.crt 2>/dev/null | grep -E "Verification|Verify return"
curl -sS -o /dev/null --cacert root.crt https://old.lab.test:8445/ 2>&1 | head -1
echo "--- expiry probe"
for p in 8443 8445; do echo -n "$p: "; echo | openssl s_client -connect 127.0.0.1:$p -servername $( [ $p = 8443 ] && echo a.lab.test || echo old.lab.test ) 2>/dev/null | openssl x509 -noout -enddate; done
echo | openssl s_client -connect 127.0.0.1:8443 -servername a.lab.test 2>/dev/null | openssl x509 -noout -checkend $((100*86400)) || echo "expires within 100 days"'`),
        code('text', 'Real output. Both failures reach curl as exit 60 with a message that names the cause. An incomplete chain reports "unable to get local issuer certificate" in curl and "unable to verify the first certificate" in OpenSSL s_client; both mean the verifier cannot build a path to a root it trusts.', r`--- leaf only (8444)
Verification error: unable to verify the first certificate
Verify return code: 21 (unable to verify the first certificate)
curl: (60) SSL certificate problem: unable to get local issuer certificate
--- expired (8445)
Verification error: certificate has expired
Verify return code: 10 (certificate has expired)
curl: (60) SSL certificate problem: certificate has expired
--- expiry probe
8443: notAfter=Mar 20 09:39:25 2027 GMT
8445: notAfter=Jan  2 00:00:00 2025 GMT
Certificate will expire
expires within 100 days`),
        callout('warning', 'Never fix a certificate error by turning verification off', "Setting verify=False in Python requests, curl -k, or NODE_TLS_REJECT_UNAUTHORIZED=0 makes the connection encrypted but unauthenticated: any on-path attacker can impersonate the service. The error means trust is not configured. The fix is to point the client at the internal CA bundle (requests accepts a path in verify=, curl takes --cacert) or to install the CA in the system trust store, and to fix a missing intermediate on the server."),
      ],
    },

    // ───────────────────────── 6 ─────────────────────────
    {
      id: 'http',
      title: 'HTTP: versions, caching headers and what a proxy lets you trust',
      blocks: [
        p("HTTP/1.1 is text over TCP with persistent connections, but responses come back strictly in order, so a slow one blocks those queued behind it (**head-of-line blocking** at the application layer); browsers open about six connections per host to cope. HTTP/2 (RFC 9113) keeps the semantics but multiplexes many independent **streams** over one TCP connection with binary framing and header compression. One lost packet still stalls every stream, because they share one TCP byte stream. HTTP/3 (RFC 9114) runs over QUIC on UDP, where streams are independent at the transport, TLS 1.3 is built in, and a connection survives a change of network."),
        p("The version is negotiated: during the TLS handshake the client lists protocols in the **ALPN** extension (`h2`, `http/1.1`) and the server picks. Behind a TLS-terminating proxy the hops may differ, so check what was negotiated on each. Long-lived multiplexed connections also change load balancing: a balancer that spreads connections can leave one backend with most requests. I enable HTTP/2 internally when there is a measured reason (many small concurrent calls, gRPC)."),
        code('bash', 'Ask the TLS server on 8443 (configured with http2 in tls.conf) for each protocol, check ALPN, and fetch two URLs in parallel to see how many connections are opened. --parallel and --no-progress-meter keep curl quiet.', r`docker exec lab sh -c 'cd /lab/pki
for v in --http1.1 --http2; do curl -s -o /dev/null --cacert root.crt $v -w "$v -> %{http_version}\n" https://a.lab.test:8443/; done
echo | openssl s_client -connect 127.0.0.1:8443 -servername a.lab.test -alpn h2,http/1.1 2>/dev/null | grep ALPN
for v in --http2 --http1.1; do curl --no-progress-meter -o /dev/null -o /dev/null --cacert root.crt $v --parallel -w "%{http_version} new_connections=%{num_connects}\n" https://a.lab.test:8443/ https://a.lab.test:8443/; done'`),
        code('text', 'Real output. Over HTTP/2 the two transfers share one connection (new_connections=1 then 0); over HTTP/1.1 curl opens two. ALPN selected h2.', r`--http1.1 -> 1.1
--http2 -> 2
ALPN protocol: h2
2 new_connections=1
2 new_connections=0
1.1 new_connections=1
1.1 new_connections=1`),
        p("**Caching** is controlled by response headers at three levels: browser, shared caches such as a CDN, and your proxies. Split resources by one question: does the URL change when the content changes. `app.4f9c1b.js` never changes, so it gets `Cache-Control: public, max-age=31536000, immutable`. `index.html` keeps its URL and points at new bundle names each deploy, so it gets `no-cache`, which means store it but **revalidate before use**. Revalidation sends the `ETag` back as `If-None-Match`, and an unchanged resource returns `304 Not Modified` with no body. `no-store` is for responses that must not be kept at all, `private` keeps a response out of shared caches, and `Vary` must name any request header the response depends on."),
        code('text', 'Save as web-cache.conf. One server on 8090: immutable for hashed assets, revalidate for the HTML.', r`daemon off;
pid /tmp/cache-nginx.pid;
error_log /tmp/cache-nginx-error.log;
events {}
http {
  access_log off;
  server {
    listen 8090;
    root /srv/site;
    location /assets/ {
      add_header Cache-Control "public, max-age=31536000, immutable";   # URL changes when content does
    }
    location = /index.html {
      add_header Cache-Control "no-cache";                               # store, but revalidate every time
    }
  }
}`),
        code('bash', 'Create a tiny site, read the headers, then revalidate with the ETag before and after a change.', r`docker exec lab sh -c 'mkdir -p /srv/site/assets
echo "<script src=/assets/app.4f9c1b.js></script>" > /srv/site/index.html
echo "console.log(1)" > /srv/site/assets/app.4f9c1b.js
(nginx -c /lab/web-cache.conf >/dev/null 2>&1 &); sleep 1
curl -sI http://127.0.0.1:8090/index.html | grep -iE "^HTTP|cache-control|etag"
curl -sI http://127.0.0.1:8090/assets/app.4f9c1b.js | grep -iE "^HTTP|cache-control|etag"
E=$(curl -sI http://127.0.0.1:8090/index.html | grep -i ^etag | cut -d" " -f2 | tr -d "\r")
curl -s -o /dev/null -w "if-none-match, unchanged: http=%{http_code} body=%{size_download}\n" -H "If-None-Match: $E" http://127.0.0.1:8090/index.html
echo "<p>v2</p>" >> /srv/site/index.html
curl -s -o /dev/null -w "if-none-match, after deploy: http=%{http_code} body=%{size_download}\n" -H "If-None-Match: $E" http://127.0.0.1:8090/index.html'`),
        code('text', 'Real output. The unchanged HTML costs a 304 with zero body bytes; after the file changes the same validator fails and the full 200 comes back. The asset carries a one-year immutable policy and an ETag that is never needed because the browser never asks.', r`HTTP/1.1 200 OK
ETag: "6b27a453-2c"
Cache-Control: no-cache
HTTP/1.1 200 OK
ETag: "6b27a453-f"
Cache-Control: public, max-age=31536000, immutable
if-none-match, unchanged: http=304 body=0
if-none-match, after deploy: http=200 body=54`),
        callout('warning', 'The one-line bug that pins users to an old release', "A static-file handler that applies Cache-Control: public, max-age=31536000, immutable to every file, including index.html, tells browsers to keep the old HTML for a year. They never learn the new bundle names. Users say they must hard-refresh to see a release. Apply the long policy only to fingerprinted assets and no-cache to HTML, as the config above does."),
        p("Last, **forwarded headers**. Behind a proxy the TCP peer is the proxy, so the client address travels in `X-Forwarded-For`. Each proxy appends the peer it saw, so the leftmost entries are whatever the client claimed. An application that trusts the leftmost value lets clients choose their own IP and defeats rate limits and audit logs. Trust exactly the number of proxy hops you operate (Express: `app.set('trust proxy', 1)` for one; `true` trusts the client-controlled value) and restrict backend network access to the proxy. The load balancer section shows the forgery against a real proxy."),
      ],
    },

    // ───────────────────────── 7 ─────────────────────────
    {
      id: 'load-balancers',
      title: 'Load balancers: layer 4 versus layer 7, health checks and draining',
      blocks: [
        p("A load balancer spreads connections or requests over backends and removes broken ones. The first decision is the layer. A **layer 4** balancer (AWS Network Load Balancer, nginx `stream`, HAProxy in TCP mode) forwards TCP or UDP without parsing it: fast, protocol-agnostic, good for static IPs, but it chooses only by address and port. A **layer 7** balancer (AWS ALB, nginx `http`, Envoy) terminates the connection, parses HTTP, routes by host, path or header, adds `X-Forwarded-For`, reuses backend connections and applies a WAF. I default to layer 7 for HTTP APIs and use layer 4 for non-HTTP protocols, extreme connection counts, static IPs or TLS passthrough."),
        p("The second decision is how the balancer learns a backend is bad. **Active health checks** call an endpoint (usually `/healthz`) on a schedule and need thresholds so a single slow response does not flap a target. **Passive** checks notice failed real requests. The endpoint should prove the app can serve, not merely that the process is alive, but it should not fan out to every dependency or one slow database marks the whole fleet unhealthy. Open-source nginx does passive checks only (`max_fails`, `fail_timeout`); active checks are an nginx Plus feature, and ALB has them built in."),
        p("The third is **draining**. A backend leaving the pool, for a deploy or a scale-in, should stop receiving new requests while its in-flight ones finish. On AWS target groups this is the deregistration delay; per the AWS documentation the default is 300 seconds, a deregistering target stops getting new requests, and if it closes connections before the delay ends the client gets a 5xx. The application has to cooperate: on `SIGTERM` stop accepting, finish current requests, then exit. Python's `ThreadingHTTPServer`, which this guide uses for backends, has a trap here: its `daemon_threads` is true, so exiting kills in-flight requests. The backend below sets it false and shuts down on SIGTERM."),
        code('python', 'Save as backend.py. A small HTTP/1.1 backend: keep-alive with a configurable idle timeout, a /healthz that can be made unhealthy, a /slow endpoint for the draining demo, and SIGTERM handling. It echoes the X-Forwarded-For header it received.', r`import os, signal, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(sys.argv[1])
IDLE = float(sys.argv[2]) if len(sys.argv) > 2 else 60.0  # keep-alive idle timeout, seconds

class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"  # keep-alive on
    timeout = IDLE                 # idle connections are closed after this long

    def reply(self, code, text):
        body = text.encode()
        self.send_response(code)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/healthz":
            sick = os.path.exists(f"/tmp/unhealthy-{PORT}")
            return self.reply(503 if sick else 200, "sick\n" if sick else "ok\n")
        if self.path.startswith("/slow"):
            time.sleep(3)
        self.reply(200, f"backend={PORT} xff={self.headers.get('X-Forwarded-For')} path={self.path}\n")

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length", 0)))
        self.reply(200, f"backend={PORT} POST ok\n")

    def log_message(self, *args):
        pass

class Server(ThreadingHTTPServer):
    daemon_threads = False  # the stdlib default is True, which kills in-flight requests on exit

server = Server(("127.0.0.1", PORT), Handler)
# SIGTERM: stop accepting, let in-flight requests finish, then exit.
signal.signal(signal.SIGTERM, lambda *_: threading.Thread(target=server.shutdown).start())
server.serve_forever()
server.server_close()  # joins handler threads, so slow requests complete first`),
        code('text', 'Save as lb.conf. One nginx playing both roles: an HTTP (layer 7) balancer on 8080 with path routing and a pooled upstream, and a TCP (layer 4) balancer on 9500. max_fails and fail_timeout give it passive health checking.', r`daemon off;
pid /tmp/lb.pid;
error_log /tmp/lb-error.log notice;
load_module /usr/lib/nginx/modules/ngx_stream_module.so;
events {}

http {
  access_log off;
  upstream app {
    server 127.0.0.1:7001 max_fails=1 fail_timeout=5s;
    server 127.0.0.1:7002 max_fails=1 fail_timeout=5s;
    keepalive 8;                      # pool of idle connections to the backends
  }
  server {
    listen 8080;
    location /api/ {                  # layer 7: routing on the URL path
      proxy_pass http://app;
      proxy_http_version 1.1;
      proxy_set_header Connection "";
      proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
    location /web/ {
      proxy_pass http://127.0.0.1:7003;
    }
  }
}

stream {                              # layer 4: bytes in, bytes out
  upstream tcp_app { server 127.0.0.1:7001; server 127.0.0.1:7002; }
  server { listen 9500; proxy_pass tcp_app; }
}`),
        code('bash', 'Start three backends and the balancer, then exercise path routing, round robin, the layer 4 listener and a forged X-Forwarded-For header.', r`docker exec lab pkill nginx; docker exec lab pkill python3
for p in 7001 7002 7003; do docker exec -d lab python3 /lab/backend.py $p; done
docker exec -d lab nginx -c /lab/lb.conf; sleep 1.5
docker exec lab sh -c '
echo "--- path routing"; curl -s http://127.0.0.1:8080/api/orders; curl -s http://127.0.0.1:8080/web/home
echo "--- round robin over 6 requests"
for i in 1 2 3 4 5 6; do curl -s http://127.0.0.1:8080/api/x | cut -d" " -f1; done | sort | uniq -c
echo "--- layer 4: nginx forwards bytes, so no X-Forwarded-For was added"; curl -s http://127.0.0.1:9500/anything
echo "--- client forges X-Forwarded-For"; curl -s -H "X-Forwarded-For: 1.2.3.4" http://127.0.0.1:8080/api/x'`),
        code('text', 'Real output. /api/ went to the pool and /web/ to its own backend, by path, which only a layer 7 balancer can do. Six requests split 3 and 3. Through the layer 4 listener the backend sees no forwarding header (xff=None). In the last line the backend received "1.2.3.4, 127.0.0.1": the forged value first, the real peer the proxy saw appended last. An application that reads the leftmost entry believes the forgery; one that trusts a single proxy hop reads the rightmost.', r`--- path routing
backend=7001 xff=127.0.0.1 path=/api/orders
backend=7003 xff=None path=/web/home
--- round robin over 6 requests
      3 backend=7001
      3 backend=7002
--- layer 4: nginx forwards bytes, so no X-Forwarded-For was added
backend=7001 xff=None path=/anything
--- client forges X-Forwarded-For
backend=7002 xff=1.2.3.4, 127.0.0.1 path=/api/x`),
        p("Two more behaviours cause real incidents. **Status codes** say which side failed: 502 means the balancer reached a target and got a closed connection or malformed reply; 503 means no healthy target; 504 means a target accepted the request and did not answer in time. **Idle timeouts** between balancer and target cause the nastiest 502s, which Lab 3 reproduces. The AWS ALB documentation gives a 60-second default idle timeout and recommends that the application's idle timeout be larger, otherwise the balancer may send a request on a connection the application has just closed and return a 502. Node's `keepAliveTimeout` defaults to 5 seconds, so Node behind an ALB needs it raised above 60."),
        p("**Sticky sessions** pin a client to one target with a cookie. They paper over in-memory session state at a price: skewed load, new instances that receive little traffic, and lost sessions when a pinned instance is replaced. I would make the app stateless (Redis with a TTL, or a signed token) and use round robin or least outstanding requests, treating stickiness as a time-boxed stopgap."),
      ],
    },

    // ───────────────────────── 8 ─────────────────────────
    {
      id: 'vpc',
      title: 'VPC design: addresses, route tables, NAT and endpoints',
      blocks: [
        p("A cloud network is ordinary IP routing with the machinery hidden. A **VPC** is a private CIDR block (such as `10.0.0.0/16`) carved into **subnets**, each in one availability zone, each with a **route table**: destination ranges and where to send them, with the VPC's own range always delivered locally. A subnet is **public** only because it has a `0.0.0.0/0` route to an **internet gateway**; not a name, tag or public IP. A **private** subnet sends `0.0.0.0/0` to a **NAT gateway** in a public subnet, which rewrites source addresses so private hosts can start connections but cannot receive them. A data subnet gets no default route."),
        p("The costliest mistake is the address plan, because it cannot change without rebuilding. Pick a range that overlaps no other VPC, on-prem network or partner, since peering and transit gateways need unique ranges, and leave room. AWS reserves five addresses per subnet and permits /28 to /16 (per its subnet documentation). Use one tier of subnets per zone, at least two zones, and a NAT gateway per zone so one zone failing does not remove egress for the others."),
        code('python', 'Save as cidr_plan.py. The arithmetic Terraform\'s cidrsubnet(vpc, 8, n) performs, plus the address-space and mesh-size numbers used in this section.', r`import ipaddress

vpc = ipaddress.ip_network("10.0.0.0/16")
subnets = list(vpc.subnets(new_prefix=24))  # same arithmetic as Terraform cidrsubnet(vpc, 8, n)
plan = {"public-a": 0, "public-b": 1, "app-a": 10, "app-b": 11, "data-a": 20, "data-b": 21}
for name, n in plan.items():
    net = subnets[n]
    usable = net.num_addresses - 5  # AWS reserves 5 addresses per subnet
    print(f"{name:9s} netnum={n:2d} {str(net):14s} usable={usable}")

print("smallest AWS subnet /28 usable:", ipaddress.ip_network("10.0.0.0/28").num_addresses - 5)
print("overlap with acquired 10.0.0.0/16:", vpc.overlaps(ipaddress.ip_network("10.0.0.0/16")))
print("overlap with 10.1.0.0/16:", vpc.overlaps(ipaddress.ip_network("10.1.0.0/16")))
for n in (8, 30):
    print(f"full-mesh peerings for {n} VPCs: {n*(n-1)//2}   TGW attachments: {n}")`),
        code('bash', 'Run it in the lab container.', r`docker exec lab python3 /lab/cidr_plan.py`),
        code('text', 'Real output. Each /24 yields 251 usable addresses (256 minus 5). A /28 gives only 11, which is why tiny subnets waste space. The same /16 overlaps itself and does not overlap 10.1.0.0/16. A full mesh of 30 VPCs needs 435 peering links; a hub needs 30 attachments.', r`public-a  netnum= 0 10.0.0.0/24    usable=251
public-b  netnum= 1 10.0.1.0/24    usable=251
app-a     netnum=10 10.0.10.0/24   usable=251
app-b     netnum=11 10.0.11.0/24   usable=251
data-a    netnum=20 10.0.20.0/24   usable=251
data-b    netnum=21 10.0.21.0/24   usable=251
smallest AWS subnet /28 usable: 11
overlap with acquired 10.0.0.0/16: True
overlap with 10.1.0.0/16: False
full-mesh peerings for 8 VPCs: 28   TGW attachments: 8
full-mesh peerings for 30 VPCs: 435   TGW attachments: 30`),
        p("To see routing, NAT and private subnets behave rather than read about them, the lab builds a toy VPC out of **network namespaces** (each namespace is an isolated network stack, which is exactly what a container gets). Four namespaces: `web` (10.0.1.10, the app subnet), `db` (10.0.2.10, the data subnet), `rt` (the VPC router and NAT, with one interface into each subnet and one toward the internet) and `net` (203.0.113.10, a pretend internet host). `web` has a default route through the router. `db` has a route for the VPC range (the local route) but no default route. The internet host has no route back to 10.0.0.0/8, like the real internet."),
        code('bash', 'Save as vpc-topology.sh. veth pairs are virtual cables between namespaces; the router namespace forwards packets between them.', r`#!/bin/sh
# A toy VPC built from network namespaces.
#   web (10.0.1.10, app subnet) --\
#                                  rt (VPC router + NAT) -- net (203.0.113.10, "the internet")
#   db  (10.0.2.10, data subnet) -/
set -eu
for ns in web db rt net; do ip netns add $ns; ip -n $ns link set lo up; done
link() { # ns-a if-a ip-a ns-b if-b ip-b
  ip link add $2 type veth peer name $5
  ip link set $2 netns $1; ip link set $5 netns $4
  ip -n $1 addr add $3 dev $2; ip -n $4 addr add $6 dev $5
  ip -n $1 link set $2 up;     ip -n $4 link set $5 up
}
link web w0 10.0.1.10/24 rt rw 10.0.1.1/24
link db  d0 10.0.2.10/24 rt rd 10.0.2.1/24
link net n0 203.0.113.10/24 rt rn 203.0.113.1/24
ip netns exec rt sysctl -qw net.ipv4.ip_forward=1
ip -n web route add default via 10.0.1.1     # web has a default route
# db knows the VPC range (the "local" route) but has no default route, so no path to the internet
ip -n db route add 10.0.0.0/16 via 10.0.2.1
# net has no route to 10.0.0.0/8, just like the real internet`),
        code('python', 'Save as whoami.py. The "internet" server reports the source address of each connection.', r`from http.server import BaseHTTPRequestHandler, HTTPServer
class H(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.end_headers()
        self.wfile.write(f"you connected from {self.client_address[0]}\n".encode())
    def log_message(self, *a): pass
HTTPServer(("203.0.113.10", 8000), H).serve_forever()`),
        code('bash', 'Build it, look at the route tables, try the internet from both subnets before NAT, add a MASQUERADE rule on the router, and try again. The conntrack table on the router shows the translation.', r`docker exec lab sh /lab/vpc-topology.sh
docker exec -d lab ip netns exec net python3 /lab/whoami.py; sleep 1
docker exec lab sh -c '
for n in web db; do echo "[$n routes]"; ip -n $n route; done
echo "--- web to the internet, before NAT"
ip netns exec web curl -s -m 2 -o /dev/null -w "http=%{http_code} curl_exit=%{exitcode}\n" http://203.0.113.10:8000/
ip netns exec rt iptables -t nat -A POSTROUTING -s 10.0.0.0/16 -o rn -j MASQUERADE
echo "--- after MASQUERADE on the router"
ip netns exec web curl -s -m 2 http://203.0.113.10:8000/
echo "--- db has no default route"
ip netns exec db curl -s -m 2 -o /dev/null -w "curl_exit=%{exitcode}\n" http://203.0.113.10:8000/
ip netns exec rt conntrack -L 2>&1 | grep 8000 | head -1 | cut -c1-200'`),
        code('text', 'Real output. Before NAT the request times out (curl exit 28): the internet host cannot reply to a private address. After MASQUERADE the server sees 203.0.113.1, the router, not 10.0.1.10. db fails instantly (curl exit 7, network unreachable) because it has nowhere to send internet-bound packets. The conntrack entry holds both views of one connection: the original (src=10.0.1.10) and the translated reply path (dst=203.0.113.1).', r`[web routes]
default via 10.0.1.1 dev w0
10.0.1.0/24 dev w0 proto kernel scope link src 10.0.1.10
[db routes]
10.0.0.0/16 via 10.0.2.1 dev d0
10.0.2.0/24 dev d0 proto kernel scope link src 10.0.2.10
--- web to the internet, before NAT
http=000 curl_exit=28
--- after MASQUERADE on the router
you connected from 203.0.113.1
--- db has no default route
curl_exit=7
tcp      6 119 TIME_WAIT src=10.0.1.10 dst=203.0.113.10 sport=51892 dport=8000 src=203.0.113.10 dst=203.0.113.1 sport=8000 dport=51892 [ASSURED] mark=0 use=1`),
        p("A NAT gateway bills an hourly charge plus a per-gigabyte charge on everything processed (see the AWS pricing page; no prices are quoted here). The usual surprise is AWS-internal traffic, such as image pulls or S3 reads, flowing through the NAT at per-GB cost. **VPC endpoints** keep it inside AWS. Per the AWS documentation a gateway endpoint for S3 has no additional charge and adds a route to your route tables; interface endpoints carry their own charges. Find the heavy destinations with flow logs or NAT metrics before adding any."),
      ],
    },

    // ───────────────────────── 9 ─────────────────────────
    {
      id: 'access-and-connectivity',
      title: 'Security groups, NACLs, flow logs and connecting VPCs',
      blocks: [
        p("A **security group** attaches to a network interface. It is **stateful** (allowed requests get their replies automatically), allow-only, and a rule can name another security group instead of addresses. A **network ACL** sits at the subnet boundary. It is **stateless**: each packet is judged alone, so return traffic needs its own rule on the ephemeral port range, and rules are numbered allow and deny. If I could configure only one I would choose security groups: chaining them by reference (load balancer to app to database) states the architecture with no address lists. Keep NACLs as a coarse backstop."),
        p("The difference is easy to feel with iptables in the toy VPC from the last section. The router's `FORWARD` chain plays the filter. First a stateful policy: one rule allowing `web` to reach the `db` port 5432, plus the connection-tracking rule that accepts established replies. Then a stateless one: only the inbound rule. A listener on `db` answers `pg-ready`."),
        code('bash', 'Stateful versus stateless filtering between web and db. The nc probe from web either prints the banner or times out. Counters on the router show which rule saw packets.', r`docker exec -d lab ip netns exec db python3 -c '
import socket
s=socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR,1); s.bind(("10.0.2.10",5432)); s.listen()
while True:
    c,_=s.accept(); c.sendall(b"pg-ready\n"); c.close()'
docker exec lab sh -c '
probe() { ip netns exec web nc -w 3 -v 10.0.2.10 5432 2>&1 | tr "\n" " "; echo; }
RT="ip netns exec rt iptables"
echo "--- stateful (security-group style): one inbound allow plus conntrack"
$RT -P FORWARD DROP
$RT -A FORWARD -s 10.0.1.0/24 -d 10.0.2.10 -p tcp --dport 5432 -j ACCEPT
$RT -A FORWARD -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
probe
echo "--- web tries a port nobody allowed"; ip netns exec web nc -w 2 -zv 10.0.2.10 6379 2>&1 | tail -1
echo "--- stateless (NACL style): inbound allow only"
$RT -F FORWARD
$RT -A FORWARD -s 10.0.1.0/24 -d 10.0.2.10 -p tcp --dport 5432 -j ACCEPT
probe
$RT -L FORWARD -n -v | sed -n 1,3p
echo "--- add the return rule on ephemeral ports"
$RT -A FORWARD -s 10.0.2.10 -d 10.0.1.0/24 -p tcp --sport 5432 --dport 1024:65535 -j ACCEPT
probe'`),
        code('text', 'Real output. The stateful policy needs one allow rule and connects. An unallowed port is silently dropped (a timeout, not a refusal). In the stateless policy the SYN arrives (the rule counts 3 packets) but the SYN-ACK is dropped by the default policy (DROP counter 6), so the client times out; adding the return rule on ports 1024-65535 fixes it. That one-way hang is the classic NACL mistake.', r`--- stateful (security-group style): one inbound allow plus conntrack
Connection to 10.0.2.10 5432 port [tcp/postgresql] succeeded! pg-ready
--- web tries a port nobody allowed
nc: connect to 10.0.2.10 port 6379 (tcp) timed out: Operation now in progress
--- stateless (NACL style): inbound allow only
nc: connect to 10.0.2.10 port 5432 (tcp) timed out: Operation now in progress
Chain FORWARD (policy DROP 6 packets, 360 bytes)
 pkts bytes target     prot opt in     out     source               destination
    3   180 ACCEPT     6    --  *      *       10.0.1.0/24          10.0.2.10            tcp dpt:5432
--- add the return rule on ephemeral ports
Connection to 10.0.2.10 5432 port [tcp/postgresql] succeeded! pg-ready `),
        p("When a connection just hangs, **VPC Flow Logs** are how you find out which side dropped it. A default-format record is a space-separated line: version, account, interface, source, destination, source port, destination port, protocol number (6 is TCP), packets, bytes, start, end, action and log status, for example `2 123456789012 eni-0a1b2c3d 10.0.1.5 10.0.20.9 44321 5432 6 10 840 1700000000 1700000060 REJECT OK` (illustrative, from the documented field order). `REJECT` on the destination interface's inbound flow means a security group or a NACL denied it, and the log does not say which, so check the security group first, since it is the more common culprit. `ACCEPT` inbound with no matching return suggests a stateless NACL or a missing return route. No record at the destination interface at all means the packet never arrived, so look at route tables, peering or transit gateway routes and the source."),
        p("**VPC peering** is a direct link between two VPCs: cheap and low latency, but **not transitive**. If A peers with B and B with C, A cannot reach C through B. A full mesh of n VPCs needs n(n-1)/2 links and routes, 28 at eight VPCs and 435 at thirty. A **Transit Gateway** is a hub: each VPC attaches once, its route tables segment traffic (prod and dev can both reach shared services but not each other), and VPN or Direct Connect attach the same way. It costs per attachment and per gigabyte and adds a hop, so I use it for the general fabric and direct peering for one or two very busy pairs. **Overlapping ranges** break all of it, since a route table cannot send 10.0.0.0/16 both locally and elsewhere. Renumber if you can; otherwise **PrivateLink** exposes one service through an interface endpoint in the consumer's own range, so overlap does not matter. The durable fix is a central IP address plan."),
      ],
    },

    // ───────────────────────── 10 ─────────────────────────
    {
      id: 'debugging-toolkit',
      title: 'Debugging connectivity one layer at a time',
      blocks: [
        p("A connectivity failure has a short list of causes, and one tool answers each question, so work bottom to top and stop at the first layer that fails. Check whether the name resolves, to what, and how fast. Check whether a TCP connection opens to that address and port. Check whether the TLS handshake finishes, and with which certificate. Check whether the HTTP request succeeds, and which phase is slow. Use `--resolve` or a direct IP to take DNS out of the equation, and `nc` to separate the network from the application. The table maps symptom to layer."),
        {
          type: 'table',
          caption: 'Symptom to layer to first command.',
          head: ['What you see', 'Likely layer', 'First command'],
          rows: [
            ['could not resolve host; slow first request', 'DNS', 'dig +short NAME; dig @AUTH NAME +norecurse'],
            ['connect hangs, SYN retransmits, no reply', 'Firewall, security group, route, NAT', 'nc -vz IP PORT; tcpdump -nn host IP'],
            ['connection refused immediately', 'Nothing listening, or a reject rule', 'ss -ltn on the target; nc -vz IP PORT'],
            ['handshake aborts or certificate error', 'TLS', 'openssl s_client -connect IP:443 -servername NAME'],
            ['connects, then stalls on large transfers', 'MTU or retransmits', 'ping -M do -s 1472 IP; ss -ti dst IP'],
            ['200s mixed with random 502s', 'Proxy or keep-alive mismatch', 'proxy error log; compare idle timeouts'],
          ],
        },
        code('bash', 'curl\'s write-out variables are cumulative from the start of the request, so subtract adjacent values to get each phase: DNS, TCP connect, TLS, then time to first byte. --resolve pins a name to an IP while keeping the hostname for SNI and the Host header.', r`docker exec lab sh -c 'cd /lab/pki
curl -s -o /dev/null --cacert root.crt -w "dns=%{time_namelookup} tcp=%{time_connect} tls=%{time_appconnect} ttfb=%{time_starttransfer} total=%{time_total}\n" https://a.lab.test:8443/
echo "--- --resolve pins one backend and keeps SNI"
curl -s --cacert root.crt --resolve b.lab.test:8443:127.0.0.1 https://b.lab.test:8443/
echo "--- reachability probes"
nc -vz -w 2 127.0.0.1 9400; nc -vz -w 2 127.0.0.1 9998; nc -vz -w 2 10.255.255.1 80'`),
        code('text', 'Real output. Each phase value is the running total at that point: TCP connect finished at 0.3 ms, the TLS handshake at 3.3 ms, the first byte at 3.5 ms. A slow total with a small tls value points at the server, not the handshake. nc distinguishes an open port (succeeded), a refusal (immediate failure) and a silent drop (timed out). Timings are machine-dependent.', r`dns=0.000244 tcp=0.000307 tls=0.003295 ttfb=0.003456 total=0.003481
--- --resolve pins one backend and keeps SNI
hello from b.lab.test
--- reachability probes
Connection to 127.0.0.1 9400 port [tcp/*] succeeded!
nc: connect to 127.0.0.1 port 9998 (tcp) failed: Connection refused
nc: connect to 10.255.255.1 port 80 (tcp) timed out: Operation now in progress
`),
        p("When probes are not enough, capture with `tcpdump`. SYNs repeating with no SYN-ACK mean a drop before the server answers; capture on both ends, and if the server never sees the SYN, look at routes, NACLs, NAT and security groups. An immediate RST means the host was reached and refused. A connection that opens and then stalls with the same segment retransmitted at growing intervals points at MTU (Lab 4 shows the capture)."),
      ],
    },

    // ───────────────────────── 11 ─────────────────────────
    {
      id: 'lab-1-port-exhaustion',
      title: 'Lab 1: Port exhaustion, TIME_WAIT and the pooled fix',
      blocks: [
        callout('practice', 'Lab 1 details', "Time: 20 minutes. Prerequisites: the netlab container from the first section and its /lab directory. Everything runs inside that container; the only system setting changed is the ephemeral port range, in the container's own network namespace, and it is restored at the end."),
        p("Goal: reproduce the `cannot assign requested address` failure that a service sees when it opens one TCP connection per request, watch the TIME_WAIT sockets that cause it, and show that connection reuse removes the problem. The real port range holds 28,232 ports, which would take a minute of hammering to exhaust, so the lab shrinks the range to 200 ports and the arithmetic stays the same."),
        code('python', 'Save as sink.py. A threaded TCP server that reads until the client hangs up, so the client is always the active closer.', r`import socketserver

class Drain(socketserver.BaseRequestHandler):
    def handle(self):
        while self.request.recv(4096):
            pass  # read until the client closes, so the client is the active closer

class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 1024

Server(("127.0.0.1", 9100), Drain).serve_forever()`),
        code('python', 'Save as churn.py. "fresh" opens and closes a socket per request (the buggy client); "reuse" sends all requests over one connection (the pooled client).', r`import errno, socket, sys, time

HOST, PORT = "127.0.0.1", 9100
mode = sys.argv[1]  # "fresh" opens a socket per request, "reuse" keeps one open
n = int(sys.argv[2])
ok = failed = 0
t0 = time.time()
shared = socket.create_connection((HOST, PORT)) if mode == "reuse" else None
for _ in range(n):
    try:
        if mode == "fresh":
            s = socket.create_connection((HOST, PORT))
            s.close()  # active closer: this side will hold TIME_WAIT
        else:
            shared.send(b"x")
        ok += 1
    except OSError as e:
        failed += 1
        if failed == 1:
            print("first failure:", errno.errorcode[e.errno], e.strerror)
print(f"{mode}: ok={ok} failed={failed} in {time.time()-t0:.2f}s")`),
        list([
          'Start the sink server and run the buggy client 500 times against the normal range. It succeeds; note the TIME_WAIT count it leaves behind.',
          'Wait until TIME_WAIT drains (about a minute), then shrink the port range to 200 ports (40000 to 40199).',
          'Run the pooled client first, then the buggy one. The pooled client needs one port in total; the buggy client needs 500 and runs out.',
          'Read the timer on a TIME_WAIT socket to see how long each port stays pinned.',
          'Restore the range and clean up.',
        ], true),
        code('bash', 'Steps 1 to 4. The until loop waits for the earlier sockets to expire so the 200-port window is clean.', r`docker exec -d lab python3 /lab/sink.py; sleep 1
docker exec lab sh -c '
sysctl net.ipv4.ip_local_port_range
python3 /lab/churn.py fresh 500
ss -s | sed -n 2p
until [ "$(ss -tan state time-wait | wc -l)" -le 1 ]; do sleep 2; done
sysctl -w net.ipv4.ip_local_port_range="40000 40199"
python3 /lab/churn.py reuse 500
python3 /lab/churn.py fresh 500
ss -tano state time-wait | sed -n 1,3p'`),
        code('text', 'The failure lines and the timer are real output from these scripts. The first TIME_WAIT count (about 500 after the first run) is what you should see rather than a pasted number, because it depends on timing. The pooled client sends 500 requests over one connection; the buggy client gets 199 successes because 200 ports exist and one was used by the earlier run. Timings are machine-dependent.', r`net.ipv4.ip_local_port_range = 32768	60999
fresh: ok=500 failed=0 in 0.03s
TCP:   about 500 (..., timewait about 500)
net.ipv4.ip_local_port_range = 40000 40199
reuse: ok=500 failed=0 in 0.00s
first failure: EADDRNOTAVAIL Cannot assign requested address
fresh: ok=199 failed=301 in 0.02s
Recv-Q Send-Q Local Address:Port  Peer Address:PortProcess
0      0          127.0.0.1:40156    127.0.0.1:9100 timer:(timewait,59sec,0)`),
        callout('example', 'Break it on purpose: read the failure back to the cause', "The first failure is EADDRNOTAVAIL, Cannot assign requested address, raised by connect(), not by the server: the client had no free local port. The server never saw the failing attempts. The numbers add up: the range holds 200 ports, one was used by the pooled run, and each closed fresh connection pins its port for the 60-second TIME_WAIT, so only 199 of 500 succeed in the same instant. At the real default range the same logic gives 28,232 ports, or about 470 new connections per second to one destination. The fix is the second command: one connection serves all 500 requests."),
        code('bash', 'Cleanup. Restores the default range and stops the sink.', r`docker exec lab sh -c 'sysctl -w net.ipv4.ip_local_port_range="32768 60999"; pkill -f sink.py; true'`),
      ],
    },

    // ───────────────────────── 12 ─────────────────────────
    {
      id: 'lab-2-certificate-probe',
      title: 'Lab 2: A certificate probe, an incomplete chain and an expiry',
      blocks: [
        callout('practice', 'Lab 2 details', "Time: 25 minutes. Prerequisites: the PKI and nginx from the TLS section running (gen-pki.sh run, tls.conf serving on 8443 to 8445, and the /etc/hosts entries). Nothing leaves the container."),
        p("Goal: write the monitor that would have caught an expiry or incomplete-chain outage, run it against four endpoints, and fix the incomplete chain by serving the intermediate."),
        code('bash', 'Save as certprobe.sh. It connects the way a client would, with SNI, reports whether the chain verifies against the CA file, and computes the days left on the certificate actually served.', r`#!/bin/sh
# usage: CAFILE=root.crt certprobe.sh host:port@sni ...
# Prints days left on the certificate actually served and whether it verifies.
for target in "$@"; do
  hostport=$(echo "$target" | cut -d@ -f1); sni=$(echo "$target" | cut -d@ -f2)
  out=$(echo | openssl s_client -connect "$hostport" -servername "$sni" -CAfile "$CAFILE" 2>/dev/null)
  verify=$(echo "$out" | sed -n 's/^ *Verify return code: //p' | head -1)
  end=$(echo "$out" | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
  days=$(( ( $(date -d "$end" +%s) - $(date +%s) ) / 86400 ))
  printf "%-28s days_left=%-5s verify=%s\n" "$target" "$days" "$verify"
done`),
        list([
          'Run the probe against the four server endpoints (8443 for two names, 8444 incomplete chain, 8445 expired).',
          'Fix 8444: edit tls.conf so its server block uses a.lab.test.fullchain.crt instead of a.lab.test.crt, then reload nginx and run the probe on 8444 again.',
          'Read each failure back to its cause using the output.',
        ], true),
        code('bash', 'Steps 1 and 2. sed switches the 8444 block to the full chain; nginx -s reload applies it without dropping connections.', r`docker exec lab sh -c 'cd /lab/pki; export CAFILE=root.crt
sh /lab/certprobe.sh 127.0.0.1:8443@a.lab.test 127.0.0.1:8443@b.lab.test 127.0.0.1:8444@a.lab.test 127.0.0.1:8445@old.lab.test
echo "--- serve the intermediate on 8444"
sed -i "/listen 8444/,/}/ s#a.lab.test.crt#a.lab.test.fullchain.crt#" /lab/tls.conf
kill -HUP $(cat /tmp/tls.pid); sleep 1
sh /lab/certprobe.sh 127.0.0.1:8444@a.lab.test'`),
        code('text', 'Real output for the first four lines (the days_left of 89 follows from the 90-day leaf). After the reload you should see line 3 change to days_left=89 verify=0 (ok); that last run is not pasted.', r`127.0.0.1:8443@a.lab.test    days_left=89    verify=0 (ok)
127.0.0.1:8443@b.lab.test    days_left=89    verify=0 (ok)
127.0.0.1:8444@a.lab.test    days_left=89    verify=21 (unable to verify the first certificate)
127.0.0.1:8445@old.lab.test  days_left=-717  verify=10 (certificate has expired)
--- serve the intermediate on 8444
127.0.0.1:8444@a.lab.test    days_left=89    verify=0 (ok)`),
        callout('example', 'Debug this: three different failures from one probe', "Line 3: verify code 21 with a healthy expiry date. The leaf is valid but the client cannot build a path to a trusted root because the intermediate was not sent. days_left is fine, so an expiry-only alert would miss it, which is why the probe prints both. Line 4: code 10, expired, negative days_left; reissue is the only fix. After the reload line 3 verifies."),
      ],
    },

    // ───────────────────────── 13 ─────────────────────────
    {
      id: 'lab-3-load-balancer-failures',
      title: 'Lab 3: Backend failure, draining and the idle-timeout 502',
      blocks: [
        callout('practice', 'Lab 3 details', "Time: 30 minutes. Prerequisites: the backends and nginx from the load balancer section still running. Uses tc netem on loopback and removes it at the end."),
        p("Goal: watch the balancer absorb a dead backend, watch a draining backend finish an in-flight request, then reproduce the 502 that appears when a backend closes an idle connection just as the balancer reuses it. The race is hard to hit on demand, so the lab widens it with 100 ms of delay each way on loopback and a 1-second backend idle timeout."),
        list([
          'Kill backend 7002 with SIGKILL and send six GET requests through the balancer. All succeed: nginx marks the target failed after one error and retries idempotent requests on the next server.',
          'Start 7002 again, wait for the fail timeout, and confirm both backends serve again.',
          'Send SIGTERM to backend 7001 while a 3-second request is in flight on it, then try a new request. The in-flight request completes; the new one is refused.',
          'Save idle502.conf and idle_client.py, start a one-backend balancer with a 1-second idle backend, add the delay, and run POST then GET requests with idle gaps of 0.3, 0.5 and 1.5 seconds.',
          'Read the nginx error log, then fix the race by making the backend idle timeout longer than the one nginx uses, and rerun.',
        ], true),
        code('bash', 'Steps 1 to 3. pkill -f matches the full command line, so the pattern is run from outside the container shell to avoid killing the shell itself.', r`docker exec lab pkill -9 -f "backend.py 7002"; sleep 0.5
docker exec lab sh -c 'for i in 1 2 3 4 5 6; do curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8080/api/x; done | sort | uniq -c
grep "connect() failed" /tmp/lb-error.log | tail -1 | cut -c1-120'
docker exec -d lab python3 /lab/backend.py 7002; sleep 6
docker exec lab sh -c 'for i in 1 2 3 4 5 6 7 8; do curl -s http://127.0.0.1:8080/api/x | cut -d" " -f1; done | sort | uniq -c'
echo "--- drain 7001"
docker exec -d lab python3 /lab/backend.py 7001; sleep 1
docker exec lab curl -s -w " http=%{http_code} after %{time_total}s\n" http://127.0.0.1:7001/slow > /tmp/drain.out &
sleep 1; docker exec lab pkill -TERM -f "backend.py 7001"; sleep 0.5
docker exec lab curl -s -o /dev/null -w "new request during drain: http=%{http_code}\n" http://127.0.0.1:7001/
wait; cat /tmp/drain.out`),
        code('text', 'Drain lines are real output. For the dead backend you should see six 200 responses and a connect() failed (111: Connection refused) line in the error log; after the restart, requests alternate between both backends again once fail_timeout (5 s) has passed.', r`      6 200
2026/12/20 09:42:30 [error] connect() failed (111: Connection refused) while connecting to upstream
      4 backend=7001
      4 backend=7002
--- drain 7001
new request during drain: http=000
backend=7001 xff=None path=/slow
 http=200 after 3.001896s`),
        code('text', 'Save as idle502.conf. A single backend (7101) with a pool of kept-alive connections, which is the shape that exposes the race.', r`daemon off;
pid /tmp/idle502.pid;
error_log /tmp/idle502-error.log;
events {}
http {
  access_log off;
  upstream one { server 127.0.0.1:7101; keepalive 4; }
  server {
    listen 8081;
    location / {
      proxy_pass http://one;
      proxy_http_version 1.1;
      proxy_set_header Connection "";
    }
  }
}`),
        code('python', 'Save as idle_client.py. Holds one connection to the balancer, makes a warm-up request, then repeats the request after each idle gap. The gap is the time the backend connection sits unused in nginx\'s pool.', r`import http.client, sys, time

method = sys.argv[1]
conn = http.client.HTTPConnection("127.0.0.1", 8081)

def call():
    conn.request(method, "/", body=b"x" if method == "POST" else None)
    r = conn.getresponse(); r.read()
    return r.status

call()  # warm-up: leaves one idle keep-alive connection to the backend
gaps = [float(g) for g in sys.argv[2:]]
for gap in gaps:
    codes = []
    for _ in range(4):
        time.sleep(gap)
        codes.append(call())
    print(f"{method:4s} idle gap {gap:3.1f}s -> {codes}")`),
        code('bash', 'Steps 4 and 5. The backend closes idle connections after 1.0 s; the 100 ms delay in each direction means a FIN takes 100 ms to arrive, so a request sent at about 0.5 s of idleness crosses it on the wire.', r`docker exec -d lab python3 /lab/backend.py 7101 1.0
docker exec -d lab nginx -c /lab/idle502.conf; sleep 1
docker exec lab sh -c 'tc qdisc add dev lo root netem delay 100ms
python3 /lab/idle_client.py POST 0.3 0.5 1.5
python3 /lab/idle_client.py GET 0.3 0.5 1.5
tc qdisc del dev lo root
grep -m1 "prematurely" /tmp/idle502-error.log | sed "s/.*\] //" | cut -c1-140'`),
        code('text', 'Real output. At 0.3 s and 1.5 s every request succeeds; at 0.5 s POSTs alternate between 502 and 200 (after a 502 nginx opens a fresh connection, which survives the next gap). GETs are retried and never show the failure to the client, though the error log still records the premature close.', r`POST idle gap 0.3s -> [200, 200, 200, 200]
POST idle gap 0.5s -> [502, 200, 502, 200]
POST idle gap 1.5s -> [200, 200, 200, 200]
GET  idle gap 0.3s -> [200, 200, 200, 200]
GET  idle gap 0.5s -> [200, 200, 200, 200]
GET  idle gap 1.5s -> [200, 200, 200, 200]
upstream prematurely closed connection while reading response header from upstream, client: 127.0.0.1, server: ,`),
        callout('example', 'Break it on purpose: from the 502 back to the cause', "The error log says the upstream closed the connection while nginx waited for the response header: the signature of a stale pooled connection. nginx wrote the request into a socket whose far end had already sent FIN. It happens only at the idle gap where request and close cross in flight (0.5 s here), not at 0.3 s (still open) or 1.5 s (nginx already saw the FIN). GET is retried on another connection by default, so the client never sees the failure; POST is not retried, so it gets a 502. In real systems the gap is the balancer's idle timeout, which is why the AWS guidance is an application idle timeout longer than the balancer's. Fix it here by restarting the backend with an idle timeout of 65 and rerunning: every gap returns 200."),
        code('bash', 'Cleanup. Removes all lab processes and the delay if it is still present.', r`docker exec lab sh -c 'tc qdisc del dev lo root 2>/dev/null; pkill nginx; pkill -f backend.py; true'`),
      ],
    },

    // ───────────────────────── 14 ─────────────────────────
    {
      id: 'lab-4-mtu-black-hole',
      title: 'Lab 4: A path MTU black hole, from symptom to MSS clamp',
      blocks: [
        callout('practice', 'Lab 4 details', "Time: 30 minutes. Prerequisites: the netlab container (privileged, so network namespaces work). The topology is built and removed inside it; nothing touches your host network."),
        p("Goal: build client, router and server with a 1400-byte link on the client side, watch path MTU discovery work, then filter the ICMP message it depends on and watch large transfers hang while small ones work. Then fix it two ways: allow the ICMP, and clamp MSS on the router."),
        code('bash', 'Save as mtu-topology.sh. The router\'s client-facing interface r0 has MTU 1400, like a tunnel hop.', r`#!/bin/sh
# client (10.1.0.2) -- router (10.1.0.1 | 10.2.0.1) -- server (10.2.0.2)
# The router's client-facing interface has MTU 1400, like a tunnel hop.
set -eu
for ns in client router server; do ip netns add $ns; done
ip link add c0 type veth peer name r0
ip link add s0 type veth peer name r1
ip link set c0 netns client; ip link set r0 netns router
ip link set s0 netns server; ip link set r1 netns router
ip -n client addr add 10.1.0.2/24 dev c0
ip -n router addr add 10.1.0.1/24 dev r0
ip -n router addr add 10.2.0.1/24 dev r1
ip -n server addr add 10.2.0.2/24 dev s0
ip -n client link set c0 up; ip -n router link set r0 up
ip -n router link set r1 up; ip -n server link set s0 up
for ns in client router server; do ip -n $ns link set lo up; done
ip -n client route add default via 10.1.0.1
ip -n server route add default via 10.2.0.1
ip netns exec router sysctl -qw net.ipv4.ip_forward=1
ip -n router link set r0 mtu 1400`),
        list([
          'Build the topology and start an HTTP server in the server namespace, serving a 300 KB file and a tiny one.',
          'From the server, send DF pings toward the client with growing payloads and watch the router report MTU 1400 (path MTU discovery working).',
          'Fetch the 300 KB file from the client. It works, and the server remembers the discovered path MTU.',
          'Break it on purpose: flush the server\'s cached path MTU, make the router drop the ICMP fragmentation-needed message, and fetch again.',
          'Capture the retransmissions on the router, then fix it by clamping MSS on the router. Optionally delete the ICMP drop rule instead, and confirm that also works.',
        ], true),
        code('bash', 'Steps 1 to 3.', r`docker exec lab sh /lab/mtu-topology.sh && echo topology ok
docker exec lab sh -c 'head -c 300000 /dev/urandom > /srv/big.bin; echo hi > /srv/small.txt'
docker exec -d lab ip netns exec server python3 -m http.server 8000 --bind 10.2.0.2 --directory /srv; sleep 1
docker exec lab sh -c '
for s in 1372 1373 1472; do echo "payload $s:"; ip netns exec server ping -c 1 -W 2 -M do -s $s 10.1.0.2 2>&1 | grep -E "mtu|Frag|bytes from"; done
echo "--- normal fetch"
ip netns exec client curl -s -o /dev/null -m 10 -w "http=%{http_code} bytes=%{size_download} time=%{time_total}s\n" http://10.2.0.2:8000/big.bin
ip netns exec server ip route get 10.1.0.2 | tail -1'`),
        code('text', 'Real output. 1372 passes (1372 + 28 = 1400), 1373 makes the router answer Frag needed with mtu = 1400, and 1472 is then refused locally because the server cached the discovered MTU, shown in the last line. The 300 KB fetch works. Timings are machine-dependent.', r`topology ok
payload 1372:
1380 bytes from 10.1.0.2: icmp_seq=1 ttl=63 time=0.072 ms
payload 1373:
From 10.2.0.1 icmp_seq=1 Frag needed and DF set (mtu = 1400)
payload 1472:
ping: local error: message too long, mtu=1400
--- normal fetch
http=200 bytes=300000 time=0.009329s
    cache expires 597sec mtu 1400`),
        code('bash', 'Steps 4 and 5. The DROP rule is on the OUTPUT chain because the router itself generates the ICMP error. The tcpdump runs in the background for four seconds on the server-facing interface and shows what the server keeps sending.', r`docker exec lab sh -c '
ip netns exec server ip route flush cache
ip netns exec router iptables -A OUTPUT -p icmp --icmp-type fragmentation-needed -j DROP
ip netns exec client curl -s -o /dev/null -m 5 -w "http=%{http_code} bytes=%{size_download} time=%{time_total}s curl_exit=%{exitcode}\n" http://10.2.0.2:8000/big.bin
echo "--- the small object still works"
ip netns exec client curl -s -m 5 -w " http=%{http_code}\n" http://10.2.0.2:8000/small.txt
echo "--- retransmissions seen on the router"
(ip netns exec router timeout 4 tcpdump -nn -l -i r1 "tcp and src 10.2.0.2" 2>/dev/null > /tmp/bh.txt &); sleep 0.5
ip netns exec client curl -s -o /dev/null -m 3 http://10.2.0.2:8000/big.bin; sleep 2
grep -E "seq 205:1653" /tmp/bh.txt | cut -c1-100'`),
        code('text', 'Real output, trimmed. curl gets the 200 header (204 bytes) and then no body: exit 28 after 5 s, zero body bytes. The small file works. The capture shows the server resending the identical segment (seq 205:1653) at growing intervals, because the ICMP that would shrink it never arrives.', r`http=200 bytes=0 time=5.010271s curl_exit=28
--- the small object still works
hi
 http=200
--- retransmissions seen on the router
09:46:27.869199 IP 10.2.0.2.8000 > 10.1.0.2.40578: Flags [.], seq 205:1653
09:46:28.280431 IP 10.2.0.2.8000 > 10.1.0.2.40578: Flags [.], seq 205:1653
09:46:29.117104 IP 10.2.0.2.8000 > 10.1.0.2.40578: Flags [.], seq 205:1653`),
        code('bash', 'The fix. --clamp-mss-to-pmtu rewrites the MSS option in SYN packets that pass through, using the MTU of the route back toward the sender, so the endpoints agree on segments that fit. Then run a fresh connection.', r`docker exec lab sh -c '
ip netns exec router iptables -t mangle -A FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu
ip netns exec client curl -s -o /dev/null -m 5 -w "with MSS clamp: http=%{http_code} bytes=%{size_download} time=%{time_total}s\n" http://10.2.0.2:8000/big.bin
ip netns exec router iptables -t mangle -S FORWARD | tail -1'`),
        code('text', "With the clamp the transfer completes. The rule rewrites the MSS in forwarded SYNs to fit the return path (1400 minus 40 headers is 1360), so the server never sends a segment that needs the missing ICMP. The curl line was produced by these commands; the exact rule line is echoed back by iptables.", r`with MSS clamp: http=200 bytes=300000 time=0.008838s
-A FORWARD -p tcp -m tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu`),
        callout('example', 'Debug this: why the handshake worked and the transfer hung', "Small packets fit, so the handshake, the request and the 204-byte response header all work. The body is the first time the server sends full 1500-byte packets. The router cannot forward them out of a 1400 interface, drops them, and would normally send ICMP type 3 code 4 with MTU 1400. That message was removed, so the server never learns, resends the same 1448-byte segment at growing intervals, and the client sees an open connection with no progress. Ping works throughout because small echoes fit. Durable fixes: allow ICMP fragmentation-needed through every firewall and security group, and clamp MSS on tunnel and VPN gateways."),
        code('bash', 'Cleanup. Deleting a namespace removes its interfaces and rules.', r`docker exec lab sh -c 'pkill -f "http.server 8000"; for n in client router server; do ip netns del $n; done; ip netns list'`),
      ],
    },

    // ───────────────────────── 15 ─────────────────────────
    {
      id: 'field-troubleshooting',
      title: 'Field troubleshooting: two failures worked end to end, plus the checks for the rest',
      blocks: [
        p("Each scenario uses one method: say which layer the symptom points at, run the three cheapest commands that split the possibilities, read what each tells you, then fix the cause and the process gap. The commands are the ones used in the labs. Two more failures are worked in the labs themselves: the incomplete certificate chain (Lab 2, where a browser would work and curl would not) and the MTU black hole (Lab 4)."),
        callout('example', 'Scenario 1: "cannot assign requested address" under load', "Symptom: a service making about 3,000 requests per second fails connects with cannot assign requested address; CPU and memory are normal. First three commands: ss -s (a timewait count in the tens of thousands), sysctl net.ipv4.ip_local_port_range (28,232 ports to compare against), and ss -tan state time-wait | awk 'NR>1{print $4}' | cut -d: -f1 | sort | uniq -c | sort -rn | head (which destinations hold them). Cause: a new connection per request, each pinning a port for 60 seconds; at 3,000 per second the range lasts about 9.4 seconds. Fix: a pooled keep-alive client created once (Node: one https.Agent with keepAlive and maxSockets; Python: a Session). Prevention: alert on TIME_WAIT as a share of the port range and load-test with the real client library."),
        callout('example', 'Scenario 2: random 502s, no errors in the app logs', "Symptom: about 0.1 percent of requests through an ALB return 502, worse overnight, with nothing in the application log. First three commands: the load balancer access logs and 502 metric (is the target status empty), the application keep-alive setting (Node server.keepAliveTimeout, 5 seconds by default) against the balancer idle timeout (60 seconds by default), and a capture on a target filtered to FIN and RST, looking for a FIN just before a request. Cause: the backend closes idle connections before the balancer does, and the balancer occasionally reuses one that has just closed, as the ALB documentation warns; low traffic makes connections idle longer, so the race is hit more. Fix: backend idle timeout above the balancer's (65 against 60, headersTimeout above that in Node). Prevention: a standing check that compares the two timeouts."),
      ],
    },
  ],

  sources: [
    { title: 'Amazon ELB: Edit attributes for your Application Load Balancer', url: 'https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-load-balancer-attributes.html', note: 'Opened for the 60-second default idle timeout and the recommendation that the application idle timeout exceed it to avoid 502s.' },
    { title: 'Amazon ELB: Edit target group attributes for your Application Load Balancer', url: 'https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-target-group-attributes.html', note: 'Opened for the 300-second default deregistration delay, draining behaviour, sticky sessions and routing algorithms.' },
    { title: 'Amazon VPC: Subnet CIDR blocks', url: 'https://docs.aws.amazon.com/vpc/latest/userguide/subnet-sizing.html', note: 'Opened for the five reserved addresses per subnet and the /28 to /16 subnet size range.' },
    { title: 'AWS PrivateLink: Gateway endpoints for Amazon S3', url: 'https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html', note: 'Opened for the statement that S3 gateway endpoints have no additional charge and for the security group and NACL notes.' },
    { title: 'Kubernetes: DNS for Services and Pods', url: 'https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/', note: 'Opened for the search list, the ndots:5 example resolv.conf, and the statement that dnsPolicy Default is not the default (ClusterFirst is).' },
    { title: 'Kubernetes: Using NodeLocal DNSCache', url: 'https://kubernetes.io/docs/tasks/administer-cluster/nodelocaldns/', note: 'Opened for the motivation: skipping DNAT and connection tracking to reduce conntrack races and UDP DNS entries.' },
    { title: 'nginx: ngx_http_ssl_module (ssl_protocols)', url: 'https://nginx.org/en/docs/http/ngx_http_ssl_module.html', note: 'Opened for the default ssl_protocols TLSv1.2 TLSv1.3, with TLSv1.3 in the default since 1.23.4; the lab uses 1.22.1 and sets it explicitly.' },
    { title: 'RFC 8446: The Transport Layer Security (TLS) Protocol Version 1.3', url: 'https://www.rfc-editor.org/rfc/rfc8446', note: 'Opened (first part) for the 1-RTT handshake and the statement that 0-RTT early data is not forward secret and may be replayed.' },
    { title: 'RFC 6928: Increasing TCP\'s Initial Congestion Window', url: 'https://www.rfc-editor.org/rfc/rfc6928', note: 'Opened for the initial window upper bound of 10 segments, at most 14,600 bytes.' },
    { title: 'RFC 1191: Path MTU Discovery', url: 'https://www.rfc-editor.org/rfc/rfc1191', note: 'Opened for how the DF bit and ICMP Destination Unreachable (fragmentation needed and DF set) drive path MTU discovery.' },
    { title: 'Linux kernel: IP sysctl documentation', url: 'https://www.kernel.org/doc/html/latest/networking/ip-sysctl.html', note: 'Opened (first part) for tcp_fin_timeout, tcp_tw_reuse default 2 (loopback only), ip_local_port_range 32768-60999 and tcp_slow_start_after_idle default 1. Lab output came from Docker Desktop (kernel 6.12.54-linuxkit); outputs marked as expected were not re-run.' },
  ],
}
