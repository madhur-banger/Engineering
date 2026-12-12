import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'databases',
  number: 3,
  title: 'Databases in depth',
  tier: 'Tier 1 · Foundations',
  emoji: '🗄️',
  blurb: 'Indexes, plans, isolation, locking, replication, Redis, DynamoDB.',
  chains: [
    // ───────────────────────── A. Composite indexes ─────────────────────────
    {
      id: 'db-index-leftmost',
      title: 'Composite indexes and the leftmost prefix',
      level: 'warmup',
      setup:
        "You're interviewing at an e-commerce company. The interviewer starts with the slow open-orders page of the merchant dashboard.",
      steps: [
        {
          id: 'db-index-leftmost-1',
          kind: 'open',
          interviewer:
            'The merchant dashboard lists open orders for one tenant, newest first, 20 at a time. It got slow once the orders table passed 100 million rows, and today you only have an index on tenant_id. How do you design the index, and why does column order matter?',
          modelAnswer:
            "The query is an equality on tenant_id, an equality on status, then ORDER BY created_at DESC LIMIT 20. I would build one composite B-tree index on `(tenant_id, status, created_at DESC)`. Equality columns go first and the sort column goes last, so Postgres seeks straight to the leaf range for that tenant and status and reads the first 20 entries already in order. No sort node, and no walking the tenant's whole history.\n\nColumn order matters because a B-tree is sorted by the first column, then by the second within it, and so on. That is the leftmost-prefix rule: the index helps queries that constrain a prefix of its columns. `(tenant_id)` and `(tenant_id, status)` are served, but a query on only `status` or only `created_at` can't seek into it.\n\nThe trade-off is write cost. Every insert, and every update of an indexed column, touches every index, and each one takes disk and cache. So I would drop the old single-column tenant_id index, since the composite covers it. I would confirm with `EXPLAIN (ANALYZE, BUFFERS)` that the plan is an Index Scan with no Sort node, and compare buffers read before and after.",
          keyPoints: [
            'Equality columns first, range or sort column last',
            'States the leftmost-prefix rule',
            'Index order can satisfy ORDER BY ... LIMIT without a sort',
            'Notes the old single-column index becomes redundant',
            'Verifies with EXPLAIN (ANALYZE, BUFFERS)',
          ],
          code: {
            lang: 'sql',
            caption: 'Build online, then retire the redundant index.',
            source:
              "CREATE INDEX CONCURRENTLY idx_orders_tenant_status_created\n  ON orders (tenant_id, status, created_at DESC);\n\nDROP INDEX CONCURRENTLY idx_orders_tenant;\n\nEXPLAIN (ANALYZE, BUFFERS)\nSELECT id, total\nFROM orders\nWHERE tenant_id = 42 AND status = 'open'\nORDER BY created_at DESC\nLIMIT 20;",
          },
        },
        {
          id: 'db-index-leftmost-2',
          kind: 'mcq',
          bridge: "Good, that's the happy path. Let me test the prefix rule directly.",
          interviewer:
            'Given an index on (tenant_id, status, created_at), which of these queries cannot use it to seek efficiently?',
          options: [
            {
              text: 'WHERE tenant_id = 7',
              why: 'This constrains the leading column, a valid prefix, so the index can seek to that tenant.',
            },
            {
              text: "WHERE tenant_id = 7 AND status = 'open' AND created_at > '2024-01-01'",
              why: 'All three columns are constrained in index order. This is the ideal case.',
            },
            {
              text: "WHERE status = 'open' AND created_at > '2024-01-01'",
              why: 'The leading column tenant_id is missing, so there is no prefix to seek on. Entries for one status are scattered across every tenant, and the planner would have to scan the whole index or the table.',
            },
            {
              text: "WHERE tenant_id = 7 AND created_at > '2024-01-01'",
              why: 'The index still seeks on tenant_id. created_at then acts as a filter inside that range rather than a seek key, which is less efficient but still uses the index.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'db-index-leftmost-3',
          kind: 'code-fill',
          bridge: 'Right. Now say 95% of those orders are closed and the dashboard only ever asks for open ones. How would you shrink the index?',
          interviewer: 'Fill in the blanks to make a partial index that is built without blocking writes.',
          lang: 'sql',
          template:
            "CREATE INDEX ___ idx_orders_open\n  ON orders (tenant_id, created_at DESC)\n  ___ status = 'open';",
          blanks: [['CONCURRENTLY'], ['WHERE']],
          explanation:
            "CONCURRENTLY builds the index without taking a write-blocking lock (it cannot run inside a transaction block). The WHERE clause makes it a partial index containing only open orders, so it is far smaller and cheaper to maintain. The planner only uses it when the query's predicate implies status = 'open'.",
        },
        {
          id: 'db-index-leftmost-4',
          kind: 'open',
          bridge: 'Smaller index, nice. Last angle: the table now has fifteen indexes and inserts are slowing down.',
          interviewer: 'How do you decide which indexes to drop, and how do you do it safely?',
          modelAnswer:
            "First I would measure, not guess. `pg_stat_user_indexes` has `idx_scan` per index, so I look for indexes with zero or near-zero scans. I'd check how long the stats have been accumulating, because a monthly report might need an index that looks idle today, and I'd check every replica too, since each has its own counters.\n\nThen I look for redundancy: an index on `(a)` is usually redundant if `(a, b)` exists. I exclude indexes backing primary keys, unique constraints and foreign-key lookups that I can't prove are unused.\n\nTo drop safely, I save each index's definition first so I can rebuild it, then use `DROP INDEX CONCURRENTLY` so I don't block writers. If I'm nervous, I roll out one at a time and watch p99 query latency.\n\nThe payoff I'd measure is insert and update latency, WAL volume, and index size. Fewer indexes also lets more updates be HOT updates, where Postgres skips index maintenance when no indexed column changed.",
          keyPoints: [
            'Uses pg_stat_user_indexes idx_scan over a long enough window',
            'Checks replicas and rare jobs before trusting zero scans',
            'Finds redundant prefixes and protects constraint-backing indexes',
            'DROP INDEX CONCURRENTLY and keep the definition to rebuild',
            'Measures write latency or WAL before and after',
          ],
          code: {
            lang: 'sql',
            caption: 'Candidates for removal: never scanned, biggest first.',
            source:
              "SELECT s.relname AS table_name,\n       s.indexrelname AS index_name,\n       s.idx_scan,\n       pg_size_pretty(pg_relation_size(s.indexrelid)) AS size\nFROM pg_stat_user_indexes s\nJOIN pg_index i ON i.indexrelid = s.indexrelid\nWHERE s.idx_scan = 0\n  AND NOT i.indisunique\nORDER BY pg_relation_size(s.indexrelid) DESC;",
          },
        },
      ],
      takeaway:
        'A B-tree is sorted by its first column, so order columns equality first, range or sort last, and think in prefixes. Every index is a write tax, so drop what pg_stat_user_indexes proves is unused.',
    },

    // ───────────────────────── B. Index not used ─────────────────────────
    {
      id: 'db-index-ignored',
      title: 'Why the planner ignores your index',
      level: 'warmup',
      setup:
        'A teammate added an index and insists it is broken because the query is still slow. The interviewer asks you to explain when Postgres will not use an index.',
      steps: [
        {
          id: 'db-index-ignored-1',
          kind: 'open',
          interviewer:
            'You added an index on the column in the WHERE clause, and EXPLAIN still shows a Seq Scan. What are the reasons the planner might skip it, and how do you tell which one applies?',
          modelAnswer:
            "The usual suspects. One, the query wraps the column in a function, like `lower(email)` or `date(created_at)`, so the plain index on the column can't match. Two, a type or collation mismatch forces an implicit cast on the column side. Three, a leading wildcard like `LIKE '%smith'` can't use a B-tree, and `LIKE 'smith%'` needs the right operator class unless the database uses the C collation. Four, low selectivity: if the predicate matches a large share of the table, a sequential scan beats thousands of random heap reads. Five, the table is small, or statistics are stale, so the estimate is simply wrong.\n\nTo tell which, I read the plan. I compare estimated rows to actual rows, which exposes stale stats. I look at the exact predicate for a cast or function. Then as an experiment, in one session, I run `SET enable_seqscan = off` and see whether the index plan is actually faster. I never leave that on in production.\n\nI'd fix by rewriting the predicate, adding an expression or partial index, or running ANALYZE.",
          keyPoints: [
            'Function or expression on the indexed column',
            'Implicit cast or collation and operator-class mismatch',
            'Leading wildcard LIKE',
            'Low selectivity makes a seq scan cheaper',
            'Stale stats or tiny table; diagnoses via estimated vs actual rows',
          ],
        },
        {
          id: 'db-index-ignored-2',
          kind: 'mcq',
          bridge: "That's the checklist. Let me give you one that looks like a planner bug.",
          interviewer:
            'A boolean column is_active is true for 97% of 50 million rows and has a plain index. WHERE is_active = true does a Seq Scan. Is Postgres wrong?',
          options: [
            {
              text: 'Yes, the statistics are stale; run ANALYZE and it will use the index.',
              why: 'Fresh statistics would only confirm that 97% of rows match. The planner would still pick the seq scan.',
            },
            {
              text: 'No. Fetching almost the whole table through an index means millions of random heap lookups, which costs more than one sequential pass.',
              why: 'Correct. Selectivity is the issue. The same index is useful for is_active = false, and a partial index WHERE NOT is_active would be the compact way to serve that.',
            },
            {
              text: 'Yes, Postgres never uses indexes on boolean columns.',
              why: 'It does. Boolean indexes are fine when the predicate is selective, such as the rare false value.',
            },
            {
              text: 'No, because B-tree indexes cannot store boolean values.',
              why: 'B-tree supports boolean. The index exists and works; the planner just judges it too expensive here.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'db-index-ignored-3',
          kind: 'code-bug',
          bridge: 'Right. Here is one that actually bit us in production: created_at is indexed, yet this endpoint is slow. Spot it.',
          interviewer: 'Which line stops Postgres from using the index on created_at?',
          code: {
            lang: 'python',
            source:
              'async def orders_for_day(session: AsyncSession, day: date) -> list[dict]:\n    stmt = text(\n        "SELECT id, total FROM orders "\n        "WHERE date(created_at) = :day "\n        "ORDER BY created_at"\n    )\n    result = await session.execute(stmt, {"day": day})\n    return [dict(row) for row in result.mappings()]',
          },
          bugLines: [4],
          explanation:
            'date(created_at) applies a function to the indexed column, so a plain B-tree index on created_at cannot be searched with it. Postgres falls back to a seq scan and evaluates the function for every row, which gets slower as the table grows. Rewrite it as a half-open range on the raw column so the index can seek.',
          fixedSource:
            'async def orders_for_day(session: AsyncSession, day: date) -> list[dict]:\n    start = datetime.combine(day, time.min, tzinfo=UTC)\n    end = start + timedelta(days=1)\n    stmt = text(\n        "SELECT id, total FROM orders "\n        "WHERE created_at >= :start AND created_at < :end "\n        "ORDER BY created_at"\n    )\n    result = await session.execute(stmt, {"start": start, "end": end})\n    return [dict(row) for row in result.mappings()]',
        },
        {
          id: 'db-index-ignored-4',
          kind: 'code-fill',
          bridge: 'Good. Now product insists on case-insensitive email lookup and you cannot change the column type. What index do you build?',
          interviewer: 'Fill in the expression index and the query that can use it.',
          lang: 'sql',
          template:
            'CREATE INDEX idx_users_email_lower ON users (___(email));\n\nSELECT id FROM users WHERE ___(email) = lower($1);',
          blanks: [['lower'], ['lower']],
          explanation:
            'An expression index stores the computed value, so the query must use the identical expression for the planner to match it. This is the mirror image of the date(created_at) bug: put the function in the index instead of fighting it in the query. An alternative is the citext type.',
        },
      ],
      takeaway:
        'An index is used only when the predicate matches how it is stored and the planner expects it to be cheaper than a scan. Keep the indexed column bare, or index the expression you query.',
    },

    // ───────────────────────── C. Query plans ─────────────────────────
    {
      id: 'db-query-plans',
      title: 'Reading EXPLAIN ANALYZE and fixing bad plans',
      level: 'core',
      setup:
        'The interviewer hands you a slow-query ticket and a pasted plan, then keeps changing the symptom.',
      steps: [
        {
          id: 'db-query-plans-1',
          kind: 'open',
          interviewer:
            'A query takes eight seconds in production. Walk me through how you read the EXPLAIN ANALYZE output. What do you look at first, and what do the different join types tell you?',
          modelAnswer:
            "I run `EXPLAIN (ANALYZE, BUFFERS)`. First I find the node where the time actually goes. Remember actual time is per loop, so I multiply by the `loops` count. Then the single most useful check: estimated rows versus actual rows on each node. When those are off by orders of magnitude, the planner picked its strategy on bad information, and that is usually the root cause.\n\nI also look at scan types, rows removed by filter, whether a sort or hash spilled to disk, and shared hit versus read buffers.\n\nOn joins: a nested loop is great when the outer side is small and the inner side has an index, and terrible if the outer side turns out to be millions of rows. A hash join builds a hash table on the smaller input and probes it, good for large unsorted inputs, but it spills in batches if it exceeds `work_mem`. A merge join needs both sides sorted, so it shines when an index already provides the order.\n\nOne warning: ANALYZE really executes the statement, so for writes I wrap it in a transaction and roll back.",
          keyPoints: [
            'Compares estimated vs actual rows per node',
            'Multiplies actual time by loops',
            'Nested loop for small outer plus indexed inner, hash for large unsorted, merge for sorted',
            'Checks BUFFERS and disk spills (work_mem)',
            'EXPLAIN ANALYZE executes the query; roll back for DML',
          ],
          code: {
            lang: 'sql',
            caption: 'Safe way to analyse a write.',
            source:
              "BEGIN;\nEXPLAIN (ANALYZE, BUFFERS)\nUPDATE orders SET status = 'archived'\nWHERE status = 'closed' AND closed_at < now() - interval '1 year';\nROLLBACK;",
          },
        },
        {
          id: 'db-query-plans-2',
          kind: 'mcq',
          bridge: "Good. Now here's the plan you were handed: a Nested Loop, with the outer side estimated at 12 rows but actually returning 3 million.",
          interviewer: 'What is the most likely root cause of the slowness?',
          options: [
            {
              text: 'Postgres does not implement hash joins for tables this large.',
              why: 'Hash joins are fully supported at any size. The planner simply did not choose one.',
            },
            {
              text: 'The row estimate is badly wrong because statistics are stale or insufficient, so the planner chose a nested loop that only suits a tiny outer side.',
              why: 'Correct. A 12-row estimate makes a nested loop look cheap. With 3 million actual outer rows, the inner side runs millions of times.',
            },
            {
              text: 'work_mem is too small.',
              why: 'work_mem affects sorts and hash tables spilling to disk. It does not explain a bad estimate that led to the wrong join type.',
            },
            {
              text: 'The inner table has no primary key.',
              why: 'A missing index on the inner side can hurt, but it does not explain the 12 versus 3 million estimate gap, which is the red flag.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'db-query-plans-3',
          kind: 'oneword',
          bridge: 'Right, the planner was flying blind. A bulk load just finished and autovacuum has not caught up.',
          interviewer: 'Which command refreshes the planner statistics for a table right now?',
          accepted: ['analyze', 'vacuum analyze', 'analyze table', 'run analyze'],
          explanation:
            'ANALYZE samples the table and updates the statistics in pg_statistic. Autovacuum does this automatically, but after a bulk load or a big data shift you run it by hand. For correlated columns that fool the planner, CREATE STATISTICS adds multi-column stats.',
        },
        {
          id: 'db-query-plans-4',
          kind: 'code-bug',
          bridge: 'Now the opposite symptom: every individual query is fast, but the endpoint takes 900 ms. Here is the handler.',
          interviewer: 'Which line is the performance problem?',
          code: {
            lang: 'typescript',
            source:
              "app.get('/authors', async (_req, res) => {\n  const { rows: authors } = await pool.query('SELECT id, name FROM authors LIMIT 100');\n  const result = [];\n  for (const author of authors) {\n    const { rows: books } = await pool.query('SELECT title FROM books WHERE author_id = $1', [author.id]);\n    result.push({ ...author, books });\n  }\n  res.json(result);\n});",
          },
          bugLines: [5],
          explanation:
            'This is the classic N+1: one query for the authors, then one more per author, so 101 round trips for 100 authors. Each query is fast, but the latency adds up serially, and it multiplies connection checkouts under load. Fetch all the children in one query with WHERE author_id = ANY($1) and group in memory (or use eager loading such as selectinload in an ORM). Detect it in production by watching queries per request in tracing or pg_stat_statements calls.',
          fixedSource:
            "app.get('/authors', async (_req, res) => {\n  const { rows: authors } = await pool.query('SELECT id, name FROM authors LIMIT 100');\n  const ids = authors.map((a) => a.id);\n  const { rows: books } = await pool.query(\n    'SELECT author_id, title FROM books WHERE author_id = ANY($1::int[])',\n    [ids],\n  );\n  const byAuthor = new Map<number, { title: string }[]>();\n  for (const b of books) {\n    const list = byAuthor.get(b.author_id) ?? [];\n    list.push({ title: b.title });\n    byAuthor.set(b.author_id, list);\n  }\n  res.json(authors.map((a) => ({ ...a, books: byAuthor.get(a.id) ?? [] })));\n});",
        },
      ],
      takeaway:
        'Read plans by comparing estimated to actual rows before anything else; most bad plans start with bad statistics. Also count queries per request, since the slowest thing is often a loop of fast ones.',
    },

    // ───────────────────────── D. Isolation ─────────────────────────
    {
      id: 'db-isolation-anomalies',
      title: 'Isolation levels and concurrency anomalies',
      level: 'core',
      setup:
        "You're interviewing at a payments company. The interviewer starts with a bug where an account balance went negative.",
      steps: [
        {
          id: 'db-isolation-anomalies-1',
          kind: 'open',
          interviewer:
            'Two withdrawal requests hit the same account at the same moment and the balance goes negative. Explain the isolation levels and which anomalies each allows. What does Postgres give you by default?',
          modelAnswer:
            "Postgres defaults to READ COMMITTED: every statement sees a snapshot taken at its own start. That prevents dirty reads, but allows non-repeatable reads, phantoms, lost updates in read-modify-write code, and write skew. READ UNCOMMITTED exists in the syntax but behaves like READ COMMITTED in Postgres.\n\nREPEATABLE READ in Postgres is snapshot isolation: the whole transaction sees one snapshot. No dirty reads, no non-repeatable reads, and no phantoms, which is stronger than the SQL standard requires. If two transactions try to update the same row, the later one fails with a serialization error. But write skew is still possible, where two transactions read overlapping data and write different rows.\n\nSERIALIZABLE in Postgres uses serializable snapshot isolation. It tracks read-write dependencies and aborts a transaction when it detects a dangerous structure. The application must retry on SQLSTATE 40001.\n\nYour negative balance is a lost update or check-then-act race: both requests read the balance under READ COMMITTED, both pass the check, both subtract. The fix is a row lock or an atomic conditional UPDATE.",
          keyPoints: [
            'Postgres default is READ COMMITTED with per-statement snapshots',
            'REPEATABLE READ is snapshot isolation: no phantoms, but write skew possible',
            'SERIALIZABLE (SSI) aborts with 40001 and needs retries',
            'Identifies the bug as lost update / check-then-act',
            'Fix with FOR UPDATE or an atomic UPDATE ... WHERE balance >= x',
          ],
        },
        {
          id: 'db-isolation-anomalies-2',
          kind: 'oneword',
          bridge: 'Good. A different shape now: two on-call doctors each check that at least two doctors are on call, then each marks themselves off call. Both commit, and nobody is on call.',
          interviewer: 'What is this anomaly called?',
          accepted: ['write skew', 'writeskew'],
          explanation:
            'Write skew: two transactions read an overlapping set, each writes a different row, and together they break an invariant neither saw broken. Snapshot isolation, including Postgres REPEATABLE READ, allows it because there is no write-write conflict on a shared row. Only SERIALIZABLE, or explicit locking, prevents it.',
        },
        {
          id: 'db-isolation-anomalies-3',
          kind: 'code-bug',
          bridge: 'Fair. Back to the withdrawal. Here is the handler, running at the default isolation level. Where is the race?',
          interviewer: 'Which line allows two concurrent withdrawals to both succeed?',
          code: {
            lang: 'python',
            source:
              'async def withdraw(session: AsyncSession, account_id: int, amount: int) -> None:\n    async with session.begin():\n        acct = await session.get(Account, account_id)\n        if acct is None or acct.balance < amount:\n            raise InsufficientFunds(account_id)\n        acct.balance = acct.balance - amount',
          },
          bugLines: [3],
          explanation:
            'The row is read without a lock. Under READ COMMITTED two requests can both read balance = 100, both pass the check for 80, and both write a stale-derived value, so one withdrawal is lost or the balance goes negative. Lock the row when reading it with FOR UPDATE, or skip the read entirely with UPDATE accounts SET balance = balance - :amt WHERE id = :id AND balance >= :amt and check the row count.',
          fixedSource:
            'async def withdraw(session: AsyncSession, account_id: int, amount: int) -> None:\n    async with session.begin():\n        acct = await session.get(Account, account_id, with_for_update=True)\n        if acct is None or acct.balance < amount:\n            raise InsufficientFunds(account_id)\n        acct.balance = acct.balance - amount',
        },
        {
          id: 'db-isolation-anomalies-4',
          kind: 'open',
          bridge: 'Right. In the doctors case a row lock on one row does not help, because each transaction updates a different row.',
          interviewer: 'How would you prevent write skew in Postgres, and what does the application have to do differently?',
          modelAnswer:
            "I have two real options. The first is SERIALIZABLE. Postgres tracks the read-write dependencies and aborts one of the transactions with SQLSTATE 40001. It's the simplest to reason about because the invariant is protected without me modeling it. The cost is that the application must be prepared to retry: the whole transaction, with backoff and jitter, a bounded number of times, and the work inside must be safe to re-run.\n\nThe second is to materialize the conflict. Both transactions lock one shared row first, for example the shift row, with `SELECT ... FOR UPDATE`, so they serialize. That is cheaper and predictable, but it relies on every code path remembering to take that lock.\n\nWhere the invariant can be expressed as a constraint, like a unique or exclusion constraint, I'd prefer that because the database enforces it for all writers.\n\nI'd measure the serialization failure rate and retry counts. If retries spike, I either shorten the transactions or switch to the explicit lock.",
          keyPoints: [
            'SERIALIZABLE aborts with 40001; app must retry the whole transaction',
            'Retry with backoff, bounded attempts, idempotent work',
            'Alternative: lock a shared parent row to materialize the conflict',
            'Prefers constraints when the invariant can be expressed',
            'Monitors serialization failure and retry rates',
          ],
          code: {
            lang: 'python',
            caption: 'Serializable runner with bounded, jittered retries.',
            source:
              'async def run_serializable[T](\n    factory: async_sessionmaker[AsyncSession],\n    work: Callable[[AsyncSession], Awaitable[T]],\n    attempts: int = 5,\n) -> T:\n    for attempt in range(attempts):\n        try:\n            async with factory() as session, session.begin():\n                await session.connection(execution_options={"isolation_level": "SERIALIZABLE"})\n                return await work(session)\n        except DBAPIError as exc:\n            serialization_failure = getattr(exc.orig, "sqlstate", None) == "40001"\n            if not serialization_failure or attempt == attempts - 1:\n                raise\n            await asyncio.sleep(random.uniform(0, 0.05 * 2**attempt))\n    raise RuntimeError("unreachable")',
          },
        },
      ],
      takeaway:
        'Postgres defaults to READ COMMITTED, which allows lost updates and write skew; REPEATABLE READ still allows write skew. Protect invariants with locks, atomic updates, constraints, or SERIALIZABLE plus retries.',
    },

    // ───────────────────────── E. MVCC and VACUUM ─────────────────────────
    {
      id: 'db-mvcc-vacuum',
      title: 'MVCC, VACUUM and table bloat',
      level: 'deep',
      setup:
        'A staff-level round. The interviewer asks why a table with 5 million live rows occupies 80 GB.',
      steps: [
        {
          id: 'db-mvcc-vacuum-1',
          kind: 'open',
          interviewer:
            'Explain how MVCC works in Postgres. Why do readers not block writers, and what does that design cost you?',
          modelAnswer:
            "In Postgres an UPDATE doesn't change a row in place. It writes a new row version, a tuple, and marks the old one as deleted by stamping its `xmax`. Each tuple carries `xmin`, the transaction that created it. A query takes a snapshot, and visibility rules say which tuple versions that snapshot is allowed to see. So readers just look at the version that was current for them. They never need a read lock, and writers never wait on readers.\n\nThe cost is that old versions don't disappear. Dead tuples accumulate until VACUUM can prove no running snapshot could still need them, and then it marks the space reusable. That's where bloat comes from: heavy update workloads, plus anything that holds an old snapshot open.\n\nThere are other costs. Each new version may need new index entries unless the update is HOT. VACUUM also freezes old transaction IDs so the 32-bit counter can't wrap around.\n\nIn practice, I watch dead tuple counts, autovacuum activity, and the age of the oldest transaction.",
          keyPoints: [
            'UPDATE creates a new tuple; old tuple gets xmax',
            'Snapshots decide visibility, so no read locks',
            'Dead tuples need VACUUM; bloat from update-heavy tables',
            'Index entries per version unless HOT update',
            'Mentions freezing or wraparound',
          ],
        },
        {
          id: 'db-mvcc-vacuum-2',
          kind: 'mcq',
          bridge: 'Good. Now: a table with a roughly constant 5 million rows is updated heavily. Autovacuum is running constantly, yet dead tuples and table size keep growing.',
          interviewer: 'What is the likeliest culprit?',
          options: [
            {
              text: 'autovacuum_naptime is set too high.',
              why: 'A long naptime delays vacuum runs, but the stem says autovacuum is already running constantly. It is running and failing to reclaim.',
            },
            {
              text: 'The table fillfactor is too high.',
              why: 'Fillfactor affects how many HOT updates fit on a page, a tuning factor, not why vacuum cannot remove dead tuples.',
            },
            {
              text: 'A long-running or idle-in-transaction session is holding an old snapshot, so vacuum cannot remove tuples that session might still see.',
              why: 'Correct. The oldest running snapshot sets the horizon. Vacuum runs but cannot remove anything newer than that horizon. Replication slots, prepared transactions and hot_standby_feedback can hold it back the same way.',
            },
            {
              text: 'VACUUM FULL has never been run on the table.',
              why: 'Plain VACUUM makes space reusable inside the table, so VACUUM FULL is not needed to stop growth. It is a full rewrite that takes an exclusive lock.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'db-mvcc-vacuum-3',
          kind: 'open',
          bridge: "That's the one I was after. It's 3 a.m. and you're on call.",
          interviewer: 'How do you find it, fix it for now, stop it from recurring, and reclaim the space already lost?',
          modelAnswer:
            "To find it, I query `pg_stat_activity` for the oldest `xact_start` and `backend_xmin`, especially sessions that are `idle in transaction`. I also check `pg_replication_slots` and prepared transactions, because they can pin the horizon too. Then I confirm what the session is, and if it's safe I end it with `pg_terminate_backend`.\n\nTo stop it recurring, I set `idle_in_transaction_session_timeout` and a sane `statement_timeout` for application roles, and I fix the app code that holds transactions open across network calls. I also tune autovacuum on the hot table with a lower scale factor, so it triggers on a few percent of dead tuples instead of 20 percent.\n\nReclaiming already-lost space is a separate decision. Normal VACUUM won't shrink the file. `VACUUM FULL` rewrites the table under an exclusive lock, so on a busy table I'd use `pg_repack` or a similar online rewrite, in a quiet window.\n\nI'd alert on the age of the oldest transaction and on dead tuple ratio.",
          keyPoints: [
            'pg_stat_activity: oldest xact_start, idle in transaction',
            'Also checks replication slots and prepared transactions',
            'Sets idle_in_transaction_session_timeout',
            'Per-table autovacuum tuning',
            'VACUUM FULL locks; prefers pg_repack for online reclaim',
          ],
          code: {
            lang: 'sql',
            source:
              "ALTER TABLE events SET (\n  autovacuum_vacuum_scale_factor = 0.02,\n  autovacuum_vacuum_threshold = 5000\n);\n\nALTER ROLE app_user SET idle_in_transaction_session_timeout = '30s';",
          },
        },
        {
          id: 'db-mvcc-vacuum-4',
          kind: 'code-fill',
          bridge: 'Good. Write me the first diagnostic query you would run.',
          interviewer: 'List sessions stuck in an open transaction, oldest first.',
          lang: 'sql',
          template:
            "SELECT pid, now() - xact_start AS age, query\nFROM ___\nWHERE state = '___'\nORDER BY age DESC;",
          blanks: [['pg_stat_activity'], ['idle in transaction']],
          explanation:
            "pg_stat_activity lists one row per backend, and state = 'idle in transaction' means a transaction is open with no statement running. Those sessions hold their snapshot (and often locks) and are the classic vacuum blockers.",
        },
      ],
      takeaway:
        'MVCC trades read locks for dead tuples. Vacuum can only clean up behind the oldest open snapshot, so one forgotten idle-in-transaction session can bloat a whole database.',
    },

    // ───────────────────────── F. SKIP LOCKED queue ─────────────────────────
    {
      id: 'db-job-queue-locking',
      title: 'A job queue on Postgres with SKIP LOCKED',
      level: 'core',
      setup:
        "The team doesn't want to run RabbitMQ yet. The interviewer asks how far you can get with one Postgres table.",
      steps: [
        {
          id: 'db-job-queue-locking-1',
          kind: 'open',
          interviewer:
            'Design a job queue on a single Postgres table with ten concurrent workers. How do you stop two workers processing the same job, without having them all block each other?',
          modelAnswer:
            "Each worker claims a job in a short transaction using `SELECT ... FOR UPDATE SKIP LOCKED LIMIT 1`. FOR UPDATE takes a row lock on the job, and SKIP LOCKED tells Postgres to silently skip rows another transaction has locked instead of waiting. So ten workers each get a different row, and nobody blocks on the head of the queue.\n\nIn the same transaction I flip the row to `running` and record `locked_at`, then commit. The claim is quick and the long-running work happens outside that transaction, so I'm not holding a transaction open, which would hurt vacuum.\n\nFor performance I'd use a partial index on `(id) WHERE status = 'queued'`, so the claim query touches only pending jobs, and I'd keep finished jobs out of that hot path.\n\nThe limits are clear. This gives at-least-once delivery, throughput is bounded by one primary, and queue churn creates bloat. Up to modest volume it's very pragmatic. Beyond that, or when I need fan-out and replay, I'd move to a real broker.",
          keyPoints: [
            'FOR UPDATE SKIP LOCKED inside a short claim transaction',
            'Update status in the same transaction',
            'Partial index on queued rows',
            'At-least-once semantics',
            'Knows when to graduate to a real broker',
          ],
          code: {
            lang: 'python',
            caption: 'The claim step with asyncpg.',
            source:
              'async def claim_job(conn: asyncpg.Connection) -> Job | None:\n    async with conn.transaction():\n        row = await conn.fetchrow(\n            "SELECT id, payload FROM jobs WHERE status = \'queued\' "\n            "ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED"\n        )\n        if row is None:\n            return None\n        await conn.execute(\n            "UPDATE jobs SET status = \'running\', locked_at = now() WHERE id = $1",\n            row["id"],\n        )\n        return Job(id=row["id"], payload=row["payload"])',
          },
        },
        {
          id: 'db-job-queue-locking-2',
          kind: 'code-fill',
          bridge: 'Good. Let me check you know the syntax cold.',
          interviewer: 'Complete the locking clause so workers never wait on each other.',
          lang: 'sql',
          template:
            "SELECT id FROM jobs\nWHERE status = 'queued'\nORDER BY id\nLIMIT 1\nFOR ___ ___;",
          blanks: [['UPDATE', 'NO KEY UPDATE'], ['SKIP LOCKED']],
          explanation:
            'FOR UPDATE (or the weaker FOR NO KEY UPDATE, which does not block foreign-key checks) locks the selected row, and SKIP LOCKED passes over rows already locked by other transactions. NOWAIT would raise an error instead, and plain FOR UPDATE would make workers queue behind each other.',
        },
        {
          id: 'db-job-queue-locking-3',
          kind: 'code-bug',
          bridge: 'A teammate wrote this version, and under load we still see the same job processed twice. Find it.',
          interviewer: 'Why can two workers still claim the same job?',
          code: {
            lang: 'python',
            source:
              'async def claim_job(conn: asyncpg.Connection) -> Job | None:\n    row = await conn.fetchrow("SELECT id, payload FROM jobs WHERE status = \'queued\' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED")\n    if row is None:\n        return None\n    await conn.execute("UPDATE jobs SET status = \'running\' WHERE id = $1", row["id"])\n    return Job(id=row["id"], payload=row["payload"])',
          },
          bugLines: [2],
          explanation:
            'There is no explicit transaction. asyncpg runs each statement in autocommit mode, so the row lock taken by FOR UPDATE is released the moment the SELECT finishes. Another worker can select the same still-queued row before this worker runs the UPDATE on the next line. The SELECT and the UPDATE must share one transaction so the lock is held until the status change commits.',
          fixedSource:
            'async def claim_job(conn: asyncpg.Connection) -> Job | None:\n    async with conn.transaction():\n        row = await conn.fetchrow(\n            "SELECT id, payload FROM jobs WHERE status = \'queued\' "\n            "ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED"\n        )\n        if row is None:\n            return None\n        await conn.execute("UPDATE jobs SET status = \'running\' WHERE id = $1", row["id"])\n        return Job(id=row["id"], payload=row["payload"])',
        },
        {
          id: 'db-job-queue-locking-4',
          kind: 'open',
          bridge: 'Fixed. Now a worker claims a job, flips it to running, and the pod is OOM-killed.',
          interviewer: 'What happens to that job, and how do you make the system recover?',
          modelAnswer:
            "With the design I described, nothing recovers it. The row says `running` forever, because the claim transaction committed long ago and no lock is held. So I need a lease. The worker sets `locked_at` or `lease_until` when it claims the job and, for long jobs, heartbeats to extend it. A reaper, either a periodic job or just part of the claim query, requeues anything `running` whose lease has expired.\n\nBecause a reaped job might actually still be running on a slow worker, delivery is at-least-once. So handlers must be idempotent, using an idempotency key or a unique constraint on the side effect. I'd also keep an `attempts` counter and move a job to a dead-letter state after N failures, so a poison job doesn't loop forever.\n\nThe alternative is to hold the claim transaction open for the whole job, so a crash rolls back and releases the row automatically. That's simple, but it pins a connection and an old snapshot for the job duration, which is bad for long jobs and for vacuum. I'd use leases.\n\nI'd monitor queue depth, oldest queued age, and the reaped count.",
          keyPoints: [
            'Stuck running rows need a lease or heartbeat',
            'Reaper requeues expired leases',
            'Handlers must be idempotent (at-least-once)',
            'Attempts counter and dead-letter state',
            'Trade-off of holding the transaction open for the job',
          ],
          code: {
            lang: 'sql',
            caption: 'Reaper: requeue expired leases, park poison jobs.',
            source:
              "UPDATE jobs\nSET status = CASE WHEN attempts >= 5 THEN 'dead' ELSE 'queued' END,\n    attempts = attempts + 1,\n    locked_at = NULL\nWHERE status = 'running'\n  AND locked_at < now() - interval '5 minutes';",
          },
        },
      ],
      takeaway:
        'FOR UPDATE SKIP LOCKED turns a table into a decent queue, but only inside a real transaction, and only with a lease plus idempotent handlers for crashes.',
    },

    // ───────────────────────── G. Deadlocks and optimistic locking ─────────────────────────
    {
      id: 'db-deadlock-optimistic',
      title: 'Deadlocks and optimistic locking',
      level: 'core',
      setup:
        'Still at the payments company. The transfers endpoint logs deadlocks, and a settings page is silently losing edits.',
      steps: [
        {
          id: 'db-deadlock-optimistic-1',
          kind: 'open',
          interviewer:
            'The logs show "deadlock detected" a few times an hour on the transfers endpoint. How does a deadlock happen there, what does Postgres do about it, and how do you prevent it?',
          modelAnswer:
            "A deadlock needs a cycle. Transfer one locks account A and then wants B. Transfer two, running at the same time in the opposite direction, locks B and then wants A. Each waits for the other forever.\n\nPostgres notices after `deadlock_timeout`, which is one second by default, picks a victim, aborts it with SQLSTATE 40P01, and the other transaction proceeds. So nothing hangs forever, but a user got an error and work was wasted.\n\nThe prevention is consistent lock ordering: always acquire locks in a global order, such as ascending account id, no matter which direction the money flows. I lock both rows in one statement with `ORDER BY id FOR UPDATE`, then update. Beyond that I keep transactions short, don't make network calls while holding locks, and have the caller retry on 40P01 as a safety net.\n\nI'd turn on `log_lock_waits` so slow waits show up before they become deadlocks, and track the count of 40P01 errors. Foreign-key checks also take row locks, so deadlocks can come from places you didn't write explicitly.",
          keyPoints: [
            'Describes the lock cycle with opposite ordering',
            'Postgres detects after deadlock_timeout and aborts one with 40P01',
            'Fix: consistent global lock order, e.g. sorted ids',
            'Short transactions and retry on 40P01',
            'Mentions log_lock_waits or monitoring',
          ],
        },
        {
          id: 'db-deadlock-optimistic-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the current implementation.',
          interviewer: 'Which lines cause the deadlocks?',
          code: {
            lang: 'python',
            source:
              'async def transfer(conn: asyncpg.Connection, src: int, dst: int, amount: int) -> None:\n    async with conn.transaction():\n        await conn.execute("SELECT 1 FROM accounts WHERE id = $1 FOR UPDATE", src)\n        await conn.execute("SELECT 1 FROM accounts WHERE id = $1 FOR UPDATE", dst)\n        await conn.execute("UPDATE accounts SET balance = balance - $2 WHERE id = $1", src, amount)\n        await conn.execute("UPDATE accounts SET balance = balance + $2 WHERE id = $1", dst, amount)',
          },
          bugLines: [3, 4],
          explanation:
            'The locks are taken in argument order: source first, then destination. A transfer from A to B and one from B to A acquire the locks in opposite orders and deadlock. Lock both rows in a single ordered statement so every transaction uses the same global order.',
          fixedSource:
            'async def transfer(conn: asyncpg.Connection, src: int, dst: int, amount: int) -> None:\n    async with conn.transaction():\n        await conn.fetch(\n            "SELECT id FROM accounts WHERE id = ANY($1::bigint[]) ORDER BY id FOR UPDATE",\n            [src, dst],\n        )\n        await conn.execute("UPDATE accounts SET balance = balance - $2 WHERE id = $1", src, amount)\n        await conn.execute("UPDATE accounts SET balance = balance + $2 WHERE id = $1", dst, amount)',
        },
        {
          id: 'db-deadlock-optimistic-3',
          kind: 'open',
          bridge: 'Good. Different problem: two admins edit the same settings page, and the second save silently overwrites the first.',
          interviewer: 'You cannot hold a database lock while a human thinks. How do you fix it?',
          modelAnswer:
            "That's the case for optimistic locking. I add an integer `version` column. When the client loads the record it also gets the version, and on save it sends the version back. The UPDATE includes `WHERE id = ? AND version = ?` and sets `version = version + 1`. If the row count comes back zero, someone else saved first, so I return 409 Conflict and let the client reload or merge. No lock is held between read and write.\n\nOver HTTP I'd carry the version as an ETag with `If-Match`, which is the standard way to express it.\n\nOptimistic locking wins when conflicts are rare and the think time is long, like editing a form. It's the wrong tool under heavy contention on one row, because most attempts fail and retry.\n\nA subtle point: the version check must be in the UPDATE's WHERE clause itself. Reading the version in one statement and comparing in application code leaves the same race window.",
          keyPoints: [
            'Version column checked in the UPDATE WHERE clause',
            'Zero rows updated means conflict; return 409',
            'ETag / If-Match over HTTP',
            'Good when conflicts are rare and think time is long',
            'No DB lock held across user think time',
          ],
          code: {
            lang: 'python',
            source:
              '@router.put("/settings/{settings_id}")\nasync def update_settings(\n    settings_id: int,\n    body: SettingsUpdate,\n    session: AsyncSession = Depends(get_session),\n) -> SettingsOut:\n    result = await session.execute(\n        update(Settings)\n        .where(Settings.id == settings_id, Settings.version == body.version)\n        .values(data=body.data, version=Settings.version + 1)\n        .returning(Settings.id, Settings.version)\n    )\n    row = result.one_or_none()\n    if row is None:\n        raise HTTPException(status_code=409, detail="settings changed since you loaded them")\n    await session.commit()\n    return SettingsOut(id=row.id, version=row.version)',
          },
        },
        {
          id: 'db-deadlock-optimistic-4',
          kind: 'mcq',
          bridge: 'Makes sense for forms. Now a flash sale: thousands of concurrent decrements on one inventory row.',
          interviewer: 'Does optimistic locking still win there?',
          options: [
            {
              text: 'Yes, no locks means no waiting, so it scales best.',
              why: 'With one hot row almost every attempt collides, so most fail the version check and retry. Work is wasted and retries pile up.',
            },
            {
              text: 'No. Use a single atomic conditional UPDATE like SET qty = qty - 1 WHERE id = ? AND qty > 0 and check the row count.',
              why: 'Correct. Postgres serializes updates on the row briefly, nothing is read first, and there are no retries. Zero rows updated means sold out.',
            },
            {
              text: 'Yes, but switch the table to SERIALIZABLE for safety.',
              why: 'Serializable would add more aborts and retries on a hot row, not fewer.',
            },
            {
              text: 'No. Read the quantity in the app, then write the new value under SELECT ... FOR UPDATE.',
              why: 'This is correct but worse: the lock is held across an application round trip, which lengthens the queue on the hot row. A single atomic statement holds the lock only briefly.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Prevent deadlocks by always locking in the same order. Use optimistic version checks for rare conflicts, and a single atomic conditional UPDATE for hot rows.',
    },

    // ───────────────────────── H. Replication and scaling ─────────────────────────
    {
      id: 'db-replication-scaling',
      title: 'Replication lag, partitioning and sharding',
      level: 'core',
      setup:
        'A social app. Users post a comment, refresh, and it is gone for a second. The interviewer digs into replication, then scale.',
      steps: [
        {
          id: 'db-replication-scaling-1',
          kind: 'open',
          interviewer:
            'Users post a comment, the page reloads, and the comment is missing for a second or two. Your reads are routed to replicas. What is happening, and how do you fix it?',
          modelAnswer:
            "This is asynchronous replication lag, and it breaks read-your-writes consistency. The primary commits and replies, but the replica hasn't replayed that WAL yet when the reload reads from it.\n\nI have a few fixes, in rising order of precision. The simplest is session stickiness: after a user writes, route their reads to the primary for a short window, say a few seconds, tracked with a cookie or a timestamp. A more precise one is LSN tracking. After the write I record the primary's WAL position, and for reads I either pick a replica whose replay position has passed it or wait briefly until it does. Cheapest of all for a single case: return the created comment in the POST response and render it from there.\n\nI would not make everything synchronous just for this. It adds commit latency and hurts availability.\n\nI'd monitor replay lag from `pg_stat_replication`, alert when it goes above the tolerance, and track how often reads fall back to the primary so I know the cost of the fix.",
          keyPoints: [
            'Names async replication lag and read-your-writes',
            'Primary-pinning window after a write',
            'LSN-based replica selection or wait',
            'Return the written object from the write response',
            'Monitors replication lag',
          ],
        },
        {
          id: 'db-replication-scaling-2',
          kind: 'mcq',
          bridge: 'OK. A colleague says: just make replication synchronous with synchronous_commit = on and a sync standby, and the problem disappears.',
          interviewer: 'Does synchronous_commit = on with a synchronous standby actually give you read-your-writes on that standby?',
          options: [
            {
              text: 'Yes, commit will not return until the replica has applied the change, so reads there always see it.',
              why: 'Plausible but wrong for the default level. With synchronous_commit = on, the standby has confirmed the WAL is flushed to its disk, not necessarily replayed to where queries can see it.',
            },
            {
              text: 'No, synchronous replication only exists for logical replication.',
              why: 'Synchronous replication is supported for physical streaming replication too. That is not the limitation here.',
            },
            {
              text: 'Not by default: on only waits for the standby to flush WAL. Only remote_apply guarantees the change is visible to queries on the standby, at a latency cost.',
              why: 'Correct. remote_apply waits until the standby has replayed the commit, which gives read-your-writes on that standby but adds latency and couples availability to the replica.',
            },
            {
              text: 'Yes, but only if synchronous_commit is set to off.',
              why: 'off makes commits return before WAL is even flushed locally, the opposite of what is needed.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'db-replication-scaling-3',
          kind: 'open',
          bridge: 'Fair enough. Zoom out: the events table has two billion rows and a single primary is saturated on writes.',
          interviewer: 'Partitioning or sharding? Explain the difference and how you choose.',
          modelAnswer:
            "They solve different problems. Partitioning splits one logical table into pieces inside one server, for example by month. The planner prunes partitions that can't match, indexes are smaller, and dropping old data is an instant `DROP` of a partition instead of a giant DELETE. But it doesn't add write capacity, because it's still one primary.\n\nSharding spreads data across several servers, which is how you scale writes and storage past one node. The price is real: cross-shard queries and transactions get hard, schema changes multiply, and resharding is painful.\n\nSo I'd go in order: partition first, and tune the single node. Only shard when I've shown that one node can't take the write load.\n\nIf I shard, the key matters most. It needs high cardinality and should match the dominant access pattern, such as `tenant_id`. I'd watch for hot shards, for example one huge tenant, and handle them with a finer key or a dedicated shard. For placement I'd use consistent hashing with virtual nodes, or a directory lookup, so adding a node moves only a fraction of the data.",
          keyPoints: [
            'Partitioning is within one node; sharding spans nodes',
            'Partitioning gives pruning and cheap retention, not write scale',
            'Shard key: high cardinality and aligned with access pattern',
            'Hot shards from whale tenants',
            'Consistent hashing or directory for placement; partition first',
          ],
          code: {
            lang: 'sql',
            caption: 'Declarative range partitioning by month.',
            source:
              "CREATE TABLE events (\n  id bigint GENERATED ALWAYS AS IDENTITY,\n  tenant_id bigint NOT NULL,\n  created_at timestamptz NOT NULL,\n  payload jsonb,\n  PRIMARY KEY (id, created_at)\n) PARTITION BY RANGE (created_at);\n\nCREATE TABLE events_2025_01 PARTITION OF events\n  FOR VALUES FROM ('2025-01-01') TO ('2025-02-01');",
          },
        },
        {
          id: 'db-replication-scaling-4',
          kind: 'oneword',
          bridge: 'Sensible. You mentioned adding shards over time.',
          interviewer: 'What technique keeps most keys from moving when you add or remove a node?',
          accepted: ['consistent hashing', 'consistent hash', 'hash ring', 'consistent hash ring'],
          explanation:
            'Consistent hashing places nodes (usually many virtual nodes each) on a hash ring and assigns each key to the next node clockwise. Adding a node moves only about 1/N of the keys, whereas hash(key) mod N would remap almost everything.',
        },
      ],
      takeaway:
        'Async replicas are eventually consistent, so give users read-your-writes with primary pinning or LSN checks. Partition before you shard, and choose shard keys and placement (consistent hashing) for the access pattern.',
    },

    // ───────────────────────── I. Connections ─────────────────────────
    {
      id: 'db-connections-pooling',
      title: 'Connection limits and PgBouncer',
      level: 'core',
      setup:
        'Postgres on RDS keeps hitting "too many connections" since the team moved to Kubernetes autoscaling and Lambda.',
      steps: [
        {
          id: 'db-connections-pooling-1',
          kind: 'open',
          interviewer:
            'Each service pod holds a pool of 20 connections, and after autoscaling to 80 pods Postgres falls over. Why do too many connections hurt Postgres specifically, and what do you do about it?',
          modelAnswer:
            "Eighty pods times twenty connections is sixteen hundred connections, and almost all of them are idle. Postgres uses a process per connection, so each one costs memory and a slot, and the backends contend on shared structures. A single query can also use `work_mem` several times over for sorts and hashes, so memory use multiplies with concurrency. Past a modest multiple of the core count, more connections don't add throughput. They add context switching and lock contention, and latency gets worse for everyone.\n\nSo I treat connections as a scarce, fleet-wide budget. First, shrink the per-pod pool, because most requests hold a connection only briefly and a small pool serves a lot of traffic. Second, put a pooler like PgBouncer, or RDS Proxy, in front, so thousands of client connections multiplex onto a few dozen real ones. Third, set an explicit budget: pods times pool size must stay well below `max_connections`, with headroom for migrations and admin sessions.\n\nI'd watch active versus idle connections in `pg_stat_activity` and the pooler's wait queue.",
          keyPoints: [
            'Process-per-connection and memory/contention cost',
            'Pods multiplied by pool size is the real total',
            'Small pools per pod; fleet-wide connection budget',
            'External pooler such as PgBouncer or RDS Proxy',
            'Monitors active vs idle and pooler wait queue',
          ],
        },
        {
          id: 'db-connections-pooling-2',
          kind: 'mcq',
          bridge: 'Good. You put PgBouncer in front.',
          interviewer: 'Transaction pooling or session pooling, and what breaks if you pick transaction?',
          options: [
            {
              text: 'Session pooling, because each client reuses its server connection for its whole life, which is ideal for serverless.',
              why: 'Session mode pins a server connection to a client for the entire session, so it does no multiplexing and does not fix connection multiplication.',
            },
            {
              text: 'Transaction pooling. It multiplexes many clients over few server connections, but breaks anything relying on session state, such as SET, session-level advisory locks, LISTEN/NOTIFY, and (depending on version and settings) prepared statements.',
              why: 'Correct. A server connection is only assigned for the duration of a transaction, so session state from one client can leak to or vanish for another.',
            },
            {
              text: 'Transaction pooling, and nothing breaks because Postgres is stateless between queries.',
              why: 'Postgres connections have session state, and that is exactly what transaction pooling cannot preserve.',
            },
            {
              text: 'Transaction pooling breaks multi-statement transactions.',
              why: 'Transactions are fine. The server connection stays pinned for the whole transaction. What breaks is state that outlives it.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'db-connections-pooling-3',
          kind: 'open',
          bridge: 'Right. Show me the config you would start with: about 2,000 client connections and a database with 8 cores.',
          interviewer: 'What are your first PgBouncer settings, and what do you change in the application?',
          modelAnswer:
            "I'd use transaction pooling with a small server-side pool. Roughly two to four server connections per core is a sensible starting point, so around 20 to 30 per database and user pair, and I'd tune from measurements. `max_client_conn` is set high, like 2000, because client connections to PgBouncer are cheap. I'd add a small reserve pool for bursts and sensible idle timeouts.\n\nOn the application side, the main thing is session state. I stop using session-level `SET`, so I use `SET LOCAL` inside a transaction instead, and I avoid session advisory locks and LISTEN on pooled connections, using a direct connection for those. Prepared statements are the classic trap. Recent PgBouncer versions can handle protocol-level prepared statements if configured to, but otherwise I disable the driver's statement cache, for example `statement_cache_size=0` in asyncpg.\n\nFor Lambda, I'd use RDS Proxy or PgBouncer with a tiny client-side pool, since each execution environment would otherwise open its own connections.\n\nI'd watch `cl_waiting` and the average wait time. If clients wait, the pool is too small or queries are too slow.",
          keyPoints: [
            'pool_mode = transaction',
            'Small server pool (a few per core), large max_client_conn',
            'SET LOCAL instead of SET; avoid session-scoped features',
            'Disable or configure prepared statement caching',
            'Watches cl_waiting and wait time',
          ],
          code: {
            lang: 'text',
            caption: 'pgbouncer.ini starting point.',
            source:
              '[databases]\nappdb = host=primary.internal port=5432 dbname=appdb\n\n[pgbouncer]\npool_mode = transaction\nmax_client_conn = 2000\ndefault_pool_size = 20\nreserve_pool_size = 5\nreserve_pool_timeout = 3\nserver_idle_timeout = 600\nauth_type = scram-sha-256',
          },
        },
        {
          id: 'db-connections-pooling-4',
          kind: 'code-bug',
          bridge: 'Last one. After the pooler went in, the API still occasionally freezes and every request times out waiting for a connection.',
          interviewer: 'Look at this handler. What leaks connections?',
          code: {
            lang: 'typescript',
            source:
              "app.get('/report', async (req, res) => {\n  const client = await pool.connect();\n  const { rows } = await client.query('SELECT * FROM report_view WHERE org_id = $1', [req.query.org]);\n  client.release();\n  res.json(rows);\n});",
          },
          bugLines: [3, 4],
          explanation:
            'If the query throws (timeout, bad parameter, dropped connection), release() on line 4 never runs. Each failure permanently removes a client from the pool until it is exhausted and every request waits forever. Always release in a finally block (or use pool.query for single statements). In Express 4 an async handler that throws is also an unhandled rejection, so wrap it in a try/catch that returns a 500.',
          fixedSource:
            "app.get('/report', async (req, res) => {\n  const client = await pool.connect();\n  try {\n    const { rows } = await client.query('SELECT * FROM report_view WHERE org_id = $1', [req.query.org]);\n    res.json(rows);\n  } catch (err) {\n    res.status(500).json({ error: 'report failed' });\n  } finally {\n    client.release();\n  }\n});",
        },
      ],
      takeaway:
        'Postgres connections are expensive, so budget them across the fleet and multiplex with a transaction-mode pooler, avoiding session state. Always return connections in a finally block.',
    },

    // ───────────────────────── J. Redis caching ─────────────────────────
    {
      id: 'db-redis-cache',
      title: 'Cache-aside, TTLs and cache stampedes',
      level: 'core',
      setup:
        'A read-heavy product catalog service with Redis in front of Postgres.',
      steps: [
        {
          id: 'db-redis-cache-1',
          kind: 'open',
          interviewer:
            'Compare cache-aside and write-through for the product catalog. Which would you choose, and how do you handle invalidation?',
          modelAnswer:
            "With cache-aside, the application owns the cache. On a read it checks Redis, on a miss it loads from Postgres and writes the result into Redis. On a write it updates the database and then deletes the cache key. The cache only holds what's actually requested, and if Redis dies the app still works from the database, just slower.\n\nWith write-through, every write goes through the cache layer to the database, so the cache is always populated, and reads of recent writes are fast. The cost is write latency, and you cache data nobody reads.\n\nFor a catalog I'd choose cache-aside with a TTL. Reads dominate, the data tolerates a little staleness, and failure is graceful. On updates I delete the key rather than set it, because deleting is safer against races between concurrent writers.\n\nThe TTL is the safety net. It bounds how long a missed invalidation can be wrong, and it bounds memory. I'd add jitter so keys don't all expire together, and measure hit ratio, DB load on misses, and how stale the data actually gets.",
          keyPoints: [
            'Cache-aside: app reads cache then DB, fills on miss',
            'Write-through: writes go through cache; costs write latency',
            'Delete on write rather than set',
            'TTL as safety net for missed invalidation and memory',
            'Monitors hit ratio',
          ],
        },
        {
          id: 'db-redis-cache-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the read path as currently deployed.',
          interviewer: 'What is wrong with the cache fill?',
          code: {
            lang: 'python',
            source:
              'async def get_product(pid: int) -> dict:\n    key = f"product:{pid}"\n    cached = await redis.get(key)\n    if cached is not None:\n        return json.loads(cached)\n    product = await load_product_from_db(pid)\n    await redis.set(key, json.dumps(product))\n    return product',
          },
          bugLines: [7],
          explanation:
            'The key is stored with no expiry. Any invalidation that is missed (a deploy, a race, a direct SQL fix) leaves stale data forever, and the keyspace only grows until Redis hits maxmemory. Set a TTL, ideally with jitter, so every entry heals itself and memory is bounded.',
          fixedSource:
            'async def get_product(pid: int) -> dict:\n    key = f"product:{pid}"\n    cached = await redis.get(key)\n    if cached is not None:\n        return json.loads(cached)\n    product = await load_product_from_db(pid)\n    ttl = 300 + random.randint(0, 60)\n    await redis.set(key, json.dumps(product), ex=ttl)\n    return product',
        },
        {
          id: 'db-redis-cache-3',
          kind: 'open',
          bridge: 'Good. Now your hottest product expires at noon, and 5,000 requests per second all miss at the same instant.',
          interviewer: 'What happens, and how do you prevent it?',
          modelAnswer:
            "That's a cache stampede, or thundering herd. Every request misses, every one runs the same expensive query, and the database gets thousands of identical queries at once. It can fall over, and then the cache never refills because the loads time out.\n\nThere are several defenses and I'd combine them. First, single-flight: only one request rebuilds the value. It takes a short lock with `SET key token NX PX`, and the others either wait briefly and re-read the cache, or serve the slightly stale value. Second, TTL jitter so related keys don't expire together. Third, early or probabilistic refresh, where a request refreshes the key shortly before it expires. Fourth, for the very hottest keys, a soft TTL stored inside the value, so readers can serve stale data while one background task refreshes.\n\nThe lock must have an expiry, otherwise a crashed rebuilder blocks everyone, and it must be released only by its owner, normally with a small Lua compare-and-delete script.\n\nI'd measure DB queries per second on misses and p99 around expiry times.",
          keyPoints: [
            'Names cache stampede / thundering herd',
            'Single-flight rebuild with SET NX PX lock',
            'Lock needs expiry and owner-only release',
            'TTL jitter and early refresh',
            'Serve stale while revalidating for hottest keys',
          ],
          code: {
            lang: 'python',
            caption: 'Single-flight rebuild with a bounded wait.',
            source:
              'async def get_product(pid: int) -> dict:\n    key = f"product:{pid}"\n    for _ in range(20):\n        if (cached := await redis.get(key)) is not None:\n            return json.loads(cached)\n        token = uuid4().hex\n        if await redis.set(f"lock:{key}", token, nx=True, px=10_000):\n            try:\n                product = await load_product_from_db(pid)\n                ttl = 300 + random.randint(0, 60)\n                await redis.set(key, json.dumps(product), ex=ttl)\n                return product\n            finally:\n                await release_if_owner(f"lock:{key}", token)\n        await asyncio.sleep(0.05)\n    return await load_product_from_db(pid)',
          },
        },
        {
          id: 'db-redis-cache-4',
          kind: 'code-fill',
          bridge: 'You said set-if-absent with an expiry. Give me the raw Redis command.',
          interviewer: 'Complete the command that takes a lock for 10 seconds only if nobody else holds it.',
          lang: 'bash',
          template: 'SET lock:product:42 <token> ___ ___ 10000',
          blanks: [['NX'], ['PX']],
          explanation:
            'NX sets the key only if it does not exist, so exactly one caller wins. PX gives an expiry in milliseconds so a crashed holder cannot block others forever. Doing it as one SET is atomic, whereas SETNX followed by EXPIRE leaves a window where a crash leaves a lock with no expiry.',
        },
      ],
      takeaway:
        'Cache-aside with a jittered TTL is the safe default. Protect hot keys from stampedes with single-flight rebuilds, using an atomic SET NX PX lock.',
    },

    // ───────────────────────── K. Redis internals ─────────────────────────
    {
      id: 'db-redis-internals',
      title: 'Redis persistence, eviction and locks',
      level: 'deep',
      setup:
        'The interviewer shifts to how Redis behaves when things go wrong.',
      steps: [
        {
          id: 'db-redis-internals-1',
          kind: 'open',
          interviewer:
            'Redis is in-memory. If the box dies, what do you lose? Explain RDB versus AOF and how you would configure it for a pure cache versus a session store.',
          modelAnswer:
            "RDB is a point-in-time snapshot. Redis forks, and the child writes the dataset to disk. It's compact and restarts fast, but you lose everything written since the last snapshot, which could be minutes. AOF logs every write command. With `appendfsync everysec`, which is the usual setting, you lose roughly a second of writes at worst. With `always` you lose almost nothing but pay latency on every write. The log gets compacted by rewrites.\n\nBoth use a fork, so on a big dataset with heavy writes, copy-on-write can spike memory. I'd leave headroom.\n\nFor a pure cache I'd turn persistence off, or keep RDB only for a warm restart. The data is rebuildable from the database, so durability would just cost resources.\n\nFor sessions I'd use AOF with everysec, plus a replica. But I'd be honest that Redis replication is asynchronous, so a failover can still lose the latest writes. If losing a session is costly, I'd make sessions recoverable, for example by letting the user log in again, instead of pretending Redis is a durable database.",
          keyPoints: [
            'RDB: fork snapshot, loses data since last snapshot',
            'AOF: fsync policy (always / everysec / no) sets the loss window',
            'Fork and copy-on-write memory cost',
            'Cache: persistence off or RDB only',
            'Async replication can still lose writes on failover',
          ],
        },
        {
          id: 'db-redis-internals-2',
          kind: 'mcq',
          bridge: 'Good. Next: the cache instance is at maxmemory. It uses the volatile-lru policy, and many keys have no TTL. Writes start failing with OOM errors.',
          interviewer: 'What explains it, and what is the right change for a pure cache?',
          options: [
            {
              text: 'LRU eviction in Redis is approximate, so it fails randomly; switch to exact LRU.',
              why: 'Redis LRU is approximated by sampling, but that makes eviction slightly imprecise, not impossible. There is no exact-LRU switch to flip.',
            },
            {
              text: 'maxmemory-samples is too low; raise it.',
              why: 'Sampling size affects how good eviction choices are. It cannot make non-expiring keys evictable.',
            },
            {
              text: 'An AOF rewrite is consuming all the memory.',
              why: 'Rewrites can raise memory pressure, but the stem points to the eviction policy and keys without TTL as the cause.',
            },
            {
              text: 'volatile-lru only evicts keys that have a TTL. Once those are gone, Redis behaves like noeviction and rejects writes. Use allkeys-lru (or allkeys-lfu), or give every cache key a TTL.',
              why: 'Correct. The eviction candidate set is only keys with an expiry. For a pure cache, allkeys-* policies let Redis evict anything.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'db-redis-internals-3',
          kind: 'oneword',
          bridge: 'Right. Meanwhile someone ran KEYS user:* in production to debug and latency spiked for every client.',
          interviewer: 'What command do you use instead to walk the keyspace incrementally?',
          accepted: ['scan', 'scan command', 'redis scan'],
          explanation:
            'Redis executes commands on a single thread, so KEYS is O(N) and blocks everything while it runs. SCAN iterates with a cursor in small batches. It can return duplicates and does not give a point-in-time view, but it never stalls the server for long.',
        },
        {
          id: 'db-redis-internals-4',
          kind: 'open',
          bridge: 'Good. Since Redis is fast and single-threaded, people also reach for it as a lock service.',
          interviewer: 'A teammate wants Redlock to guard payment captures. Convince me yes or no.',
          modelAnswer:
            "My answer is no for correctness, and yes with caveats for efficiency.\n\nRedlock acquires a lock on a majority of several independent Redis instances, with a validity time. The criticism, most famously from Martin Kleppmann, is that it depends on timing assumptions: bounded clock drift and bounded pauses. A GC pause, a slow network, or a clock jump can let a client keep acting after its lock has expired, while a second client holds the lock. And Redlock has no fencing token, so the protected resource can't reject the stale writer. The author of Redis responded to those arguments, and the debate is real, but for me the practical conclusion stands.\n\nIf the lock is just to avoid duplicate work, like two workers refreshing the same cache entry, a single-instance `SET NX PX` lock is fine, because an occasional overlap is harmless.\n\nFor payment captures, correctness is the point, so I'd not rely on a lease. I'd use an idempotency key with a unique constraint in the database, or a transaction with a row lock, or a consensus-backed lock with fencing tokens. The database makes the final decision.",
          keyPoints: [
            'Describes Redlock: majority of independent instances with validity time',
            'Timing assumptions: pauses, clock jumps, drift',
            'No fencing token for the protected resource',
            'Fine for efficiency locks, not for correctness',
            'Uses DB constraint or idempotency key for payments',
          ],
        },
      ],
      takeaway:
        'Redis durability and eviction are configuration choices, and its replication is async. Use Redis locks to save work, not to guarantee correctness; let the database enforce invariants.',
    },

    // ───────────────────────── L. DynamoDB modeling ─────────────────────────
    {
      id: 'db-dynamodb-modeling',
      title: 'DynamoDB access-pattern-first modeling',
      level: 'core',
      setup:
        'The team is moving the orders service to DynamoDB, and the interviewer wants to see whether you can model it.',
      steps: [
        {
          id: 'db-dynamodb-modeling-1',
          kind: 'open',
          interviewer:
            'How do you model orders in DynamoDB? Customers list their orders newest first, support looks up an order by ID, and ops lists orders by status. Where do you start?',
          modelAnswer:
            "I start from the access patterns, not the entities, because DynamoDB only answers the questions you key it for. There's no ad hoc join and a Scan is a last resort.\n\nFor listing a customer's orders, the partition key is the customer, `CUSTOMER#123`, and the sort key is `ORDER#` followed by a time-sortable ID such as a ULID. One Query with `ScanIndexForward=false` returns the newest first, with pagination.\n\nFor lookup by order ID, I'd add a GSI whose partition key is the order ID. Or, if the ID encodes the customer, I can avoid it.\n\nFor ops by status, a GSI keyed on `status` alone would be a trap: there are a handful of values, and a huge share of writes would hit one key. I'd shard it, with a key like `status#bucket` where bucket is a small hash number, and fan out the query across buckets. Or I'd ask whether ops really needs live listing and use an export to analytics instead.\n\nI'd model in one table when patterns share keys, and denormalize. I'd validate the design by writing every access pattern down and checking each is one Query.",
          keyPoints: [
            'Starts from access patterns, not entities',
            'PK customer, SK order with sortable id; Query with ScanIndexForward=false',
            'GSI for lookup by order id',
            'Low-cardinality status key is a hot-partition trap; shard it',
            'Avoids Scan; denormalizes',
          ],
          code: {
            lang: 'text',
            caption: 'Item layout for the main table and one GSI.',
            source:
              'Table:  pk = CUSTOMER#123        sk = ORDER#01JABC...   status, total, orderId\nGSI1:   gsi1pk = ORDER#9f3a...   gsi1sk = ORDER#9f3a...\nGSI2:   gsi2pk = STATUS#open#07  gsi2sk = createdAt   (07 = hash(orderId) mod 10)',
          },
        },
        {
          id: 'db-dynamodb-modeling-2',
          kind: 'mcq',
          bridge: 'You mentioned a GSI for order lookups.',
          interviewer: 'Why a GSI rather than an LSI, and what is the catch?',
          options: [
            {
              text: 'An LSI, because it is cheaper and strongly consistent.',
              why: 'An LSI shares the base table partition key, so it can only re-sort within a customer. It cannot query by order id across customers.',
            },
            {
              text: 'Either, because both can be added to an existing table at any time.',
              why: 'Only GSIs can be added later. An LSI must be defined at table creation.',
            },
            {
              text: 'A GSI: it can have a completely different partition and sort key and can be added later. The catch is eventual consistency, replication lag from the base table, and its own capacity and cost.',
              why: 'Correct. Writes propagate to a GSI asynchronously, and a throttled GSI can back-pressure writes to the base table.',
            },
            {
              text: 'Neither; the only option is a Scan with a filter.',
              why: 'A Scan reads every item and charges for it. GSIs exist precisely to avoid that.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'db-dynamodb-modeling-3',
          kind: 'code-bug',
          bridge: 'Good. Now ops wants an events table keyed by day so they can pull today\'s events. Here is the Terraform.',
          interviewer: 'Which line sets you up for a production incident?',
          code: {
            lang: 'hcl',
            source:
              'resource "aws_dynamodb_table" "events" {\n  name         = "events"\n  billing_mode = "PAY_PER_REQUEST"\n  hash_key     = "event_date"\n  range_key    = "event_id"\n\n  attribute {\n    name = "event_date"\n    type = "S"\n  }\n\n  attribute {\n    name = "event_id"\n    type = "S"\n  }\n}',
          },
          bugLines: [4],
          explanation:
            'event_date as the partition key means every write today lands on one partition key. A single partition serves only roughly 1000 writes per second, so the table throttles however much capacity you pay for, and today is always the hottest key. Use a high-cardinality key such as tenant or source id, or shard the date key with a suffix, and query the shards in parallel.',
          fixedSource:
            'resource "aws_dynamodb_table" "events" {\n  name         = "events"\n  billing_mode = "PAY_PER_REQUEST"\n  hash_key     = "pk"\n  range_key    = "sk"\n\n  attribute {\n    name = "pk"\n    type = "S"\n  }\n\n  attribute {\n    name = "sk"\n    type = "S"\n  }\n}',
        },
        {
          id: 'db-dynamodb-modeling-4',
          kind: 'oneword',
          bridge: 'Right, a hot partition. The usual remedy is to add a random or computed suffix to the key so the load spreads.',
          interviewer: 'What is that technique called?',
          accepted: ['write sharding', 'key sharding', 'sharded keys', 'partition key sharding', 'salting', 'key salting', 'sharding'],
          explanation:
            'Write sharding appends a suffix, either random or derived from a stable hash, to the partition key so writes spread across several partitions. The price is that reads must query all suffixes and merge results.',
        },
      ],
      takeaway:
        'In DynamoDB the access patterns define the keys. A good partition key has high cardinality and even traffic; low-cardinality keys like status or date create hot partitions that no capacity setting can fix.',
    },

    // ───────────────────────── M. DynamoDB capacity and conditional writes ─────────────────────────
    {
      id: 'db-dynamo-capacity',
      title: 'DynamoDB capacity modes and conditional writes',
      level: 'deep',
      setup:
        'The interviewer continues on DynamoDB, now about cost, throttling and correctness.',
      steps: [
        {
          id: 'db-dynamo-capacity-1',
          kind: 'open',
          interviewer:
            'Traffic for a new feature is spiky and unpredictable. On-demand or provisioned with auto scaling, and what can still throttle you either way?',
          modelAnswer:
            "For a new, unpredictable workload I'd start on-demand. You pay per request, there is no capacity planning, and it adapts to traffic without me tuning autoscaling. The price per request is higher, so once traffic is steady and I can forecast it, provisioned capacity with autoscaling is usually cheaper, and I'd switch then. Auto scaling reacts with a delay, so for sharp spikes I'd keep headroom or schedule scaling.\n\nOn-demand isn't unlimited either. A table that suddenly jumps far above its previous peak can still be throttled while it scales up.\n\nThe bigger risk in both modes is the partition. Each partition has a throughput ceiling, roughly 1000 write units and 3000 read units per second, so one hot key throttles no matter how much table-level capacity you have. Adaptive capacity helps with uneven distribution across keys, but it can't split a single hot item.\n\nI'd watch `ThrottledRequests` and consumed-versus-provisioned capacity, and use CloudWatch Contributor Insights to find the hot keys. The fix for hot keys is in the data model, not the billing mode.",
          keyPoints: [
            'On-demand for unknown traffic; provisioned for steady, forecastable load',
            'Autoscaling lags behind sharp spikes',
            'Per-partition limits cause throttling regardless of mode',
            'Hot keys are a modeling problem',
            'Monitors throttled requests; Contributor Insights',
          ],
        },
        {
          id: 'db-dynamo-capacity-2',
          kind: 'mcq',
          bridge: 'Good. Say you see throttling errors while CloudWatch shows the table using only 30% of its capacity.',
          interviewer: 'What is the likeliest cause?',
          options: [
            {
              text: 'CloudWatch metrics are delayed, so the table is actually fully used.',
              why: 'Metric delay is on the order of a minute. It cannot explain persistent throttling at 30% utilization.',
            },
            {
              text: 'The table needs a local secondary index.',
              why: 'An LSI does not add throughput and cannot relieve throttling on a partition key.',
            },
            {
              text: 'The table has grown past 10 GB, which triggers throttling.',
              why: 'There is no throttling threshold at 10 GB. That figure relates to the item collection size limit for tables with an LSI.',
            },
            {
              text: 'A hot partition or hot key: traffic is concentrated on one partition key, which hits its per-partition limit while the table-wide average stays low.',
              why: 'Correct. Table-level utilization averages across partitions, but throttling happens per partition.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'db-dynamo-capacity-3',
          kind: 'code-fill',
          bridge: 'Right. Now a correctness question: the checkout is retried by the client, and we must create each order exactly once.',
          interviewer: 'Complete the condition so a duplicate PutItem fails instead of overwriting.',
          lang: 'typescript',
          template:
            "await ddb.send(new PutCommand({\n  TableName: 'orders',\n  Item: order,\n  ConditionExpression: '___(pk)',\n}));",
          blanks: [['attribute_not_exists']],
          explanation:
            'A conditional write is evaluated atomically on the server. attribute_not_exists(pk) makes the put succeed only for a new item, and a retry gets ConditionalCheckFailedException, which the code catches and treats as already created. The same mechanism with a version attribute gives optimistic locking for updates.',
        },
      ],
      takeaway:
        'Capacity mode changes your bill, not your hot-key limits. Use conditional writes to get idempotent creates and optimistic updates without locks.',
    },

    // ───────────────────────── N. Migrations ─────────────────────────
    {
      id: 'db-migrations-expand-contract',
      title: 'Zero-downtime schema changes',
      level: 'core',
      setup:
        'A platform interview. The team deploys ten times a day with rolling updates on Kubernetes, and the schema must change without downtime.',
      steps: [
        {
          id: 'db-migrations-expand-contract-1',
          kind: 'open',
          interviewer:
            'You need to rename users.fullname to display_name on a table with 200 million rows, while old and new versions of the app run side by side during rollouts. Walk me through it.',
          modelAnswer:
            "I would never run a direct `RENAME`, because the old pods would break the moment it commits. I'd use expand and contract, spread over several deploys.\n\nExpand: add `display_name` as a nullable column. That is a metadata-only change, so it's fast. Deploy app version one, which writes to both columns and still reads the old one. Then backfill existing rows in small batches.\n\nMigrate: once the backfill is complete and verified, deploy version two, which reads the new column, still writing both so it can roll back.\n\nContract: when no running version touches the old column, deploy a version that stops writing it, and only later drop it in a separate migration.\n\nEvery step is backward compatible with the one before it, so I can roll back at any point.\n\nOperationally, even quick `ALTER TABLE` statements need an `ACCESS EXCLUSIVE` lock, and they queue behind long-running queries, blocking everything behind them. So I set a short `lock_timeout` and retry. I'd watch lock waits during the migration and the error rate of the app during each deploy.",
          keyPoints: [
            'Expand, migrate, contract over multiple deploys',
            'Dual write, backfill, switch reads, then drop',
            'Each step backward compatible so rollback is possible',
            'lock_timeout because ALTER queues for ACCESS EXCLUSIVE',
            'Drop the old column in a later, separate release',
          ],
        },
        {
          id: 'db-migrations-expand-contract-2',
          kind: 'code-bug',
          bridge: 'Good. Here is another migration proposed in review: adding a region column and an index.',
          interviewer: 'How many things are wrong with it, and which lines are they?',
          code: {
            lang: 'sql',
            source:
              "BEGIN;\nALTER TABLE orders ADD COLUMN region text;\nUPDATE orders SET region = 'eu';\nCREATE INDEX idx_orders_region ON orders (region);\nALTER TABLE orders ALTER COLUMN region SET NOT NULL;\nCOMMIT;",
          },
          bugLines: [3, 4, 5],
          explanation:
            'Line 3 rewrites every row in one huge transaction, causing bloat, replication lag and long lock holding. Because the ACCESS EXCLUSIVE lock from line 2 is held until COMMIT, the whole table is blocked for the duration. Line 4 builds a normal index, which blocks writes while it builds (and CREATE INDEX CONCURRENTLY cannot run inside a transaction). Line 5 scans the whole table under an exclusive lock to verify NOT NULL. Do each step as its own statement: add the column, backfill in batches outside a transaction, build the index concurrently, and add a CHECK (region IS NOT NULL) NOT VALID constraint, validate it, then SET NOT NULL, which can skip the scan once a validated constraint exists.',
          fixedSource:
            "ALTER TABLE orders ADD COLUMN region text;\n-- backfill in batches of a few thousand rows, outside this script\nCREATE INDEX CONCURRENTLY idx_orders_region ON orders (region);\nALTER TABLE orders ADD CONSTRAINT orders_region_nn CHECK (region IS NOT NULL) NOT VALID;\nALTER TABLE orders VALIDATE CONSTRAINT orders_region_nn;\nALTER TABLE orders ALTER COLUMN region SET NOT NULL;\nALTER TABLE orders DROP CONSTRAINT orders_region_nn;",
        },
        {
          id: 'db-migrations-expand-contract-3',
          kind: 'code-fill',
          bridge: 'Good. And a foreign key on a 500-million-row table without blocking writes for minutes?',
          interviewer: 'Fill in the two-phase foreign key.',
          lang: 'sql',
          template:
            'ALTER TABLE orders\n  ADD CONSTRAINT orders_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ___;\n\nALTER TABLE orders ___ CONSTRAINT orders_user_fk;',
          blanks: [['NOT VALID'], ['VALIDATE']],
          explanation:
            'ADD ... NOT VALID takes a brief lock and enforces the constraint only for new writes. VALIDATE CONSTRAINT then scans existing rows holding a lock that does not block normal reads and writes. Splitting the two keeps the heavy scan out of the exclusive lock.',
        },
        {
          id: 'db-migrations-expand-contract-4',
          kind: 'open',
          bridge: 'Back to the rename. The expand step is done.',
          interviewer: 'How do you run the backfill on 200 million rows without hurting production, and how do you know it is safe to drop the old column?',
          modelAnswer:
            "I run the backfill as a separate job, not inside the schema migration. It walks the primary key in ranges, updating a few thousand rows per short transaction, so locks are brief, WAL volume is smooth, and vacuum can keep up. Between batches it sleeps, and it slows down automatically if replication lag or lock waits go above a threshold.\n\nIt has to be idempotent and resumable. Each batch only touches rows where `display_name IS NULL`, so I can stop, restart or run it twice. Dual writes from the app cover rows changed during the backfill.\n\nBefore I trust it, I verify. I count rows where the new column is null or differs from the old one, and expect zero. I also keep a reconciliation query running for a while after the cutover.\n\nI drop the old column only when I know every deployed version, including old pods, cron jobs and analytics readers, no longer touches it. I'd check `pg_stat_statements` or logs for the column name. And because dropping is irreversible without a restore, I'd wait a release cycle and keep a backup.",
          keyPoints: [
            'Separate batched job using key ranges',
            'Small transactions; throttle on replication lag and lock waits',
            'Idempotent and resumable (WHERE new IS NULL)',
            'Verifies zero mismatches before cutover',
            'Drop only after confirming no readers; irreversible',
          ],
          code: {
            lang: 'python',
            source:
              'async def backfill_display_name(conn: asyncpg.Connection, batch: int = 5000) -> None:\n    last_id = 0\n    while True:\n        rows = await conn.fetch(\n            "UPDATE users SET display_name = fullname "\n            "WHERE id IN ("\n            "  SELECT id FROM users WHERE id > $1 AND display_name IS NULL ORDER BY id LIMIT $2"\n            ") RETURNING id",\n            last_id,\n            batch,\n        )\n        if not rows:\n            return\n        last_id = max(r["id"] for r in rows)\n        await asyncio.sleep(0.05)',
          },
        },
      ],
      takeaway:
        'Zero-downtime changes mean every step is compatible with both the old and new app: expand, backfill in batches, switch, then contract later. Keep locks short and heavy scans out of exclusive locks.',
    },
    // ───────────────────────── O. 3am triage ─────────────────────────
    {
      id: 'db-incident-triage',
      title: 'Postgres at 100% CPU: what you check first',
      level: 'core',
      setup:
        'You are on call. The pager says API p99 is ten times normal and the primary database is pinned. The interviewer wants your first ten minutes, in order.',
      steps: [
        {
          id: 'db-incident-triage-1',
          kind: 'open',
          interviewer:
            'It is 3 a.m., the primary Postgres is at 100 percent CPU and the API is timing out. Nothing was deployed tonight, as far as you know. What do you look at first, and what are you careful not to do?',
          modelAnswer:
            "I start with what is running right now, not with history. `pg_stat_activity` grouped by `state` and `wait_event_type` tells me whether I have a pile of active queries burning CPU, a pile waiting on locks, or a connection count that hit the ceiling. Then `pg_stat_statements` ordered by `total_exec_time`, which shows the queries eating the most time overall, usually a cheap query called fifty thousand times a second or one whose plan flipped.\n\nIf it is lock waits, I use `pg_blocking_pids()` to find the head of the chain and look at what that session is. Often it is an idle-in-transaction session or a migration holding a lock. I check recent changes too: a deploy, a feature flag, a cron job, or an autovacuum or analyze that changed statistics.\n\nWhat I avoid is restarting the database, which throws away the cache and the evidence, and raising `max_connections`, which usually makes it worse. I prefer `pg_cancel_backend` on a specific runaway query before `pg_terminate_backend`, and I shed load at the app with a feature flag or rate limit if I can. Afterwards I write down the query, the cause and the fix.",
          keyPoints: [
            'Looks at live state first: pg_stat_activity by state and wait event',
            'pg_stat_statements ordered by total_exec_time, not just the slowest single call',
            'Finds lock chains with pg_blocking_pids',
            'Checks recent change: deploy, cron, plan flip, stats',
            'Cancels a specific query rather than restarting or raising max_connections',
          ],
          code: {
            lang: 'sql',
            caption: 'First look: what are sessions doing, and what costs the most overall.',
            source:
              "SELECT state, wait_event_type, count(*)\nFROM pg_stat_activity\nWHERE backend_type = 'client backend'\nGROUP BY 1, 2\nORDER BY 3 DESC;\n\nSELECT left(query, 80) AS query, calls, round(total_exec_time) AS total_ms\nFROM pg_stat_statements\nORDER BY total_exec_time DESC\nLIMIT 10;",
          },
        },
        {
          id: 'db-incident-triage-2',
          kind: 'code-bug',
          bridge: 'That is the right order. A teammate wrote the top-queries report this way, and it keeps pointing at a nightly export nobody cares about.',
          interviewer: 'Which line makes this report misleading during a CPU incident?',
          code: {
            lang: 'sql',
            source:
              'SELECT left(query, 80) AS query, calls, mean_exec_time\nFROM pg_stat_statements\nORDER BY mean_exec_time DESC\nLIMIT 5;',
          },
          bugLines: [3],
          explanation:
            'Sorting by mean time surfaces rare, slow statements such as a nightly export, while the load that is actually saturating the CPU is usually a modest query called an enormous number of times. Total time (calls times mean) ranks by real cost. In older Postgres versions the columns are named total_time and mean_time, so check your version.',
          fixedSource:
            'SELECT left(query, 80) AS query, calls, total_exec_time, mean_exec_time\nFROM pg_stat_statements\nORDER BY total_exec_time DESC\nLIMIT 5;',
        },
        {
          id: 'db-incident-triage-3',
          kind: 'code-fill',
          bridge: 'Right. Now suppose the first query shows 200 sessions in wait_event_type Lock.',
          interviewer: 'Complete the query that lists blocked sessions together with the sessions blocking them.',
          lang: 'sql',
          template:
            'SELECT pid, ___(pid) AS blocked_by, left(query, 60) AS query\nFROM pg_stat_activity\nWHERE cardinality(___(pid)) > 0;',
          blanks: [['pg_blocking_pids'], ['pg_blocking_pids']],
          explanation:
            'pg_blocking_pids(pid) returns the pids of sessions holding the locks that the given session is waiting for. Follow the chain until you reach a session that is not itself blocked; that is the one to inspect, and often an idle in transaction connection or a long migration.',
        },
        {
          id: 'db-incident-triage-4',
          kind: 'mcq',
          bridge: 'The head of the chain is a session that has been idle in transaction for forty minutes, holding a row lock the checkout path needs.',
          interviewer: 'What is the best immediate action?',
          options: [
            {
              text: 'Restart the database so every lock is released.',
              why: 'It does release the lock, but it drops every connection and the buffer cache, extends the outage, and loses the evidence of what the session was.',
            },
            {
              text: 'Raise max_connections so the queue of waiters fits.',
              why: 'The waiters are not the problem; more of them just consume more memory and make the pile-up bigger.',
            },
            {
              text: 'Look at what the session is and who owns it, then pg_terminate_backend that pid, and add idle_in_transaction_session_timeout afterwards.',
              why: 'Correct. Terminating one forgotten transaction rolls it back and releases the lock immediately. The timeout stops the same thing from recurring, and the owner fixes the code path that held the transaction open.',
            },
            {
              text: 'Wait; Postgres will detect and resolve it as a deadlock.',
              why: 'This is not a deadlock, there is no cycle. A plain lock wait behind an idle session lasts forever, because deadlock detection only breaks cycles.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'Triage from live state to cost to blockers: pg_stat_activity, pg_stat_statements by total time, pg_blocking_pids. Cancel the one bad session; do not restart.',
    },

    // ───────────────────────── P. Backups, PITR, failover ─────────────────────────
    {
      id: 'db-backup-failover',
      title: 'Backups, point-in-time recovery and failover',
      level: 'core',
      setup:
        'A reliability interview. The interviewer starts with an accidental delete and ends with a dead primary.',
      steps: [
        {
          id: 'db-backup-failover-1',
          kind: 'open',
          interviewer:
            'At 14:02 an engineer ran a DELETE without a WHERE clause on the orders table in production. You have replicas and nightly snapshots. What do you do, and what does each of those protect you from?',
          modelAnswer:
            "First I stop the bleeding: block the writer, and I do not touch the replicas, because they replayed the delete within milliseconds. Replicas protect against hardware failure, not against bad writes. A nightly snapshot alone would take me back to last night and lose a day of orders.\n\nWhat I want is point-in-time recovery: a base backup plus continuously archived WAL, so I can replay to a moment just before 14:02. On RDS that is a restore-to-point-in-time into a new instance, and the latest restorable time typically trails by a few minutes. Self-managed, it is a base backup, a `restore_command` pointing at the WAL archive and `recovery_target_time`.\n\nI restore into a separate instance, not over production, then copy the missing rows back with a targeted insert, or swap over if the damage is total. That keeps new orders written since 14:02 and lets me verify first.\n\nAnd the rule I enforce is that a backup you have never restored is a hope. I want a scheduled restore test that checks row counts and reports the real recovery time. A delayed replica, using `recovery_min_apply_delay`, is a cheap extra safety net.",
          keyPoints: [
            'Replicas replay bad writes; they are not backups',
            'PITR needs a base backup plus archived WAL, not just snapshots',
            'Restore to a new instance and merge rows back, rather than overwriting production',
            'Knows the recovery target settings or the managed equivalent',
            'Tests restores regularly and measures actual recovery time',
          ],
          code: {
            lang: 'text',
            caption: 'Self-managed Postgres recovery settings (create recovery.signal in the data directory to start).',
            source:
              "restore_command = 'cp /wal_archive/%f %p'\nrecovery_target_time = '2025-03-14 14:01:30+00'\nrecovery_target_action = 'promote'",
          },
        },
        {
          id: 'db-backup-failover-2',
          kind: 'oneword',
          bridge: 'Good. Product asks how much data you can afford to lose in a disaster, and finance asks how long you can be down.',
          interviewer: 'Which acronym names the maximum acceptable amount of data loss, measured as time?',
          accepted: ['rpo', 'recovery point objective'],
          explanation:
            'RPO, the recovery point objective, is how far back in time you may lose data. RTO, the recovery time objective, is how long you may be down. Async replication or daily snapshots set your RPO; the restore procedure and its rehearsal set your RTO.',
        },
        {
          id: 'db-backup-failover-3',
          kind: 'open',
          bridge: 'Now the other failure: the primary host is simply gone, and you have two asynchronous replicas.',
          interviewer: 'Walk me through failover. What can go wrong, and how do you design around it?',
          modelAnswer:
            "I would rather not do this by hand, so the real answer is a tool that does it consistently: Patroni, a managed service like RDS Multi-AZ, or an orchestrator with a consensus store. The steps are the same either way. Confirm the primary is really dead, pick the replica with the highest replayed LSN, promote it, **fence the old primary** so it cannot accept writes if it comes back, repoint clients through a proxy, DNS or a virtual IP, and re-attach the other replicas, using `pg_rewind` for the old primary if it needs to rejoin.\n\nThe failure modes are the interesting part. With async replication the promoted replica can be missing the last few commits, so I accept an RPO above zero, or pay for synchronous replication and its latency. Split brain, two primaries accepting writes, is the worst outcome, which is why fencing and a consensus-backed leader lock matter. Clients also have to survive it: reconnect with backoff, retry idempotent work, and a short DNS TTL if DNS is the switch.\n\nI would rehearse it quarterly and record the real failover time, because the number in the runbook is usually optimistic.",
          keyPoints: [
            'Uses a tool or managed service rather than manual promotion',
            'Promotes the replica with the highest replayed LSN',
            'Fences the old primary to avoid split brain',
            'Async replication can lose recent commits; sync trades latency',
            'Clients need reconnect and retry; failover is rehearsed and timed',
          ],
          code: {
            lang: 'sql',
            caption: 'On each replica: how far has it replayed?',
            source:
              'SELECT pg_is_in_recovery() AS replica,\n       pg_last_wal_replay_lsn() AS replayed,\n       now() - pg_last_xact_replay_timestamp() AS replay_lag;',
          },
        },
      ],
      takeaway:
        'Replicas are for availability, backups with archived WAL are for mistakes. Know your RPO and RTO, fence the old primary, and rehearse the restore and the failover.',
    },

  ],
}
