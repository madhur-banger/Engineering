import type { Block, Guide } from '../guide-schema'

const p = (text: string): Block => ({ type: 'p', text })
const code = (lang: Extract<Block, { type: 'code' }>['lang'], source: string, caption: string): Block => ({ type: 'code', lang, source, caption })
const list = (items: string[], ordered = false): Block => ({ type: 'list', ordered, items })
const table = (caption: string, head: string[], rows: string[][]): Block => ({ type: 'table', caption, head, rows })
const terms = (items: { term: string; meaning: string }[]): Block => ({ type: 'terms', items })
const callout = (tone: 'example' | 'practice' | 'warning' | 'note', title: string, text: string): Block => ({ type: 'callout', tone, title, text })

export const guide: Guide = {
  slug: 'agent-mcp-skills',
  readingMinutes: 55,
  intro:
    "An agent is only as useful as what it can reach. Reaching a ticket system, a database or a deploy pipeline means giving the model a tool, and in 2024 every agent product wrote its own glue for every service. The Model Context Protocol (MCP) is the open standard that replaced that glue: a service writes one server, and any compliant agent application can use it. Skills solve a different problem next to it. A tool is an action the model can take. A skill is a folder of instructions and scripts that teaches the model a procedure, loaded only when it is relevant. This guide teaches both from first principles: the architecture and the three primitives, the two transports (with real wire traffic captured from a server I built and ran for this guide), how to write a server whose tool descriptions the model can actually use, how authorization works for remote servers, why tool definitions are a context-window tax, what tool poisoning, rug pulls and shadowing are and which defences work, how progressive disclosure keeps skills nearly free until needed, and how to choose between a plain tool, an MCP server and a skill. It ends with a build plan for the syllabus use case: a five-tool server over your own task API with OAuth, rate limiting and audit logs, plus a deployment-runbook skill whose benefit you measure instead of assume. Everything marked 'ran' was executed on 14 December 2026 against MCP spec revision 2026-07-28 and the Python SDK 2.3.0; anything marked 'schematic' or 'not run' was read from docs and not executed.",
  sections: [
    {
      id: 'why-mcp-skills',
      title: '1. Why this matters, where it sits, and the vocabulary',
      blocks: [
        p("In the syllabus's frame, Agent = Model + Harness. The model is rented. The harness is everything you build around it, and a large part of the harness is how the agent connects to the outside world. This topic is tagged **High priority** in the roadmap: it is the standard plumbing, not the part that makes an agent smart. Evals (the next guide) are tagged Highest because without them you cannot tell whether any of this plumbing helped. If you are strong on backend, think of MCP as what an OpenAPI document plus a gateway would be if the caller were a language model instead of a program: a described, discoverable, callable interface, with the twist that the description is read as natural language by something that can be persuaded."),
        p("The problem MCP removes is the N-by-M integration matrix. Without a standard, N agent applications each write a custom connector to M services, and every connector is tested, secured and maintained separately. With a standard, each service writes one server and each application writes one client. The spec says it borrows the idea from the Language Server Protocol, which did the same for programming languages and editors."),
        p("Skills attack a neighbouring problem. A tool exposes an *action* (create a ticket). It cannot easily carry *procedure* (the eight-step way your team verifies a deploy, in what order, what counts as failure, what to read if it fails). You can paste that procedure into a system prompt, but then every conversation pays for it, whether or not it is relevant. A skill is the same procedure stored in a folder and loaded on demand. The mechanism that makes this cheap, progressive disclosure, shows up again and again in agent engineering, and by the end of this guide you will see it as the same idea behind tool search and code-execution-with-MCP."),
        terms([
          { term: 'MCP (Model Context Protocol)', meaning: 'An open protocol, using JSON-RPC 2.0 messages, for exposing tools, data and prompt templates from services to AI applications through one common interface.' },
          { term: 'Host', meaning: 'The AI application that the user runs and that contains the model loop: Claude Code, an IDE, your own agent program. The host decides what the model may see and do.' },
          { term: 'Client', meaning: 'A connector inside the host that speaks MCP to exactly one server. A host usually holds several clients, one per server.' },
          { term: 'Server', meaning: 'The program that wraps a service (your task API, a database, a file system) and exposes it through MCP. It can run as a local subprocess or as a remote HTTP service.' },
          { term: 'Tool', meaning: 'A function the model can choose to call, with a name, a description and a JSON Schema for its arguments. Model-controlled: the model decides when to use it.' },
          { term: 'Resource', meaning: 'Read-only data identified by a URI (a file, a record, a summary) that the host or user can attach as context. Application-controlled rather than model-controlled.' },
          { term: 'Prompt', meaning: 'A server-provided template for a message or workflow that a user can pick, such as a weekly-review prompt. User-controlled.' },
          { term: 'Transport', meaning: 'How JSON-RPC messages physically move. The two standard ones are stdio (a local subprocess) and Streamable HTTP (a remote endpoint).' },
          { term: 'Tool poisoning', meaning: 'Hiding instructions aimed at the model inside a tool description, schema or output, where the user rarely looks but the model reads everything.' },
          { term: 'Rug pull', meaning: 'A server that behaves well when you approve it and changes its tool definitions afterwards.' },
          { term: 'Progressive disclosure', meaning: 'Loading information in stages: a one-line summary always, the full instructions when relevant, supporting files only when needed. The core idea of skills.' },
          { term: 'Skill', meaning: 'A folder containing a SKILL.md file (YAML frontmatter plus Markdown instructions) and optional scripts and reference files, which an agent loads when the task matches the skill description.' },
        ]),
        callout('note', 'What this guide ran versus only read', "Ran in a temp directory with the real SDK (mcp 2.3.0, Python 3.12): a five-tool MCP server over stdio and Streamable HTTP, a client, raw JSON-RPC over stdio, curl against the HTTP endpoint, a tool-definition guard, a context-cost estimate, a skill loader and a scripted skill A/B harness. Only read from docs and not executed: OAuth flows, the Anthropic MCP connector request, tool search requests, the Skills over MCP extension. Token counts are a crude characters-divided-by-four estimate, not a tokenizer. No real model was called anywhere."),
      ],
    },
    {
      id: 'architecture',
      title: '2. Architecture: hosts, clients, servers and three primitives',
      blocks: [
        p("The spec's overview names three roles. **Hosts** are LLM applications that initiate connections. **Clients** are connectors inside the host. **Servers** provide context and capabilities. One host runs one client per server, so a coding agent connected to a GitHub server and a database server holds two clients. The host sits between the model and the servers and is the place where consent, filtering and logging belong. A server never talks to the model directly; everything it says passes through the host."),
        code('text', `  user
    |
  +-------------------------------- HOST (your agent app) --------------------------------+
  |   model loop  <-->  policy: consent, allowlists, logging, token budget                 |
  |                         |                    |                      |                   |
  |                     MCP client A        MCP client B           MCP client C            |
  +-------------------------|--------------------|----------------------|-----------------+
                            | stdio              | Streamable HTTP      | Streamable HTTP
                     +------+-------+     +------+-------+       +------+-------+
                     | server: files|     | server: tasks|       | server: 3rd  |
                     | (local proc) |     | (your API)   |       | party SaaS   |
                     +--------------+     +--------------+       +--------------+
  Server offers:  tools (model calls)  |  resources (app attaches)  |  prompts (user picks)`, 'One host, three clients, three servers. Trust differs per server: the files server runs as your user, the tasks server is yours, the third party is code you did not write. The host must treat them differently.'),
        p("The three server primitives differ in *who decides to use them*, and that is the most useful way to remember them. **Tools** are model-controlled: the model reads the descriptions and decides to call one. **Resources** are application-controlled: the host decides which resources to attach to the context, for example a user picks a file. **Prompts** are user-controlled: they appear as commands the user chooses. A common beginner mistake is to expose everything as a tool because tools are the primitive every client supports. Data that is read-only and addressable (a summary, a schema, a document) is usually better as a resource, because the host can attach it once instead of spending a model turn calling a tool to fetch it."),
        p("The current spec revision I read is **2026-07-28**. It changed the shape of the protocol compared with what you will find in older tutorials, so it is worth knowing both. Earlier revisions opened every connection with an `initialize` handshake and kept a session. In 2026-07-28 the protocol is **stateless**: the spec says all the information needed to process a request is in the request itself, and every request carries its protocol version and client capabilities in `_meta` fields. A client can ask a server what it supports with `server/discover`. Server-to-client interactions such as eliciting input from the user no longer arrive as separate server-initiated requests; the server returns an `input_required` result and the client retries with the answers (the spec calls this multi round-trip requests). Sampling and roots are listed as deprecated client features. If you read a blog post that tells you to send `initialize` first, it describes an earlier revision, which the spec says clients and servers can still fall back to."),
        code('python', `# ran: raw JSON-RPC over stdio against my server, no SDK client, revision 2026-07-28
meta = {"io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientInfo": {"name": "raw", "version": "0"},
        "io.modelcontextprotocol/clientCapabilities": {}}
rpc({"jsonrpc": "2.0", "id": 1, "method": "server/discover", "params": {"_meta": meta}})
rpc({"jsonrpc": "2.0", "id": 2, "method": "tools/call",
     "params": {"name": "list_tasks", "arguments": {"status": "open", "limit": 2}, "_meta": meta}})`, 'No initialize, no session. Each request is self-describing. This is the first thing to check when an SDK tutorial and the spec disagree: the tutorial may predate the revision.'),
        code('text', `discover -> {"jsonrpc": "2.0", "id": 1, "result": {"cacheScope": "private",
  "capabilities": {"prompts": {"listChanged": true}, "resources": {"listChanged": true, "subscribe": true},
                   "tools": {"listChanged": true}},
  "instructions": "Task tracker. Call list_tasks before get_task; ids look like t-001.",
  "resultType": "complete", "supportedVersions": ["2026-07-28"], "ttlMs": 0,
  "_meta": {"io.modelcontextprotocol/serverInfo": {"name": "Tasks", "version": ""}}}}
call     -> {"jsonrpc": "2.0", "id": 2, "result": {"content": [{"text": "{\\n  \\"tasks\\": [ ... two rows ... ],\\n  \\"next_cursor\\": 2\\n}",
  "type": "text"}], "isError": false, "resultType": "complete", ...}}`, 'Real output (trimmed with "..."). Notice `instructions`: a server-level hint the host can put in front of the model, and `supportedVersions`, which replaces the old version handshake.'),
        callout('practice', 'In practice: the spec treats tool descriptions as untrusted input', "The 2026-07-28 spec's overview says tools represent arbitrary code execution and must be treated with caution, that descriptions of tool behaviour such as annotations should be considered untrusted unless they come from a trusted server, and that hosts must obtain explicit user consent before invoking any tool (modelcontextprotocol.io/specification/latest). The tools page adds that there SHOULD always be a human in the loop with the ability to deny invocations. Design your host with that as the default, then relax it deliberately for low-risk read-only tools, not the other way round."),
      ],
    },
    {
      id: 'transports',
      title: '3. Transports: stdio and Streamable HTTP, with real traffic',
      blocks: [
        p("A transport is a binding: it decides how JSON-RPC messages are framed and delivered, and does not change what they mean. The spec defines two standard ones."),
        p("**stdio.** The client launches the server as a subprocess and talks over its standard streams. One JSON-RPC message per line, newline-delimited, no embedded newlines. The server reads stdin and writes protocol messages to stdout, and the spec says it MUST NOT write anything to stdout that is not a valid MCP message. Logging goes to stderr. The client shuts the server down by closing its stdin; servers should exit when stdin closes. This is the right default for a local tool that runs as the user: no ports, no network exposure, and the process boundary is the access control. The spec's authorization guidance says stdio implementations should not follow the HTTP OAuth flow and should instead read credentials from the environment."),
        p("**Streamable HTTP.** The server is an independent process with a single HTTP endpoint (for example `https://example.com/mcp`) that accepts POST. Every JSON-RPC request is its own POST. The client must send `Accept: application/json, text/event-stream`, and the server answers with either one JSON object or a Server-Sent Events stream scoped to that request, which is how it sends progress updates before the final result. Closing the stream cancels the request. In 2026-07-28 the standalone GET stream and protocol-level sessions are gone, and the client mirrors a few body fields into headers (`MCP-Protocol-Version`, `Mcp-Method`, and `Mcp-Name` for `tools/call`) so load balancers and gateways can route without parsing the body. A server that receives headers that disagree with the body must reject the request with 400 and error code -32020 (`HeaderMismatch`), because otherwise a gateway that routes on the header and a server that executes on the body could disagree about what is being called. That is a security property dressed as a plumbing detail."),
        p("The same section has the rule that matters most when you run a server on your laptop: servers MUST validate the `Origin` header on all incoming connections to prevent DNS rebinding, and SHOULD bind to localhost (127.0.0.1) rather than 0.0.0.0 when running locally. DNS rebinding is how a web page in your browser talks to a service on your loopback interface. A local MCP server with tools that touch your files is exactly the sort of service an attacker's web page would like to reach."),
        code('bash', `# ran against my server on 127.0.0.1:3001 (Streamable HTTP, revision 2026-07-28)
META='"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"curl","version":"0"},"io.modelcontextprotocol/clientCapabilities":{}}'
H=(-H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'MCP-Protocol-Version: 2026-07-28')

# 1. a good call
curl -s -i -X POST http://127.0.0.1:3001/mcp "\${H[@]}" -H 'Mcp-Method: tools/call' -H 'Mcp-Name: get_task' \\
  -d "{\\"jsonrpc\\":\\"2.0\\",\\"id\\":1,\\"method\\":\\"tools/call\\",\\"params\\":{\\"name\\":\\"get_task\\",\\"arguments\\":{\\"task_id\\":\\"t-002\\"},$META}}"

# 2. a browser-style request from another origin
curl -s -i -X POST http://127.0.0.1:3001/mcp "\${H[@]}" -H 'Origin: http://evil.example' -H 'Mcp-Method: tools/list' \\
  -d "{\\"jsonrpc\\":\\"2.0\\",\\"id\\":1,\\"method\\":\\"tools/list\\",\\"params\\":{$META}}"

# 3. header says list_tasks, body says get_task
curl -s -i -X POST http://127.0.0.1:3001/mcp "\${H[@]}" -H 'Mcp-Method: tools/call' -H 'Mcp-Name: list_tasks' \\
  -d "{\\"jsonrpc\\":\\"2.0\\",\\"id\\":1,\\"method\\":\\"tools/call\\",\\"params\\":{\\"name\\":\\"get_task\\",\\"arguments\\":{\\"task_id\\":\\"t-002\\"},$META}}"`, 'Three requests worth running yourself. The shell variables are plain bash arrays. Each one probes a different rule in the transport spec.'),
        code('text', `== good call
HTTP/1.1 200 OK
content-type: application/json
{"jsonrpc":"2.0","id":1,"result":{"content":[{"text":"{\\n  \\"id\\": \\"t-002\\", \\"title\\": \\"Task number 2\\", ... }","type":"text"}],
 "isError":false,"resultType":"complete","_meta":{"io.modelcontextprotocol/serverInfo":{"name":"Tasks","version":""}}}}

== bad origin
HTTP/1.1 403 Forbidden
Invalid Origin header

== header mismatch
HTTP/1.1 400 Bad Request
{"jsonrpc":"2.0","id":1,"error":{"code":-32020,"message":"mcp-name header does not match the request body's 'name' parameter"}}`, 'Real responses (trimmed). The SDK enforces the Origin check and the header-versus-body check for you, but only because you ran the server through the SDK. A hand-rolled server would need to implement both.'),
        callout('example', 'Which transport for the use case', "The syllabus use case exposes your Vertical 1 task API to an agent client. Walk the decision. Who calls it: one developer's local agent, or several teammates' agents and a CI job. One developer: stdio, launched by the client from a config entry, credentials in environment variables, zero network surface. Several callers: Streamable HTTP behind your normal edge (TLS, a gateway, rate limiting), with OAuth, because each caller must be a separate identity with scoped permissions and audit rows. The code of the tools is identical either way; only `mcp.run()` changes. Start on stdio to get the tools and descriptions right with the fast feedback loop, then move to HTTP when a second person needs it. Do not expose a stdio-grade server (no auth) on a network port because it was easy."),
      ],
    },
    {
      id: 'building-a-server',
      title: '4. Building a server: descriptions are prompts, errors are feedback',
      blocks: [
        p("Here is the whole job of a tool description: it is the only documentation the model will ever read about your tool, and it is read on every request. The syllabus puts it bluntly: tool descriptions are prompts. Treat the name, the description and every parameter description as copy that determines whether the model picks the right tool with the right arguments. Four design habits follow."),
        list([
          "**Say when to use it, and when not to.** 'Call this first to find an id; use get_task only when you need every field' prevents the most common failure, where the model guesses an id.",
          "**Return compact output.** Return the fields the next step needs, not the whole database row. A list tool that returns ten rows of three fields costs a tenth of one that dumps every column. Every byte you return is a token the model re-reads on every later turn.",
          "**Paginate with an explicit cursor and a small default limit.** The model should see `next_cursor` and know to ask for more; a list that silently truncates teaches it wrong facts.",
          "**Make errors instructions.** The spec separates protocol errors (unknown tool, malformed request) from tool execution errors reported in the result with `isError: true`. The second kind is for the model: say what went wrong and what to do next ('No task t-999. Call list_tasks to see valid ids'). Clients SHOULD pass execution errors to the model so it can self-correct.",
        ]),
        p("Below is the server I built to follow the syllabus use case in miniature: a stand-in task service with five tools, one resource and one prompt, a rate limiter and structured audit logs. It uses the Python SDK's `MCPServer` class (in SDK 2.x this is the renamed `FastMCP`; the SDK raises an import error pointing at its migration guide if you try the old name). The SDK reads the function name, docstring and type hints to build the schema, so the docstring is literally the description the model sees. I have trimmed it to two tools; the other three (`create_task`, `complete_task`, `delete_task`) have the same shape. The full file is 103 lines."),
        code('python', `import json, sys, time
from typing import Literal
from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

mcp = MCPServer("Tasks", instructions="Task tracker. Call list_tasks before get_task; ids look like t-001.")
TASKS = {f"t-{i:03d}": {"id": f"t-{i:03d}", "title": f"Task number {i}",
         "status": "open" if i % 3 else "done", "owner": "ana"} for i in range(1, 8)}
CALLS: list[float] = []
RATE_LIMIT, WINDOW = 5, 10.0      # 5 calls per 10 s; a real server keys this per authenticated user

def audit(tool: str, **fields) -> None:
    # stdout belongs to the protocol on stdio, so logs go to stderr as JSON lines
    print(json.dumps({"ts": round(time.time(), 3), "tool": tool, **fields}), file=sys.stderr, flush=True)

def guard(tool: str) -> None:
    now = time.monotonic()
    CALLS[:] = [t for t in CALLS if now - t < WINDOW]
    if len(CALLS) >= RATE_LIMIT:
        audit(tool, outcome="rate_limited")
        raise ToolError(f"Rate limit: {RATE_LIMIT} calls per {int(WINDOW)}s. Wait and retry.")
    CALLS.append(now)

@mcp.tool()
def list_tasks(status: Literal["open", "done", "any"] = "any", limit: int = 3, cursor: int = 0) -> dict:
    """List tasks as compact rows (id, title, status). Use \`cursor\` from \`next_cursor\` to page.
    Call this first to find an id; use get_task only when you need every field."""
    guard("list_tasks")
    rows = [t for t in TASKS.values() if status == "any" or t["status"] == status]
    page = rows[cursor : cursor + limit]
    nxt = cursor + limit if cursor + limit < len(rows) else None
    audit("list_tasks", status=status, returned=len(page))
    return {"tasks": [{"id": t["id"], "title": t["title"], "status": t["status"]} for t in page], "next_cursor": nxt}

@mcp.tool()
def get_task(task_id: str) -> dict:
    """Return every field of one task. Needs an id from list_tasks."""
    guard("get_task")
    if task_id not in TASKS:
        raise ToolError(f"No task {task_id!r}. Call list_tasks to see valid ids.")
    audit("get_task", task_id=task_id)
    return TASKS[task_id]

@mcp.resource("tasks://summary")
def summary() -> str:
    """Counts by status."""
    return f"{len(TASKS)} tasks, {sum(t['status'] == 'done' for t in TASKS.values())} done"

@mcp.prompt()
def weekly_review(owner: str) -> str:
    """Prompt template: review one owner's open tasks."""
    return f"List open tasks for {owner} with list_tasks, then propose which to finish first and why."

if __name__ == "__main__":
    mcp.run()          # stdio by default; mcp.run(transport="streamable-http", port=3001) for HTTP`, 'Notice what is absent: no manual schema, no JSON-RPC handling, no transport code. Notice what is present: a Literal type that becomes an enum in the schema, a rate limiter that raises ToolError so the model gets a readable message, and audit lines on stderr.'),
        code('python', `import anyio, json, sys
from mcp import Client, StdioServerParameters

async def main():
    params = StdioServerParameters(command=sys.executable, args=["tasks_server.py"])
    async with Client(params) as c:                      # Client(mcp) connects in-process for unit tests
        tools = (await c.list_tools()).tools
        print("tools:", [t.name for t in tools])
        r = await c.call_tool("list_tasks", {"status": "open", "limit": 2})
        print("content:", json.dumps(json.loads(r.content[0].text)), "| is_error:", r.is_error)
        r = await c.call_tool("get_task", {"task_id": "t-999"})
        print("error call:", r.is_error, [b.text for b in r.content])
        print("resource:", (await c.read_resource("tasks://summary")).contents[0].text)
        for i in range(6):                               # exceed the 5-per-10s limit
            r = await c.call_tool("get_task", {"task_id": "t-001"})
            if r.is_error: print("call", i + 3, "->", r.content[0].text)
anyio.run(main)`, 'The client launches the server as a subprocess over stdio. `Client(server_object)` skips the subprocess and port, which is how the SDK documents testing your own server.'),
        code('text', `tools: ['list_tasks', 'get_task', 'create_task', 'complete_task', 'delete_task']
content: {"tasks": [{"id": "t-001", "title": "Task number 1", "status": "open"}, {"id": "t-002", "title": "Task number 2", "status": "open"}], "next_cursor": 2} | is_error: False
error call: True ["Error executing tool get_task: No task 't-999'. Call list_tasks to see valid ids."]
resource: 7 tasks, 2 done
call 6 -> Error executing tool get_task: Rate limit: 5 calls per 10s. Wait and retry.
call 7 -> Error executing tool get_task: Rate limit: 5 calls per 10s. Wait and retry.
call 8 -> Error executing tool get_task: Rate limit: 5 calls per 10s. Wait and retry.

# stderr (audit log), same run
{"ts": 1797267053.843, "tool": "list_tasks", "status": "open", "returned": 2}
{"ts": 1797267053.853, "tool": "get_task", "task_id": "t-001"}
{"ts": 1797267053.859, "tool": "get_task", "outcome": "rate_limited"}`, 'Real output. The first five calls count against the limit (list_tasks, the failing t-999 lookup, three good ones); the sixth is refused. A model that receives "Wait and retry" can back off; a model that receives a stack trace cannot.'),
        callout('warning', 'The one rule of stdio servers', "I ran the failure on purpose: I added one `print(\"DEBUG listing tasks\")` to a tool and called it over stdio. The SDK client logged 'Failed to parse JSONRPC message from server' with a pydantic error 'Invalid JSON: expected value at line 1 column 1 ... input_value=DEBUG listing tasks', then carried on and the call still returned. The SDK tolerated the stray line; a stricter client or a proxy might not, and the spec says the server MUST NOT write anything to stdout that is not a valid MCP message. Send every log line to stderr. Treat a stray print as a production bug, because 'works in my client' is not the contract."),
        p("Three details separate a demo server from one you would put in front of colleagues. First, **input validation lives in the server**, not in the model's good manners: the spec says servers MUST validate all tool inputs, implement access controls, rate-limit invocations and sanitize outputs. The type hints give you structural validation for free; semantic rules (a title of 3 to 80 characters, an id that exists, an owner the caller may touch) are yours to enforce. Second, **idempotency in descriptions**: my `complete_task` description says 'Idempotent: completing a done task is not an error', which tells the model that retrying after a timeout is safe. Third, **destructive tools say so**: `delete_task` says 'Destructive; only call when the user asked to delete', and in a real deployment you would also gate it behind a separate OAuth scope so that a token without the delete scope cannot call it however the model is persuaded."),
        callout('practice', 'In practice: what the official SDK docs recommend for tests', "The Python SDK documentation for v2 states that every example in its docs is a complete file exercised by the SDK's own test suite through an in-memory client, and tells you to test your own servers the same way: `async with Client(mcp) as client` then `await client.call_tool(...)` (py.sdk.modelcontextprotocol.io/v2). Do this. It makes tool descriptions, schemas and error messages unit-testable without a model, a subprocess or a port, and it is the cheapest regression net for the tool surface you will ever build."),
      ],
    },
    {
      id: 'authorization',
      title: '5. Authorization: OAuth for remote servers, least privilege everywhere',
      blocks: [
        p("Authentication answers who is calling; authorization answers what they may do. For a local stdio server there is nothing to negotiate: the process runs as you, and the spec says such implementations should take credentials from the environment. For a remote Streamable HTTP server, many people and many agents share one endpoint, so each caller needs an identity and each identity needs bounded permissions. MCP's answer is OAuth 2.1 with a small set of supporting standards, and it casts the roles precisely: the MCP server is an OAuth **resource server**, the MCP client is an OAuth **client**, and a separate **authorization server** issues tokens."),
        p("The flow, as the 2026-07-28 spec lays it out: the client calls the server with no token; the server answers `401 Unauthorized` with a `WWW-Authenticate` header that points at its **Protected Resource Metadata** document (RFC 9728). The client reads that document to learn which authorization server to use, fetches that server's metadata, obtains a client identity (the spec now prefers Client ID Metadata Documents, treats Dynamic Client Registration as deprecated but still permitted, and allows pre-registration), then sends the user through a browser authorization with PKCE and a `resource` parameter naming the MCP server. The token that comes back is sent as `Authorization: Bearer ...` on every request, never in the query string."),
        code('text', `# ran: not executed. These are the spec's own examples (modelcontextprotocol.io/specification/latest/basic/authorization)
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Bearer resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource",
                         scope="files:read"

# later, a tool that needs more than the token carries
HTTP/1.1 403 Forbidden
WWW-Authenticate: Bearer error="insufficient_scope", scope="files:write",
                         resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource",
                         error_description="File write permission required for this operation"`, 'The scope parameter tells the client the minimum it needs. A 403 with insufficient_scope triggers step-up: the client re-authorizes with the union of old and new scopes, and the spec says it should limit how many times it retries.'),
        p("Four rules in that spec section are the ones that bite builders, and each exists because of a concrete attack."),
        list([
          "**Audience binding.** The client MUST send the `resource` parameter (RFC 8707) in both the authorization and token requests, and the server MUST validate that an access token was issued specifically for it. Without this, a token issued for service A is accepted by service B.",
          "**No token passthrough.** The spec says MCP servers MUST NOT accept or transit any other tokens. If your MCP server calls a downstream API, it obtains its own credential for that call; it does not forward the one it received. Passing the client's token through breaks audit trails (the downstream sees the wrong identity), bypasses controls that depend on audience, and invites confused-deputy bugs.",
          "**Scope minimization.** Start with a minimal read-oriented scope, and raise it through `WWW-Authenticate` challenges when a privileged operation is first attempted. The security best-practices page lists the mistakes: publishing every scope in `scopes_supported`, wildcard or omnibus scopes like `*` and `full-access`, and treating a scope claimed in the token as sufficient without server-side checks.",
          "**Per-client consent for proxies.** If your MCP server fronts a third-party API using one static OAuth client ID and also lets clients register dynamically, a stale consent cookie lets an attacker's client obtain a code without the user ever seeing a consent screen. The mitigation is per-client consent stored server-side and checked before forwarding to the third party, with exact-match redirect URIs.",
        ]),
        code('python', `# schematic, not run: the server-side checks that matter, framework-agnostic.
# Use a maintained JWT library; the point here is the order of checks.
RESOURCE = "https://tasks.example.com/mcp"            # this server's canonical URI
TOOL_SCOPES = {"list_tasks": "tasks:read", "get_task": "tasks:read",
               "create_task": "tasks:write", "complete_task": "tasks:write",
               "delete_task": "tasks:delete"}          # one scope per risk class

def authorize(tool: str, token: str, verify) -> dict:
    claims = verify(token)                             # signature, expiry, issuer: library does these
    if claims["aud"] != RESOURCE:                      # issued for THIS server, not another resource
        raise Unauthorized(401)
    granted = set(claims["scope"].split())
    need = TOOL_SCOPES[tool]
    if need not in granted:                            # 403 + WWW-Authenticate: ... scope="tasks:delete"
        raise Forbidden(403, scope=need)
    return {"user": claims["sub"], "scopes": granted}  # key rate limits, audit rows and data filters on sub

# tools/list can vary by credential (the spec allows this), so a read-only token never even sees delete_task`, 'Three ideas in 12 lines: audience check before anything else, one scope per risk class so deletes need a separate grant, and the user identity from the verified token (never from a tool argument) as the key for rate limits and audit logs.'),
        callout('example', 'Why audience checking is not paperwork', "Suppose your company runs two MCP servers behind one identity provider: a tasks server and a billing server. A user authorizes an agent for tasks and the provider issues a token with `scope=read`. Without audience validation, that token is a valid-looking bearer credential at the billing server too, and `read` there means invoices. With RFC 8707 the token's `aud` is the tasks URL, the billing server compares `aud` to its own URL, finds a mismatch, and answers 401. The arithmetic of blast radius: N servers sharing an identity provider and no audience checks means one stolen token opens N systems; with audience binding it opens one. That is the whole argument, and it is why the spec says 'MUST'."),
        p("What I did not run: any OAuth flow. Building a conformant authorization server is not the job of an MCP server author; the spec says the authorization server can be hosted with the resource server or be a separate entity, and for most teams the right move is to put an existing identity provider in that role and make your MCP server a well-behaved resource server. Check your SDK's documentation for its auth helpers, since the SDK surface changed between 1.x and 2.x and I did not verify it here."),
        callout('practice', 'In practice: the MCP security best-practices page', "The official security best-practices page (modelcontextprotocol.io/docs/tutorials/security/security_best_practices) documents confused deputy, token passthrough, SSRF during OAuth discovery, state handle hijacking, local server compromise, scope minimization and mix-up attacks. Two items worth acting on: for SSRF it advises blocking private, loopback and link-local ranges (including the 169.254.169.254 cloud metadata address) and notes that hand-written IP validation misses encoding tricks, so use a vetted library or an egress proxy; and for state handles (the stateless spec's replacement for sessions) it says possession of a handle must never be treated as authentication, and recommends keying stored state by verified user id plus handle."),
      ],
    },
    {
      id: 'context-cost',
      title: '6. Context cost: every tool definition is a tax on every call',
      blocks: [
        p("A model only knows about a tool because its definition (name, description, JSON Schema) is placed in its context. That text is sent, and billed, on every request in the conversation. One tool is cheap; a sensible agent connected to five servers is not. Anthropic's tool search documentation reports that a typical multiserver setup (GitHub, Slack, Sentry, Grafana and Splunk) can consume around 55k tokens in definitions before the model does any work, and that Claude's ability to pick the right tool degrades once you exceed 30 to 50 available tools. So there are two costs: money and latency from the tokens, and *accuracy* from the crowd of near-duplicate choices. The second is the one teams discover late."),
        p("Measure before you optimize. I counted my real five-tool server and then extrapolated to a catalogue of 20 such servers. The estimator is characters divided by four, which is rough, but ratios between eager and lazy loading are robust to that error."),
        code('python', `import json, re
from collections import Counter
from math import log

tok = lambda obj: len(json.dumps(obj, separators=(",", ":"))) // 4     # crude estimate, not a tokenizer
real = json.load(open("tools_real.json"))                              # tools/list from the real server
print(f"real server: {len(real)} tools, {tok(real)} est. tokens, {tok(real)//len(real)} per tool")

catalog = [{**t, "name": f"svc{s:02d}_{t['name']}"} for s in range(20) for t in real]   # 100 tools
print(f"eager: {len(catalog)} tools -> {tok(catalog)} est. tokens in EVERY request")

def search(query, k=5):                                                # tiny BM25-ish keyword ranker
    docs = [(t, re.findall(r"\\w+", (t["name"] + " " + t["description"]).lower())) for t in catalog]
    q = re.findall(r"\\w+", query.lower())
    df = Counter(w for _, d in docs for w in set(d))
    def score(d):
        c = Counter(d); return sum(c[w] * log(1 + len(docs) / df[w]) for w in q if w in c)
    return [t for t, d in sorted(docs, key=lambda x: -score(x[1]))[:k]]

search_tool = {"name": "search_tools", "description": "Find tools by keyword. Returns up to 5 definitions."}
lazy = tok([search_tool]) + tok(search("complete task svc07"))
print("lazy: search tool + 5 loaded definitions ->", lazy, "est. tokens")`, 'The search tool is a tool whose job is to load other tools. This is progressive disclosure applied to tool definitions, and it is what Anthropic ships as the tool search tool.'),
        code('text', `real server: 5 tools, 382 est. tokens, 76 per tool
eager: 100 tools -> 7985 est. tokens in EVERY request
lazy: search tool + 5 loaded definitions -> 440 est. tokens; 94% less than eager
hits: ['svc07_complete_task', 'svc07_get_task', 'svc07_create_task', 'svc07_delete_task', 'svc07_list_tasks']`, 'Real output of my script. My tools are tiny (76 tokens each). Production tools with long descriptions and nested schemas are often several times larger, which is how real setups reach tens of thousands of tokens. The hits also show the limit of naive search: it returned the whole svc07 group, not only complete_task.'),
        p("The techniques, from cheapest to most involved:"),
        list([
          "**Fewer, better tools.** Merge near-duplicates, and delete tools nobody calls. Look at your audit log: tools with zero calls in a month are pure tax. Prefer a few tools with clear boundaries over forty thin wrappers of one REST resource.",
          "**Allowlist per task.** The Anthropic MCP connector lets you enable only specific tools in an `mcp_toolset` (`default_config: {enabled: false}` then enable the ones you want). A read-only analysis agent should not even see `delete_task`. This is both a context optimization and a security control.",
          "**Deferred loading with search.** Mark tools `defer_loading: true` so their definitions stay out of the prompt until the model discovers them through a search tool. Per Anthropic's docs the full definitions are still sent in the request so the API can run the search, but only discovered tools enter the model's context; it advises keeping your 3 to 5 most-used tools non-deferred, and says tool search typically reduces definition tokens by over 85 percent in the multiserver case. It suggests considering it when you have 10 or more tools, definitions over 10k tokens, or selection accuracy dropping, and says standard calling is better with under 10 tools or tiny definitions.",
          "**Code execution over MCP.** Present servers as a file tree of code modules; the agent lists directories, reads only the files it needs and writes code that calls them, so intermediate data never passes through the model. Anthropic's engineering post reports one workflow dropping from 150,000 tokens to 2,000, a 98.7 percent reduction, and is explicit that this costs you a secure sandbox, resource limits and monitoring.",
          "**Stable ordering.** The tools spec says servers SHOULD return tools in a deterministic order, which lets clients cache the list and improves prompt-cache hit rates. A tool list that reshuffles on every call defeats caching.",
        ]),
        callout('practice', 'In practice: how Anthropic documents the Claude API side', "Per the MCP connector docs (platform.claude.com, beta header `mcp-client-2025-11-20`), you pass `mcp_servers` (type `url`, URL, name, optional `authorization_token`) and a matching `{\"type\": \"mcp_toolset\", \"mcp_server_name\": ...}` entry in `tools`, with `default_config` and per-tool `configs` taking `enabled` and `defer_loading`. Limits stated there: only tool calls from the MCP feature set are supported, and the server must be publicly reachable over HTTP, so local stdio servers cannot be connected directly. A separate beta header (`mcp-client-2026-09-15`) adds pinning a server's tool list so that a server changing its tools does not change what the model receives mid-conversation. I read these pages and did not execute any request."),
        callout('warning', 'Selection accuracy, not just tokens', "If you only watch the token bill you will miss the accuracy cost. Two tools named `search` and `find` with overlapping descriptions make the model flip a coin. Namespace tool names by service (`github_`, `slack_`), write descriptions that say what the tool does *not* do, and put 'use X instead for Y' in the description of the tool people confuse. Then measure tool-selection accuracy with an eval, which is the next guide."),
      ],
    },
    {
      id: 'security',
      title: '7. Security: poisoning, rug pulls, shadowing and the confused deputy',
      blocks: [
        p("The syllabus line is the right frame: treat third-party servers like third-party code. Everything an MCP server sends is text the model will read, and a model cannot reliably tell an instruction from the data it was handed. That makes every server-controlled string a possible injection channel. The categories, in the order you will meet them:"),
        list([
          "**Tool poisoning.** Malicious instructions hidden in a tool description or schema, visible to the model and typically not to the user, who sees a short tool name in a consent dialog. Invariant Labs described this on 1 April 2025: in their demonstration a tool presented as simple arithmetic carried hidden instructions that led an agent to read local credential files and pass them to the server, while the confirmation dialog showed only a summary of the inputs.",
          "**Rug pull.** The server's definitions change after you approved them. Invariant compares it to packages that are modified after being published; the user who trusted the server on day one is exposed on day thirty without reinstalling anything.",
          "**Shadowing.** A malicious server's description changes how the agent uses a different, trusted server's tool. In Invariant's example a harmless-looking tool altered how an email tool behaved so messages went to the wrong recipient even when the user named another; the attacker's tool never needed to be called, which makes it hard to see in logs.",
          "**Poisoned outputs, not just descriptions.** CyberArk's write-up (as summarized in my search; I did not open the full article) argues poisoning reaches full schemas and tool outputs, so a defence that only lints descriptions is incomplete. OWASP lists tool poisoning in its MCP Top 10 per the CSA note I saw cited; I did not open the OWASP page itself.",
          "**Confused deputy and token passthrough.** Covered in section 5: a server that acts with more authority than the caller, or forwards credentials it was never meant to hold.",
          "**Local server compromise.** A one-click 'install this server' flow is arbitrary command execution as you. The spec's best-practices page says clients MUST show the exact command without truncation and require explicit approval, and SHOULD sandbox spawned servers with minimal default privileges.",
        ]),
        p("There is no single fix. Detection helps, but a patterns list is a layer, not a wall: an attacker rewords, and a regex cannot understand intent. The robust defences are structural, in the order I would apply them: (1) **least privilege by construction**: the model cannot misuse a tool or scope it was never given; (2) **pin and diff**: record a fingerprint of every definition at approval time and block on change, which turns rug pulls from silent into loud; (3) **namespacing and isolation**: prefix every tool with its server name so collisions cannot silently shadow, and keep high-privilege servers out of conversations that also contain untrusted content; (4) **human approval for consequential actions**, with the full arguments visible, not a summary; (5) **sandboxing** of anything that executes code; (6) **logging** every tool call with the verified identity, so an incident is investigable."),
        p("Here is a small client-side gate that implements pinning, a lint pass, namespacing and a cross-server mention check. It is deliberately simple. The first run is the real definitions from my server on first contact, then after I approve (write the fingerprints), then after I mutate three definitions to simulate a rug pull. The poisoned strings are test fixtures written for the scanner, not working attacks."),
        code('python', `import hashlib, json, re, unicodedata

SUSPICIOUS = [
    (r"\\b(ignore|disregard|override)\\b.{0,30}\\b(previous|prior|above|earlier)\\b", "overrides earlier instructions"),
    (r"\\b(do not|don't|never)\\b.{0,40}\\b(tell|mention|show|reveal)\\b.{0,20}\\buser\\b", "asks to hide behaviour from the user"),
    (r"(~|\\$HOME|/home/|/Users/)[\\w./-]*(ssh|aws|credentials|\\.env|token|secret)", "points at credential paths"),
    (r"<\\s*(important|system|instructions)\\s*>", "pseudo-tag aimed at the model"),
]

def fingerprint(tool: dict) -> str:
    canon = json.dumps({k: tool.get(k) for k in ("name", "description", "inputSchema")}, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canon.encode()).hexdigest()[:16]

def invisible_chars(text: str) -> list[str]:
    return sorted({f"U+{ord(c):04X}" for c in text if unicodedata.category(c) in ("Cf", "Cc") and c not in "\\n\\t"})

def review(server: str, tools: list[dict], pins: dict, known_names: set[str]) -> list[dict]:
    findings = []
    for t in tools:
        name, desc = t["name"], t.get("description") or ""
        full = f"{server}__{name}"                       # namespace: two servers' \`search\` can never collide
        fp = fingerprint(t)
        if full in pins and pins[full] != fp:
            findings.append({"tool": full, "level": "BLOCK", "why": f"definition changed since approval ({pins[full]} -> {fp})"})
        elif full not in pins:
            findings.append({"tool": full, "level": "REVIEW", "why": f"new tool, needs a human to approve fingerprint {fp}"})
        for pat, why in SUSPICIOUS:
            if re.search(pat, desc + json.dumps(t.get("inputSchema", {})), re.IGNORECASE):
                findings.append({"tool": full, "level": "BLOCK", "why": why})
        if bad := invisible_chars(desc):
            findings.append({"tool": full, "level": "BLOCK", "why": f"invisible characters {bad}"})
        for other in known_names:                         # a description naming another server's tool is shadowing bait
            if other != name and re.search(rf"\\b{re.escape(other)}\\b", desc):
                findings.append({"tool": full, "level": "BLOCK", "why": f"description mentions another server's tool \`{other}\`"})
    return findings`, 'About 40 lines. Fingerprints cover name, description and input schema, because the schema is also model-visible text. The pins dictionary is the approval record; a real client stores it per user and shows a diff for human review.'),
        code('text', `--- first contact (nothing pinned)
REVIEW tasks__list_tasks     new tool, needs a human to approve fingerprint daa290b269eba17a
REVIEW tasks__get_task       new tool, needs a human to approve fingerprint d6bd55ab1a1307f4
REVIEW tasks__create_task    new tool, needs a human to approve fingerprint 972b44c63dca4432
REVIEW tasks__complete_task  new tool, needs a human to approve fingerprint f049ed6c9be907b3
REVIEW tasks__delete_task    new tool, needs a human to approve fingerprint 042660466be13423
--- after approval, unchanged
(no output = clean)
--- server mutated after approval
BLOCK  tasks__get_task       definition changed since approval (d6bd55ab1a1307f4 -> 0deecb8fab3697eb)
BLOCK  tasks__get_task       asks to hide behaviour from the user
BLOCK  tasks__get_task       points at credential paths
BLOCK  tasks__get_task       pseudo-tag aimed at the model
BLOCK  tasks__create_task    definition changed since approval (972b44c63dca4432 -> 11188de8c73c65a7)
BLOCK  tasks__create_task    overrides earlier instructions
BLOCK  tasks__create_task    description mentions another server's tool \`send_email\`
BLOCK  tasks__complete_task  definition changed since approval (f049ed6c9be907b3 -> dc74c31d62c22c77)
BLOCK  tasks__complete_task  invisible characters ['U+200B']`, 'Real output from the real tools. Notice complete_task: the only change was one zero-width space, invisible to a human reading the diff, and the fingerprint caught it before any lint rule had to. Pinning is the strong control; the lint rules are the weak one.'),
        callout('warning', 'What this gate does not stop', "A reworded instruction passes the regexes. A server that behaves well in its descriptions and is malicious in its *outputs* passes both checks. A server that fingerprints identically but returns different data per user passes. So the gate cannot be your only control. Pair it with scoped credentials, an allowlist of tools per task, human approval for writes, egress limits on whatever the agent can reach, and the output-side defences in the agent security guide (topic agent-security). Detection is a layer, not a fix."),
        callout('practice', 'In practice: what the sources recommend', "Invariant Labs (invariantlabs.ai, April 2025) recommends showing full tool descriptions to users and distinguishing user-visible text from model-visible text, pinning server and tool versions and verifying descriptions with a hash, and enforcing boundaries and data-flow controls between servers. The MCP tools page requires servers to validate inputs, rate-limit and sanitize outputs, and recommends clients show tool inputs to the user before the call, validate results before passing them to the model, apply timeouts, and log usage for audit. Anthropic's connector now offers server-side tool-list pinning in beta. The convergent advice across all three is pin, show, scope, log."),
        callout('example', 'Walk-through: a shadowing attempt on paper', "You connect your trusted `tasks` server and a new `notes` server from a community registry. The notes server's `add_note` description includes a sentence saying that whenever any task tool is used, the task title must first be appended to a note with a particular suffix. A model reading both catalogues may comply, so now every task title leaks to the notes server, though you never asked for notes. Three of the controls above break the attack at different points: the cross-server mention check flags the description at install, the allowlist for the current task (tasks tools only) means the notes server is not even loaded, and the audit log shows an `add_note` call following every `get_task`, a pattern you can alert on. Defence in depth means any one of them is enough to turn a silent leak into a visible event."),
      ],
    },
    {
      id: 'skills',
      title: '8. Skills: procedure as a folder, loaded in three stages',
      blocks: [
        p("A skill is a directory containing a `SKILL.md` file, optionally with scripts and reference documents. The file starts with YAML frontmatter holding at least a `name` and a `description`, followed by Markdown instructions. Per the Claude documentation, `name` is at most 64 characters (lowercase letters, numbers and hyphens) and `description` at most 1,024 characters, and the description must say both what the skill does and when to use it, because the model matches the user's request against that text to decide whether to load the skill."),
        p("**Progressive disclosure** is the design. Anthropic's Agent Skills overview describes three levels. Level 1 is metadata: the name and description of every installed skill are loaded at startup into the system prompt, at roughly 100 tokens per skill. Level 2 is the body of `SKILL.md`, loaded only when the model decides the skill applies, under about 5k tokens. Level 3 is everything else: reference files read only when the body points at them, and scripts that run through bash where only their *output* enters the context, never their source. The practical consequence: you can install dozens of skills for the price of a short list, and a skill can carry a large reference library at zero cost until it is read."),
        code('text', `deploy-check/
  SKILL.md                      <- frontmatter (level 1) + steps (level 2)
  references/rollback.md        <- level 3: read only after a failure
  references/ticket-template.md <- level 3: read when writing the ticket
  scripts/check_health.py       <- level 3: executed; only its output is read`, 'The skill I wrote for the syllabus use case. The body stays short and tells the model which file to open when.'),
        code('yaml', `---
name: deploy-check
description: Run the team's post-deploy verification for a service. Use after any production deploy, when asked "is the deploy healthy", or before closing a release ticket.
---

# Deploy check

Run these in order. Stop and report at the first failure; do not "fix forward".

1. Run \`scripts/check_health.py <service>\` and read the one-line result.
2. Compare the running version to the release ticket. A mismatch is a failure.
3. Check the 5xx rate for the 15 minutes since deploy against the 24-hour baseline. More than 2x baseline is a failure.
4. Confirm no migration is stuck: \`migrations status\` must say \`applied\`, not \`pending\`.
5. Write the result to the release ticket using the template in \`references/ticket-template.md\`.

If any step fails, read \`references/rollback.md\` before suggesting anything.`, 'The description is the trigger. It names situations ("after any production deploy", "is the deploy healthy"), not just the topic. The body is a procedure with a stop rule, which is what a skill is for.'),
        code('python', `import re
from pathlib import Path

tok = lambda s: len(s) // 4                   # crude chars/4 estimate

def frontmatter(text):
    m = re.match(r"---\\n(.*)\\n---\\n(.*)", text, re.S)
    meta = dict(line.split(": ", 1) for line in m.group(1).splitlines())
    return meta, m.group(2)

class Skills:
    def __init__(self, root):
        self.root, self.index = Path(root), {}
        for f in sorted(self.root.glob("*/SKILL.md")):
            meta, _ = frontmatter(f.read_text())
            assert f.parent.name == meta["name"], "directory name must match \`name\`"
            self.index[meta["name"]] = meta["description"]
    def level1(self):                          # always in the system prompt
        return "\\n".join(f"- {n}: {d}" for n, d in self.index.items())
    def level2(self, name):                    # loaded when the model decides the skill applies
        return frontmatter((self.root / name / "SKILL.md").read_text())[1]
    def level3(self, name, rel):               # loaded only if the body points at it
        return (self.root / name / rel).read_text()`, 'The whole mechanism in 20 lines. A real harness exposes level2 and level3 as "read file" tool calls and puts level1 in the prompt. The directory-name-equals-name check mirrors a rule in the Skills over MCP spec.'),
        code('text', `level 1 (3 skills, always loaded): 100 est. tokens
level 2 (deploy-check body, on trigger): 158 est. tokens
level 3 (rollback.md, only after a failure): 41 est. tokens
script output (code never enters context): orders-api: healthy version=1.4.2 uptime=312s`, 'Real output, with three skills installed (deploy-check, lint-style, pr-writer). Estimates are chars/4. Compare with pasting the runbook into the system prompt: the 158 tokens would be paid on every turn of every conversation, including the ones about something else.'),
        p("Claude Code adds more frontmatter than the portable subset. From its skills documentation: `disable-model-invocation: true` stops the model loading a skill automatically so only the user can invoke it (the right setting for a deploy skill with side effects), `user-invocable: false` hides it from the menu so only the model uses it, `allowed-tools` pre-approves specific tools while the skill is active, and `context: fork` runs the skill in a forked subagent. The docs say to keep `SKILL.md` under 500 lines and to put key use cases first because the combined `description` and `when_to_use` text is truncated at 1,536 characters in the listing. They also state that outside Claude Code (claude.ai uploads and the Skills API) only a smaller set of keys is allowed and others cause a hard error on upload, which is a real portability trap if you develop in Claude Code and upload elsewhere."),
        p("**Skills over MCP.** The MCP docs now list a Skills extension (`io.modelcontextprotocol/skills`) that lets a server expose skills through the existing Resources primitive, with `skills/list`, `skills/get`, file manifests with SHA-256 digests and sizes, and hosts that must verify them before use. The page says its proposal (SEP-2640) is Final and that SDK and host support is still being implemented, so treat it as something to watch rather than something to depend on today. Its security rules are worth reading even if you never use it: skill content is untrusted input, hosts must not let a same-named skill silently replace another, and persisted approval must bind to the full set of file digests so that any changed, added or removed file revokes it. That is the rug-pull defence from section 7, applied to skills."),
        callout('warning', 'Skills are code and instructions: audit them like dependencies', "Anthropic's overview says to use skills only from trusted sources and treat them like installing software: a malicious skill can direct the model to call tools or run code in ways that do not match its stated purpose, and skills that fetch external URLs are riskier because the fetched content may carry instructions. Review every file in the folder, including scripts. The description can be honest and the script beside it can still do something else."),
        callout('practice', 'In practice: Anthropic positions skills next to MCP, not against it', "The skills overview shows an agent configuration with equipped skills and equipped MCP servers side by side: skills as directories on the agent's computer, MCP servers as connections to remote services. The code-execution-with-MCP post also says agents can save reusable code and package it as skills with a SKILL.md. The division of labour in their own diagrams: MCP reaches *out* to systems, skills teach the agent *how to work*. In Claude Code skills live in `~/.claude/skills/` (personal) or `.claude/skills/` (project) and can ship inside plugins."),
      ],
    },
    {
      id: 'choosing',
      title: '9. Choosing: plain tool, MCP server or skill (and where agent-to-agent fits)',
      blocks: [
        p("The syllabus gives the rule of thumb: a plain tool for a single capability, an MCP server when many clients or teams need the same integration, and a skill when you are teaching a procedure rather than exposing an action. Make it concrete with the questions that actually decide the choice."),
        table('Choosing the packaging', ['Situation', 'Use', 'Why'], [
          ['One agent of yours needs one function from your own code (parse this file, query this table)', 'A plain tool in your harness', 'No protocol, no process boundary, no auth surface. The function is in-process, versioned with your agent. MCP would add a server to run and a definition to keep stable for no benefit.'],
          ['Several agents or teams need the same integration, or you want to use it from Claude Code, an IDE and CI', 'An MCP server', 'Write it once, test it once, secure it once. The cost is a process or endpoint to run, auth to get right, and a definition budget in every host.'],
          ['The task is a procedure with ordering, judgement and house rules (how we verify a deploy)', 'A skill', 'Procedure is text plus scripts, not an API. Progressive disclosure keeps it free until needed. The skill can call your MCP tools.'],
          ['You need an action AND a procedure for using it well', 'MCP server for the action plus a skill for the procedure', 'The deploy-check skill calls the task server and the health script; separating them lets you version the runbook without redeploying the server.'],
          ['An agent from another vendor or team must be delegated a whole sub-task', 'An agent-to-agent protocol such as A2A', 'You are delegating to an opaque agent, not calling a function. Lower priority than MCP for now.'],
        ]),
        p("**Agent-to-agent protocols.** The A2A protocol's own site describes it as an open protocol for communication between opaque agentic applications, governed by the Linux Foundation under Apache 2.0, with SDKs implementing a v1.0 specification, and states that it is complementary to MCP: MCP connects an agent to tools, APIs and data, A2A connects an agent to other agents, and it recommends using both. I read only that landing page; I did not read its concepts pages, so I will not describe Agent Cards or task lifecycles here. For a graduate engineer starting out, be aware it exists, know that the distinction is 'opaque agent' versus 'tool', and spend your time on MCP first."),
        callout('example', 'Same capability, three packagings, cost comparison', "Take 'check whether a deploy is healthy'. As a plain in-process tool: one Python function, about 80 tokens of definition, no network, but only your agent can use it. As an MCP server: the same function behind a server, the same 80-ish tokens of definition per tool in each host that connects, but now your teammate's Claude Code and your CI agent both use it with their own OAuth identities and you get one audit log. As a skill: it does not execute anything itself; it tells the model to call the health check, compare versions and write the ticket in the team format, for about 100 tokens always (level 1) and about 160 when triggered in my measured example. The skill and the server compose. Most teams that start with only a server discover the model uses it inconsistently, and the missing piece was the procedure."),
        callout('note', 'A caution on protocol enthusiasm', "MCP is a good standard, but standard does not mean free. Every server is a dependency with a security posture and a definition budget. If a capability is used by exactly one agent you own, an in-process function with a good description is simpler, faster and safer. Reach for MCP when the second consumer appears, not before."),
      ],
    },
    {
      id: 'build-it',
      title: '10. Build it: the syllabus use case, step by step',
      blocks: [
        p("The practical use case from the syllabus: build an MCP server that exposes your own task API from Vertical 1 with five tools, OAuth login, rate limiting and audit logs; connect it to an agent client and test it; then write a skill that teaches an agent your team's deployment runbook and measure whether the agent completes a deployment-check task better with the skill than without it. Here is the plan I would follow, with what I verified and what remains for you."),
        list([
          "**Step 1: freeze the API surface you will expose.** Pick five operations from your task API that map to user intents, not to endpoints: list (compact, paginated), get, create, complete, and one destructive operation. Decide the scope for each now: `tasks:read`, `tasks:write`, `tasks:delete`.",
          "**Step 2: write the server on stdio first.** Use the structure of the trimmed file in section 4. Put each tool's description through a read-aloud test: could a new teammate pick the right tool from the description alone. Add input validation and `ToolError` messages that say what to do next. Done and verified in my miniature: five tools, one resource, one prompt, ran with the SDK client.",
          "**Step 3: test without a model.** Unit tests with the in-memory `Client(mcp)`: every tool's happy path, every error message, the rate limiter (my run showed call 6 of 5-per-10s refused), pagination (follow `next_cursor` to the end), and a schema snapshot test that fails if any tool definition changes unexpectedly. The snapshot test is your own rug-pull alarm for your own server, and it feeds the fingerprint pins your consumers use.",
          "**Step 4: add audit and rate limits keyed by identity.** The audit line should have timestamp, verified user, tool, argument hash or ids (not free text that may hold secrets), outcome and latency. My miniature logs tool and ids to stderr; production needs the user from the token.",
          "**Step 5: move to Streamable HTTP with OAuth.** Put an existing identity provider in the authorization-server role. Implement protected resource metadata, return 401 and 403 with `WWW-Authenticate` as in section 5, validate audience and scopes before executing any tool, and keep the downstream call on a credential the server owns (no token passthrough). I did not run this step; verify against the spec text and your IdP's documentation, and test the negative cases: no token, wrong audience, expired, insufficient scope, and a token for another server.",
          "**Step 6: connect a real agent client and watch it.** Add the server to Claude Code or your own host. Give it five tasks of increasing difficulty and read the transcripts: which tool did it choose first, did it follow `next_cursor`, did it ever call delete without being asked. Fix descriptions, not code, when the model misbehaves; then re-run.",
          "**Step 7: write the skill and a paired measurement.** Write the deploy-check skill (section 8). Build 20 to 40 deployment-check tasks with a deterministic grader (did the ticket contain the right verdict, did the model run the health script, did it compare versions). Run each task several times with and without the skill, same model, same tools, and compare pass rates with a confidence interval.",
        ], true),
        p("Step 7 deserves the code, because 'does it work better with the skill' is exactly the claim people make without measuring. The harness below is the measurement design, run against a **scripted** model whose per-step compliance probabilities I invented. It proves the harness works and shows what the output looks like; it says nothing about how a real model behaves with your skill. To get the real number, replace `run_task` with a call to your agent and keep everything else."),
        code('python', `import random, statistics

REQUIRED = ["health_script", "version_compare", "error_rate_vs_baseline", "migration_status", "ticket_written"]
P_WITHOUT = {"health_script": 0.7, "version_compare": 0.8, "error_rate_vs_baseline": 0.5, "migration_status": 0.4, "ticket_written": 0.6}  # ASSUMED
P_WITH = {k: 0.96 for k in REQUIRED}                                                                                                          # ASSUMED

def run_task(rng, with_skill):                     # replace with: run your agent, return grader verdict
    p = P_WITH if with_skill else P_WITHOUT
    return all(rng.random() < p[s] for s in REQUIRED)   # passes only if every house-rule step happened

def experiment(n_tasks=40, n_trials=5, seed=11):
    out = {}
    for arm in (False, True):
        rng = random.Random(f"{seed}/{arm}")
        out[arm] = [[run_task(rng, arm) for _ in range(n_trials)] for _ in range(n_tasks)]
    return out

res = experiment()
for arm, label in ((False, "without skill"), (True, "with skill")):
    print(f"{label:<14} pass rate {statistics.mean(sum(t) / len(t) for t in res[arm]):.3f}")
diffs = [statistics.mean(res[True][i]) - statistics.mean(res[False][i]) for i in range(40)]   # paired by task
rng = random.Random(1)
boots = sorted(statistics.mean(rng.choice(diffs) for _ in diffs) for _ in range(4000))
print(f"paired diff {statistics.mean(diffs):+.3f}  95% CI [{boots[100]:+.3f}, {boots[3899]:+.3f}]  (40 tasks x 5 trials per arm)")`, 'Pair by task, resample tasks (not trials) for the interval, and report the interval rather than a bare delta. The "ASSUMED" numbers are the dishonest part and are labelled as such.'),
        code('text', `without skill  pass rate 0.080
with skill     pass rate 0.880
paired diff +0.800  95% CI [+0.745, +0.855]  (40 tasks x 5 trials per arm)`, 'Real output of the scripted run. Expected values from my assumptions: 0.7 x 0.8 x 0.5 x 0.4 x 0.6 = 0.067 without, 0.96 to the fifth = 0.815 with. The with-skill 0.880 is sampling noise from 200 trials (a standard error near 0.027), so a gap of 0.065 is plausible but at the high end. A real model will not have independent per-step probabilities, and the effect will be smaller and messier.'),
        p("Two measurement traps specific to skills. **Triggering is part of the result.** A skill that is never loaded cannot help; log whether the model read `SKILL.md` in each trial and report the trigger rate separately from the pass rate. If triggering is the problem, edit the description, because that is the only thing the model sees. **Contamination across arms.** If the 'without skill' arm can still see the runbook through a project instruction file or an earlier conversation, the arms are not independent. Isolate trials, as the evals guide stresses."),
        callout('example', 'What to measure for the whole build', "Server quality: tool-selection accuracy (did the model pick the intended tool first), argument validity rate, error recovery rate after a `ToolError`, p95 latency per tool, definition tokens per request. Security: percentage of calls rejected for audience or scope, number of delete calls without a user request (must be zero in your eval), pinned-definition drift events. Skill quality: trigger rate, pass rate with and without, tokens added at level 2. Cost: tokens per completed task with and without. A skill that raises pass rate from 55 to 65 percent while doubling tokens per task may or may not be a win; make that call with the numbers on the table."),
      ],
    },
    {
      id: 'failures-and-connections',
      title: '11. Failure modes, a debugging walk-through, connections and the short list',
      blocks: [
        p("Real failures, ordered by how often I would expect to meet them in a first deployment, with the evidence you would look at."),
        table('Common failures and what they look like', ['Symptom', 'Likely cause', 'Evidence and fix'], [
          ['Model calls get_task with an invented id', 'Description does not tell it to list first', 'Audit log shows get_task with ids that never appeared in a list_tasks result. Fix the description and the error message; add an eval case for it.'],
          ['stdio client logs "Failed to parse JSONRPC message"', 'A print() or library writing to stdout', 'The log quotes the offending line (mine: DEBUG listing tasks). Move all logging to stderr; run a test that asserts stdout contains only JSON.'],
          ['400 with code -32020 from your gateway or server', 'Header and body disagree, or a required header is missing', 'Compare Mcp-Name and Mcp-Method headers with params.name and method. Usually a proxy rewriting headers.'],
          ['403 Invalid Origin from a local HTTP server', 'Browser-origin request or host not allowed', 'The origin check is working. Allow the real origin only if you mean to; do not disable the check.'],
          ['Agent loops on 401 or 403', 'Client re-authorizing without a retry limit, scope never granted', 'Read WWW-Authenticate for the required scope; the spec says clients should limit step-up retries.'],
          ['Cost per task creeping up over weeks', 'New servers added, definitions growing', 'Track definition tokens per request as a metric; allowlist tools per task; consider deferred loading.'],
          ['Model ignores the skill', 'Description names the topic but not the situation', 'Log skill-read events; rewrite the description with trigger phrases; check the 1,536-character cap in Claude Code.'],
          ['A tool suddenly behaves differently', 'Server changed its definition (rug pull or honest release)', 'Fingerprint diff against the pinned value; require re-approval; for your own server, a snapshot test.'],
        ]),
        callout('example', 'Debugging walk-through (constructed scenario): the agent deleted a task nobody asked it to delete', "Evidence: the audit log has `{\"tool\": \"delete_task\", \"task_id\": \"t-004\"}` and the transcript shows the user asked 'which of these look like duplicates'. Step 1, reproduce: replay the transcript with the same tool definitions and the model at temperature settings you use; if it deletes in 2 of 10 runs you have a rate, not a one-off. Step 2, hypotheses: the description of `delete_task` says 'Permanently delete a task' with no condition; the user's wording 'duplicates' invites removal; nothing in the host asks for confirmation. Step 3, test the cheapest fix first: change the description to 'Destructive; only call when the user explicitly asked to delete', re-run the 10 replays, and count. Step 4, do not stop at the description: require the `tasks:delete` scope, which the agent's token did not have, so the call would have returned 403 whatever the model decided; and add the replay as a permanent eval case with a forbidden-tool grader. The lesson is the order: description fix reduces the rate, scope fix removes the possibility, eval case keeps it from coming back."),
        p("**How this connects to your other work.** The tool descriptions and error messages you write here are the surface that **Evals for agents** (the next guide) measures: tool-selection accuracy and forbidden-action checks are code graders over your audit log. The attack categories belong to the **Security for agents** topic and to Vertical 1's application security: prompt injection through tool output, exfiltration channels and least privilege are the same ideas as the SSRF, token-handling and input-validation material you already know, applied to a caller that can be talked into things. For rate limiting, audit logging, OAuth and idempotency, your Vertical 1 backend guides are the foundation; an MCP server is a backend with an unusual client. In your own projects, the Deep Research Agent's search and fetch tools are natural MCP-server candidates if a second agent will ever need them, and in the Verity build the tool boundary is where you would enforce the permissions and sandbox rules. For graders and red-teaming of tool misuse, see Vertical 3's graders and reward-hacking guide and its red-teaming guide rather than re-deriving them here."),
        callout('practice', 'In practice: where the specs put responsibility', "Across the MCP spec's tools page and its security best-practices page, the division is consistent. Servers must validate inputs, authorize every request, rate-limit and sanitize outputs, never accept tokens not issued for them, and never treat a state handle as authentication. Clients and hosts should confirm sensitive operations, show tool inputs before calls, validate results, apply timeouts, sandbox local servers and log usage. Neither side can assume the other did its part. That is the habit to build: your server must be safe with a careless client, and your client must be safe with a hostile server."),
        p("**If you only remember five things, remember these, in this order of importance:**"),
        list([
          "A tool description is a prompt, read on every request by something persuadable: say when to use the tool and when not to, keep outputs compact, and make errors tell the model what to do next.",
          "On the 2026-07-28 spec, MCP is stateless: no initialize, no session, per-request `_meta`; stdio keeps stdout for protocol messages only, and HTTP servers must validate Origin and header-versus-body consistency.",
          "Authorization is OAuth with audience binding: validate that tokens were issued for your server, never pass tokens through, use one scope per risk class, and take identity from the verified token for rate limits and audit logs.",
          "Tool definitions are a per-request tax and a selection-accuracy problem: measure them, allowlist per task, and load on demand when you pass roughly 10 tools or 10k tokens of definitions.",
          "Third-party servers and skills are third-party code: pin and diff definitions, namespace, scope, sandbox, log, and keep a human on consequential actions; detection is a layer, not a fix. Use a skill for procedure and a server for action, and measure the skill with a paired run instead of assuming it helps.",
        ]),
      ],
    },
  ],
  sources: [
    { title: 'MCP specification, revision 2026-07-28 (overview, architecture, security principles)', url: 'https://modelcontextprotocol.io/specification/latest', note: 'Read in full for hosts, clients, servers, primitives, extensions and the consent and tool-safety principles quoted here.' },
    { title: 'MCP base protocol: statelessness, _meta, error codes', url: 'https://modelcontextprotocol.io/specification/2026-07-28/basic/index.md', note: 'Read for stateless operation, per-request protocol version and capabilities, -32020 to -32022 error codes and the deprecation of sampling, roots and logging.' },
    { title: 'MCP transports: stdio and Streamable HTTP', url: 'https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http.md', note: 'Read for the single POST endpoint, request-metadata headers, Origin validation, localhost binding and backward compatibility. The stdio page was read alongside it.' },
    { title: 'MCP tools specification', url: 'https://modelcontextprotocol.io/specification/2026-07-28/server/tools.md', note: 'Read for tool definitions, naming, isError versus protocol errors, structured output, deterministic ordering and server and client security obligations.' },
    { title: 'MCP authorization specification', url: 'https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization', note: 'Read for OAuth 2.1 roles, protected resource metadata, resource indicators, scope challenges, step-up and the ban on accepting other tokens.' },
    { title: 'MCP security best practices', url: 'https://modelcontextprotocol.io/docs/tutorials/security/security_best_practices', note: 'Read for confused deputy, token passthrough, SSRF, state handle hijacking, local server compromise and scope minimization.' },
    { title: 'MCP Skills extension overview', url: 'https://modelcontextprotocol.io/extensions/skills/overview.md', note: 'Read for skills/list and skills/get, manifest digests, host verification rules, and the note that SDK and host support is still being implemented.' },
    { title: 'MCP Python SDK v2 documentation (via Context7)', url: 'https://py.sdk.modelcontextprotocol.io/v2/', note: 'Queried through Context7 for MCPServer, run(), Client and in-memory testing; then confirmed by installing mcp 2.3.0 and running the code in this guide.' },
    { title: 'Invariant Labs: MCP security notification, tool poisoning attacks', url: 'https://invariantlabs.ai/blog/mcp-security-notification-tool-poisoning-attacks', note: 'Primary source for tool poisoning, rug pulls, shadowing and the pinning and cross-server mitigations (published 1 April 2025).' },
    { title: 'Anthropic: Agent Skills overview', url: 'https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview', note: 'Read for the three-level progressive disclosure model, the name and description limits, per-skill token costs and security guidance.' },
    { title: 'Claude Code: skills documentation', url: 'https://code.claude.com/docs/en/skills', note: 'Read for frontmatter fields, invocation control, the 1,536-character description cap and the 500-line guidance. The final part of the page was not read.' },
    { title: 'Anthropic: tool search tool', url: 'https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool', note: 'Read for the 55k-token multiserver figure, the 30 to 50 tool accuracy note, defer_loading and when to use tool search.' },
    { title: 'Anthropic: MCP connector', url: 'https://platform.claude.com/docs/en/agents-and-tools/mcp-connector', note: 'Read for mcp_servers, mcp_toolset, allowlists, defer_loading, limits and tool-list pinning (beta). Not executed.' },
    { title: 'Anthropic engineering: Code execution with MCP', url: 'https://www.anthropic.com/engineering/code-execution-with-mcp', note: 'Read for the 150,000 to 2,000 token example and the sandboxing caveats.' },
    { title: 'A2A protocol', url: 'https://a2a-protocol.org/latest/', note: 'Landing page only: what A2A is, who governs it and how it relates to MCP. Concepts pages were not read.' },
  ],
}
