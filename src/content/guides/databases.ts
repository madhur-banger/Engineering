import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "databases",
  "intro": "Most backend incidents that are not caused by a deploy are caused by a database doing something the author of the query did not expect: a plan that quietly stopped using an index, a table that doubled in size after a bulk update, a transaction that held a lock while a user went for coffee, a replica that was a few seconds behind exactly when someone read their own write, a cache that fell over the moment a hot key expired. This guide teaches the mechanics behind those failures from first principles, mostly on PostgreSQL 17 with a shorter tour of Redis and DynamoDB, and it alternates explanation with code you can run on a laptop. Concept sections end with commands and the real output they produced (PostgreSQL 17.6, Redis 7.2.8, the moto DynamoDB emulator); where something was not run, the text says so once. Four labs then make you build, break and repair things, and a field-troubleshooting section walks five incidents from symptom to prevention. It does not cover query-language basics, ORMs, MySQL, document stores, column stores or managed-service pricing; the sources list says where to go next.",
  "readingMinutes": 85,
  "sections": [
    {
      "id": "what-a-database-does",
      "title": "What a database actually does: pages, a log and a contract",
      "blocks": [
        {
          "type": "p",
          "text": "A database keeps a promise: facts you hand it are still there tomorrow, concurrent changes do not corrupt each other, and you can ask for them back quickly. Everything below follows from how a real machine keeps it with slow disks, small memory and many clients."
        },
        {
          "type": "p",
          "text": "A relational database stores fixed-size **pages** (8 KB in PostgreSQL), not single rows. A table is a file of pages holding rows (the **heap**); an index is another file of pages arranged as a tree mapping a key to the page and slot of the row. Memory caches recently used pages (`shared_buffers`). The cost of a query is mostly the number of pages it touches, and that one fact explains indexes, plans, bloat and most performance work."
        },
        {
          "type": "p",
          "text": "For durability, every change is first appended to a sequential **write-ahead log** (WAL) and flushed before the transaction may say \"committed\"; modified data pages are written back lazily. After a crash the engine replays the log. The same log feeds replicas and point-in-time recovery: one mechanism, three jobs."
        },
        {
          "type": "p",
          "text": "A **transaction** groups statements so they succeed or fail together. ACID: atomic, consistent (constraints hold), isolated (concurrent work is hidden to a degree you choose) and durable (committed means on disk). The WAL gives atomicity and durability; isolation is the hard part and comes later."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "client                        server memory                    disk\n------                        -------------                    ----\nUPDATE ... ──► parse, plan ──► modify page in shared_buffers\n                              append record to WAL buffer ──► WAL file (sequential, fsync)\nCOMMIT ───────────────────────────────────────────────────────► wait for WAL flush\n   ◄─────────────────────────── \"committed\"\n                              dirty page written back later ──► heap/index files (checkpoint)\ncrash? replay WAL from last checkpoint to rebuild the dirty pages",
          "caption": "The write path. A commit waits for the log, not for the table."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Page",
              "meaning": "The fixed-size block (8 KB in PostgreSQL) that the engine reads and writes. Cost is counted in pages touched."
            },
            {
              "term": "Heap",
              "meaning": "The table's own file of pages, where full rows live in no particular order."
            },
            {
              "term": "Index",
              "meaning": "A separate sorted structure (usually a B-tree) that maps key values to row locations so the engine can skip most of the heap."
            },
            {
              "term": "WAL",
              "meaning": "The write-ahead log. Every change is recorded here and flushed before commit, so crashes, replicas and backups can all replay it."
            },
            {
              "term": "Transaction",
              "meaning": "A group of statements that commit or roll back together and are isolated from concurrent work to a chosen degree."
            },
            {
              "term": "MVCC",
              "meaning": "Multi-version concurrency control. Updates create a new version of a row instead of overwriting, so readers and writers rarely block each other."
            },
            {
              "term": "Planner",
              "meaning": "The component that chooses how to run a query (which indexes, which join order) by estimating costs from table statistics."
            }
          ]
        },
        {
          "type": "p",
          "text": "The numbers below come from PostgreSQL 17.6. Inserting 10,000 small rows into a fresh table shows the two sides of the promise: the table file is a handful of pages, and the WAL written is larger than the table because the log carries the change for the heap and for the primary-key index, plus full-page images after a checkpoint."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "SHOW block_size;\nCREATE TABLE kv(id int primary key, v text);\nSELECT pg_current_wal_lsn() AS before \\gset\nINSERT INTO kv SELECT g, repeat('a',50) FROM generate_series(1,10000) g;\nSELECT pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), :'before')) AS wal_written,\n       pg_size_pretty(pg_relation_size('kv')) AS heap_size,\n       pg_relation_size('kv')/8192 AS heap_pages;",
          "caption": "Measure pages and WAL for 10,000 inserted rows. Run in psql on any scratch database."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " block_size\n------------\n 8192\n\n wal_written | heap_size | heap_pages\n-------------+-----------+------------\n 1744 kB     | 832 kB    |        104",
          "caption": "Real output. 104 heap pages of 8 KB, and 1.7 MB of log for 0.8 MB of table."
        },
        {
          "type": "p",
          "text": "Arithmetic: 832 kB over 8 kB is 104 pages, so about 96 rows per page. Reading one row costs at least one page; scanning the table costs 104. At 100 million rows of this shape that is about 1 million pages, roughly 8 GB, which is why \"add an index\" is the first answer and \"how many pages does this touch\" the second question."
        },
        {
          "type": "p",
          "text": "Treat the flush as a dial, not a law: setting `synchronous_commit = off` in PostgreSQL trades the last moments of committed data after a crash for speed, and Redis exposes the same trade as `appendfsync` (see the Redis section). Decide it per workload."
        }
      ]
    },
    {
      "id": "indexes",
      "title": "B-tree indexes, composite order and the leftmost prefix",
      "blocks": [
        {
          "type": "p",
          "text": "An index exists to avoid reading pages. PostgreSQL's default is a **B-tree**: a balanced tree of pages sorted by key, from a root through inner pages to **leaf** pages holding the key and a pointer to the heap row (the ctid: page number plus slot). Finding one key walks one page per level, and since a page holds hundreds of entries the tree is shallow. `bt_metap` on the 2-million-row index below reports root level 2: three pages deep."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "CREATE EXTENSION pageinspect;\nSELECT level AS root_level FROM bt_metap('idx_orders_tsc');   -- 2, so three pages from root to leaf",
          "caption": "Tree depth of the 2-million-row composite index. Needs the pageinspect extension."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "index on (tenant_id, status, created_at DESC)\n\n root ──► [ ..tenant 60.. | ..tenant 120.. ]\n              │\n              ▼\n inner ──► [ t42,closed | t42,open | t43,closed ... ]\n              │\n              ▼\n leaf  ──► (t42,open,2026-12-01) ─► heap (page 880, slot 3)\n           (t42,open,2026-11-30) ─► heap (page 12,  slot 9)   ← already in sort order\n           (t42,open,2026-11-29) ─► ...",
          "caption": "A B-tree is sorted by the first column, then the second within it, then the third."
        },
        {
          "type": "p",
          "text": "Because the entries are sorted, three things come for free: equality lookups, range scans, and ordered output without a sort step. That last one is what makes `ORDER BY created_at DESC LIMIT 20` cheap when the index order matches."
        },
        {
          "type": "p",
          "text": "**The leftmost-prefix rule follows from the sort order.** A composite index is sorted by its first column, then the second within it, and so on. Per the documentation, equality conditions on the leading columns plus at most one inequality on the next column bound the scanned range; conditions further right are checked inside the index, which saves heap visits but not index pages. For `(a, b, c)` and `a = 5 AND b >= 42 AND c < 77`, the scan starts at (5, 42) and reads to the end of `a = 5`. A query that skips the first column has no starting point, so the planner usually prefers a table scan."
        },
        {
          "type": "p",
          "text": "**Column order.** Equality columns first, the range or sort column last; among equality columns, lead with the one most queries share. The documentation advises using multicolumn indexes sparingly (more than three columns rarely helps). Every index is a write cost: each insert, and each update of an indexed column, touches every index on the table."
        },
        {
          "type": "p",
          "text": "**Partial and covering indexes.** A partial index (`WHERE status = 'open'`) holds only matching rows, so it is smaller and cheaper to maintain; the planner uses it only when the query's condition implies the index condition. A covering index adds columns with `INCLUDE` so the engine can answer from the index alone (an Index Only Scan), provided vacuum keeps the visibility map current."
        },
        {
          "type": "p",
          "text": "Here is the same query before and after the right composite index on a 2-million-row `orders` table where 5 percent of rows are open (PostgreSQL 17.6; the data setup is in Lab 1)."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "EXPLAIN (ANALYZE, BUFFERS)\nSELECT id, total FROM orders\nWHERE tenant_id = 42 AND status = 'open'\nORDER BY created_at DESC LIMIT 20;\n\nCREATE INDEX idx_orders_tsc ON orders (tenant_id, status, created_at DESC);",
          "caption": "The query, and the index that serves it. Equality columns first, sort column last."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " Limit  (cost=15309.41..15309.46 rows=20 width=22) (actual time=87.867..87.873 rows=20 loops=1)\n   Buffers: shared hit=5689 read=1875 written=1225\n   ->  Sort  (cost=15309.41..15310.65 rows=499 width=22) (actual time=87.849..87.852 rows=20 loops=1)\n         Sort Key: created_at DESC\n         Sort Method: top-N heapsort  Memory: 27kB\n         ->  Bitmap Heap Scan on orders  (cost=111.28..15296.13 rows=499 width=22) (actual time=3.646..87.507 rows=528 loops=1)\n               Recheck Cond: (tenant_id = 42)\n               Filter: (status = 'open'::text)\n               Rows Removed by Filter: 9549\n               Heap Blocks: exact=7552\n Execution Time: 88.485 ms",
          "caption": "Real output, trimmed. Before: only an index on tenant_id. Bitmap scan reads 7,552 heap pages, throws away most rows, then sorts. 88 ms."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " Limit  (cost=0.43..80.20 rows=20 width=22) (actual time=0.127..0.146 rows=20 loops=1)\n   Buffers: shared hit=20 read=3\n   ->  Index Scan using idx_orders_tsc on orders  (cost=0.43..2046.69 rows=513 width=22) (actual time=0.126..0.144 rows=20 loops=1)\n         Index Cond: ((tenant_id = 42) AND (status = 'open'::text))\n Execution Time: 0.317 ms",
          "caption": "Real output, trimmed. After: Index Scan returns the first 20 entries already ordered. No Sort node, 23 buffers, 0.3 ms."
        },
        {
          "type": "p",
          "text": "Before: 7,564 pages touched (5,689 hits plus 1,875 reads: 7,552 heap pages plus 12 index pages) and 88 ms, because the engine fetched all 10,077 rows of tenant 42, filtered out 9,549 closed ones and sorted 528 to return 20. After: 23 buffers and 0.3 ms, because the index delivers the first 20 qualifying entries in order and the Limit stops. The work no longer grows with the table."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "SELECT pg_size_pretty(pg_relation_size('idx_orders_tenant')) AS tenant_only,   -- 13 MB\n       pg_size_pretty(pg_relation_size('idx_orders_tsc'))    AS composite,     -- 77 MB\n       pg_size_pretty(pg_relation_size('idx_open'))          AS partial_open;  -- 3096 kB\nCREATE INDEX idx_open ON orders (tenant_id, created_at DESC) WHERE status = 'open';",
          "caption": "Size of each index and of a partial index. Partial is about 4 percent of the composite."
        },
        {
          "type": "p",
          "text": "Arithmetic: 77 MB over 2 million entries is about 40 bytes per entry; the partial index has about 100,000 entries (the open 5 percent) at about 31 bytes, roughly 4 percent of the footprint. I would start with the partial index when the dashboard only asks for open orders."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Build indexes on a live table with CONCURRENTLY",
          "text": "A plain `CREATE INDEX` blocks writes for the whole build. `CREATE INDEX CONCURRENTLY` does not, but is slower, cannot run in a transaction block, and if it fails leaves an INVALID index you must drop (the schema-changes section shows one). Once `(tenant_id, status, created_at)` exists, the single-column `tenant_id` index is dead weight: `DROP INDEX CONCURRENTLY` it."
        }
      ]
    },
    {
      "id": "planner",
      "title": "The planner, statistics and reading EXPLAIN ANALYZE",
      "blocks": [
        {
          "type": "p",
          "text": "You write SQL that says what you want; the **planner** decides how. It enumerates candidate plans (which index, join order, join algorithm), estimates each one's cost from **statistics** that `ANALYZE` samples per table (row counts, distinct values, common values, histograms), and runs the cheapest. Cost is in arbitrary units anchored on one sequential page read, `seq_page_cost` (1.0); a random page read costs `random_page_cost` (4.0 by default) and each row adds a small CPU cost. Costs rank plans; they are not milliseconds."
        },
        {
          "type": "p",
          "text": "Two consequences: the planner is only as good as its row estimates (believe 18 rows when 2,000 match and it picks a plan for 18), and an index is not always fastest, since a query needing a large fraction of the table is cheaper as one ordered sweep than thousands of random lookups."
        },
        {
          "type": "p",
          "text": "**Reading a plan.** `EXPLAIN` shows the chosen plan with estimates. `EXPLAIN (ANALYZE, BUFFERS)` also runs the query and shows what really happened. This executes the statement, so wrap anything that writes in `BEGIN; ... ROLLBACK;`. Read bottom-up, inside-out: the most indented node runs first and feeds its parent. For each node compare four things."
        },
        {
          "type": "list",
          "items": [
            "**Estimated versus actual rows.** The documentation calls this \"usually most important\". A 10x gap means stale or misleading statistics.",
            "**loops.** The `actual time` and `rows` shown are per loop. Multiply by `loops` for the total. A cheap-looking inner node with loops=100000 is the classic nested-loop disaster.",
            "**Buffers.** `shared hit` pages came from cache, `read` pages came from outside it. This is the closest thing to the real cost.",
            "**Rows Removed by Filter.** A large number means the node read a lot and threw most of it away: the index or the predicate is wrong for this query."
          ]
        },
        {
          "type": "p",
          "text": "**Node types.** Seq Scan reads the whole heap. Index Scan walks the tree and visits the heap per match. Index Only Scan answers from the index. Bitmap Index plus Bitmap Heap Scan collects matching locations then reads heap pages in physical order, the middle path when many rows match. Joins: Nested Loop (few outer rows, indexed inner), Hash Join (hash the smaller side), Merge Join (both sides sorted)."
        },
        {
          "type": "p",
          "text": "**The classic reasons an index is ignored**, each with a plan you can reproduce on the scratch table from Lab 1:"
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "-- index exists on orders(created_at)\nEXPLAIN (ANALYZE) SELECT count(*) FROM orders\nWHERE date_trunc('day', created_at) = date '2026-01-01';\n\nEXPLAIN (ANALYZE) SELECT count(*) FROM orders\nWHERE created_at >= '2026-01-01' AND created_at < '2026-01-02';",
          "caption": "Reason 1: a function on the indexed column hides it. Rewrite as a range on the bare column."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " Parallel Seq Scan on orders  (actual time=0.104..178.352 rows=1829 loops=3)\n   Filter: (date_trunc('day'::text, created_at) = '2026-01-01'::date)\n   Rows Removed by Filter: 664838\n Execution Time: 183.648 ms\n---\n Index Only Scan using idx_created on orders  (actual time=0.211..1.170 rows=5486 loops=1)\n   Index Cond: ((created_at >= '2026-01-01 00:00:00+05:30') AND (created_at < '2026-01-02 00:00:00+05:30'))\n   Heap Fetches: 0\n Execution Time: 1.379 ms",
          "caption": "Real output, trimmed. Same answer, 183 ms with a parallel Seq Scan versus 1.4 ms with an Index Only Scan."
        },
        {
          "type": "p",
          "text": "The index is sorted by `created_at`, not by `date_trunc('day', created_at)`, so it cannot seek. Give the engine a range on the bare column, or build an expression index. The same family: casts on the column (`id::text = '5'`), leading wildcards (`LIKE '%foo'`) and `OR` across columns."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM orders\nWHERE status = 'open' AND created_at > now() - interval '1 day';",
          "caption": "Reason 2: the leftmost column is missing, so there is nowhere to seek."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " Gather  (actual time=8.586..78.785 rows=293 loops=1)\n   Workers Planned: 2\n   ->  Parallel Seq Scan on orders  (actual time=2.143..68.048 rows=98 loops=3)\n         Filter: ((status = 'open'::text) AND (created_at > (now() - '1 day'::interval)))\n         Rows Removed by Filter: 666569\n         Buffers: shared hit=14581 read=2021\n Execution Time: 78.814 ms",
          "caption": "Real output, trimmed. The composite index starts with tenant_id, so the planner reads the whole table with two workers: 14,581 hits plus 2,021 reads."
        },
        {
          "type": "p",
          "text": "Reason 3 is stale statistics: a freshly loaded table has none until analyze runs. The first plan came right after a 500,000-row insert (estimate 2,501 rows, actual 500); the second is after `ANALYZE fresh`."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "-- before ANALYZE\n Bitmap Heap Scan on fresh  (cost=35.81..2385.48 rows=2501 width=8) (actual rows=500 loops=1)\n-- after ANALYZE fresh\n Bitmap Heap Scan on fresh  (cost=8.28..1201.80 rows=498 width=8) (actual rows=500 loops=1)",
          "caption": "Real output, trimmed to the top node. Estimated rows 2501 versus 500 actual before ANALYZE, 498 after. The plan shape is the same here, but the cost and the join choices downstream depend on this number."
        },
        {
          "type": "p",
          "text": "Reason 4 is correlated columns: the planner multiplies selectivities as if independent, so `a = 7 AND b = 7` with b always equal to a is badly underestimated. `CREATE STATISTICS` tells it about the dependency."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "CREATE TABLE skew AS SELECT g AS id, g % 100 AS a, g % 100 AS b FROM generate_series(1,200000) g;\nANALYZE skew;\nEXPLAIN (ANALYZE, TIMING OFF) SELECT * FROM skew WHERE a = 7 AND b = 7;\nCREATE STATISTICS skew_ab (dependencies) ON a, b FROM skew;\nANALYZE skew;\nEXPLAIN (ANALYZE, TIMING OFF) SELECT * FROM skew WHERE a = 7 AND b = 7;",
          "caption": "Reason 4: tell the planner two columns are related with extended statistics."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " Gather  (cost=1000.00..3854.51 rows=18 width=12) (actual rows=2000 loops=1)\n Gather  (cost=1000.00..4046.01 rows=1933 width=12) (actual rows=2000 loops=1)",
          "caption": "Real output, trimmed to the top node. Estimate of 18 rows against 2,000 actual, then 1,933 after extended statistics."
        },
        {
          "type": "p",
          "text": "Reason 5 is that the query needs most of the table; the Seq Scan is then right and the fix is to return fewer rows. Do not force plans with `SET enable_seqscan = off` in production; use it only to see what the planner thinks the alternative costs."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: is a Seq Scan the right call",
          "text": "The 2-million-row `orders` table is about 16,600 pages (130 MB over 8 KB). A Seq Scan costs 16,600 times 1.0 plus 2,000,000 rows times `cpu_tuple_cost` 0.01 (20,000), about 36,600 units. Fetching 100,000 matching rows by index could touch up to 100,000 distinct pages at `random_page_cost` 4.0, which is 400,000 units, so the planner correctly picks the scan. Match 50 rows instead and the index path is about 50 times 4 plus a few index pages, roughly 210 units against 36,600. On SSDs many teams lower `random_page_cost`; measure before changing it."
        },
        {
          "type": "p",
          "text": "**N+1 queries: the slow query that is fast every time.** An ORM loads 100 authors, then runs one query per author for their books: 101 round trips, each 0.1 ms in the database, so no slow-query log flags it. `pg_stat_statements` shows it as one normalised statement with a huge `calls` count."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def n_plus_one():\n    cur.execute(\"SELECT id, name FROM authors\")\n    out = {}\n    for aid, name in cur.fetchall():\n        cur.execute(\"SELECT title FROM books WHERE author_id = %s\", (aid,))     # runs 100 times\n        out[aid] = [t for (t,) in cur.fetchall()]\n    return out\n\ndef batched():\n    cur.execute(\"SELECT id, name FROM authors\")\n    ids = [a for a, _ in cur.fetchall()]\n    cur.execute(\"SELECT author_id, title FROM books WHERE author_id = ANY(%s)\", (ids,))   # runs once\n    out = {i: [] for i in ids}\n    for aid, t in cur.fetchall():\n        out[aid].append(t)\n    return out",
          "caption": "nplus1.py. Same result two ways, over a local socket, then the call counts from pg_stat_statements."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "n_plus_one      14.9 ms  authors=100\nbatched          5.3 ms  authors=100\n(100, 'SELECT title FROM books WHERE author_id = $1')\n(1, 'SELECT author_id, title FROM books WHERE author_id = ANY($1)')",
          "caption": "Real output (psycopg 3, 100 authors, 5,000 books, a unix socket so network latency is near zero). The call counts are the diagnosis."
        },
        {
          "type": "p",
          "text": "A local socket hides most of the cost: with the database 1 ms away on a network, 101 round trips cost about 101 ms against 2 for the batched version. In an ORM the fix is the eager-loading option (`selectinload`, `include`, `prefetch_related`, depending on the library); in SQL it is a join or `ANY(array)`."
        },
        {
          "type": "p",
          "text": "**work_mem.** Sorts, hash joins and hash aggregates get `work_mem` (4 MB by default) per operation, per query, per parallel worker. When the data does not fit the node spills to temporary files; the plan says `Sort Method: external merge Disk:` instead of `quicksort Memory:`."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "CREATE TABLE big AS SELECT g AS id, md5(g::text) AS h FROM generate_series(1,500000) g;\nSET work_mem = '64kB';\nEXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF) SELECT * FROM big ORDER BY h;\nSET work_mem = '256MB';\nEXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF) SELECT * FROM big ORDER BY h;",
          "caption": "Sort 500,000 rows with a tiny and a generous work_mem. Run in psql."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " Sort Method: external merge  Disk: 7848kB          (leader, plus two workers with similar Disk figures)\n Sort Method: quicksort  Memory: 39632kB",
          "caption": "Real output, trimmed. At 64 kB each of three processes writes about 7.7 MB of temp files. At 256 MB one process sorts 39.6 MB in memory."
        },
        {
          "type": "p",
          "text": "Do not raise the global `work_mem` to hundreds of megabytes: memory is per operation, and 200 connections times 2 nodes times 256 MB is 102,400 MB, about 100 GB. Raise it for one role or transaction (`SET LOCAL work_mem`) and find spilling queries with `log_temp_files`."
        }
      ]
    },
    {
      "id": "mvcc",
      "title": "Transactions: MVCC, VACUUM and isolation levels",
      "blocks": [
        {
          "type": "p",
          "text": "Suppose readers and writers shared one copy of each row and used locks: a long report would block every writer and vice versa. PostgreSQL's **multi-version concurrency control** avoids this. An UPDATE writes a new row version and marks the old one ended; each transaction gets a snapshot of which transaction IDs count as committed and sees only the versions that snapshot allows. Readers never block writers. The price is that old versions pile up and something must clean them out."
        },
        {
          "type": "p",
          "text": "Each version carries hidden `xmin` (creating transaction) and `xmax` (deleting or replacing transaction, 0 if none). A version is visible to a snapshot if its creator committed before it and its deleter, if any, did not. `pageinspect` shows the physical page."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "CREATE EXTENSION pageinspect;\nCREATE TABLE t(id int primary key, v text);\nINSERT INTO t SELECT g, 'row '||g FROM generate_series(1,5) g;\nUPDATE t SET v = 'row 1 updated' WHERE id = 1;\nSELECT ctid, xmin, xmax, * FROM t ORDER BY id;\nSELECT lp, t_xmin, t_xmax, t_ctid FROM heap_page_items(get_raw_page('t', 0));",
          "caption": "Watch an UPDATE create a second physical row version. Run in a scratch database."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " ctid  | xmin | xmax | id |       v\n-------+------+------+----+---------------\n (0,6) |  771 |    0 |  1 | row 1 updated\n (0,2) |  770 |    0 |  2 | row 2\n ...\n lp | t_xmin | t_xmax | t_ctid\n----+--------+--------+--------\n  1 |    770 |    771 | (0,6)      <- old version, ended by transaction 771, points to the new one\n  2 |    770 |      0 | (0,2)\n  ...\n  6 |    771 |      0 | (0,6)      <- new version",
          "caption": "Real output. Row 1 moved from slot (0,1) to (0,6). The old version in line pointer 1 is still on the page, marked dead by xmax 771."
        },
        {
          "type": "p",
          "text": "**What VACUUM does.** Once no running transaction could need a dead version, `VACUUM` marks its space reusable and updates the visibility map and statistics. Plain VACUUM runs alongside reads and writes and generally does not shrink the file. `VACUUM FULL` rewrites the table compactly and returns space to the OS, but takes an ACCESS EXCLUSIVE lock and needs temporary space about the table's size; the documentation says to vacuum often enough never to need it. When a table is already badly bloated and you cannot take downtime, the options sit outside core (the external pg_repack extension, or a partition swap; check their locks first)."
        },
        {
          "type": "p",
          "text": "**Autovacuum** does it for you: it vacuums a table when dead tuples exceed `autovacuum_vacuum_threshold` plus `autovacuum_vacuum_scale_factor` times the row count. The defaults are 50 and 0.2, so a 100-million-row table waits for about 20,000,050 dead rows, too late for a hot table. Override per table:"
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "ALTER TABLE orders SET (autovacuum_vacuum_scale_factor = 0.01, autovacuum_vacuum_threshold = 1000);",
          "caption": "Lower the scale factor on a hot table so autovacuum runs after 1 percent churn, not 20 percent."
        },
        {
          "type": "p",
          "text": "Bloat reproduced: a 200,000-row table is 27 MB; updating every row doubles the file; plain VACUUM clears the dead tuples but the file stays 54 MB; only VACUUM FULL returns the space."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "size_before            27 MB\nsize_after_update      54 MB     n_live_tup 200000  n_dead_tup 200000\nsize_after_vacuum      54 MB     n_live_tup 200000  n_dead_tup 0\nsize_after_vacuum_full 27 MB",
          "caption": "Real output from the bloat lab. Dead tuples 200,000 after the UPDATE, 0 after VACUUM, but file size only shrinks with VACUUM FULL."
        },
        {
          "type": "p",
          "text": "**What stops VACUUM from working.** It cannot remove a version something may still see, and the oldest running snapshot sets that horizon. A long or `idle in transaction` session holds it back however often autovacuum runs:"
        },
        {
          "type": "code",
          "lang": "text",
          "source": "-- long transaction still open\ntuples: 0 removed, 100000 remain, 50000 are dead but not yet removable\n-- after the long transaction commits\ntuples: 50000 removed, 50000 remain, 0 are dead but not yet removable",
          "caption": "Real output of VACUUM VERBOSE while another session holds a transaction open, then after it commits."
        },
        {
          "type": "p",
          "text": "Monday checks: `n_dead_tup` and `last_autovacuum` in `pg_stat_user_tables`, and `pg_stat_activity` for `idle in transaction` sessions or an old `xact_start`. Set `idle_in_transaction_session_timeout` (default 0, off) to about a minute for application roles."
        },
        {
          "type": "p",
          "text": "**Transaction ID wraparound.** IDs are 32-bit, so about two billion are \"older\" and two billion \"newer\" than any given one; a version that survives roughly 2 billion transactions unfrozen would appear to be in the future and vanish. Vacuum **freezes** old versions to prevent it. Autovacuum is forced on any table past `autovacuum_freeze_max_age` (200 million), the server warns within 40 million IDs of the limit and refuses writes at 3 million. Monitor `SELECT datname, age(datfrozenxid) FROM pg_database`; the usual cause of trouble is something blocking vacuum (an abandoned replication slot, a stuck prepared transaction, a days-old transaction)."
        },
        {
          "type": "p",
          "text": "When a table is already badly bloated and you cannot take the downtime, the options sit outside core: the external pg_repack extension or a partition swap (check their locking and disk requirements before use)."
        },
        {
          "type": "p",
          "text": "**Isolation levels and the anomalies they prevent.** Isolation answers \"what may transaction A see while B is in flight\". An **anomaly** is a result you could not get if the transactions had run one after another:"
        },
        {
          "type": "list",
          "items": [
            "**Dirty read**: seeing uncommitted data (PostgreSQL never allows it).",
            "**Non-repeatable read**: the same row read twice in one transaction gives different values.",
            "**Phantom read**: the same range query returns a different set of rows.",
            "**Lost update**: two transactions read a value, each writes a new one computed from it, and the second silently erases the first.",
            "**Write skew**: two transactions read overlapping rows and write different ones, together breaking a rule neither saw broken (two doctors both go off call when two were on call)."
          ]
        },
        {
          "type": "code",
          "lang": "text",
          "source": "level              dirty  non-repeatable  phantom  serialization anomaly (write skew etc.)\nRead Committed     no     possible        possible possible        <- the default\nRepeatable Read    no     no              no       possible\nSerializable       no     no              no       no",
          "caption": "PostgreSQL 17 (from the documentation). Read Uncommitted behaves exactly like Read Committed."
        },
        {
          "type": "p",
          "text": "**Read Committed (the default)** takes a fresh snapshot per statement, so two statements can disagree. An UPDATE that finds its row locked waits, then re-evaluates against the newly committed version: safe for `SET balance = balance - 30` computed inside the database, unsafe when the application reads, computes and writes a constant back (the lost update):"
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "-- session A                                    -- session B (started 0.5 s later)\nBEGIN;                                          BEGIN;\nSELECT balance FROM accounts WHERE id=1;        SELECT balance FROM accounts WHERE id=1;\nSELECT pg_sleep(2);                             UPDATE accounts SET balance = 100 - 50 WHERE id=1;\nUPDATE accounts SET balance = 100 - 30 ...;     COMMIT;\nCOMMIT;",
          "caption": "Two sessions in Read Committed. A reads 100 and sleeps. B reads 100 and writes 50. A then writes the constant 70."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "final balance|70",
          "caption": "Real output. Both transactions committed without error. Final balance 70 means B's debit of 50 vanished."
        },
        {
          "type": "p",
          "text": "**Repeatable Read** keeps one snapshot from the first statement and, meeting a row someone committed a change to since, refuses rather than overwrite:"
        },
        {
          "type": "code",
          "lang": "text",
          "source": "ERROR:  could not serialize access due to concurrent update\nfinal balance|50",
          "caption": "Real output with BEGIN ISOLATION LEVEL REPEATABLE READ and relative updates (balance = balance - n). One writer wins, one is told to retry."
        },
        {
          "type": "p",
          "text": "Catch SQLSTATE `40001`, roll back and retry the whole transaction; the documentation says this is required for correctness. Put the loop in one helper with bounded attempts and jittered backoff, and log each retry so you can see the abort rate. Only writers need it."
        },
        {
          "type": "p",
          "text": "**Serializable** adds monitoring of read-write dependencies using predicate locks (`SIReadLock` in `pg_locks`) that never block or deadlock; if it finds a cycle no serial order could produce, it aborts one transaction. Write skew has exactly that shape:"
        },
        {
          "type": "code",
          "lang": "text",
          "source": "-- REPEATABLE READ\nstill on call:|0\n-- SERIALIZABLE\nERROR:  could not serialize access due to read/write dependencies among transactions\nDETAIL:  Reason code: Canceled on identification as a pivot, during write.\nHINT:  The transaction might succeed if retried.\nstill on call:|1",
          "caption": "Real output of the on-call experiment. Repeatable Read lets both doctors go off call, leaving zero on call. Serializable aborts one."
        },
        {
          "type": "p",
          "text": "**Choosing a level.** I would run OLTP at Read Committed with every read-modify-write as one SQL statement, a row lock or a version check; use Repeatable Read for multi-statement reports needing one snapshot; and use Serializable when an invariant spans rows and I do not want to hand-craft locks, accepting a retry loop on every write path. Declare read-only transactions `READ ONLY` and keep transactions short."
        }
      ]
    },
    {
      "id": "locking",
      "title": "Locks, job queues, deadlocks and optimistic concurrency",
      "blocks": [
        {
          "type": "p",
          "text": "MVCC lets readers and writers coexist, but two writers to one row still take turns, via **row-level locks** taken automatically by UPDATE and DELETE and explicitly by `SELECT ... FOR UPDATE`. They block only other writers and lockers of that row, never plain reads, and release at commit or rollback. The four strengths: `FOR UPDATE` (conflicts with all), `FOR NO KEY UPDATE` (what an ordinary UPDATE takes), `FOR SHARE`, `FOR KEY SHARE` (weakest; foreign keys use it). **Table-level** locks also exist; the one to fear is ACCESS EXCLUSIVE (DROP, TRUNCATE, REINDEX, VACUUM FULL, many ALTER TABLE forms), which blocks even a plain SELECT."
        },
        {
          "type": "p",
          "text": "**Pessimistic locking.** `SELECT balance FROM accounts WHERE id = 1 FOR UPDATE` makes a second transaction wait, then see the new value. It is correct and simple, but the lock spans your application's round trips, so keep the window tiny and never hold it across a call to another service."
        },
        {
          "type": "p",
          "text": "**Optimistic locking.** Carry a `version` column: `UPDATE ... SET ..., version = version + 1 WHERE id = ... AND version = <the one I read>` and check the affected row count. Zero rows means someone else wrote first, so reload and retry. No lock is held while a user thinks."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "first writer rows|1\nUPDATE 0",
          "caption": "Real output. The first writer matches version 0 and updates one row; the stale writer updates zero rows."
        },
        {
          "type": "p",
          "text": "**A job queue with SKIP LOCKED.** Many workers polling one `jobs` table needs no extra infrastructure, but `SELECT ... ORDER BY id LIMIT 1 FOR UPDATE` makes every worker queue behind the same top row. `SKIP LOCKED` skips rows another transaction holds. The documentation notes it gives an inconsistent view of the data, \"not suitable for general purpose work, but can be used to avoid lock contention with multiple consumers accessing a queue-like table\", which is this use."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "BEGIN;\nSELECT id FROM jobs\nWHERE status = 'queued'\nORDER BY id\nLIMIT 1\nFOR UPDATE SKIP LOCKED;\n-- do the work, then:\nUPDATE jobs SET status = 'done' WHERE id = 1;\nCOMMIT;",
          "caption": "Claim one job atomically. Run it in two psql sessions, with and without SKIP LOCKED."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "=== plain FOR UPDATE\nA got|1\nB got|1          (blocked about 1.7 s)\n=== SKIP LOCKED\nA got|1\nB got|2          (0.026 s)",
          "caption": "Real output. Worker A held the lock for 2 seconds. Without SKIP LOCKED, worker B waited 1.7 s and then got the same id 1. With it, B returned in 26 ms with id 2."
        },
        {
          "type": "p",
          "text": "Plain FOR UPDATE serialised the workers: B sat blocked for A's whole transaction. Note a rollback releases the row lock, so a crashed worker's job reappears; once workers commit before doing the work, you need a lease (below)."
        },
        {
          "type": "p",
          "text": "**Deadlocks.** A cycle of waiters: A holds row 1 and wants row 2, B the reverse. After `deadlock_timeout` (1 s by default) PostgreSQL looks for a cycle and aborts one transaction; which one is unpredictable. The documentation's defences: lock multiple objects in a consistent order, take the most restrictive mode first, retry on abort."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "ERROR:  deadlock detected\nDETAIL:  Process 39264 waits for ShareLock on transaction 787; blocked by process 39268.\nProcess 39268 waits for ShareLock on transaction 786; blocked by process 39264.\nHINT:  See server log for query details.\nCONTEXT:  while updating tuple (0,2) in relation \"accounts\"",
          "caption": "Real output. Two transfers in opposite directions, each sleeping one second between its two UPDATEs."
        },
        {
          "type": "p",
          "text": "Fix: update accounts in a fixed order (lowest id first) in every code path."
        },
        {
          "type": "p",
          "text": "**Lock queues.** A waiting lock request joins a queue, and later requests queue behind it even if they would not conflict with the current holder. So an `ALTER TABLE` waiting for ACCESS EXCLUSIVE behind one long SELECT blocks every query arriving after it. Reproduced on 17.6: a 4-second read held `accounts`, an `ALTER TABLE ADD COLUMN` queued behind it, and a later plain `SELECT count(*)` waited too until its `lock_timeout` of 1 second cancelled it."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "SELECT pid, pg_blocking_pids(pid) AS blocked_by, wait_event_type, left(query, 40) AS q\nFROM pg_stat_activity\nWHERE cardinality(pg_blocking_pids(pid)) > 0;",
          "caption": "Find who is blocked and by whom. pg_blocking_pids is built in."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "  pid  | blocked_by | wait_event_type |              q\n-------+------------+-----------------+------------------------------\n 46731 | {46725}    | Lock            | UPDATE w SET v=10 WHERE id=1",
          "caption": "Real output while one UPDATE waits on another's open transaction."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "ERROR:  canceling statement due to lock timeout\n pid  | state  | wait_event_type | wait_event |                    q\n------+--------+-----------------+------------+------------------------------------------\n 39309 | active | Timeout         | PgSleep    | BEGIN; SELECT count(*) FROM accounts; SE\n 39313 | active | Lock            | relation   | ALTER TABLE accounts ADD COLUMN note tex",
          "caption": "Real output of the lock-queue test: the ALTER waits on a Lock/relation event behind the sleeping reader, and the later SELECT is cancelled by lock_timeout."
        },
        {
          "type": "p",
          "text": "**Seeing waits in the log.** `log_lock_waits = on` logs any lock wait longer than `deadlock_timeout`, at start and end. With `deadlock_timeout` at 200 ms and one UPDATE blocked behind another:"
        },
        {
          "type": "code",
          "lang": "text",
          "source": "LOG:  process 59863 still waiting for ShareLock on transaction 887 after 200.948 ms\nLOG:  process 59863 acquired ShareLock on transaction 887 after 1222.055 ms",
          "caption": "Real output from the server log. Process 59863 waited about 1.2 s for a row lock held by an open transaction."
        },
        {
          "type": "p",
          "text": "**A queue that survives dead workers.** SKIP LOCKED only helps while a transaction is open. Real workers claim, commit, work slowly, then mark done, and crash in between. Add a **lease** (`lease_until`), an **attempt counter** and a **dead-letter** state: a claim takes queued jobs and jobs whose lease expired; a job out of attempts is never claimed again and a reaper moves it to `dead` for a human. A poison job then costs three attempts, not an infinite loop."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "CREATE TABLE jobs (\n  id          serial PRIMARY KEY,\n  payload     text NOT NULL,\n  status      text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','dead')),\n  attempts    int  NOT NULL DEFAULT 0,\n  lease_until timestamptz\n);\n\n-- claim: queued, or running with an expired lease, and attempts left\nUPDATE jobs SET status = 'running', attempts = attempts + 1, lease_until = now() + interval '1 second'\nWHERE id = (SELECT id FROM jobs\n            WHERE attempts < 3 AND (status = 'queued' OR (status = 'running' AND lease_until < now()))\n            ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)\nRETURNING id, payload, attempts;\n\n-- reaper: dead-letter jobs that expired with no attempts left\nUPDATE jobs SET status = 'dead' WHERE status = 'running' AND lease_until < now() AND attempts >= 3;",
          "caption": "Lease, attempts and dead-lettering in plain SQL. The lease is 1 second here so the test finishes fast; use 30 seconds or more for real work."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "claim -> (1, good job, attempts 1)      then UPDATE ... status = 'done' WHERE id = 1\nclaim -> (2, poison job, attempts 1)    worker crashes, lease expires after 1 s\nclaim -> (2, poison job, attempts 2)\nclaim -> (2, poison job, attempts 3)\nclaim -> 0 rows                         attempts exhausted\nreaper -> (2, poison job, dead)",
          "caption": "Real output of a scripted run. Job 1 is claimed once and finished. Job 2 is claimed three times (each worker \"crashes\"), then nothing is claimable and the reaper dead-letters it."
        },
        {
          "type": "p",
          "text": "The cost: a job can run more than once (a slow worker's lease may expire), so work must be idempotent."
        },
        {
          "type": "p",
          "text": "**ETag and If-Match: optimistic concurrency over HTTP.** The server returns the row's version as an `ETag` on GET; the client sends it back in `If-Match` on PUT; the server runs the version-checked UPDATE and answers `412 Precondition Failed` when zero rows matched. A PUT with no `If-Match` gets `428 Precondition Required`, so no client can blind-overwrite."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def do_PUT(self):\n    body = self.rfile.read(int(self.headers[\"Content-Length\"])).decode()\n    want = self.headers.get(\"If-Match\")\n    if want is None:\n        return self._send(428)                       # precondition required\n    row = db.execute(\"UPDATE docs SET body=%s, version=version+1 WHERE id=1 AND version=%s RETURNING version\",\n                     (body, int(want.strip('\"')))).fetchone()\n    if row is None:\n        return self._send(412)                       # someone else wrote first\n    self._send(200, b\"\", row[0])                     # new ETag",
          "caption": "etag.py (core). The version check is the same UPDATE ... WHERE version = n as before. Full script runs a stdlib HTTP server against Postgres."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "GET             -> (200, '\"1\"')\nPUT If-Match 1  -> (200, '\"2\"')\nPUT If-Match 1  -> (412, None) (B still holds the old ETag)\nPUT no If-Match -> (428, None)",
          "caption": "Real output. Writer A succeeds and bumps the ETag to \"2\". Writer B still holds \"1\" and is refused. A request with no If-Match is refused."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: always set lock_timeout on migrations",
          "text": "Because waiting locks queue, run schema changes with `SET lock_timeout = '3s'` and retry. A migration that fails fast is a nuisance; one that waits behind a long query is an outage. The PostgreSQL docs say only an ACCESS EXCLUSIVE lock blocks a plain SELECT."
        }
      ]
    },
    {
      "id": "replication",
      "title": "Replication, failover, partitioning, sharding and backups",
      "blocks": [
        {
          "type": "p",
          "text": "**Replication** keeps copies of a database on other machines to survive a machine loss, serve reads from more places and take backups off the primary. Streaming replication ships WAL to standbys that replay it; a standby is in recovery and read-only. It is **asynchronous** by default: the primary commits without waiting, so a standby is always some distance behind."
        },
        {
          "type": "p",
          "text": "**Lag is the trade-off.** A standby read can be older than a write you just made: a user saves a profile, the redirect reads from a replica, the old value shows. Remedies: read from the primary for a few seconds after a write, carry the write's LSN and have the replica wait until it replays past it, or accept staleness where harmless. Lab 3 builds this setup."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "pg_basebackup -h /tmp/pgs -p 55432 -U postgres -D ./replica -R -X stream -c fast\npg_ctl -D ./replica -o \"-p 55433 -k /tmp/pgr\" -l replica.log start\npsql -h /tmp/pgr -p 55433 -c \"select pg_is_in_recovery()\"",
          "caption": "Stand up a local streaming replica. A primary is running on port 55432 with socket directory /tmp/pgs."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " pg_is_in_recovery -> t\n state: streaming   sent_lsn 0/36000000  replay_lsn 0/36000000  sync_state: async\n INSERT on replica -> ERROR:  cannot execute INSERT in a read-only transaction\n-- after pg_wal_replay_pause() on the replica and one insert on the primary\n replica sees lagged rows: 0\n replay_lag_bytes (primary view): 120\n replica thinks lag is: 00:00:01.863747",
          "caption": "Real output (PostgreSQL 17.6), trimmed. One streaming asynchronous standby; writes on it are refused; with replay paused, lag shows in bytes and in time while reads are silently stale."
        },
        {
          "type": "p",
          "text": "Without `-c fast`, `pg_basebackup` waits for a spread checkpoint and can look hung for minutes. Measure lag in bytes (`pg_wal_lsn_diff(sent_lsn, replay_lsn)` on the primary) and time (`now() - pg_last_xact_replay_timestamp()` on the standby); time is misleading on an idle primary."
        },
        {
          "type": "p",
          "text": "**Synchronous commit levels.** With `synchronous_standby_names` set, `synchronous_commit` chooses what commit waits for: `local` (primary flush only), `remote_write` (standby received it), `on` (standby flushed it), `remote_apply` (standby replayed it, so a read there sees it). Stronger means less loss on failover and higher commit latency, and if the standby vanishes the primary's commits **wait**. The test paused replay on a synchronous standby and inserted at each level:"
        },
        {
          "type": "code",
          "lang": "text",
          "source": "local:        INSERT 0 1\non:           INSERT 0 1\nremote_write: INSERT 0 1\nremote_apply: (blocked until pg_wal_replay_resume() on the standby, then) INSERT 0 1",
          "caption": "Real output with synchronous_standby_names = '*' and replay paused on the standby. The first three return at once because the WAL is already received and flushed. remote_apply blocks until replay resumes, and statement_timeout does not interrupt the commit wait."
        },
        {
          "type": "p",
          "text": "**Failover and RPO/RTO.** To fail over you **promote** a standby: it leaves recovery, starts a new **timeline** and accepts writes. **RPO** is the committed data you can lose: the lag at failure with async replication, zero for acknowledged commits at `on` or stronger. **RTO** is downtime: detection plus promotion plus repointing clients. Example with assumed figures to replace by measurement: 5 s checks needing 3 failures is 15 s, promotion about 5 s, DNS or proxy 10 s, so about 30 s."
        },
        {
          "type": "p",
          "text": "**Split-brain** is the dangerous failure: the old primary was only partitioned, returns, and two nodes accept writes. Prevent it by fencing (stop the old primary or cut its network or storage before promoting). Patroni, at concept level only (not run here), automates this with a leader key in a consensus store (etcd, Consul or ZooKeeper) the primary must keep renewing. When the old primary has diverged, `pg_rewind` makes it a standby again by copying only blocks changed since the fork. It needs `wal_log_hints` or data checksums, and the WAL since the last common checkpoint (`wal_keep_size` or an archive)."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "#!/usr/bin/env bash\nset -eu\nexport PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH      # adjust to your PostgreSQL 17 binaries\nmkdir -p /tmp/fo; D=$PWD\ninitdb -D $D/a -U postgres --auth=trust >/dev/null\ncat >> $D/a/postgresql.conf <<CONF\nport = 55440\nunix_socket_directories = '/tmp/fo'\nwal_log_hints = on\nwal_keep_size = '256MB'\nCONF\npg_ctl -D $D/a -l $D/a.log start >/dev/null; sleep 2\nA=\"psql -h /tmp/fo -p 55440 -U postgres -At\"; B=\"psql -h /tmp/fo -p 55441 -U postgres -At\"\n$A -c \"CREATE TABLE ledger(n int); INSERT INTO ledger VALUES (1)\" >/dev/null\npg_basebackup -h /tmp/fo -p 55440 -U postgres -D $D/b -R -X stream -c fast\necho \"port = 55441\" >> $D/b/postgresql.conf\npg_ctl -D $D/b -l $D/b.log start >/dev/null; sleep 3\necho \"== promote b\"; pg_ctl -D $D/b promote | tail -1; sleep 2\n$B -c \"select 'b in recovery:', pg_is_in_recovery()\"\n$B -c \"select 'b timeline:', timeline_id from pg_control_checkpoint()\"\necho \"== split brain: both accept writes\"\n$A -c \"INSERT INTO ledger VALUES (100) RETURNING 'a wrote', n\" | head -1\n$B -c \"INSERT INTO ledger VALUES (200) RETURNING 'b wrote', n\" | head -1\necho \"== pg_rewind a onto b\"\npg_ctl -D $D/a stop | tail -1\npg_rewind --target-pgdata=$D/a --source-server=\"host=/tmp/fo port=55441 user=postgres dbname=postgres\" --write-recovery-conf 2>&1 | tail -4\npg_ctl -D $D/a -o \"-p 55440\" -l $D/a.log start >/dev/null; sleep 3\n$A -c \"select 'a in recovery:', pg_is_in_recovery()\"\n$A -c \"select 'ledger on a:', string_agg(n::text, ',' order by n) from ledger\"\n$B -c \"select 'ledger on b:', string_agg(n::text, ',' order by n) from ledger\"\npg_ctl -D $D/a stop >/dev/null; pg_ctl -D $D/b stop >/dev/null",
          "caption": "failover.sh. Two throwaway clusters: promote the standby, write to both (split-brain), rewind the old primary. Run in an empty directory."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "b in recovery:|f\nb timeline:|2\na wrote|100\nb wrote|200\npg_rewind: servers diverged at WAL location 0/3000000 on timeline 1\npg_rewind: rewinding from last common checkpoint at 0/2000080 on timeline 1\npg_rewind: Done!\na in recovery:|t\nledger on a:|1,200\nledger on b:|1,200",
          "caption": "Real output. The old primary's write (100) is discarded by the rewind; both nodes then agree. The -o \"-p 55440\" is needed because pg_rewind copies the new primary's postgresql.conf, which says port 55441."
        },
        {
          "type": "p",
          "text": "A first attempt without `wal_keep_size` failed with `could not open file ... 00000001000000000000007B`: the WAL it needed had been recycled."
        },
        {
          "type": "p",
          "text": "**hot_standby_feedback.** A long standby query may need row versions the primary's VACUUM may remove. The standby then waits (up to `max_standby_streaming_delay`, 30 s by default) or cancels the query. `hot_standby_feedback = on` tells the primary the standby's oldest snapshot so it keeps those rows, at the cost of primary bloat. Same experiment both ways (delay shortened to 1 s):"
        },
        {
          "type": "code",
          "lang": "text",
          "source": "== hot_standby_feedback = off\n  primary VACUUM: tuples: 100000 removed, 100000 remain, 0 are dead but not yet removable\n  standby: ERROR:  canceling statement due to conflict with recovery\n  standby: DETAIL:  User query might have needed to see row versions that must be removed.\n== hot_standby_feedback = on\n  primary VACUUM: tuples: 0 removed, 166177 remain, 50000 are dead but not yet removable\n  standby: 100000    (second count, same as the first: the query finished)",
          "caption": "Real output of hsf.sh. Off: the primary's VACUUM removes 100,000 rows and the standby's long query is cancelled. On: the primary keeps 50,000 dead rows it cannot remove and the standby query finishes."
        },
        {
          "type": "p",
          "text": "The same mechanism as long-transaction bloat, with the transaction on another machine: put long reports on a dedicated standby with feedback off and accept cancellations, or feedback on and watch primary bloat."
        },
        {
          "type": "p",
          "text": "**Partitioning** splits one table into physical pieces by a key, usually time. The documentation lists faster bulk deletes (drop a partition instead of a huge DELETE plus vacuum), smaller indexes and tiering, and says it pays when the table exceeds server memory. **Partition pruning** makes queries fast: if the WHERE clause constrains the key, the planner skips partitions that cannot match."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "CREATE TABLE events (id bigserial, created_at timestamptz NOT NULL, payload text)\n  PARTITION BY RANGE (created_at);\nCREATE TABLE events_2026_01 PARTITION OF events FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');\nCREATE TABLE events_2026_02 PARTITION OF events FOR VALUES FROM ('2026-02-01') TO ('2026-03-01');\nCREATE TABLE events_2026_03 PARTITION OF events FOR VALUES FROM ('2026-03-01') TO ('2026-04-01');\nEXPLAIN (ANALYZE, COSTS OFF, TIMING OFF)\nSELECT count(*) FROM events WHERE created_at >= '2026-02-10' AND created_at < '2026-02-11';\nEXPLAIN (COSTS OFF) SELECT count(*) FROM events WHERE id = 5;",
          "caption": "Range-partition by month and look at the plan for a one-day query."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " Aggregate (actual rows=1 loops=1)\n   ->  Seq Scan on events_2026_02 events (actual rows=3326 loops=1)\n ---\n Parallel Append\n   ->  Parallel Seq Scan on events_2026_01 events_1   Filter: (id = 5)\n   ->  Parallel Seq Scan on events_2026_03 events_3   Filter: (id = 5)\n   ->  Parallel Seq Scan on events_2026_02 events_2   Filter: (id = 5)",
          "caption": "Real output over 300,000 rows, trimmed. The first query touches only events_2026_02. The second has no partition key in its filter and scans all three."
        },
        {
          "type": "p",
          "text": "Caveats from the documentation: a primary key or unique constraint must include every partition-key column (each partition's index enforces uniqueness only within itself), so `id` alone cannot be the key here; too many partitions slow planning, with up to a few thousand handled well provided queries prune to a few, and \"never just assume more partitions are better\"; and `DETACH PARTITION ... CONCURRENTLY` needs only SHARE UPDATE EXCLUSIVE on the parent where the plain form needs ACCESS EXCLUSIVE."
        },
        {
          "type": "p",
          "text": "**Sharding** is partitioning across machines, chosen by a key. It is the last resort: cross-shard joins, transactions and unique constraints get hard and resharding is a project. I would exhaust indexes, a bigger machine, read replicas, partitioning and caching first, then shard on a key present in nearly every query (tenant ID) and avoid monotonic keys that create a hot shard."
        },
        {
          "type": "p",
          "text": "`hash(key) mod N` moves most keys when N changes. **Consistent hashing** places each node at many points (virtual nodes) on a ring of hash values and gives a key to the next point clockwise, so a new node takes only a slice from each neighbour."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def owners(nodes, keys, vnodes=100):\n    ring = sorted((h(f\"{n}#{i}\"), n) for n in nodes for i in range(vnodes))\n    points = [p for p, _ in ring]\n    return {k: ring[bisect.bisect(points, h(k)) % len(ring)][1] for k in keys}\n\nbefore = owners([\"A\", \"B\", \"C\", \"D\"], keys)\nafter  = owners([\"A\", \"B\", \"C\", \"D\", \"E\"], keys)",
          "caption": "ring.py (core). Compare how many of 100,000 keys move when a 4-node cluster grows to 5 nodes."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "consistent hashing, 4 -> 5 nodes: 19.6% of keys move\nhash(key) mod N, 4 -> 5 nodes:    80.1% of keys move\nshare per node with 100 vnodes: {'A': '25.7%', 'B': '24.8%', 'C': '25.2%', 'D': '24.3%'}",
          "caption": "Real output. Ideal movement is 1/5 = 20 percent; consistent hashing is close, plain modulo moves four keys in five."
        },
        {
          "type": "p",
          "text": "Plain modulo makes every resize a mass migration; that is the point to carry away."
        },
        {
          "type": "p",
          "text": "**Backups and point-in-time recovery.** A backup you have not restored is a hope. PostgreSQL's approach is a physical **base backup** (`pg_basebackup`) plus continuously archived WAL. To restore: unpack the base backup, set `restore_command` and optionally `recovery_target_time`, create `recovery.signal`, start; it replays to the target, which is how you undo a bad `DELETE`. Documented traps: the archive command must refuse to overwrite and fail non-zero on error; a failing archive makes `pg_wal` grow until the disk fills and the server panics; config files are not in WAL; only the whole cluster restores; test restores regularly."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "archive_mode = on\narchive_command = 'test ! -f /path/archive/%f && cp %p /path/archive/%f'      # in postgresql.conf\n\npg_basebackup -h /tmp/pt -p 55480 -U postgres -D ./base -X none -c fast\npsql ... -c \"INSERT INTO orders SELECT g, g FROM generate_series(1001,1500) g\"\npsql ... -c \"SELECT pg_switch_wal()\"                  # make sure the segment is archived\nGOOD=$(psql ... -c \"select now()\")                    # the moment we want back\npsql ... -c \"DELETE FROM orders\"                      # the mistake\n\n# restore: copy ./base to ./restore, then add to its postgresql.conf\nrestore_command = 'cp /path/archive/%f %p'\nrecovery_target_time = '2026-12-19 22:33:22.255838+05:30'\nrecovery_target_action = 'promote'\ntouch ./restore/recovery.signal && pg_ctl -D ./restore start",
          "caption": "pitr.sh (core). Archive WAL, take a base backup, \"accidentally\" delete everything, restore to the moment before it."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "== good moment: 2026-12-19 22:33:22.255838+05:30, rows: 1500\n== after the bad DELETE, rows: 0\n== restored rows: 1500\nLOG:  recovery stopping before commit of transaction 740, time 2026-12-19 22:33:23.318999+05:30\nLOG:  archive recovery complete",
          "caption": "Real output. 1,500 rows before the delete, 0 after, 1,500 after the restore. The server log shows recovery stopping before the transaction that deleted the rows."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: sizing a one-day PITR window and checking RTO",
          "text": "Assume WAL at 4 MB/s (measure yours with `pg_wal_lsn_diff` over an hour). One hour is 4 times 3,600 = 14,400 MB, about 14 GB; a day is 345,600 MB, about 337 GB of archive plus the base backup. Restoring a 500 GB base backup at 200 MB/s takes 500,000 / 200 = 2,500 s (42 minutes); replaying a day of WAL at an assumed 40 MB/s takes 345,600 / 40 = 8,640 s (2.4 hours). Replay time, not storage, usually sets the schedule: take base backups more often."
        }
      ]
    },
    {
      "id": "connections",
      "title": "Connections, pooling, leaks and the first five minutes of a CPU incident",
      "blocks": [
        {
          "type": "p",
          "text": "Each client connection is served by its own operating-system process, so `max_connections` defaults to a modest 100 and raising it to thousands hurts: every connection holds memory and many active backends contend for few cores. A few slots (3 by default, `superuser_reserved_connections`) are reserved, so ordinary clients are refused slightly earlier."
        },
        {
          "type": "p",
          "text": "**How big a pool.** Little's law: busy connections equal arrival rate times the time each request holds one. 2,000 queries per second at 4 ms each is 2,000 times 0.004 = 8 busy connections; size the pool at a few times that, say 16, not 200, because extra connections just move the queue into the database. Then the fleet: 20 pods with a pool of 10 is 200 connections against a limit of 100. Shrink per-pod pools to 4 (80 total) or add a shared pooler."
        },
        {
          "type": "p",
          "text": "**Connection leaks.** A connection checked out and never returned (an exception path skipping `close()`, a forgotten transaction) shows up hours later as `too many clients`. The script leaks one connection per third request, keeps a reference so it is not garbage-collected, and runs against `max_connections = 20`; the fixed handler uses a context manager."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "_registry = []   # stands in for any long-lived reference: a cache, a request log, a global\n\ndef handler_leaky(i):\n    conn = psycopg.connect(DSN)\n    _registry.append(conn)\n    conn.cursor().execute(\"SELECT 1\")\n    if i % 3 == 0:\n        raise RuntimeError(\"boom\")      # exception path: conn.close() is never reached\n    conn.close()\n\ndef handler_fixed(i):\n    with psycopg.connect(DSN) as conn:  # closes on every path, including the exception\n        conn.execute(\"SELECT 1\")\n        if i % 3 == 0:\n            raise RuntimeError(\"boom\")",
          "caption": "leak.py (core). Run it twice: python leak.py leaky, then python leak.py fixed, on a server with max_connections = 20."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "leaky handler:\n  request 58: connection failed: ... FATAL:  sorry, too many clients already\nfixed handler:\n  60 requests served",
          "caption": "Real output. The leaky handler exhausts the 17 usable connections at request 58 (20 minus 3 reserved); the fixed handler serves all 60."
        },
        {
          "type": "p",
          "text": "Diagnose by grouping: `SELECT application_name, state, count(*), min(state_change) FROM pg_stat_activity GROUP BY 1, 2 ORDER BY 3 DESC`. Hundreds of old `idle` sessions from one pod is a leak or oversized pool; `idle in transaction` is worse, since it holds locks and blocks vacuum."
        },
        {
          "type": "p",
          "text": "**A pooler** such as PgBouncer multiplexes many client connections onto few server connections. **Session pooling** ties a server connection to a client for its whole connection; **transaction pooling** borrows one per transaction, the best multiplexing. Its documentation lists what breaks under transaction pooling, because the next statement may run elsewhere: `SET`/`RESET`, `LISTEN`, `WITH HOLD` cursors, SQL-level `PREPARE`, persistent temp tables and session-level advisory locks. Protocol-level prepared statements need `max_prepared_statements` non-zero."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "[databases]\napp = host=127.0.0.1 port=5432 dbname=app\n\n[pgbouncer]\nlisten_port = 6432\nauth_type = scram-sha-256\nauth_file = /etc/pgbouncer/userlist.txt\npool_mode = transaction        ; borrow a server connection per transaction\ndefault_pool_size = 16         ; server connections per database and user (the 8 busy, doubled)\nmax_client_conn = 2000         ; clients PgBouncer will accept; far above the pool size",
          "caption": "pgbouncer.ini (not run: PgBouncer was not installed on the test machine, so check option names and defaults against its reference). Transaction pooling, small server pool, many clients."
        },
        {
          "type": "p",
          "text": "With this, 20 pods hold 2,000 client connections while the database sees at most 16 per database-user pair. Keep a session-mode entry for migrations and anything needing `SET` or advisory locks. Managed poolers such as Amazon RDS Proxy fill the same role as a service; their pinning and limits are product-specific and were not checked here."
        },
        {
          "type": "p",
          "text": "**The CPU runbook.** Work from the outside in. `pg_stat_statements` (a contrib module in `shared_preload_libraries`, restart required, so enable it before you need it) records calls and time per normalised query."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "SELECT pid, state, now() - query_start AS running_for, wait_event_type, left(query, 60) AS q\nFROM pg_stat_activity WHERE state <> 'idle' ORDER BY running_for DESC;\n\nSELECT calls, round(total_exec_time::numeric,1) AS total_ms,\n       round(mean_exec_time::numeric,2) AS mean_ms, rows, left(query, 70) AS q\nFROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10;",
          "caption": "Step 1: what is running now. Step 2: which normalised queries cost the most in total."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " calls | total_ms | mean_ms | rows |                                   q\n-------+----------+---------+------+------------------------------------------------------------------------\n     1 |    340.9 |  340.92 |    1 | SELECT count(*) FROM orders WHERE total > $1\n     2 |     13.7 |    6.87 |    2 | SELECT count(*) FROM orders WHERE status=$1 AND created_at > now() - i\n     2 |      1.6 |    0.82 |   40 | SELECT id FROM orders WHERE tenant_id=$1 AND status=$2 ORDER BY create",
          "caption": "Real output of the second query on the 2-million-row table. The one full-table count(*) tops the list although it ran once."
        },
        {
          "type": "p",
          "text": "Then run the top query with real parameters under `EXPLAIN (ANALYZE, BUFFERS)`. Culprits in my order: a missing or unusable index, a plan flip after statistics changed, an N+1 pattern (huge `calls`, tiny `mean_ms`), a connection storm, autovacuum fighting a bloated table. Unused indexes cost writes for nothing:"
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "SELECT relname, indexrelname, idx_scan, pg_size_pretty(pg_relation_size(indexrelid)) AS size\nFROM pg_stat_user_indexes WHERE relname = 'orders' ORDER BY idx_scan;",
          "caption": "Indexes that are never scanned. Drop candidates after you check a full business cycle and any replicas."
        }
      ]
    },
    {
      "id": "schema-changes",
      "title": "Zero-downtime schema changes",
      "blocks": [
        {
          "type": "p",
          "text": "A schema change trivial on a laptop can lock a production table for minutes: many ALTER forms need ACCESS EXCLUSIVE, and the lock queue stalls everything behind a short wait. **Expand and contract** fixes it: stages that are each backwards compatible with the running code, deploying between them. Add the new column nullable, write both, backfill in small batches, switch reads, stop writing the old one, drop it later."
        },
        {
          "type": "p",
          "text": "The engine makes some cases cheap. A table rewrite changes its file, visible through `relfilenode`."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "SELECT pg_relation_filenode('orders');                             -- 16399\n\\timing on\nALTER TABLE orders ADD COLUMN flag bool NOT NULL DEFAULT false;    -- no rewrite\nALTER TABLE orders ALTER COLUMN total TYPE numeric(12,2);          -- no rewrite\nALTER TABLE orders ALTER COLUMN tenant_id TYPE bigint;             -- rewrite\nSELECT pg_relation_filenode('orders');",
          "caption": "Measure three changes on the 2-million-row orders table. pg_relation_filenode changes only when the table is rewritten."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "filenode before                 16399\nADD COLUMN flag ... DEFAULT     Time: 2.293 ms     filenode 16399\nALTER total TYPE numeric(12,2)  Time: 298.866 ms   filenode 16399\nALTER tenant_id TYPE bigint     Time: 32235.783 ms filenode 16587   <- rewritten",
          "caption": "Real output on PostgreSQL 17.6. Adding a column with a constant default took 2.3 ms and kept the file. Widening numeric precision took 299 ms but kept the file. int to bigint rewrote everything: 32 seconds with the table locked."
        },
        {
          "type": "p",
          "text": "A type change that rewrites goes expand-and-contract: add `tenant_id_big bigint`, backfill in batches outside one giant transaction, keep both in sync (trigger or dual writes), build an index concurrently, switch the application, drop the old column. For constraints, `ADD CONSTRAINT ... NOT VALID` takes a brief lock and checks new writes; `VALIDATE CONSTRAINT` then scans with a weaker lock. On the 2-million-row table they took 2.4 ms and 340 ms."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "SET lock_timeout = '3s';\nALTER TABLE orders ADD CONSTRAINT total_nonneg CHECK (total >= 0) NOT VALID;   -- 2.4 ms\nALTER TABLE orders VALIDATE CONSTRAINT total_nonneg;                           -- 340 ms\nCREATE INDEX CONCURRENTLY idx_orders_total ON orders(total);                   -- 4.1 s, writes continue",
          "caption": "Add a CHECK without a long lock, then validate. Build the index without blocking writes."
        },
        {
          "type": "p",
          "text": "`CREATE INDEX CONCURRENTLY` can fail partway and leave an invalid index that still costs writes. Building a unique index on duplicated data forces the failure:"
        },
        {
          "type": "code",
          "lang": "text",
          "source": "ERROR:  could not create unique index \"u_a\"\nDETAIL:  Key (a)=(1) is duplicated.\n indexrelid | indisvalid\n------------+------------\n u_a        | f",
          "caption": "Real output. The failed build leaves the index registered but invalid. Drop it and retry after fixing the data."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: rehearse and time-box migrations",
          "text": "Each step's cost above was measured on PostgreSQL 17.6. Before any migration on a large table, rehearse it on a restored copy of production, read the timing, and set `lock_timeout` so a stuck lock fails the migration instead of stalling the site."
        }
      ]
    },
    {
      "id": "redis",
      "title": "Redis: cache-aside, stampedes, persistence, eviction and locks",
      "blocks": [
        {
          "type": "p",
          "text": "Redis is an in-memory data structure server (strings, hashes, lists, sets, sorted sets) served from a mostly single-threaded event loop: microsecond operations, a dataset that must fit in RAM, and one slow command stalls everyone. Pick its role first (cache, session store, counters, lock service), because the right configuration for a cache you can rebuild is wrong for a store you cannot lose."
        },
        {
          "type": "p",
          "text": "**Cache-aside.** Read the cache; on a miss read the database, write the result with a **TTL**, return it. On a write, update the database and delete the key (deleting beats updating in place, since two writers can leave the older value cached). The TTL bounds staleness if an invalidation is missed."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "redis-server --port 56379 --daemonize yes --save \"\" --dir ./redis-data\nredis-cli -p 56379 SET cart:7 hello EX 30\nredis-cli -p 56379 TTL cart:7\nredis-cli -p 56379 GET cart:7",
          "caption": "Set a value with a TTL, read it back and watch the TTL. Run against a scratch Redis on port 56379."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "OK\n30\nhello",
          "caption": "Real output (Redis 7.2.8). The key expires by itself after 30 seconds."
        },
        {
          "type": "p",
          "text": "**The stampede.** A hot key expires; fifty requests see a miss together and all run the same expensive query against the database the cache was protecting. Remedies: jitter TTLs so keys do not expire together, serve a stale value while one caller refreshes, or let one caller rebuild (**single-flight**) using `SET key token NX PX ttl`: the winner rebuilds, the rest wait briefly and re-read the cache."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def single_flight(key):\n    v = r.get(key)\n    if v is not None: return v\n    if r.set(f\"lock:{key}\", \"1\", nx=True, px=2000):      # only one caller wins the lock\n        try:\n            v = slow_db(); r.set(key, v, ex=60)\n        finally:\n            r.delete(f\"lock:{key}\")\n        return v\n    for _ in range(40):                                  # losers poll the cache for up to 2 s\n        time.sleep(0.05)\n        v = r.get(key)\n        if v is not None: return v\n    return slow_db()                                     # give up and go direct",
          "caption": "The single-flight rebuild (core of stampede.py in Lab 4, which also runs the naive version for comparison)."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "naive cache-aside:    50 concurrent readers after expiry -> 50 database calls in 0.37s\nsingle-flight lock :  50 concurrent readers after expiry ->  1 database calls in 0.35s",
          "caption": "Real output. Same 50 concurrent readers, same 0.3 s slow database call. The database sees 50 calls versus 1."
        },
        {
          "type": "p",
          "text": "**Persistence.** **RDB** snapshots fork a child that writes the dataset to a file: compact and quick to restart from, but you lose everything since the last snapshot. **AOF** logs every write, and `appendfsync` picks the flush policy: `always` (safest, slow), `everysec` (the default; lose about one second) or `no` (the operating system decides). The Redis documentation recommends both together for safety comparable to PostgreSQL, RDB alone if minutes of loss are tolerable, and says Redis reloads from the AOF when both exist because it is the most complete. For a pure cache, turn persistence off."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "appendfsync: everysec\naof_enabled:1",
          "caption": "Real output (Redis 7.2.8) from enabling AOF at runtime. The default fsync policy is everysec."
        },
        {
          "type": "p",
          "text": "**Eviction.** At `maxmemory`, `maxmemory-policy` applies. The default `noeviction` rejects writes while reads keep working. `allkeys-lru` evicts the least recently used key of any; `allkeys-lfu` the least frequently used; `allkeys-random` any; the `volatile-*` variants only keys with a TTL, behaving like `noeviction` if none have one. The docs call `allkeys-lru` a good default when a hot subset dominates; Redis approximates LRU by sampling."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "redis-server --port 56379 --maxmemory 3mb --maxmemory-policy allkeys-lru --daemonize yes --save \"\"\nredis-cli -p 56379 CONFIG RESETSTAT\nV=$(printf 'x%.0s' $(seq 1 100))\nseq 1 200000 | awk -v v=$V '{print \"SET key:\"$1\" \"v}' | redis-cli -p 56379 --pipe\nredis-cli -p 56379 DBSIZE\nredis-cli -p 56379 INFO stats | grep evicted_keys\nredis-cli -p 56379 CONFIG SET maxmemory-policy noeviction\nredis-cli -p 56379 SET newkey 1",
          "caption": "Fill a tiny cache past maxmemory under allkeys-lru, then switch to noeviction and try one more write."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "9408\nevicted_keys:190721\nOOM command not allowed when used memory > 'maxmemory'.",
          "caption": "Real output of a fresh instance with counters reset (the surviving count varies between runs). Surviving plus evicted equals 200,000. Under noeviction the next write is refused."
        },
        {
          "type": "p",
          "text": "The operational lesson is the last line: if Redis is a store (sessions, queues) and not a cache, `noeviction` turns a full instance into write errors, so watch `used_memory` against `maxmemory` and alarm at 80 percent."
        },
        {
          "type": "p",
          "text": "**KEYS versus SCAN.** `KEYS pattern` walks the whole keyspace in one command, and because Redis executes commands one at a time on its main thread, every other client waits. `SCAN` returns a page of keys plus a cursor and does the same work in small slices."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "seq 1 500000 | awk '{print \"SET user:\"$1\" 1\"}' | redis-cli -p 56379 --pipe\nredis-cli -p 56379 CONFIG SET slowlog-log-slower-than 1000        # log commands slower than 1 ms\nredis-cli -p 56379 KEYS 'user:4999*' | wc -l\nredis-cli -p 56379 SLOWLOG GET 1\nredis-cli -p 56379 --scan --pattern 'user:4999*' --count 1000 | wc -l",
          "caption": "Load 500,000 keys, run KEYS, and read the slow log. Then scan the same pattern."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "     111\n1) 1) (integer) 0\n   2) (integer) 1797699622\n   3) (integer) 28540\n   4) 1) \"KEYS\" 2) \"user:4999*\"\n     111",
          "caption": "Real output. KEYS found 111 keys and held the server for 28,540 microseconds (28.5 ms). The --scan form found the same 111 keys in many small steps."
        },
        {
          "type": "p",
          "text": "Treat the cost as linear in keys: if 500,000 keys block for 28.5 ms, then 50 million would block for about 2.9 seconds (28.5 times 100), during which no cache read is served. This is an extrapolation, not a measurement. Use `SCAN` in production code, and note it can return a key twice or miss keys created during the iteration, so handle duplicates."
        },
        {
          "type": "p",
          "text": "**Locks.** `SET lock:job1 <random-token> NX PX 5000` sets the key only if absent, expiring in 5 s. Release must be \"delete only if the value is still my token\", atomically (a Lua script, or `DELEX key IFEQ value`, which the Redis distributed-locks page says arrived in 8.4), otherwise a slow client deletes a lock that now belongs to someone else."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "redis-cli -p 56379 SET lock:job1 tokenA NX PX 5000\nredis-cli -p 56379 SET lock:job1 tokenB NX PX 5000\nredis-cli -p 56379 EVAL 'if redis.call(\"get\",KEYS[1])==ARGV[1] then return redis.call(\"del\",KEYS[1]) else return 0 end' 1 lock:job1 tokenB\nredis-cli -p 56379 EVAL 'if redis.call(\"get\",KEYS[1])==ARGV[1] then return redis.call(\"del\",KEYS[1]) else return 0 end' 1 lock:job1 tokenA",
          "caption": "Acquire, fail to acquire, release with the wrong token, release with the right one."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "OK\n(nil)\n0\n1",
          "caption": "Real output. A wins (OK), B is refused (redis-cli prints (nil) on a terminal and a blank line when piped), B's release deletes nothing (0), A's release deletes the key (1)."
        },
        {
          "type": "p",
          "text": "This is a lease, not a guarantee: a client can pause (GC, a stalled call) past the expiry, another acquires the lock, and the first wakes believing it still holds it. Kleppmann's analysis, which the Redis page links, shows the remedy is a **fencing token**, an increasing number the protected resource uses to reject stale writers; Redlock cannot produce one. Use a Redis lock to avoid duplicate work, and the database (a transaction or constraint) where a double execution is damage. A replica does not help: replication is asynchronous, so a lock can vanish on failover. The Redis page itself adds that Redis TTLs do not use a monotonic clock."
        }
      ]
    },
    {
      "id": "dynamodb",
      "title": "DynamoDB: model the access patterns first",
      "blocks": [
        {
          "type": "p",
          "text": "DynamoDB is a managed key-value and document store that hashes a **partition key** to spread data across partitions, with predictable single-digit-millisecond access at nearly any scale. The trade is no ad hoc queries: list the access patterns first and design keys so each is one lookup; anything else is a **Scan** of the whole table."
        },
        {
          "type": "p",
          "text": "**Keys.** The primary key is a partition key, optionally plus a **sort key**. Within a partition, items are stored in sort-key order, so a Query can fetch a range such as \"sort key begins with X\", newest first if asked."
        },
        {
          "type": "p",
          "text": "**Single-table design.** Put different entity types in one table so one Query can return several related items. For a customer and their orders:"
        },
        {
          "type": "code",
          "lang": "text",
          "source": "pk          sk                       attributes\nCUST#42     PROFILE                  name=Asha\nCUST#42     ORDER#2026-03-01#1       total=100\nCUST#42     ORDER#2026-03-09#2       total=200\nCUST#42     ORDER#2026-04-02#3       total=300\n\n\"orders of customer 42 in March, newest first\":\n  pk = CUST#42 AND begins_with(sk, \"ORDER#2026-03\"), ScanIndexForward=false",
          "caption": "Access patterns drive the keys. One Query on pk returns the profile and the orders in one round trip."
        },
        {
          "type": "p",
          "text": "I ran this against moto, a library that emulates DynamoDB's API in-process (not a real AWS table, so it checks API behaviour, not performance or capacity)."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "r = t.query(KeyConditionExpression=Key(\"pk\").eq(\"CUST#42\") & Key(\"sk\").begins_with(\"ORDER#2026-03\"),\n            ScanIndexForward=False)\nprint([i[\"sk\"] for i in r[\"Items\"]])",
          "caption": "Query by key prefix with boto3 against the moto emulator."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "query March orders, newest first: ['ORDER#2026-03-09#2', 'ORDER#2026-03-01#1']",
          "caption": "Real output. Two March orders, newest first."
        },
        {
          "type": "p",
          "text": "**Hot partitions.** Each partition delivers at most 3,000 read units and 1,000 write units per second (AWS partition-key guidance), so one hot key (\"today's date\") caps you even with spare table capacity. Use a high-cardinality key with even traffic, or **write sharding**: a random suffix 0..N-1 on writes and N queries on reads."
        },
        {
          "type": "p",
          "text": "**Capacity.** A read unit is one strongly consistent read up to 4 KB per second (two eventually consistent); a write unit is one write up to 1 KB per second. Sizes round up."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: sizing a table, and the hot-key ceiling",
          "text": "An item is 3 KB and you write 100 items per second. Each write rounds 3 KB up to 3 write units, so 100 times 3 = 300 write units per second. Reading a 6 KB item strongly consistently costs 6 divided by 4, rounded up, which is 2 read units; eventually consistent costs half, 1 read unit; the AWS guidance example confirms the rounding, noting a 20 KB item costs 5 read units per strongly consistent read, so 3,000 divided by 5 is 600 reads per second on one partition. Now the ceiling: with 3 KB items, one partition allows 1,000 divided by 3, about 333 writes per second to a single key. If a single hot key must take 1,000 writes per second, shard it across at least 1,000 divided by 333, so 4 partition-key values (key#0 to key#3), and sum on read. Price figures are deliberately left out: check current AWS pricing before choosing a capacity mode."
        },
        {
          "type": "p",
          "text": "**On-demand versus provisioned.** AWS describes on-demand as pay-per-request with nothing to provision and recommends it for most workloads; provisioned mode charges for the capacity you set, suiting steady, forecastable traffic. Start on-demand for new or spiky tables and move to provisioned when you can name the number. The per-partition ceiling applies either way."
        },
        {
          "type": "p",
          "text": "**GSI versus LSI.** A secondary index gives a second key to query by. AWS's comparison table gives the differences that matter:"
        },
        {
          "type": "table",
          "caption": "Global versus local secondary indexes (from the AWS secondary-index page).",
          "head": [
            "Characteristic",
            "Global secondary index (GSI)",
            "Local secondary index (LSI)"
          ],
          "rows": [
            [
              "Keys",
              "Any partition key and optional sort key from the base table",
              "Same partition key as the table, a different sort key"
            ],
            [
              "When created",
              "At table creation, or added or deleted later",
              "Only at table creation; cannot be added or removed afterwards"
            ],
            [
              "Read consistency",
              "Eventually consistent only",
              "Eventual or strong"
            ],
            [
              "Capacity",
              "Own throughput, separate from the table",
              "Draws on the base table's capacity"
            ],
            [
              "Size limit",
              "None",
              "10 GB of indexed items per partition key value"
            ],
            [
              "Per-table quota (default)",
              "20",
              "5"
            ]
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "source": "t = ddb.create_table(\n    TableName=\"orders\",\n    KeySchema=[{\"AttributeName\": \"customer\", \"KeyType\": \"HASH\"}, {\"AttributeName\": \"order_id\", \"KeyType\": \"RANGE\"}],\n    LocalSecondaryIndexes=[{\"IndexName\": \"by-total\", \"KeySchema\": [\n        {\"AttributeName\": \"customer\", \"KeyType\": \"HASH\"}, {\"AttributeName\": \"total\", \"KeyType\": \"RANGE\"}],\n        \"Projection\": {\"ProjectionType\": \"ALL\"}}],\n    GlobalSecondaryIndexes=[{\"IndexName\": \"by-status\", \"KeySchema\": [\n        {\"AttributeName\": \"status\", \"KeyType\": \"HASH\"}, {\"AttributeName\": \"created\", \"KeyType\": \"RANGE\"}],\n        \"Projection\": {\"ProjectionType\": \"ALL\"}}],\n    AttributeDefinitions=[...], BillingMode=\"PAY_PER_REQUEST\")\nt.query(IndexName=\"by-total\",  KeyConditionExpression=Key(\"customer\").eq(\"asha\"), ScanIndexForward=False, Limit=2)\nt.query(IndexName=\"by-status\", KeyConditionExpression=Key(\"status\").eq(\"open\"))",
          "caption": "gsi.py (core): one table with an LSI on total and a GSI on status, queried through each. Runs against moto."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "LSI: asha's biggest orders: [('o4', 300), ('o1', 120)]\nGSI: all open orders, any customer: [('asha', 'o1'), ('ravi', 'o3'), ('asha', 'o4')]",
          "caption": "Real output. The LSI answers \"this customer's biggest orders\". The GSI answers \"all open orders across customers\", which the base key cannot do without a Scan."
        },
        {
          "type": "p",
          "text": "Default to a GSI: it can be added later, has no 10 GB cap and has its own capacity. Choose an LSI only for strongly consistent reads on a second sort order, decided at table creation. Each index adds write cost, so create only those an access pattern needs."
        },
        {
          "type": "p",
          "text": "**Conditional writes** make a put, update or delete succeed only if a `ConditionExpression` holds on the current item, atomically; otherwise `ConditionalCheckFailedException` and nothing is written. Three patterns cover most needs: create-if-absent (`attribute_not_exists(pk)`), optimistic locking (`version = :v`) and guarded counters (`balance >= :n`)."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "t.put_item(Item={\"pk\": \"ORDER#1\", \"sk\": \"META\", \"status\": \"new\"}, ConditionExpression=\"attribute_not_exists(pk)\")\n\nt.update_item(Key={\"pk\": \"ACC#1\", \"sk\": \"BAL\"},\n              UpdateExpression=\"SET balance = balance - :n, version = version + :one\",\n              ConditionExpression=\"version = :v\",\n              ExpressionAttributeValues={\":n\": 30, \":one\": 1, \":v\": 0})\n\nt.update_item(Key={\"pk\": \"ACC#1\", \"sk\": \"BAL\"}, UpdateExpression=\"SET balance = balance - :n\",\n              ConditionExpression=\"balance >= :n\", ExpressionAttributeValues={\":n\": 500})",
          "caption": "Three conditional writes against the emulator: idempotent create, version check, and an overdraw guard."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "second create -> ConditionalCheckFailedException\nwriter A ok\nwriter B (stale version) -> ConditionalCheckFailedException\nfinal: {'pk': 'ACC#1', 'sk': 'BAL', 'balance': Decimal('70'), 'version': Decimal('1')}\noverdraw -> ConditionalCheckFailedException",
          "caption": "Real output. Each failing condition raises ConditionalCheckFailedException and leaves the item untouched."
        },
        {
          "type": "p",
          "text": "Choosing: PostgreSQL for joins, ad hoc reporting and multi-row transactions; DynamoDB for a few known access patterns, large horizontal scale and low operations burden; Redis as a cache or fast ephemeral structure beside either, not the system of record unless persistence is configured to match."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: design for uniform activity",
          "text": "The AWS partition-key page opens by telling you to design for uniform activity across partition keys and secondary indexes. Before launch, write each access pattern with its key and peak requests per second per key, and compare with 1,000 write and 3,000 read units per partition; redesign any key that exceeds them before data exists."
        }
      ]
    },
    {
      "id": "lab-1-indexes",
      "title": "Lab 1: Build an index, read the plan, then break the column order",
      "blocks": [
        {
          "type": "p",
          "text": "Goal: load 2 million orders, watch a dashboard query take about 88 ms with a single-column index, bring it to under a millisecond with the right composite index, then prove the column order matters by building the wrong one. You will see Seq Scan, Bitmap Heap Scan and Index Scan in your own plans and compare buffer counts."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 1: time and prerequisites",
          "text": "About 25 minutes, including the data load. You need PostgreSQL 17 and psql. Either Docker (`docker run --rm -d --name pglab -e POSTGRES_PASSWORD=pw -p 55432:5432 postgres:17`, then `export PGHOST=localhost PGPORT=55432 PGUSER=postgres PGPASSWORD=pw`) or a local install. Run status: executed end to end against a local PostgreSQL 17.6 cluster; the Docker commands were not run."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create a scratch database and load the data with the script below. It takes under a minute on a laptop (26 s on the test machine).",
            "Run the baseline query with `EXPLAIN (ANALYZE, BUFFERS)` and write down the plan nodes, the execution time and the sum of shared hit plus read.",
            "Create the composite index, run `VACUUM ANALYZE orders`, and run the same query again. Compare.",
            "Run the other three queries in the second block and match each to a reason from the planner section.",
            "Break it on purpose: drop the good index, build one with the columns in the wrong order, and compare the buffer counts.",
            "Clean up the scratch files and databases."
          ]
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "createdb lab1\ncat > lab1_setup.sql <<'EOF'\nCREATE TABLE orders (\n  id bigserial PRIMARY KEY, tenant_id int NOT NULL, status text NOT NULL,\n  total numeric(10,2) NOT NULL, created_at timestamptz NOT NULL);\nINSERT INTO orders (tenant_id, status, total, created_at)\nSELECT (random()*199)::int,\n       CASE WHEN random() < 0.05 THEN 'open' ELSE 'closed' END,\n       (random()*500)::numeric(10,2),\n       now() - random() * interval '365 days'\nFROM generate_series(1, 2000000);\nCREATE INDEX idx_orders_tenant ON orders (tenant_id);\nVACUUM ANALYZE orders;\nEOF\npsql -q lab1 -f lab1_setup.sql\npsql lab1 -c \"SELECT pg_size_pretty(pg_table_size('orders')) tbl, pg_size_pretty(pg_relation_size('idx_orders_tenant')) idx\"",
          "caption": "Create the database and the data. Run from any directory."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "EXPLAIN (ANALYZE, BUFFERS)\nSELECT id, total FROM orders\nWHERE tenant_id = 42 AND status = 'open'\nORDER BY created_at DESC LIMIT 20;\n\nCREATE INDEX idx_orders_tsc ON orders (tenant_id, status, created_at DESC);\nVACUUM ANALYZE orders;\n\nEXPLAIN (ANALYZE, BUFFERS)\nSELECT id, total FROM orders\nWHERE tenant_id = 42 AND status = 'open'\nORDER BY created_at DESC LIMIT 20;",
          "caption": "Baseline, then the fix. The data is random, so your exact row counts differ a little."
        },
        {
          "type": "p",
          "text": "Expected observation. Real output from the test run: a table of 130 MB with a 13 MB index. Baseline: Bitmap Heap Scan, `Heap Blocks: exact=7552`, a `Sort` node with `top-N heapsort`, 88.5 ms. After: a single `Index Scan using idx_orders_tsc`, no Sort node, `Buffers: shared hit=20 read=3`, 0.3 ms. If you see a Sort node still, your composite index was not used: run `\\d orders` and check the column order and that you ran `VACUUM ANALYZE`."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM orders\nWHERE status = 'open' AND created_at > now() - interval '1 day';\n\nCREATE INDEX idx_created ON orders (created_at);\nEXPLAIN (ANALYZE) SELECT count(*) FROM orders WHERE date_trunc('day', created_at) = date '2026-01-01';\nEXPLAIN (ANALYZE) SELECT count(*) FROM orders WHERE created_at >= '2026-01-01' AND created_at < '2026-01-02';",
          "caption": "The other three queries from the planner section. Match each plan to its reason."
        },
        {
          "type": "p",
          "text": "Test run: the first is a Parallel Seq Scan (no leading column), 78.8 ms; the second 183.6 ms with a Seq Scan (function on the column); the third 1.4 ms with an Index Only Scan. If your third query shows a Seq Scan, change the date to one inside the last 365 days, since the generated data only covers that range."
        },
        {
          "type": "p",
          "text": "Break it on purpose. Drop the single-column and good indexes, then build one with the same three columns in the wrong order and run the dashboard query again."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "DROP INDEX idx_orders_tenant;\nDROP INDEX idx_orders_tsc;\nCREATE INDEX idx_wrong ON orders (created_at DESC, status, tenant_id);\nVACUUM ANALYZE orders;\nEXPLAIN (ANALYZE, BUFFERS, COSTS OFF)\nSELECT id, total FROM orders\nWHERE tenant_id = 42 AND status = 'open'\nORDER BY created_at DESC LIMIT 20;",
          "caption": "Wrong order: same columns, leading with created_at."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " Limit (actual time=2.882..17.922 rows=20 loops=1)\n   Buffers: shared hit=16 read=415\n   ->  Index Scan using idx_wrong on orders (actual time=2.880..17.913 rows=20 loops=1)\n         Index Cond: ((status = 'open'::text) AND (tenant_id = 42))\n Execution Time: 18.153 ms",
          "caption": "Real output. The planner still uses the index and still avoids a sort, but walks newest-first through everything and filters: 431 buffers and 18 ms, against 23 buffers and 0.3 ms."
        },
        {
          "type": "p",
          "text": "Symptom: the query is \"indexed\" and still 60 times slower in time and 19 times heavier in buffers (431 against 23). Cause: the leading column is `created_at`, so the scan starts at the newest entry and reads forward, testing each entry's status and tenant, until it has found 20 matches. A tenant with few open orders makes it read most of the index. Fix: equality columns first, the sort column last, then re-run and see the buffer count fall. This also shows why you judge a plan by Buffers, not by the words \"Index Scan\"."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "dropdb lab1\nrm -f lab1_setup.sql",
          "caption": "Cleanup."
        }
      ]
    },
    {
      "id": "lab-2-concurrency",
      "title": "Lab 2: Lost updates, write skew, SKIP LOCKED and a deadlock",
      "blocks": [
        {
          "type": "p",
          "text": "Goal: reproduce each concurrency problem from the isolation and locking sections with two psql sessions driven from one script, so you see the exact error text and learn which fix belongs to which problem. You will see a silent lost update, a retryable serialization error, write skew passing under Repeatable Read and being caught under Serializable, a queue where a second worker gets the next job instead of waiting, and a deadlock."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 2: time and prerequisites",
          "text": "About 20 minutes. Requires PostgreSQL 17 with psql on the path, `bash`, and permission to create a database; no Docker. Run status: lab2.sh was executed as written; the queue and relative-update variants in the steps were run by hand or not at all, as labelled."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save the script below as `lab2.sh` and make it executable.",
            "Run it and read each of the five blocks of output against the isolation and locking sections.",
            "For block 1, change the application's `100 - 30` to a relative update (`balance - 30`) and re-run: the lost update disappears at Read Committed because the database computes the new value, and you should see a final balance of 20 (100 minus 50 minus 30). That variant was not run.",
            "Run the queue experiment by hand in two terminals, with and without SKIP LOCKED.",
            "Break it on purpose: make the two transfers take locks in the same order and watch the deadlock vanish.",
            "Clean up the scratch files and databases."
          ]
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "#!/usr/bin/env bash\nset -u\nDB=lab2\ndropdb --if-exists $DB 2>/dev/null; createdb $DB\nq() { psql -q -At \"$DB\" \"$@\"; }\n\nq -c \"CREATE TABLE accounts(id int PRIMARY KEY, balance int NOT NULL, version int NOT NULL DEFAULT 0);\n      INSERT INTO accounts VALUES (1,100,0),(2,100,0);\"\n\ntwo_sessions() {   # $1 isolation level, $2 A's UPDATE, $3 B's UPDATE\n  ( q <<SQL\nBEGIN ISOLATION LEVEL $1;\nSELECT balance FROM accounts WHERE id=1;\nSELECT pg_sleep(2);\n$2\nCOMMIT;\nSQL\n  ) 2>&1 | sed 's/^/  A: /' &\n  sleep 0.5\n  q <<SQL 2>&1 | sed 's/^/  B: /'\nBEGIN ISOLATION LEVEL $1;\nSELECT balance FROM accounts WHERE id=1;\n$3\nCOMMIT;\nSQL\n  wait\n}\n\necho \"== 1. lost update, READ COMMITTED, app computes the new value\"\ntwo_sessions \"READ COMMITTED\" \"UPDATE accounts SET balance = 100 - 30 WHERE id=1;\" \"UPDATE accounts SET balance = 100 - 50 WHERE id=1;\"\necho \"  final: $(q -c 'SELECT balance FROM accounts WHERE id=1')\"\nq -c \"UPDATE accounts SET balance=100 WHERE id=1\"\n\necho \"== 2. REPEATABLE READ with relative updates\"\ntwo_sessions \"REPEATABLE READ\" \"UPDATE accounts SET balance = balance - 30 WHERE id=1;\" \"UPDATE accounts SET balance = balance - 50 WHERE id=1;\"\necho \"  final: $(q -c 'SELECT balance FROM accounts WHERE id=1')\"\n\nq -c \"CREATE TABLE oncall(doc text PRIMARY KEY, on_call bool); INSERT INTO oncall VALUES ('alice',true),('bob',true);\"\noncall() {\n  ( q <<SQL\nBEGIN ISOLATION LEVEL $1;\nSELECT count(*) FROM oncall WHERE on_call;\nSELECT pg_sleep(2);\nUPDATE oncall SET on_call=false WHERE doc='alice';\nCOMMIT;\nSQL\n  ) 2>&1 | sed 's/^/  A: /' &\n  sleep 0.5\n  q <<SQL 2>&1 | sed 's/^/  B: /'\nBEGIN ISOLATION LEVEL $1;\nSELECT count(*) FROM oncall WHERE on_call;\nUPDATE oncall SET on_call=false WHERE doc='bob';\nCOMMIT;\nSQL\n  wait\n  echo \"  still on call: $(q -c 'SELECT count(*) FROM oncall WHERE on_call')\"\n  q -c \"UPDATE oncall SET on_call=true\"\n}\necho \"== 3. write skew, REPEATABLE READ\";  oncall \"REPEATABLE READ\"\necho \"== 4. write skew, SERIALIZABLE\";     oncall \"SERIALIZABLE\"\n\necho \"== 5. deadlock: opposite lock order\"\n( q -c \"BEGIN; UPDATE accounts SET balance=balance-10 WHERE id=1; SELECT pg_sleep(1); UPDATE accounts SET balance=balance+10 WHERE id=2; COMMIT;\" 2>&1 | sed 's/^/  T1: /' ) &\nsleep 0.3\nq -c \"BEGIN; UPDATE accounts SET balance=balance-10 WHERE id=2; SELECT pg_sleep(1); UPDATE accounts SET balance=balance+10 WHERE id=1; COMMIT;\" 2>&1 | sed 's/^/  T2: /'\nwait\ndropdb $DB",
          "caption": "lab2.sh. Each block starts two sessions: A sleeps two seconds mid-transaction while B runs."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "== 1. lost update, READ COMMITTED, app computes the new value\n  B: 100\n  A: 100\n  final: 70\n== 2. REPEATABLE READ with relative updates\n  B: 100\n  A: 100\n  A: ERROR:  could not serialize access due to concurrent update\n  final: 50\n== 3. write skew, REPEATABLE READ\n  B: 2\n  A: 2\n  still on call: 0\n== 4. write skew, SERIALIZABLE\n  B: 2\n  A: 2\n  A: ERROR:  could not serialize access due to read/write dependencies among transactions\n  A: DETAIL:  Reason code: Canceled on identification as a pivot, during write.\n  A: HINT:  The transaction might succeed if retried.\n  still on call: 1\n== 5. deadlock: opposite lock order\n  T1: ERROR:  deadlock detected\n  T1: DETAIL:  Process 50993 waits for ShareLock on transaction 871; blocked by process 50999.\n  T1: Process 50999 waits for ShareLock on transaction 870; blocked by process 50993.\n  T1: HINT:  See server log for query details.\n  T1: CONTEXT:  while updating tuple (0,2) in relation \"accounts\"",
          "caption": "Real output of lab2.sh, verbatim except that the empty \"A:\" and \"B:\" lines psql prints between results were filtered out. Process IDs differ per run."
        },
        {
          "type": "p",
          "text": "Fixes by block: 1 lost B's 50 silently, so use a relative UPDATE or `SELECT ... FOR UPDATE`; 2 is loud and retryable (catch SQLSTATE 40001); 3 ends with nobody on call, so use Serializable or lock a row that represents the rule; 4 caught it; 5 is a plain deadlock."
        },
        {
          "type": "p",
          "text": "Now the queue, in two terminals. First create the table, then in terminal A run the claim with a sleep and, while it sleeps, run the claim in terminal B."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "CREATE TABLE jobs(id serial PRIMARY KEY, payload text, status text NOT NULL DEFAULT 'queued');\nINSERT INTO jobs(payload) SELECT 'job '||g FROM generate_series(1,6) g;\n\n-- terminal A\nBEGIN; SELECT id FROM jobs WHERE status='queued' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED; SELECT pg_sleep(20);\n-- terminal B, while A sleeps\nBEGIN; SELECT id FROM jobs WHERE status='queued' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED; COMMIT;",
          "caption": "Setup, then run the claim statement in each terminal. Time terminal B with \\timing on."
        },
        {
          "type": "p",
          "text": "Expected: A gets 1, B gets 2 immediately. In the test run B returned in 26 ms. Remove `SKIP LOCKED` from both and B hangs until A's transaction ends, 1.7 seconds in the scripted version, then returns the same id 1."
        },
        {
          "type": "p",
          "text": "Break it on purpose, for the deadlock: edit block 5 so that both transactions update account 1 first and account 2 second. Run again. Symptom before: one transaction killed by the deadlock detector after about a second. Cause: opposite lock order. After: no error; T2 simply waits for T1 to commit, then proceeds. This is the documentation's advice (consistent order) made visible. In application code the equivalent is sorting the account IDs before updating, whatever direction the transfer goes."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "dropdb --if-exists lab2\nrm -f lab2.sh",
          "caption": "Cleanup."
        }
      ]
    },
    {
      "id": "lab-3-storage-replication",
      "title": "Lab 3: Bloat, a transaction that blocks VACUUM, and a lagging replica",
      "blocks": [
        {
          "type": "p",
          "text": "Goal: see the file size double after an UPDATE, watch plain VACUUM clear the dead tuples without shrinking the file, watch a long transaction stop VACUUM from removing anything, and build a local streaming replica that you can pause to create replication lag. You will read `n_dead_tup`, VACUUM VERBOSE output, `pg_stat_replication` and a stale read."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 3: time and prerequisites",
          "text": "About 40 minutes. Needs PostgreSQL 17 binaries (`initdb`, `pg_ctl`, `pg_basebackup`, `psql`) so that you can run several server instances on one machine; use short socket directories because unix socket paths over about 100 characters fail. Run status: every step executed against local 17.6 clusters; a Docker version (two containers on a shared network) was not run."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Start a scratch primary: `initdb` into a new directory with trust auth, then `pg_ctl start` on port 55432 with a short socket directory such as /tmp/pgs.",
            "Create the bloat table, run the UPDATE, and record `pg_table_size` and `n_dead_tup` at each stage.",
            "Run plain VACUUM and VACUUM FULL and compare file sizes.",
            "In a second terminal open a Repeatable Read transaction, update the table in the first, run `VACUUM VERBOSE` and read the \"not yet removable\" line. Commit and vacuum again.",
            "Take a base backup into a new directory, start it on port 55433 and confirm it is in recovery.",
            "Pause replay on the replica, write on the primary, and read the lag from both sides.",
            "Run slot.sh (break it on purpose), then failover.sh, then clean up."
          ]
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "export PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH      # adjust to where PostgreSQL 17 lives\nmkdir -p /tmp/pgs\ninitdb -D ./primary -U postgres --auth=trust >/dev/null\npg_ctl -D ./primary -o \"-p 55432 -k /tmp/pgs\" -l primary.log start\nexport PGHOST=/tmp/pgs PGPORT=55432 PGUSER=postgres\ncreatedb lab3",
          "caption": "Start the primary and open psql. Run from a throwaway directory."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "CREATE TABLE b(id int PRIMARY KEY, pad text);\nINSERT INTO b SELECT g, repeat('x',100) FROM generate_series(1,200000) g;\nSELECT pg_size_pretty(pg_table_size('b')) AS size_before;\nUPDATE b SET pad = repeat('y',100);\nSELECT pg_size_pretty(pg_table_size('b')) AS after_update;\nSELECT n_live_tup, n_dead_tup FROM pg_stat_user_tables WHERE relname='b';\nVACUUM b;\nSELECT pg_size_pretty(pg_table_size('b')) AS after_vacuum;\nSELECT n_live_tup, n_dead_tup FROM pg_stat_user_tables WHERE relname='b';\nVACUUM FULL b;\nSELECT pg_size_pretty(pg_table_size('b')) AS after_vacuum_full;",
          "caption": "Bloat. Each size and dead-tuple count is the evidence."
        },
        {
          "type": "p",
          "text": "Expected, real from the test run: 27 MB, 54 MB (with 200,000 dead tuples), 54 MB after VACUUM (0 dead), 27 MB after VACUUM FULL. `n_dead_tup` comes from the cumulative statistics system, which reports with a short delay: if it still shows 0 right after the UPDATE, wait a second and query again."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "-- terminal 1\nCREATE TABLE w(id int PRIMARY KEY, v int);\nINSERT INTO w SELECT g, 0 FROM generate_series(1,50000) g;\nBEGIN ISOLATION LEVEL REPEATABLE READ;\nSELECT count(*) FROM w;\nSELECT pg_sleep(30);\nCOMMIT;                          -- ends the transaction after 30 s; without this it stays open until you close the session\n\n-- terminal 2\nUPDATE w SET v = 1;\nVACUUM (VERBOSE) w;\n-- after terminal 1's transaction ends:\nVACUUM (VERBOSE) w;",
          "caption": "Long transaction versus VACUUM. Run the first block in terminal 1, the rest in terminal 2 within 30 seconds."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "-- while terminal 1 is still in its transaction\ntuples: 0 removed, 100000 remain, 50000 are dead but not yet removable\n-- after it commits\ntuples: 50000 removed, 50000 remain, 0 are dead but not yet removable",
          "caption": "Real output (the relevant lines of VACUUM VERBOSE)."
        },
        {
          "type": "p",
          "text": "Now the replica. The `-c fast` flag matters: without it `pg_basebackup` waits for a spread checkpoint and can look hung for minutes on a busy or large primary."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "pg_basebackup -h /tmp/pgs -p 55432 -U postgres -D ./replica -R -X stream -c fast\nmkdir -p /tmp/pgr\npg_ctl -D ./replica -o \"-p 55433 -k /tmp/pgr\" -l replica.log start\npsql -h /tmp/pgr -p 55433 lab3 -At -c \"select pg_is_in_recovery()\"\npsql -p 55432 lab3 -x -c \"select state, sent_lsn, replay_lsn, sync_state from pg_stat_replication\"\npsql -p 55432 lab3 -c \"CREATE TABLE ping(n int)\"\npsql -p 55432 lab3 -c \"INSERT INTO ping VALUES (1)\"\npsql -h /tmp/pgr -p 55433 lab3 -At -c \"select count(*) from ping\"\npsql -h /tmp/pgr -p 55433 lab3 -c \"INSERT INTO ping VALUES (2)\"",
          "caption": "Build the replica and check it is a read-only standby."
        },
        {
          "type": "p",
          "text": "Expected: `t` for in-recovery, `streaming` and `async` in the replication view, a count of 1 on the replica, and the final insert refused with `cannot execute INSERT in a read-only transaction`. Now create lag on purpose:"
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "psql -h /tmp/pgr -p 55433 lab3 -At -c \"select pg_wal_replay_pause()\"\npsql -p 55432 lab3 -c \"INSERT INTO ping VALUES (99)\"\nsleep 1\npsql -h /tmp/pgr -p 55433 lab3 -At -c \"select count(*) from ping where n=99\"\npsql -p 55432 lab3 -c \"select pg_wal_lsn_diff(sent_lsn, replay_lsn) as replay_lag_bytes from pg_stat_replication\"\npsql -h /tmp/pgr -p 55433 lab3 -At -c \"select now()-pg_last_xact_replay_timestamp()\"\npsql -h /tmp/pgr -p 55433 lab3 -At -c \"select pg_wal_replay_resume()\"\nsleep 1\npsql -h /tmp/pgr -p 55433 lab3 -At -c \"select count(*) from ping where n=99\"",
          "caption": "Pause replay, write on the primary, read the stale replica, then resume."
        },
        {
          "type": "p",
          "text": "Real output from the test run: the replica returned 0 for the new row, the byte lag was 120, the time-based lag read about 1.86 seconds, and after resume the replica returned 1. Notice the stale read is silent: no error, just an older answer. That is exactly the read-your-writes bug."
        },
        {
          "type": "p",
          "text": "Break it on purpose, part 1: why pausing replay is not the real danger. Keep the replica paused and write more on the primary: the replica still receives and flushes WAL, so the primary can recycle it and `pg_wal` stays small. WAL only piles up when a standby stops consuming altogether (stopped, or disconnected) while a **replication slot** promises to keep what it has not received. Part 2 shows that with a slot and no consumer."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "#!/usr/bin/env bash\nset -eu\nexport PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH      # adjust to your PostgreSQL 17 binaries\nmkdir -p /tmp/sl; D=$PWD\ninitdb -D $D/p -U postgres --auth=trust >/dev/null\nprintf \"port = 55450\\nunix_socket_directories = '/tmp/sl'\\nmax_wal_size = '256MB'\\nmin_wal_size = '80MB'\\n\" >> $D/p/postgresql.conf\npg_ctl -D $D/p -l $D/p.log start >/dev/null; sleep 2\nP=\"psql -h /tmp/sl -p 55450 -U postgres -At\"\nwalsize() { du -sm $D/p/pg_wal | cut -f1; }\n$P -c \"CREATE TABLE junk(id int, pad text)\"\necho \"pg_wal before:           $(walsize) MB\"\n$P -c \"SELECT slot_name FROM pg_create_physical_replication_slot('s1', true)\" >/dev/null   # a standby that never connects\nfor i in 1 2 3 4; do $P -c \"INSERT INTO junk SELECT g, repeat('x',200) FROM generate_series(1,300000) g; CHECKPOINT\" >/dev/null; done\necho \"pg_wal after 4 loads, slot s1 held: $(walsize) MB\"\n$P -c \"SELECT slot_name, wal_status, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained FROM pg_replication_slots\"\n$P -c \"SELECT pg_drop_replication_slot('s1')\" >/dev/null; $P -c \"CHECKPOINT\"\necho \"pg_wal after dropping slot + CHECKPOINT: $(walsize) MB\"\npg_ctl -D $D/p stop >/dev/null",
          "caption": "slot.sh. A reserved physical slot that never connects, with max_wal_size set low so the retention is obvious. Run in an empty directory."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "pg_wal before:           16 MB\npg_wal after 4 loads, slot s1 held: 320 MB\ns1|extended|303 MB\npg_wal after dropping slot + CHECKPOINT: 176 MB",
          "caption": "Real output. With the slot holding WAL, pg_wal reached 320 MB although max_wal_size is 256 MB, and the slot reports 303 MB retained with status extended. Dropping the slot lets the next checkpoint recycle it."
        },
        {
          "type": "p",
          "text": "Symptom: `pg_wal` grows without bound and disk alerts fire, while the database itself looks healthy. Cause: an unused or dead slot, here one that never connected. Fix: find it with `SELECT slot_name, active, wal_status, restart_lsn FROM pg_replication_slots` and drop it with `pg_drop_replication_slot`. Prevention: alert on slot lag, and set `max_slot_wal_keep_size` so a dead slot is invalidated before it fills the disk (a setting named in PostgreSQL's documentation and not exercised here)."
        },
        {
          "type": "p",
          "text": "Last step, run failover.sh from the replication section in an empty directory to promote a standby, create a split-brain on purpose and repair it with `pg_rewind`; the expected output is listed there."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "pg_ctl -D ./replica stop\npg_ctl -D ./primary stop",
          "caption": "Cleanup. Stops both servers; the directories are inside your throwaway directory."
        }
      ]
    },
    {
      "id": "lab-4-redis-dynamodb",
      "title": "Lab 4: Cache stampede, eviction and locks in Redis, and conditional writes in DynamoDB",
      "blocks": [
        {
          "type": "p",
          "text": "Goal: measure a cache stampede and fix it with a single-flight lock, see eviction and the noeviction failure mode on a tiny cache, practise the safe lock-and-release recipe, and exercise DynamoDB's key-prefix Query and conditional writes against an in-process emulator. You will see 50 database calls collapse to 1, `evicted_keys` climb into six figures, an `OOM command not allowed` error, and three `ConditionalCheckFailedException` errors."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 4: time and prerequisites",
          "text": "About 30 minutes. Needs Redis (`redis-server` and `redis-cli`; 7.2.8 was used), Python 3.12, and network access once for `pip`; installing moto and its dependencies can take a few minutes. The DynamoDB part runs against moto 5.2.7 with boto3 1.45.5, an emulator inside the Python process, so no AWS account is involved (the script sets dummy credentials). Moto checks API behaviour only, not throughput, throttling or hot partitions. Run status: everything here was executed, including the break-it step."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create a virtualenv and install `moto[dynamodb]`, `boto3` and `redis`.",
            "Start a scratch Redis on port 56379 with persistence off.",
            "Save and run `stampede.py`. Record the database call counts for the naive and single-flight versions.",
            "Run the eviction experiment with a 3 MB limit and read `evicted_keys` and the final error.",
            "Run the lock commands by hand and confirm a wrong-token release deletes nothing.",
            "Save and run `ddb.py` and read each exception.",
            "Break it on purpose in the stampede script, then clean up."
          ]
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "python3 -m venv .venv\n.venv/bin/pip install \"moto[dynamodb]\" boto3 redis\nmkdir -p redis-data\nredis-server --port 56379 --dir ./redis-data --daemonize yes --save \"\" --logfile redis.log\nredis-cli -p 56379 PING",
          "caption": "Environment and Redis."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import threading, time, redis\nr = redis.Redis(port=56379, decode_responses=True)\ndb_calls = 0\ncount_lock = threading.Lock()\n\ndef slow_db():\n    global db_calls\n    with count_lock:\n        db_calls += 1\n    time.sleep(0.3)\n    return \"price=42\"\n\ndef naive(key):\n    v = r.get(key)\n    if v is None:\n        v = slow_db(); r.set(key, v, ex=60)\n    return v\n\ndef single_flight(key):\n    v = r.get(key)\n    if v is not None: return v\n    if r.set(f\"lock:{key}\", \"1\", nx=True, px=2000):\n        try:\n            v = slow_db(); r.set(key, v, ex=60)\n        finally:\n            r.delete(f\"lock:{key}\")\n        return v\n    for _ in range(40):\n        time.sleep(0.05)\n        v = r.get(key)\n        if v is not None: return v\n    return slow_db()\n\ndef run(fn, label):\n    global db_calls\n    r.delete(\"hot\"); db_calls = 0\n    threads = [threading.Thread(target=fn, args=(\"hot\",)) for _ in range(50)]\n    t0 = time.time()\n    for t in threads: t.start()\n    for t in threads: t.join()\n    print(f\"{label}: 50 concurrent readers after expiry -> {db_calls} database calls in {time.time()-t0:.2f}s\")\n\nrun(naive, \"naive cache-aside\")\nrun(single_flight, \"single-flight lock \")",
          "caption": "stampede.py. 50 threads read one missing key; the database call takes 0.3 seconds."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "naive cache-aside: 50 concurrent readers after expiry -> 50 database calls in 0.37s\nsingle-flight lock : 50 concurrent readers after expiry -> 1 database calls in 0.35s",
          "caption": "Real output from `.venv/bin/python stampede.py`. Your timings differ slightly; the counts should not."
        },
        {
          "type": "p",
          "text": "Now eviction and locks. Restart Redis with a small limit, load far more data than fits, and watch the counters."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "redis-cli -p 56379 shutdown nosave\nredis-server --port 56379 --dir ./redis-data --daemonize yes --save \"\" --maxmemory 3mb --maxmemory-policy allkeys-lru\nredis-cli -p 56379 CONFIG RESETSTAT\nV=$(printf 'x%.0s' $(seq 1 100))\nseq 1 200000 | awk -v v=$V '{print \"SET key:\"$1\" \"v}' | redis-cli -p 56379 --pipe\nredis-cli -p 56379 DBSIZE\nredis-cli -p 56379 INFO stats | grep evicted_keys\nredis-cli -p 56379 CONFIG SET maxmemory-policy noeviction\nredis-cli -p 56379 SET newkey 1",
          "caption": "Eviction under allkeys-lru, then noeviction. Shut the first Redis down before restarting with new flags."
        },
        {
          "type": "p",
          "text": "Expected, real: `DBSIZE` about 9,400 (9,408 in the test run) and `evicted_keys` about 190,700 (190,721 in the test run), the two summing to exactly 200,000, then `OOM command not allowed when used memory > 'maxmemory'.` for the last command. Then the lock recipe: run the four commands from the Redis section by hand (`SET ... NX PX 5000` twice, then the two Lua releases) and confirm output `OK`, empty or `(nil)`, `0`, `1`."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import os\nos.environ.update(AWS_ACCESS_KEY_ID=\"x\", AWS_SECRET_ACCESS_KEY=\"x\", AWS_DEFAULT_REGION=\"us-east-1\")\nimport boto3\nfrom boto3.dynamodb.conditions import Key\nfrom botocore.exceptions import ClientError\nfrom moto import mock_aws\n\nwith mock_aws():\n    t = boto3.resource(\"dynamodb\").create_table(\n        TableName=\"app\",\n        KeySchema=[{\"AttributeName\": \"pk\", \"KeyType\": \"HASH\"}, {\"AttributeName\": \"sk\", \"KeyType\": \"RANGE\"}],\n        AttributeDefinitions=[{\"AttributeName\": \"pk\", \"AttributeType\": \"S\"}, {\"AttributeName\": \"sk\", \"AttributeType\": \"S\"}],\n        BillingMode=\"PAY_PER_REQUEST\")\n    t.put_item(Item={\"pk\": \"CUST#42\", \"sk\": \"PROFILE\", \"name\": \"Asha\"})\n    for i, day in enumerate([\"2026-03-01\", \"2026-03-09\", \"2026-04-02\"], start=1):\n        t.put_item(Item={\"pk\": \"CUST#42\", \"sk\": f\"ORDER#{day}#{i}\", \"total\": i * 100})\n    r = t.query(KeyConditionExpression=Key(\"pk\").eq(\"CUST#42\") & Key(\"sk\").begins_with(\"ORDER#2026-03\"),\n                ScanIndexForward=False)\n    print(\"March orders, newest first:\", [i[\"sk\"] for i in r[\"Items\"]])\n\n    t.put_item(Item={\"pk\": \"ORDER#1\", \"sk\": \"META\", \"status\": \"new\"}, ConditionExpression=\"attribute_not_exists(pk)\")\n    try:\n        t.put_item(Item={\"pk\": \"ORDER#1\", \"sk\": \"META\", \"status\": \"new\"}, ConditionExpression=\"attribute_not_exists(pk)\")\n    except ClientError as e:\n        print(\"second create ->\", e.response[\"Error\"][\"Code\"])\n\n    t.put_item(Item={\"pk\": \"ACC#1\", \"sk\": \"BAL\", \"balance\": 100, \"version\": 0})\n    def debit(n, expected_version):\n        t.update_item(Key={\"pk\": \"ACC#1\", \"sk\": \"BAL\"},\n                      UpdateExpression=\"SET balance = balance - :n, version = version + :one\",\n                      ConditionExpression=\"version = :v\",\n                      ExpressionAttributeValues={\":n\": n, \":one\": 1, \":v\": expected_version})\n    debit(30, 0); print(\"writer A ok\")\n    try:\n        debit(50, 0)\n    except ClientError as e:\n        print(\"writer B (stale version) ->\", e.response[\"Error\"][\"Code\"])\n    print(\"final:\", t.get_item(Key={\"pk\": \"ACC#1\", \"sk\": \"BAL\"})[\"Item\"])",
          "caption": "ddb.py. DynamoDB emulator: key-prefix Query and three conditional writes."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "March orders, newest first: ['ORDER#2026-03-09#2', 'ORDER#2026-03-01#1']\nsecond create -> ConditionalCheckFailedException\nwriter A ok\nwriter B (stale version) -> ConditionalCheckFailedException\nfinal: {'pk': 'ACC#1', 'sk': 'BAL', 'balance': Decimal('70'), 'version': Decimal('1')}",
          "caption": "Real output of `.venv/bin/python ddb.py`."
        },
        {
          "type": "p",
          "text": "Break it on purpose. In `single_flight`, change the waiting loop from `range(40)` to `range(2)`, so losers give up after 0.1 seconds, and run `stampede.py` again."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "naive cache-aside: 50 concurrent readers after expiry -> 50 database calls in 0.32s\nsingle-flight lock : 50 concurrent readers after expiry -> 50 database calls in 0.42s",
          "caption": "Real output with the loop shortened to range(2). The protection exists and does nothing: 50 database calls, same as no lock."
        },
        {
          "type": "p",
          "text": "Symptom: the single-flight run is as bad as the naive one. Cause: the 49 callers that lost the lock stop waiting after 0.1 seconds, before the winner has refilled the cache (the database call takes 0.3 seconds), so they all fall through to the database. Fix: make the wait at least as long as the worst-case rebuild, or serve a stale copy instead of calling the database. Separately, remember the lock is only a lease: if the rebuild can outlive the lock's TTL, a second caller can start a duplicate rebuild, which is harmless here and not harmless when the protected work is a payment."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "redis-cli -p 56379 shutdown nosave\nrm -rf ./redis-data\ndeactivate 2>/dev/null; rm -rf .venv",
          "caption": "Cleanup."
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting: five incidents from symptom to prevention",
      "blocks": [
        {
          "type": "p",
          "text": "Each incident lists the first three commands and how to read them. Numbers are from the earlier runs."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Incident 1: the open-orders page went from 50 ms to 3 seconds as the table grew",
          "text": "Commands: (1) `SELECT calls, total_exec_time, mean_exec_time, left(query,70) FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10`; (2) `EXPLAIN (ANALYZE, BUFFERS)` on the top query, looking for a Bitmap or Seq Scan, a Sort above it and a large Rows Removed by Filter (the Lab 1 baseline touched 7,564 pages for 20 rows); (3) `\\d orders` for index order. Cause: an index on tenant_id alone serves neither the status filter nor the sort. Fix: `CREATE INDEX CONCURRENTLY` on `(tenant_id, status, created_at DESC)` or a partial index, then drop the redundant one. Prevention: check the plan of every sorted, paginated endpoint before launch; alert on mean-time regressions."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Incident 2: the disk keeps filling and autovacuum runs constantly but nothing shrinks",
          "text": "Commands: (1) `SELECT relname, n_dead_tup, last_autovacuum FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 10`; (2) `SELECT pid, state, now()-xact_start AS age FROM pg_stat_activity WHERE xact_start IS NOT NULL ORDER BY xact_start LIMIT 5`; (3) `VACUUM (VERBOSE) tablename` and read `dead but not yet removable` (50,000 in Lab 3 while a transaction was open, 0 after). Cause: an old snapshot from a forgotten transaction, long report, abandoned replication slot or feedback-on standby. Fix: end the holder with `pg_terminate_backend`, drop unused slots, vacuum. Prevention: `idle_in_transaction_session_timeout`, `statement_timeout` for reports, an alert on oldest transaction age, lower per-table scale factors."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Incident 3: a migration at 14:02 made the whole site time out for four minutes",
          "text": "Commands: (1) `SELECT pid, pg_blocking_pids(pid), wait_event_type, left(query,60) FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0`; (2) find the head of the chain, a pid that blocks others and is not blocked (in the lab, a sleeping reader, with an ALTER TABLE on `Lock/relation` behind it); (3) `SELECT state, count(*) FROM pg_stat_activity GROUP BY state` for the pile-up. Cause: the ALTER needed ACCESS EXCLUSIVE, waited behind a long query, and every later query queued behind it. Fix: `pg_cancel_backend` on the ALTER drains the queue. Prevention: `lock_timeout` with retry, no long transactions on tables being migrated, a rehearsal on a restored copy."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Incident 4: users save a setting and see the old value, and it fixes itself in a second",
          "text": "Commands: (1) on the primary, `SELECT application_name, state, pg_wal_lsn_diff(sent_lsn, replay_lsn) AS lag_bytes FROM pg_stat_replication`; (2) on the replica, `SELECT now() - pg_last_xact_replay_timestamp()`; (3) a write then immediate read through the app path, logging which host served each. In Lab 3 a paused replica returned 0 rows for a row the primary had, with 120 bytes and about 1.9 s of lag and no error anywhere. Cause: asynchronous replication and code that assumed otherwise. Fix: read from the primary briefly after a write, or carry the LSN and make the replica wait. Prevention: classify read paths as needing read-your-writes or tolerating staleness; alert on replay lag in seconds."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Incident 5: the cache returns OOM errors and logins fail",
          "text": "Commands: (1) `redis-cli INFO memory | grep -E \"used_memory_human|maxmemory_human|maxmemory_policy\"`; (2) `redis-cli INFO stats | grep -E \"evicted_keys|keyspace_hits|keyspace_misses\"`; (3) `redis-cli --bigkeys`. In Lab 4, `noeviction` at the limit gave exactly this error while reads kept working, and `allkeys-lru` under the same overload silently evicted 190,721 keys. Cause: one instance holds sessions that must survive and cache entries that may not, with a policy that fits neither. Fix now: raise `maxmemory` or delete large unneeded keys; do not switch a session store to an allkeys policy, which would evict sessions. Prevention: separate instances for cache and state, a TTL on every cache key, an alert at 80 percent of maxmemory."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "PostgreSQL 17 documentation: Transaction Isolation",
      "url": "https://www.postgresql.org/docs/17/transaction-iso.html",
      "note": "Anomalies per level, the Repeatable Read concurrent-update error, Serializable (SSI) and the advice to retry on SQLSTATE 40001."
    },
    {
      "title": "PostgreSQL 17 documentation: Routine Vacuuming",
      "url": "https://www.postgresql.org/docs/17/routine-vacuuming.html",
      "note": "Why dead row versions exist, VACUUM versus VACUUM FULL, the autovacuum trigger formula and transaction ID wraparound."
    },
    {
      "title": "PostgreSQL 17 documentation: Using EXPLAIN",
      "url": "https://www.postgresql.org/docs/17/using-explain.html",
      "note": "Cost units, estimated versus actual rows, loops, BUFFERS and bitmap scans."
    },
    {
      "title": "PostgreSQL 17 documentation: Multicolumn Indexes",
      "url": "https://www.postgresql.org/docs/17/indexes-multicolumn.html",
      "note": "Which conditions bound the scanned part of a multicolumn B-tree and the caution about wide indexes."
    },
    {
      "title": "PostgreSQL 17 documentation: Explicit Locking",
      "url": "https://www.postgresql.org/docs/17/explicit-locking.html",
      "note": "Row-level lock modes, deadlock advice, and ACCESS EXCLUSIVE blocking even plain SELECT."
    },
    {
      "title": "PostgreSQL 17 documentation: SELECT, the Locking Clause",
      "url": "https://www.postgresql.org/docs/17/sql-select.html",
      "note": "NOWAIT and SKIP LOCKED semantics and the warning that skipping rows gives an inconsistent view."
    },
    {
      "title": "PostgreSQL 17 documentation: Table Partitioning",
      "url": "https://www.postgresql.org/docs/17/ddl-partitioning.html",
      "note": "Partition pruning, primary keys that must include the partition key, partition counts and DETACH CONCURRENTLY."
    },
    {
      "title": "PostgreSQL 17 documentation: Continuous Archiving and PITR",
      "url": "https://www.postgresql.org/docs/17/continuous-archiving.html",
      "note": "Base backup plus archived WAL, archive_command, recovery_target_time, restore_command and the advice to test restores."
    },
    {
      "title": "PgBouncer documentation: Features",
      "url": "https://www.pgbouncer.org/features.html",
      "note": "Session, transaction and statement pooling and the session features that break under transaction pooling."
    },
    {
      "title": "Redis documentation: Persistence",
      "url": "https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/",
      "note": "RDB snapshots, AOF, the three appendfsync policies and the advice to combine RDB and AOF."
    },
    {
      "title": "Redis documentation: Key eviction",
      "url": "https://redis.io/docs/latest/develop/reference/eviction/",
      "note": "maxmemory, every maxmemory-policy value, approximated LRU and what noeviction does."
    },
    {
      "title": "Redis documentation: Distributed locks with Redis",
      "url": "https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/",
      "note": "The single-instance SET NX PX recipe, token-checked unlock, Redlock, and the page's own advice to use fencing tokens."
    },
    {
      "title": "Martin Kleppmann: How to do distributed locking",
      "url": "https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html",
      "note": "Why a lease without a fencing token is unsafe and when a Redis lock is good enough."
    },
    {
      "title": "Amazon DynamoDB Developer Guide: Partition key design",
      "url": "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-design.html",
      "note": "Per-partition limits of 3,000 read units and 1,000 write units per second, and the definition of a read and write unit."
    },
    {
      "title": "Amazon DynamoDB Developer Guide: Secondary indexes",
      "url": "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/SecondaryIndexes.html",
      "note": "GSI versus LSI keys, consistency, capacity, the 10 GB LSI limit and index quotas."
    },
    {
      "title": "Amazon DynamoDB Developer Guide: Throughput capacity modes",
      "url": "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/capacity-mode.html",
      "note": "On-demand versus provisioned mode and when AWS recommends each."
    },
    {
      "title": "Amazon DynamoDB Developer Guide: Condition expressions",
      "url": "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Expressions.ConditionExpressions.html",
      "note": "Conditional put, update and delete, attribute_not_exists, and the error returned when a condition is false."
    }
  ]
}
