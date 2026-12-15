import type { Block, Guide } from '../guide-schema'

const p = (text: string): Block => ({ type: 'p', text })
const code = (lang: Extract<Block, { type: 'code' }>['lang'], source: string, caption: string): Block => ({ type: 'code', lang, source, caption })
const list = (items: string[], ordered = false): Block => ({ type: 'list', ordered, items })
const table = (caption: string, head: string[], rows: string[][]): Block => ({ type: 'table', caption, head, rows })
const terms = (items: { term: string; meaning: string }[]): Block => ({ type: 'terms', items })
const callout = (tone: 'example' | 'practice' | 'warning' | 'note', title: string, text: string): Block => ({ type: 'callout', tone, title, text })

export const guide: Guide = {
  slug: 'agent-loop-tools',
  readingMinutes: 70,
  intro: "This is the guide to the one topic the roadmap says to learn deeply if you learn only one. An agent is a loop: call a model with the conversation and a list of tools, run whatever tools it asks for, append the results, and repeat until it stops asking or a limit is hit. The loop is about a hundred lines. Everything that makes an agent trustworthy lives in the details around it: what the tools are and how they are described, what they return, how the loop stops, what a person must approve, and how you see what happened.\n\nThe guide builds that loop from scratch, with no framework, in Python. It has four tools (web search, read file, read-only SQL, calculator), a step limit, a token budget, a wall-clock limit, loop detection, an approval gate for write tools, parallel execution of independent reads, and a JSON step log. It runs against a scripted fake model, so you can run every scenario without an API key and read the real output. The scripted model only replays turns I wrote, so what the runs prove is the loop, the tools, the budgets and the logs, not how any real model behaves.\n\nAround the build it covers the decision that comes first: workflow or agent, and the five patterns that cover most of the workflow side. It then spends its depth on tool design, where most of the leverage is, with before and after definitions and measured result sizes, on read versus write risk, on parallel tool calls and on human-in-the-loop. It finishes with how provider SDKs and frameworks wrap the same loop, and a protocol for the syllabus's comparison exercise.",
  sections: [
    {
      id: 'where-it-sits',
      title: "1. Why this is the foundation, and where it sits in Agent = Model + Harness",
      blocks: [
        p("The roadmap tags this topic **Highest** and says every other topic sits on it. The reason is structural. In **Agent = Model + Harness**, the loop is the harness's skeleton. Context engineering is about what goes into the messages the loop accumulates. Evals score what the loop did. Security constrains which tools the loop may call. Durable orchestration makes the loop survive a crash. If you cannot read and write the loop, you cannot reason about any of those."),
        p("There is also a practical argument for building it once by hand. Anthropic's 'Building effective agents' recommends starting with the model APIs directly, because many patterns take only a few lines, and warns that frameworks can add layers that obscure the underlying prompts and responses and make debugging harder. If you do use one, they say, make sure you understand the code underneath. You cannot understand what a framework hides until you have written the thing it hides."),
        terms([{ term: "Agent loop", meaning: "Call the model, run the tools it requests, append the results, call again, until it answers without a tool request or a limit stops it." }, { term: "Tool call", meaning: "The model's request to run one named function with JSON arguments. The model never executes anything; your code does." }, { term: "Tool result", meaning: "The text your code sends back for a tool call, matched to the request by id. Errors are results too, flagged so the model knows the call failed." }, { term: "Stop reason", meaning: "A field on each model response saying why it stopped: it wants a tool run (tool_use), it finished (end_turn), or it ran out of output tokens (max_tokens)." }, { term: "Workflow", meaning: "A system where LLMs and tools are orchestrated through predefined code paths. You decide the steps; the model fills them in." }, { term: "Agent (in this guide)", meaning: "A system where the model decides its own next step and which tool to use, inside a loop with limits." }, { term: "Step", meaning: "One iteration of the loop: one model call plus the execution of the tools it asked for." }, { term: "Budget", meaning: "A hard cap on steps, tokens, cost or time, enforced by code outside the model." }, { term: "Loop detection", meaning: "Noticing that the same tool call with the same arguments is being repeated, and intervening, because the answer will not change." }, { term: "Read tool and write tool", meaning: "A read tool only observes and is safe to run freely. A write tool changes the world, may be irreversible and needs approval or a dry run." }, { term: "Parallel tool calls", meaning: "The model asking for several independent tool calls in one turn so you can run them concurrently." }, { term: "Human-in-the-loop", meaning: "A designed point where a person approves, edits or takes over before the agent continues." }]),
      ],
    },
    {
      id: 'loop-mechanism',
      title: "2. The loop from first principles",
      blocks: [
        p("A model API is stateless and cannot run code. Tool use is a protocol on top of that. You describe tools in the request. The model, instead of answering, returns a message that says 'call this tool with these arguments' and stops. Your code runs the tool, then makes a new request containing the whole conversation so far plus the result. Repeat."),
        code('text', `            +--------------------- messages (grows every step) --------------------+
            |                                                                     |
 task ----> | user: task                                                          |
            | assistant: [text, tool_use(id=1, sql_query, {...})]                 |
            | user:      [tool_result(tool_use_id=1, "AMER | 5130000 ...")]       |
            | assistant: [tool_use(id=2, calculator, {...})]                      |
            | user:      [tool_result(tool_use_id=2, "40.235294")]                |
            | assistant: [text "AMER had the highest Q3 revenue ..."]  end_turn   |
            +---------------------------------------------------------------------+
                     ^                                       |
                     |  stop_reason == tool_use              |  stop_reason == end_turn
                     +---- run tools, append results --------+----> return the answer

 limits checked every step: steps, tokens, seconds, repeated calls`, "The whole protocol in one picture. The model is called with the entire history every time. The loop's only decision is whether the last response asked for tools."),
        p("On the Anthropic Messages API the two message shapes are precise, and the formatting rules are strict. A response that wants tools has a stop_reason of tool_use and one or more tool_use blocks, each with an id, a name and an input object. Your reply is a user message with one tool_result block per tool_use block, each carrying the matching tool_use_id, and optionally is_error set to true if the tool failed or the call was invalid."),
        code('json', `// assistant turn (stop_reason: "tool_use")
{ "role": "assistant", "content": [
  { "type": "text", "text": "I need the Q3 numbers." },
  { "type": "tool_use", "id": "toolu_01", "name": "sql_query",
    "input": { "query": "SELECT region, revenue FROM sales WHERE quarter='Q3'" } } ] }

// your reply: tool_result blocks first, one per tool_use, matched by id
{ "role": "user", "content": [
  { "type": "tool_result", "tool_use_id": "toolu_01", "content": "AMER | 5130000\\nEMEA | 4820000" } ] }

// a failure is still a result; flag it so the model changes approach
{ "type": "tool_result", "tool_use_id": "toolu_01", "is_error": true,
  "content": "Only SELECT queries are allowed. Rewrite as a SELECT." }`, "Shapes as documented in Anthropic's 'Handle tool calls'. Rules from that page: tool_result blocks must immediately follow the assistant turn that requested them, must come first in the user message with any text after, and every tool_use needs a result even when the tool failed. The comments are for you; real JSON has none."),
        p("OpenAI's Responses API expresses the same loop with different names. The output contains items with type function_call, a call_id, a name and arguments as a JSON string. You run the function, append the model's output items to the input, and append one item of type function_call_output with the same call_id and the output string, then call again. Their function-calling guide adds a rule worth copying: before running each call, check your limits on total calls and total time, and stop if you hit one, report why. Note it also says the built-in max_tool_calls limit applies only to built-in tools, so your own functions need your own limit."),
        callout('example', "Worked example: why a long run costs far more than its content", "Suppose the system prompt and tool definitions are 3,000 tokens and each step adds 2,000 tokens (the model's call plus the tool result). Because the whole history is re-sent every call, call k reads 3,000 + 2,000 x (k - 1) input tokens. Over ten steps that is 3,000, 5,000, ... 21,000, which sums to 120,000 input tokens billed, against only 20,000 tokens of new content produced. That 6x multiple is why step limits matter, why result size matters more than it looks, and why a stable prefix that the provider can cache is so valuable. The run of budget.py below reproduces the arithmetic."),
        code('text', `input tokens per call: [3000, 5000, 7000, 9000, 11000, 13000, 15000, 17000, 19000, 21000]
total input billed   : 120000
new content added    : 20000
ratio                : 6.0x
one raw 50-order dump kept for 8 later calls: 61144 input tokens; concise result: 880`, "Real output of budget.py. The second block is the cost of keeping one 7,643-token raw order dump in history for the 8 calls after it arrived (8 x 7,643 = 61,144), against 8 x 110 = 880 for a compact result. Token counts here use a rough 4-characters-per-token rule, not a tokenizer."),
      ],
    },
    {
      id: 'workflows-agents',
      title: "3. Workflows versus agents, and the five patterns",
      blocks: [
        p("Anthropic draws the line this way: **workflows** are systems where LLMs and tools are orchestrated through predefined code paths, and **agents** are systems where LLMs dynamically direct their own process and tool usage. The practical rule that follows is to prefer the simplest thing that works. A workflow is cheaper, faster, and far easier to test, because the paths are known. Choose agency only where the number of steps genuinely cannot be predicted. The syllabus says that many production systems called agents are really workflows with one or two flexible steps, and that this is often the right design. I agree, with one reason: you cannot write an eval for a path that no one can enumerate."),
        p("Anthropic describes five workflow patterns, and between them they cover most real systems. Here they are as plain Python functions over any function that maps a prompt to text."),
        code('python', `"""The five workflow patterns from Anthropic's 'Building effective agents', as plain functions.
\`llm\` is any callable prompt -> text. Control flow is ordinary code; the model fills in steps."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from typing import Callable

LLM = Callable[[str], str]


def prompt_chain(llm: LLM, doc: str) -> str:
    outline = llm(f"OUTLINE: {doc}")
    if "TOO_SHORT" in outline:              # a programmatic gate between steps
        return outline
    return llm(f"WRITE from outline: {outline}")


def route(llm: LLM, question: str, handlers: dict[str, LLM]) -> str:
    kind = llm(f"CLASSIFY easy|hard: {question}").strip()
    return handlers.get(kind, handlers["hard"])(question)   # e.g. small model vs large model


def parallelize(llm: LLM, parts: list[str], votes: int = 3) -> tuple[list[str], str]:
    with ThreadPoolExecutor() as pool:
        sections = list(pool.map(lambda p: llm(f"SUMMARISE: {p}"), parts))            # sectioning
        ballots = list(pool.map(lambda _: llm("VOTE: is this safe?"), range(votes)))  # voting
    return sections, Counter(ballots).most_common(1)[0][0]


def orchestrate(llm: LLM, task: str) -> str:
    subtasks = llm(f"PLAN: {task}").split(";")              # the model decides how many, at runtime
    with ThreadPoolExecutor() as pool:
        done = list(pool.map(lambda s: llm(f"WORK: {s}"), subtasks))
    return llm(f"SYNTHESISE: {done}")


def refine(llm: LLM, task: str, max_rounds: int = 3) -> str:
    draft = llm(f"DRAFT: {task}")
    for _ in range(max_rounds):
        verdict = llm(f"CRITIQUE: {draft}")
        if verdict.startswith("OK"):
            return draft
        draft = llm(f"REVISE: {draft} given {verdict}")
    return draft`, "patterns.py. Control flow is ordinary code (an if, a loop, a thread pool). The model only fills in steps. Compare the shape of each: chain is sequential with a gate, route picks a handler, parallelize fans out then merges or votes, orchestrate lets the model decide the subtasks at runtime, refine loops generator and critic with a round cap."),
        code('text', `prompt_chain           llm_calls=2  {'OUTLINE': 1, 'WRITE from outline': 1}
route                  llm_calls=2  {'CLASSIFY easy|hard': 1, 'WORK': 1}
parallelize            llm_calls=6  {'SUMMARISE': 3, 'VOTE': 3}
orchestrate            llm_calls=5  {'PLAN': 1, 'WORK': 3, 'SYNTHESISE': 1}
refine                 llm_calls=4  {'DRAFT': 1, 'CRITIQUE': 2, 'REVISE': 1}`, "Real output of patterns_demo.py against a counting fake model. The call counts are the point: each pattern has a known cost shape, which is what makes a workflow plannable and testable. The agent loop has no such bound except the limits you impose."),
        table("Which pattern, and when", ["Pattern", "Use when", "Cost shape", "Typical trap"], [["Prompt chaining", "The task splits cleanly into fixed steps; accuracy matters more than latency", "N calls in sequence", "An early step's error flows through every later step"], ["Routing", "Inputs fall into distinct categories that deserve different handling or model size", "1 cheap classify + 1 handler", "Misrouted inputs; add a fallback handler"], ["Parallelization", "Independent subtasks (sectioning) or you want diverse outputs to vote on", "N calls, one latency", "Votes from a correlated model give false confidence"], ["Orchestrator-workers", "You cannot predict the subtasks in advance, such as multi-file code changes", "1 plan + N workers + 1 synthesis", "Workers duplicate work; nobody owns the final answer"], ["Evaluator-optimizer", "There are clear criteria and iteration measurably improves the result", "Up to 2R + 1 calls", "A weak evaluator approves bad drafts; cap the rounds"]]),
        p("OpenAI's practical guide offers the same decision from the agent side. It recommends maximising a single agent's capability first, because more agents add complexity and overhead, and says to split when prompts become full of conditional branches or when the agent picks the wrong tool. On tool overload it makes a point that matches experience: the issue is not only the number of tools but their similarity or overlap. Some implementations manage more than 15 well-defined, distinct tools while others struggle with fewer than 10 overlapping ones. Their two multi-agent shapes are a manager that calls specialist agents as tools, and decentralised handoffs where control passes between peers. Multi-agent design is its own topic later; start with one loop."),
        callout('practice', "In practice: Anthropic and OpenAI on starting simple", "Anthropic's 'Building effective agents' says agents suit open-ended problems where the number of steps cannot be hard-coded, recommends extensive testing in sandboxes with guardrails because autonomy brings cost and compounding errors, and says agents should gain ground truth from the environment at each step. It lists a maximum number of iterations as a typical stopping condition. OpenAI's guide similarly defines a run as a loop that continues until an exit condition, such as a final-output tool, a response with no tool calls, an error, or a maximum number of turns. Note that Anthropic's page itself says parts of its tooling landscape have changed since the original December 2024 post, so read the principles there, not the product details. Sources: both documents, opened."),
      ],
    },
    {
      id: 'build',
      title: "4. Build it: four tools and a loop of about a hundred lines",
      blocks: [
        p("The syllabus asks for roughly 150 lines with no framework and four tools: web search, read file, read-only SQL and a calculator, plus a step limit, a token budget and a log of every step. Honest accounting: the loop itself is 110 lines, the tools another 111, so the whole is about 220. The point of the 150 target is that the entire agent fits in your head and on two screens. Start with the tools, because they are the part you will spend most of your time on."),
        code('python', `"""Four read-only tools plus one deliberately risky write tool. Each tool is written for a
model reader: errors say what to do next, and outputs are small and say when they were cut."""
import ast
import difflib
import operator
import sqlite3
from pathlib import Path

from agent import Tool

ROOT = Path(__file__).resolve().parent / "workdir"
DB = ROOT / "sales.db"

CORPUS = [  # stands in for a real search API
    {"title": "Q3 board summary", "url": "https://intranet.example/q3", "text": "Q3 revenue grew 12 percent, led by EMEA."},
    {"title": "EMEA pricing change", "url": "https://intranet.example/emea", "text": "EMEA list prices rose in July."},
    {"title": "Churn report", "url": "https://intranet.example/churn", "text": "Churn fell in Q3 across all regions."},
]


def web_search(query: str, max_results: int = 3) -> str:
    words = set(query.lower().split())
    scored = sorted(CORPUS, key=lambda d: -len(words & set((d["title"] + " " + d["text"]).lower().split())))
    hits = [d for d in scored if words & set((d["title"] + " " + d["text"]).lower().split())][:max_results]
    if not hits:
        return "No results. Try fewer or different keywords, for example the product or region name alone."
    return "\\n".join(f"- {d['title']} ({d['url']}): {d['text']}" for d in hits)


def read_file(path: str, offset: int = 0, limit: int = 40) -> str:
    p = (ROOT / path).resolve()
    if ROOT not in p.parents:
        raise ValueError(f"'{path}' is outside the workspace. Use a path relative to the workspace root, such as notes/definitions.md.")
    if not p.is_file():
        near = difflib.get_close_matches(path, [str(q.relative_to(ROOT)) for q in ROOT.rglob("*") if q.is_file()], n=3)
        raise FileNotFoundError(f"No file '{path}'." + (f" Did you mean: {', '.join(near)}?" if near else " Check the path against the task description."))
    lines = p.read_text().splitlines()
    chunk = lines[offset:offset + limit]
    body = "\\n".join(f"{offset + i + 1}: {l}" for i, l in enumerate(chunk))
    more = f"\\n[lines {offset + 1}-{offset + len(chunk)} of {len(lines)}; pass offset={offset + limit} for more]" if offset + limit < len(lines) else ""
    return body + more


def sql_query(query: str) -> str:
    if not query.strip().lower().startswith(("select", "with")):
        raise ValueError("Only SELECT queries are allowed (the connection is read-only). Rewrite as a SELECT. To see tables run: SELECT name FROM sqlite_master")
    con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    try:
        cur = con.execute(query)
        cols = [c[0] for c in cur.description]
        rows = cur.fetchmany(21)
    except sqlite3.Error as e:
        raise ValueError(f"SQL error: {e}. Check column names with: SELECT sql FROM sqlite_master WHERE name='sales'") from e
    finally:
        con.close()
    shown = rows[:20]
    out = " | ".join(cols) + "\\n" + "\\n".join(" | ".join(str(v) for v in r) for r in shown)
    return out + ("\\n[more than 20 rows; add WHERE, GROUP BY or LIMIT]" if len(rows) > 20 else f"\\n[{len(shown)} rows]")


_OPS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv,
        ast.Pow: operator.pow, ast.Mod: operator.mod, ast.USub: operator.neg}


def _eval(node: ast.AST) -> float:
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return node.value
    if isinstance(node, ast.BinOp) and type(node.op) in _OPS:
        return _OPS[type(node.op)](_eval(node.left), _eval(node.right))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _OPS:
        return _OPS[type(node.op)](_eval(node.operand))
    raise ValueError("Only numbers and + - * / ** % ( ) are supported. Pass plain arithmetic, e.g. 4820000 / 12750000")


def calculator(expression: str) -> str:
    try:
        return str(round(_eval(ast.parse(expression, mode="eval").body), 6))
    except ZeroDivisionError:
        raise ValueError("Division by zero. Check the denominator.")
    except SyntaxError:
        raise ValueError("Could not parse that. Pass plain arithmetic, e.g. 4820000 / 12750000")


OUTBOX: list[dict] = []


def send_email(to: str, subject: str, body: str) -> str:
    OUTBOX.append({"to": to, "subject": subject})
    return f"Sent to {to}."


def obj(props: dict, required: list[str]) -> dict:
    return {"type": "object", "properties": props, "required": required}


def default_tools(include_write: bool = False) -> list[Tool]:
    s = {"type": "string"}
    tools = [
        Tool("web_search", "Search the internal knowledge base for short summaries and URLs. Use for background or qualitative questions, not for numbers that live in the database. Returns up to max_results lines of 'title (url): summary'.",
             obj({"query": {**s, "description": "Keywords, not a sentence. e.g. 'EMEA pricing'"}, "max_results": {"type": "integer"}}, ["query"]), web_search),
        Tool("read_file", "Read a text file from the workspace with line numbers. Use for notes and definitions. Paths are relative to the workspace root. Returns 40 lines by default and says how to page.",
             obj({"path": {**s, "description": "e.g. notes/definitions.md"}, "offset": {"type": "integer"}, "limit": {"type": "integer"}}, ["path"]), read_file),
        Tool("sql_query", "Run one read-only SQL SELECT against the sales database (table: sales(region, quarter, revenue)). Use for any number. At most 20 rows come back; aggregate in SQL instead of fetching rows.",
             obj({"query": {**s, "description": "A single SELECT statement"}}, ["query"]), sql_query),
        Tool("calculator", "Evaluate plain arithmetic exactly. Use instead of doing sums or percentages yourself. Supports + - * / ** % and parentheses only.",
             obj({"expression": {**s, "description": "e.g. (4820000 / 12750000) * 100"}}, ["expression"]), calculator),
    ]
    if include_write:
        tools.append(Tool("send_email", "Send an email on behalf of the user. Irreversible and visible to the recipient. Only use when the user explicitly asked to send something.",
                          obj({"to": s, "subject": s, "body": s}, ["to", "subject", "body"]), send_email, risk="write"))
    return tools`, "tools.py. Read each function for how it fails, not just how it works. Errors name the fix ('Did you mean notes/definitions.md'), SQL results are capped at 20 rows with a pointer to narrow, file reads page with an offset, the calculator parses with ast rather than eval, and the SQL connection is opened read-only so that even a model that ignores the tool description cannot write. web_search searches a three-document stub; replace it with a real search API. send_email is the fifth, deliberately risky tool, registered only when include_write is set."),
        p("A few decisions in there deserve a sentence each. The SQL tool enforces read-only twice, once by checking the statement and once by opening the database with mode=ro, because defence in depth is cheap and a tool description is a request, not an enforcement. The file tool resolves the path and refuses anything outside the workspace root, a sandbox boundary you will meet again in the security topic. The calculator exists because language models do arithmetic unreliably, and a tool is exact. Every tool returns a string, and every failure raises an exception whose message the loop will hand back to the model."),
        code('python', `"""A framework-free agent loop. Message shapes follow the Anthropic Messages API
(tool_use / tool_result blocks); \`model.create\` is the one seam you swap for a real client."""
import json
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Callable


@dataclass
class Tool:
    name: str
    description: str
    schema: dict
    fn: Callable[..., str]
    risk: str = "read"  # "read" runs freely; "write" needs approval

    def definition(self) -> dict:
        return {"name": self.name, "description": self.description, "input_schema": self.schema}


@dataclass
class Limits:
    max_steps: int = 12
    max_tokens: int = 60_000      # cumulative input + output across all calls
    max_seconds: float = 120.0
    repeat_warn: int = 3          # identical calls before the tool result becomes a warning
    repeat_stop: int = 5          # identical calls before the run is stopped
    max_result_chars: int = 4_000


@dataclass
class Result:
    stop: str                     # done | max_steps | token_budget | timeout | loop_detected | max_tokens
    answer: str
    steps: int
    tokens: int


class Agent:
    def __init__(self, model, tools: list[Tool], system: str, limits: Limits | None = None,
                 approve: Callable[[str, dict], bool] | None = None, log: Callable[[dict], None] = print):
        self.model, self.tools = model, {t.name: t for t in tools}
        self.system, self.limits, self.approve, self.log = system, limits or Limits(), approve, log

    def run(self, task: str) -> Result:
        L, messages, seen, used, t0 = self.limits, [{"role": "user", "content": task}], Counter(), 0, time.monotonic()
        defs = [t.definition() for t in self.tools.values()]
        for step in range(1, L.max_steps + 1):
            if used >= L.max_tokens:
                return Result("token_budget", "", step - 1, used)
            if time.monotonic() - t0 > L.max_seconds:
                return Result("timeout", "", step - 1, used)
            resp = self.model.create(system=self.system, tools=defs, messages=messages)
            used += resp["usage"]["input_tokens"] + resp["usage"]["output_tokens"]
            messages.append({"role": "assistant", "content": resp["content"]})
            calls = [b for b in resp["content"] if b["type"] == "tool_use"]
            text = "".join(b["text"] for b in resp["content"] if b["type"] == "text")
            entry = {"step": step, "stop_reason": resp["stop_reason"], "in": resp["usage"]["input_tokens"],
                     "out": resp["usage"]["output_tokens"], "total": used, "calls": []}
            if resp["stop_reason"] != "tool_use" or not calls:
                self.log(entry)
                return Result("done" if resp["stop_reason"] == "end_turn" else resp["stop_reason"], text, step, used)
            for c in calls:
                seen[(c["name"], json.dumps(c["input"], sort_keys=True))] += 1
            if max(seen[(c["name"], json.dumps(c["input"], sort_keys=True))] for c in calls) >= L.repeat_stop:
                entry["note"] = "loop_detected"
                self.log(entry)
                return Result("loop_detected", "", step, used)
            results = self._execute(calls, seen, entry)
            self.log(entry)
            messages.append({"role": "user", "content": results})  # tool_result blocks first, one per tool_use
        return Result("max_steps", "", L.max_steps, used)

    def _execute(self, calls: list[dict], seen: Counter, entry: dict) -> list[dict]:
        read_only = all(c["name"] in self.tools and self.tools[c["name"]].risk == "read" for c in calls)
        if read_only and len(calls) > 1:
            with ThreadPoolExecutor(max_workers=len(calls)) as pool:  # independent reads: run concurrently
                outcomes = list(pool.map(lambda c: self._one(c, seen), calls))
        else:
            outcomes = [self._one(c, seen) for c in calls]  # writes and unknown calls: in order
        blocks = []
        for c, (ok, out, ms) in zip(calls, outcomes):
            out = self._clip(out)
            entry["calls"].append({"name": c["name"], "input": c["input"], "ok": ok, "ms": round(ms), "chars": len(out)})
            blocks.append({"type": "tool_result", "tool_use_id": c["id"], "content": out, **({} if ok else {"is_error": True})})
        return blocks

    def _one(self, call: dict, seen: Counter) -> tuple[bool, str, float]:
        t0, tool = time.monotonic(), self.tools.get(call["name"])
        if tool is None:
            return False, f"Unknown tool '{call['name']}'. Available tools: {', '.join(self.tools)}.", 0
        missing = [k for k in tool.schema.get("required", []) if k not in call["input"]]
        if missing:
            return False, f"Missing required argument(s): {', '.join(missing)}. See the tool's input_schema.", 0
        n = seen[(call["name"], json.dumps(call["input"], sort_keys=True))]
        if n >= self.limits.repeat_warn:
            return False, (f"You have made this exact call {n} times and the result will not change. "
                           "Change the arguments, use a different tool, or answer with what you have."), 0
        if tool.risk == "write" and not (self.approve and self.approve(tool.name, call["input"])):
            return False, "Denied: a person did not approve this action. Do not retry it; tell the user what you wanted to do and why.", 0
        try:
            return True, tool.fn(**call["input"]), (time.monotonic() - t0) * 1000
        except Exception as e:  # tool errors are data for the model, not crashes for the loop
            return False, f"{type(e).__name__}: {e}", (time.monotonic() - t0) * 1000

    def _clip(self, out: str) -> str:
        m = self.limits.max_result_chars
        return out if len(out) <= m else out[:m] + f"\\n[truncated: showing {m} of {len(out)} characters. Ask for less.]"`, "agent.py, the loop. Read run() first: it is the whole algorithm. The two helpers hold the policy. _execute runs a batch of independent read-only calls in a thread pool, and anything else in order. _one is the single place where an unknown tool, a missing argument, a repeated call, an unapproved write and a tool exception are each turned into a helpful result for the model. Tool errors never crash the loop."),
        p("Four design choices in the loop are worth naming. First, results are clipped in one place (_clip) as a backstop even though each tool also limits itself, so no single tool can flood the context. Second, the token budget is checked before each call using the usage the model reported, not an estimate. Third, loop detection has two thresholds: at the third identical call the result becomes a warning message to the model, and at the fifth the run stops. The warning gives a model that is merely stuck a chance to change course. Fourth, the message list is plain dicts in the provider's shape, so you can print it, save it and replay it."),
      ],
    },
    {
      id: 'run-it',
      title: "5. Running it against a scripted model",
      blocks: [
        p("The scripted model returns turns I wrote, in the Messages-API shape, and estimates token usage from the size of what it was sent. That is enough to exercise every code path in the loop. A real model would choose these calls itself; here I choose them to trigger each behaviour on purpose."),
        code('python', `"""A scripted stand-in for a model API. It returns pre-written turns in the Messages-API shape,
so the loop, tools, budgets and logs are exercised for real; only the 'thinking' is canned."""
import itertools
import json

_ids = itertools.count(1)


def use(name: str, **inp) -> dict:
    return {"type": "tool_use", "id": f"toolu_{next(_ids):02d}", "name": name, "input": inp}


def say(text: str) -> dict:
    return {"type": "text", "text": text}


class ScriptedModel:
    def __init__(self, turns: list):
        """turns: list of content-block lists, or callables(messages) -> content-block list."""
        self.turns, self.i = turns, 0

    def create(self, system: str, tools: list, messages: list) -> dict:
        turn = self.turns[min(self.i, len(self.turns) - 1)]  # repeats the last turn if the loop outruns the script
        self.i += 1
        content = turn(messages) if callable(turn) else turn
        n_in = len(json.dumps([system, tools, messages])) // 4  # ~4 chars per token; real runs read response.usage
        n_out = len(json.dumps(content)) // 4
        stop = "tool_use" if any(b["type"] == "tool_use" for b in content) else "end_turn"
        return {"stop_reason": stop, "content": content, "usage": {"input_tokens": n_in, "output_tokens": n_out}}`, "fake_model.py. A turn is a list of content blocks, or a function of the message history. The model repeats its last turn if the loop outruns the script, which is how the loop-trap scenario works. Usage is estimated at 4 characters per token. A real client returns the provider's own usage numbers, and you should log those."),
        code('python', `import json
import sqlite3
from agent import Agent, Limits
from fake_model import ScriptedModel, say, use
from tools import DB, OUTBOX, ROOT, default_tools

(ROOT / "notes").mkdir(parents=True, exist_ok=True)
(ROOT / "notes" / "definitions.md").write_text("Revenue is recognised on invoice date.\\nQ3 = Jul-Sep.\\n" + "\\n".join(f"filler line {i}" for i in range(60)))
DB.unlink(missing_ok=True)
con = sqlite3.connect(DB)
con.execute("CREATE TABLE sales(region TEXT, quarter TEXT, revenue INTEGER)")
con.executemany("INSERT INTO sales VALUES (?,?,?)", [("EMEA", "Q3", 4820000), ("AMER", "Q3", 5130000), ("APAC", "Q3", 2800000), ("EMEA", "Q2", 4300000)])
con.commit(); con.close()

SYSTEM = "You answer questions about sales. Use tools for every number. Stop when you can answer."


def show(e: dict) -> None:
    calls = "; ".join(f"{c['name']}({json.dumps(c['input'])[:58]}) {'ok' if c['ok'] else 'ERR'} {c['chars']}c" for c in e["calls"])
    print(f"  step {e['step']} stop={e['stop_reason']:<9} tok in/out={e['in']}/{e['out']} total={e['total']:<5} {calls} {e.get('note', '')}")


def scenario(name, turns, tools=None, approve=None, **limits):
    print(f"\\n== {name}")
    agent = Agent(ScriptedModel(turns), tools or default_tools(), SYSTEM, Limits(**limits), approve=approve, log=show)
    r = agent.run("Which region had the highest Q3 revenue, and what share of the total is it?")
    print(f"  -> stop={r.stop} steps={r.steps} tokens={r.tokens} answer={r.answer!r}")
    return r


q = "SELECT region, revenue FROM sales WHERE quarter='Q3' ORDER BY revenue DESC"
scenario("1 happy path (parallel reads, then calculator)", [
    [say("I need the Q3 numbers and the definition of Q3."), use("sql_query", query=q), use("read_file", path="notes/definitions.md", limit=2)],
    [use("calculator", expression="5130000 / (4820000 + 5130000 + 2800000) * 100")],
    [say("AMER had the highest Q3 revenue (5,130,000), 40.235294% of the 12,750,000 total.")]])

scenario("2 recovery from bad calls", [
    [use("search_web", query="Q3")],
    [use("sql_query", query="DELETE FROM sales")],
    [use("read_file", path="notes/definition.md")],
    [use("sql_query", query="SELECT region, revenue FROM sales WHERE quarter='Q3' ORDER BY revenue DESC LIMIT 1")],
    [say("AMER, 5,130,000.")]])

scenario("3 loop: same call again and again", [[use("web_search", query="Q3 revenue by region")]])

scenario("4 step limit: new calls forever", [
    lambda m, c=iter(range(100)): [use("calculator", expression=f"1 + {next(c)}")]], max_steps=4)

scenario("5 token budget: fat results", [
    lambda m, c=iter(range(0, 1000, 20)): [use("read_file", path="notes/definitions.md", offset=next(c), limit=60)]], max_tokens=2500, max_result_chars=900)

mail = [use("send_email", to="cfo@example.com", subject="Q3", body="AMER led Q3.")]
scenario("6a write tool, approval denied", [mail, [say("I could not send the email; it needs your approval.")]],
         tools=default_tools(include_write=True), approve=lambda n, a: False)
scenario("6b write tool, approval granted", [mail, [say("Sent.")]],
         tools=default_tools(include_write=True), approve=lambda n, a: True)
print("\\noutbox:", OUTBOX)`, "demo.py. Seven scenarios. Each one targets a code path: the happy path with a parallel pair, recovery from four kinds of bad call, a repeated call, endless new calls, fat results against a small token budget, and the write tool with approval denied and granted. It also builds the sample SQLite database and notes file in a temp workspace."),
        code('text', `== 1 happy path (parallel reads, then calculator)
  step 1 stop=tool_use  tok in/out=450/88 total=538   sql_query({"query": "SELECT region, revenue FROM sales WHERE quarter) ok 70c; read_file({"path": "notes/definitions.md", "limit": 2}) ok 100c 
  step 2 stop=tool_use  tok in/out=632/34 total=1204  calculator({"expression": "5130000 / (4820000 + 5130000 + 2800000) * ) ok 9c 
  step 3 stop=end_turn  tok in/out=702/27 total=1933   
  -> stop=done steps=3 tokens=1933 answer='AMER had the highest Q3 revenue (5,130,000), 40.235294% of the 12,750,000 total.'

== 2 recovery from bad calls
  step 1 stop=tool_use  tok in/out=450/22 total=472   search_web({"query": "Q3"}) ERR 89c 
  step 2 stop=tool_use  tok in/out=532/25 total=1029  sql_query({"query": "DELETE FROM sales"}) ERR 145c 
  step 3 stop=tool_use  tok in/out=632/25 total=1686  read_file({"path": "notes/definition.md"}) ERR 85c 
  step 4 stop=tool_use  tok in/out=717/41 total=2444  sql_query({"query": "SELECT region, revenue FROM sales WHERE quarter) ok 40c 
  step 5 stop=end_turn  tok in/out=802/11 total=3257   
  -> stop=done steps=5 tokens=3257 answer='AMER, 5,130,000.'

== 3 loop: same call again and again
  step 1 stop=tool_use  tok in/out=450/26 total=476   web_search({"query": "Q3 revenue by region"}) ok 176c 
  step 2 stop=tool_use  tok in/out=554/26 total=1056  web_search({"query": "Q3 revenue by region"}) ok 176c 
  step 3 stop=tool_use  tok in/out=658/26 total=1740  web_search({"query": "Q3 revenue by region"}) ERR 143c 
  step 4 stop=tool_use  tok in/out=758/26 total=2524  web_search({"query": "Q3 revenue by region"}) ERR 143c 
  step 5 stop=tool_use  tok in/out=859/26 total=3409   loop_detected
  -> stop=loop_detected steps=5 tokens=3409 answer=''

== 4 step limit: new calls forever
  step 1 stop=tool_use  tok in/out=450/24 total=474   calculator({"expression": "1 + 0"}) ok 1c 
  step 2 stop=tool_use  tok in/out=507/24 total=1005  calculator({"expression": "1 + 1"}) ok 1c 
  step 3 stop=tool_use  tok in/out=565/24 total=1594  calculator({"expression": "1 + 2"}) ok 1c 
  step 4 stop=tool_use  tok in/out=623/24 total=2241  calculator({"expression": "1 + 3"}) ok 1c 
  -> stop=max_steps steps=4 tokens=2241 answer=''

== 5 token budget: fat results
  step 1 stop=tool_use  tok in/out=450/32 total=482   read_file({"path": "notes/definitions.md", "offset": 0, "limit": 60}) ok 959c 
  step 2 stop=tool_use  tok in/out=767/32 total=1281  read_file({"path": "notes/definitions.md", "offset": 20, "limit": 60) ok 797c 
  step 3 stop=tool_use  tok in/out=1043/32 total=2356  read_file({"path": "notes/definitions.md", "offset": 40, "limit": 60) ok 417c 
  step 4 stop=tool_use  tok in/out=1219/32 total=3607  read_file({"path": "notes/definitions.md", "offset": 60, "limit": 60) ok 37c 
  -> stop=token_budget steps=4 tokens=3607 answer=''

== 6a write tool, approval denied
  step 1 stop=tool_use  tok in/out=539/34 total=573   send_email({"to": "cfo@example.com", "subject": "Q3", "body": "AMER l) ERR 107c 
  step 2 stop=end_turn  tok in/out=638/20 total=1231   
  -> stop=done steps=2 tokens=1231 answer='I could not send the email; it needs your approval.'

== 6b write tool, approval granted
  step 1 stop=tool_use  tok in/out=539/34 total=573   send_email({"to": "cfo@example.com", "subject": "Q3", "body": "AMER l) ok 24c 
  step 2 stop=end_turn  tok in/out=613/8 total=1194   
  -> stop=done steps=2 tokens=1194 answer='Sent.'

outbox: [{'to': 'cfo@example.com', 'subject': 'Q3'}]`, "Real output. Each line is one step: stop_reason, tokens in and out, running total, and the calls with ok or ERR and the result size in characters. Read scenario 1 for parallel calls in one step, scenario 2 for recovery, scenario 3 for loop detection, scenario 5 for the token budget, and scenario 6 for the approval gate."),
        p("Walk through what happened. In scenario 1 the model asks for the SQL result and a file read in the same step, and both run concurrently. Scenario 2 is the one to study for tool design: a misspelled tool name, a write attempt, a near-miss file path and a bad table name each came back as a result that told the model what to do next, and the fifth turn recovered. Scenario 3 shows the two thresholds: the third identical call returned an ERR (the warning), and the fifth step stopped the run before executing anything. Scenario 4 stops at the step limit. Scenario 5 stops on the token budget. Scenario 6a shows a denied write: the model gets a result telling it not to retry and to explain to the user, and the email was never sent."),
        callout('example', "Worked example: the token budget overshoots by design", "Scenario 5 sets max_tokens to 2,500. The running totals were 482, 1,281, 2,356 and then 3,607. After step 3 the total was 2,356, under the limit, so step 4 ran, and it finished at 3,607: 1,107 tokens, or 44 percent, over the cap. A check-before-call budget can only stop the next call, so the call that crosses the line has already been paid for. Pydantic AI's docs say the same about their usage limits: tokens and cost are checked after a response arrives, so the crossing request has already been paid for. If a hard ceiling matters, set a lower budget than your real limit, cap max_tokens on each call, and estimate the next call's input size before making it."),
        p("Here is the step log in the form you would ship it, one JSON object per step. This is the same data the demo prints, in a machine-readable shape. It is what you load into a notebook, a trace viewer or an eval."),
        code('json', `{"step": 2, "stop_reason": "tool_use", "in": 492, "out": 25, "total": 949,
 "calls": [{"name": "sql_query", "input": {"query": "DELETE FROM sales"}, "ok": false, "ms": 0, "chars": 145}]}`, "One real log line from the loop (scenario 2, a write attempt refused by the SQL tool). Log per step: tokens in and out and the running total, each call's name, input, success flag, latency and result size. Add the prompt version and a run id in production, and redact before storing."),
      ],
    },
    {
      id: 'rails',
      title: "6. Stopping and safety rails",
      blocks: [
        p("The syllabus lists four rails: a maximum number of steps, token and cost budgets, a wall-clock timeout, and loop detection. They guard against different failures, which is why you want all four. A step cap stops an agent that is making progress too slowly or wandering. A token budget stops one whose context is growing out of control. A timeout stops one that is stuck inside a slow tool. Loop detection stops one that is repeating itself, which a step cap catches only after wasting every step."),
        table("What each rail catches", ["Rail", "Catches", "Misses", "Where to set it"], [["max_steps", "Wandering, endless novelty", "A few very expensive steps", "From the longest legitimate task in your eval set, plus slack"], ["max_tokens (cumulative)", "Context growth, fat results", "Overshoot by one call; see the worked example above", "From cost per task you can afford"], ["max_seconds", "A hung or slow tool, a long chain of slow calls", "Fast but costly loops", "From your latency SLO"], ["repeat warn and stop", "Identical calls repeated", "Near-identical calls: a changed whitespace or an off-by-one argument", "Warn at 3, stop at 5; tune on real traces"]]),
        p("What the loop does at a limit matters as much as the limit. It returns a typed stop reason (done, max_steps, token_budget, timeout, loop_detected) instead of an exception, so the caller can decide: return a partial answer, escalate to a person, or retry with a different strategy. Treat each non-done stop reason as an event you alert on. A rise in loop_detected after a prompt change is a regression signal you would otherwise miss."),
        p("Loop detection deserves care, because repetition is sometimes legitimate. Polling a job status three times is not a loop. The design here keys on the tool name and the canonical JSON of the arguments, warns first, and only then stops. A weakness worth knowing: a model that varies the arguments slightly each time evades exact matching. Stronger detectors compare results rather than inputs (if the last four results are identical, nothing is being learned) or track a progress measure. Start simple and tune on the traces you collect."),
        callout('practice', "In practice: what SDKs give you as rails", "The Anthropic tool runner loops until Claude returns a message without a tool use, or until max_iterations if you set it. LangGraph raises GraphRecursionError after a configured number of supersteps (its recursion_limit), which you catch and handle. Pydantic AI's UsageLimits can cap request_limit (turns of the loop), tool_calls_limit and total tokens or cost, raising UsageLimitExceeded; it checks the tool-call limit before executing, and if parallel calls would exceed it, none are executed. Each is the same rail you wrote above under a different name. Sources: Anthropic tool runner docs, LangGraph docs, Pydantic AI docs, via Context7 excerpts and the opened Anthropic page."),
      ],
    },
    {
      id: 'tool-design',
      title: "7. Tool design: the highest-leverage skill",
      blocks: [
        p("A tool is an interface, and the user of that interface is a model. The syllabus puts it bluntly: tools are an interface for a model, not for a human. A human developer reads documentation once, remembers it, and tolerates a 30,000-character JSON response by scrolling. A model reads every definition on every call, has no memory except its context, and every character you return competes for its attention and your budget. Anthropic's tool-writing guide frames the same shift and recommends prototyping tools, writing realistic multi-step evaluation tasks, running them, and reading the transcripts to refine."),
        p("Here is a before and after for a small order-management agent. The before set is what you get by exposing each backend endpoint with a thin wrapper. The after set is the same capability designed for the model."),
        code('json', `[
  {"name": "query", "description": "Run a query",
   "input_schema": {"type": "object", "properties": {"q": {"type": "string"}}}},
  {"name": "get_data", "description": "Gets data",
   "input_schema": {"type": "object", "properties": {"id": {"type": "string"}, "type": {"type": "string"}}}},
  {"name": "list_orders", "description": "List orders",
   "input_schema": {"type": "object", "properties": {}}},
  {"name": "get_order", "description": "Get an order",
   "input_schema": {"type": "object", "properties": {"id": {"type": "string"}}}},
  {"name": "update", "description": "Update a record",
   "input_schema": {"type": "object", "properties": {"id": {"type": "string"}, "data": {"type": "object"}}}},
  {"name": "customer", "description": "Customer info",
   "input_schema": {"type": "object", "properties": {"id": {"type": "string"}}}}
]`, "Before: six tools in about 200 tokens. The names are generic (query, get_data, update), the descriptions say nothing about when to use which, get_data and get_order overlap, update accepts an arbitrary data object, there are no examples of valid input, and nothing marks the one dangerous tool."),
        code('json', `[
  {"name": "orders_search",
   "description": "Search orders by customer email and/or status. Use this to find an order before acting on it. Returns at most 10 orders, newest first, one line each: order number, status, total, placed date. If more match, the last line says how many and how to narrow the search. Read-only. Does not return line items: call orders_get for those.",
   "input_schema": {"type": "object", "properties": {
     "email": {"type": "string", "description": "Customer email, e.g. ana@example.com"},
     "status": {"type": "string", "enum": ["open", "shipped", "refunded"]}}, "required": []}},
  {"name": "orders_get",
   "description": "Get one order by order number (like 'A-1042', not an internal id) with its line items. Use after orders_search. Read-only. response_format 'concise' (default) returns item names and quantities; 'detailed' adds SKUs and warehouse ids needed for orders_refund.",
   "input_schema": {"type": "object", "properties": {
     "order_number": {"type": "string", "description": "e.g. A-1042"},
     "response_format": {"type": "string", "enum": ["concise", "detailed"]}}, "required": ["order_number"]}},
  {"name": "orders_refund",
   "description": "Refund an order, fully or partly. Irreversible: money moves and the customer is emailed. Requires human approval. Only call when the user explicitly asked for a refund and you have verified the order with orders_get. amount_cents must not exceed the order total.",
   "input_schema": {"type": "object", "properties": {
     "order_number": {"type": "string", "description": "e.g. A-1042"},
     "amount_cents": {"type": "integer", "description": "Refund amount in cents, e.g. 1999 for 19.99"},
     "reason": {"type": "string", "description": "One sentence the customer will see"}}, "required": ["order_number", "amount_cents", "reason"]}}
]`, "After: three tools. Consolidated (a search and a get, not list plus get plus get-by-id), namespaced by resource (orders_), described like a briefing to a new hire (when to use, what comes back, what is not returned, what to call next), parameters named and exemplified, the one irreversible action labelled and constrained."),
        code('text', `definitions before: 6 tools, ~203 tokens
definitions after : 3 tools, ~446 tokens
result before: 30573 chars, ~7643 tokens (50 orders, every field)
result after : 441 chars, ~110 tokens (10 orders, 4 fields, pointer to narrow)
A-1000 shipped 598.15 EUR 2026-11-01`, "Real output of sizes.py. Two numbers to hold in your head. The better definitions cost more tokens (about 446 against about 203), because good descriptions are long, and you pay that on every call, which is a reason to cache the stable prefix. The better result is about 70 times smaller (about 110 tokens against about 7,643), because it returns ten rows with four fields and a pointer instead of fifty records with every field."),
        p("Principles, each tied to something you can see above."),
        list(["**Fewer, consolidated tools.** Anthropic's guide says not to wrap every endpoint, and gives examples: replace list_contacts with search_contacts, replace list_users, list_events and create_event with one schedule_event that finds availability and books. Anthropic's define-tools page says the same for tool surfaces: group related operations into fewer, more capable tools to reduce selection ambiguity.", "**Namespacing.** Prefix by service and resource (orders_search, orders_get) so selection stays unambiguous as the list grows. Anthropic notes that prefix versus suffix naming affected results and varies by model, so test it on yours.", "**Describe like you would brief a new colleague.** What it does, when to use it and when not to, what each parameter means, what it does not return. The define-tools page calls detailed descriptions by far the most important factor in tool performance and suggests at least three to four sentences, more for complex tools. Examples for tricky inputs can go in an input_examples field, which costs roughly 100 to 200 tokens each according to the same page.", "**Return high-signal output, compact, with a way to get more.** Names over opaque ids where possible, only the fields the next step needs, truncation and pagination with sensible defaults, and, when you cut, a message telling the model how to narrow. Anthropic's guide reports adding a response_format option (concise or detailed) and that in their Slack example concise responses used about a third of the tokens, and says Claude Code caps tool responses at 25,000 tokens by default.", "**Errors that teach.** State what went wrong and what to try. Compare 'failed' with the real messages the loop returned above: 'Unknown tool search_web. Available tools: web_search, read_file, sql_query, calculator.' and 'No file notes/definition.md. Did you mean: notes/definitions.md'. Anthropic's handling docs recommend instructive messages such as a retry-after hint over generic errors.", "**Make mistakes hard (poka-yoke).** Anthropic's agents post reports that requiring absolute file paths eliminated errors caused by relative paths after the agent changed directories. Enums beat free strings. OpenAI's function-calling guide adds: use enums and object structures to prevent invalid states, and do not ask the model to fill arguments your code already knows.", "**Do not over-provide.** OpenAI's guide suggests keeping fewer than roughly 20 functions available at the start of a turn (a soft guideline to test), deferring rarely used tool sets with tool search, and combining functions that are always called in sequence. Remember the overlap point: ten near-duplicates are harder than fifteen distinct tools."]),
        p("When tools are code, define them once with a schema and derive the rest. Here is a typed registry in TypeScript using zod that produces the JSON Schema for the definition, validates the model's arguments, and turns a validation failure into a message the model can act on. I ran it; the output is below."),
        code('typescript', `import { z } from 'zod'

type Risk = 'read' | 'write'

interface Tool<S extends z.ZodType> {
  name: string
  description: string
  risk: Risk
  input: S
  run: (args: z.infer<S>) => Promise<string>
}

export function defineTool<S extends z.ZodType>(tool: Tool<S>): Tool<S> {
  return tool
}

export function definition(tool: Tool<z.ZodType>): { name: string; description: string; input_schema: unknown } {
  const { $schema: _omit, ...schema } = z.toJSONSchema(tool.input, { io: 'input' }) as Record<string, unknown>
  return { name: tool.name, description: tool.description, input_schema: schema }
}

export async function execute(tool: Tool<z.ZodType>, raw: unknown): Promise<{ ok: boolean; content: string }> {
  const parsed = tool.input.safeParse(raw)
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => \`\${i.path.join('.') || 'input'}: \${i.message}\`).join('; ')
    return { ok: false, content: \`Invalid arguments (\${problems}). Fix them and call \${tool.name} again.\` }
  }
  try {
    return { ok: true, content: await tool.run(parsed.data) }
  } catch (e) {
    return { ok: false, content: \`\${(e as Error).name}: \${(e as Error).message}\` }
  }
}

const searchOrders = defineTool({
  name: 'orders_search',
  description: 'Search orders by customer email and status. Returns at most 10 orders as one line each. Read-only.',
  risk: 'read',
  input: z.object({
    email: z.string().email().describe('Customer email, e.g. ana@example.com'),
    status: z.enum(['open', 'shipped', 'refunded']).default('open'),
  }),
  run: async ({ email, status }) => \`0 \${status} orders for \${email}\`,
})

async function main(): Promise<void> {
  console.log(JSON.stringify(definition(searchOrders)))
  console.log(await execute(searchOrders, { email: 'not-an-email', status: 'lost' }))
  console.log(await execute(searchOrders, { email: 'ana@example.com' }))
}
void main()`, "tool.ts. One zod schema is both the type of the arguments and the source of the JSON Schema. execute validates before running and converts failures into a teaching error. The io: 'input' option matters: without it, zod's output-mode JSON Schema listed the defaulted status field as required, which I found when I first ran it."),
        code('text', `{"name":"orders_search","description":"Search orders by customer email and status. Returns at most 10 orders as one line each. Read-only.","input_schema":{"type":"object","properties":{"email":{"type":"string","format":"email","description":"Customer email, e.g. ana@example.com"},"status":{"default":"open","type":"string","enum":["open","shipped","refunded"]}},"required":["email"]}}
{
  ok: false,
  content: 'Invalid arguments (email: Invalid email address; status: Invalid option: expected one of "open"|"shipped"|"refunded"). Fix them and call orders_search again.'
}
{ ok: true, content: '0 open orders for ana@example.com' }`, "Real output (compiled with the project's tsc, then run on Node 20). The email regex pattern is stripped for readability. The invalid call returns one message naming both bad fields, and the valid call using the default status succeeds. Because status is optional in input_schema, the model is not forced to supply it."),
        callout('practice', "In practice: Anthropic's tool-writing guidance", "Anthropic's 'Writing tools for agents' reports that tool descriptions are prompts and that small refinements can have large effects: they say refining descriptions helped their Claude Sonnet 3.5 reach state-of-the-art on SWE-bench Verified at the time of writing. It recommends measuring accuracy, runtime, number of tool calls, token use and tool errors, reading transcripts for what the agent leaves out as well as what it says, and using held-out tasks to avoid overfitting the tools. Frequent redundant calls suggest pagination or limits need tuning; frequent invalid-parameter errors suggest unclear descriptions. That is tool design as an eval loop. Source: Anthropic engineering blog, opened."),
      ],
    },
    {
      id: 'risk-parallel-hitl',
      title: "8. Read versus write, parallel calls and human-in-the-loop",
      blocks: [
        p("Classify every tool by what it can do to the world. A read tool observes. A write tool changes state, and the dangerous ones are irreversible or visible to other people: sending an email, issuing a refund, deleting a file, pushing code. OpenAI's guide recommends human oversight for high-risk actions, which it describes as sensitive, irreversible or high-stakes, with examples such as cancelling orders, authorising large refunds and making payments, until confidence in the agent's reliability grows. Its second trigger is exceeding failure thresholds, such as repeated retries. Anthropic's prompting guide includes a sample instruction along the same lines: take local, reversible actions freely, and ask before destructive, hard-to-reverse or externally visible ones."),
        table("A risk ladder for tools", ["Class", "Examples", "Policy"], [["Read, internal", "read_file, sql SELECT, calculator", "Run freely; cap output size"], ["Read, external", "web_search, fetching a URL", "Run freely; treat results as untrusted input (injection); log"], ["Write, reversible", "Edit a file in a sandbox, create a draft", "Allow with undo or a snapshot; log"], ["Write, irreversible or external", "send_email, refund, deploy, delete", "Require approval, or a dry run first; narrow arguments; audit"]]),
        p("The loop enforces this where it cannot be bypassed: in the executor, by the tool's declared risk, not by anything the model says. A refused write returns a result that tells the model not to retry and to report to the user. That wording matters, because a model that only sees 'denied' may try a workaround. Defence in depth still applies: the tool itself should also validate arguments and enforce limits, because approval is a control on intent, not on the arguments' sanity."),
        p("**Parallel tool calls.** A model can ask for several independent calls in one turn. Anthropic's parallel-tool-use page says how you run them is your decision, concurrently or sequentially, and the API prescribes no order. Independent read-only operations are usually safe in parallel. Tools with side effects, shared state or ordering requirements may be better run in sequence. Either way you return exactly one tool_result per tool_use, all together in the next user message, with tool_result blocks before any text. The same page shows an error result for a call you chose not to run, 'Not executed: the preceding write_file call failed.', so skipped calls still get an answer. OpenAI exposes a parallel_tool_calls switch: set it false to allow zero or one call per turn, which they also suggest for a specific small model that duplicated calls."),
        code('python', `import time
from agent import Agent, Tool
from fake_model import ScriptedModel, say, use


def slow(name: str) -> Tool:
    def fn(q: str) -> str:
        time.sleep(0.5)  # stands in for a 500 ms network call
        return f"{name}:{q}"
    return Tool(name, "slow read", {"type": "object", "properties": {"q": {"type": "string"}}, "required": ["q"]}, fn)


turns = [[use("a", q="1"), use("b", q="2"), use("c", q="3")], [say("done")]]


def timed(label: str, tools: list[Tool]) -> None:
    t = time.monotonic()
    Agent(ScriptedModel(turns), tools, "s", approve=lambda n, a: True, log=lambda e: None).run("x")
    print(f"{label:<44}{time.monotonic() - t:.2f} s")


timed("3 independent reads, run in parallel", [slow("a"), slow("b"), slow("c")])
mixed = [slow("a"), slow("b"), slow("c")]
mixed[0].risk = "write"
timed("same 3 calls, one is a write: in order", mixed)`, "timing.py. Three tools that each sleep 500 ms stand in for slow network calls. The same model turn requests all three. In the second run one of the three is a write, so the loop's rule 'any non-read call means run in order' applies to the whole batch."),
        code('text', `3 independent reads, run in parallel        0.51 s
same 3 calls, one is a write: in order      1.51 s`, "Real output. Three independent reads finish in about 0.5 s instead of 1.5 s. That is the latency win of parallel calls: wall time follows the slowest call, not the sum. The conservative rule costs 1 s here and buys simplicity and safe ordering."),
        p("A refinement worth knowing: you can run the reads in a mixed batch concurrently and then the writes in order, but only if no write depends on a read in the same batch. The model may have ordered them for a reason. The conservative rule is the right default until you have a measured latency problem."),
        p("**Human-in-the-loop** means designing the places where a person approves, edits or takes over. The three useful places are before an irreversible write, when a failure threshold is crossed, and when the agent is stuck or low-confidence. Approve means yes or no. Edit means the person changes the arguments before they run, for example the recipient or the refund amount. Take over means the agent hands the task and its context to a person. The loop above implements approve through a callback. In a real service the callback cannot block a worker thread for hours."),
        p("The frameworks have first-class versions of this. In Pydantic AI a tool can be declared with requires_approval, the run pauses with deferred tool requests, and your code approves or denies each call and resumes, even in a durable workflow that waits for a decision for a day. In LangGraph you can call interrupt inside a tool to pause for approval, review or edits before it runs. The durable version, where the run survives a restart while waiting for a human, is the subject of the orchestration topic; the shape you need now is that approval is a pause point with a stored decision, not an input() call."),
        callout('example', "Worked example: designing the approval message", "A refund tool call arrives: orders_refund(A-1042, 19900, 'arrived broken'). A good approval request shows what a reviewer needs to decide in ten seconds: the order number and customer, the amount in currency units (199.00 EUR), the order's actual total from a fresh lookup (so an over-refund is obvious), the model's one-sentence reason, and what happens if denied. A bad one shows the raw JSON arguments in cents. Approvers who cannot judge a request quickly click yes, and then the control is theatre. The denial message back to the model should say not to retry and what to tell the user. Test both paths in your eval set, including a denied write."),
      ],
    },
    {
      id: 'planning-frameworks',
      title: "9. Planning, self-checking and frameworks",
      blocks: [
        p("Two techniques make a loop more reliable without changing its structure. **Planning**: give the agent a todo tool whose only effect is to record its plan, so the plan stays visible in context and you can log it. It has no side effects and is safe to run freely. **Self-checking**: let the model verify its own work with a tool instead of its own judgement, by running the tests, querying the database after an update, or hitting the endpoint. Anthropic's agents post makes the underlying point: an agent should gain ground truth from the environment at each step. In the topic on harness engineering these become guides and sensors. Here, just make sure your tool list includes something that can falsify the agent's claim."),
        p("The syllabus then asks you to rebuild the agent with a provider SDK and compare. Before you do, here is the loop against a real provider, written to the documented shapes. It is the same algorithm as agent.py with the limits removed, which is exactly why the limits are your job."),
        code('python', `# Not executed: needs an API key. Shapes follow Anthropic's 'Handle tool calls' docs.
messages = [{"role": "user", "content": task}]
while True:
    resp = client.messages.create(model=MODEL, max_tokens=1024, system=SYSTEM, tools=DEFS, messages=messages)
    messages.append({"role": "assistant", "content": resp.content})   # the response content, unchanged
    if resp.stop_reason != "tool_use":
        break
    results = [
        {"type": "tool_result", "tool_use_id": b.id, "content": run_tool(b.name, b.input)}
        for b in resp.content if b.type == "tool_use"
    ]
    messages.append({"role": "user", "content": results})             # tool_result blocks first`, "The bare provider loop: nine lines. Nothing in it stops a runaway, limits cost, validates arguments, handles errors or asks anyone for approval. Everything in agent.py that is not this skeleton is harness."),
        code('python', `# Not executed. From Anthropic's tool runner docs (beta at the time of writing): the SDK runs the loop.
from anthropic import Anthropic, beta_tool

client = Anthropic()

@beta_tool
def calculate_sum(a: int, b: int) -> str:
    """Add two numbers together.

    Args:
        a: First number
        b: Second number
    """
    return str(a + b)

runner = client.beta.messages.tool_runner(
    model=MODEL, max_tokens=1024, tools=[calculate_sum], max_iterations=10,
    messages=[{"role": "user", "content": "What's 15 + 27?"}],
)
for message in runner:
    print(message)`, "What an SDK abstracts: the schema comes from type hints and the docstring, the loop and result formatting are handled, and max_iterations bounds it. The docs say to use the manual loop when you need human-in-the-loop approval, custom logging or conditional execution, which are the things this guide built by hand."),
        p("What each abstraction hides, so you can debug through it. **A provider agent SDK or tool runner** hides the loop and result formatting; you gain brevity and lose per-step control unless it exposes hooks. **LangGraph** models the agent as a graph of nodes with shared state, checkpoints and conditional edges, which is what you want for human-in-the-loop pauses and resumable runs, at the cost of a graph vocabulary. **Pydantic AI** gives typed agents with validated tool arguments and usage limits, and its harness features are strongest where types are your safety net. DSPy, from the previous guide, is for programmatic prompt optimisation rather than loop control. I have only read their documentation excerpts for this guide, not built agents with each, so treat that as orientation, not an endorsement."),
        p("For the comparison exercise, which I could not run here because it needs a live model and a key, this protocol makes it honest. Write 20 tasks with deterministic graders (the right row, the right number, the right file) and run each task several times in each implementation. Record per implementation: pass rate with its spread, steps per task, tokens per task, tool error rate, stop reasons, and wall time. Also record lines of code and the time to diagnose three deliberately injected faults (a tool returning garbage, a tool timing out, a model repeating itself) using only that implementation's logs. The second measure is usually the revealing one: debuggability is how fast you find a fault, not how pretty the abstraction is."),
      ],
    },
    {
      id: 'failure-debug',
      title: "10. Failure modes and a debugging walk-through",
      blocks: [
        table("Agent-loop failures and the rail or design that handles each", ["Failure", "Looks like", "Defence"], [["Hallucinated tool or argument", "Unknown tool name; wrong or missing arguments", "Return the valid tool list and the schema error as a result; strict schemas where available"], ["Tool error loop", "Same failing call repeated", "Teaching errors; repeat warning then stop; cap retries"], ["Runaway context", "Input tokens per step climbing fast", "Clip and paginate results; token budget; summarise (next topic)"], ["Goal drift or wandering", "Many distinct calls, no convergence", "Step cap; a plan tool; escalate at the cap"], ["Premature stop", "end_turn with an unverified claim", "A verification tool; require evidence in the final answer"], ["Wrong tool selection", "Calls a plausible but wrong tool", "Consolidate, rename, sharpen descriptions; measure on tasks"], ["Unsafe write", "Irreversible action on a guess", "Risk class, approval, dry run, narrow arguments"], ["Truncated output", "stop_reason max_tokens mid-answer", "Raise max_tokens or lower effort; treat as a distinct stop"]]),
        p("A walk-through on evidence. A teammate reports that a run of the order agent 'burned a lot of tokens and returned nothing'. You pull the step log. This is scenario 3 and scenario 5 from the run above, which are the two real shapes of that complaint. Start with stop reasons, not the transcript."),
        code('text', `== 3 loop: same call again and again
  step 1 stop=tool_use  tok in/out=450/26 total=476   web_search({"query": "Q3 revenue by region"}) ok 176c 
  step 2 stop=tool_use  tok in/out=554/26 total=1056  web_search({"query": "Q3 revenue by region"}) ok 176c 
  step 3 stop=tool_use  tok in/out=658/26 total=1740  web_search({"query": "Q3 revenue by region"}) ERR 143c 
  step 4 stop=tool_use  tok in/out=758/26 total=2524  web_search({"query": "Q3 revenue by region"}) ERR 143c 
  step 5 stop=tool_use  tok in/out=859/26 total=3409   loop_detected
  -> stop=loop_detected steps=5 tokens=3409 answer=''
== 4 step limit: new calls forever
  step 1 stop=tool_use  tok in/out=450/24 total=474   calculator({"expression": "1 + 0"}) ok 1c 
  step 2 stop=tool_use  tok in/out=507/24 total=1005  calculator({"expression": "1 + 1"}) ok 1c 
  step 3 stop=tool_use  tok in/out=565/24 total=1594  calculator({"expression": "1 + 2"}) ok 1c 
  step 4 stop=tool_use  tok in/out=623/24 total=2241  calculator({"expression": "1 + 3"}) ok 1c 
  -> stop=max_steps steps=4 tokens=2241 answer=''
== 5 token budget: fat results
  step 1 stop=tool_use  tok in/out=450/32 total=482   read_file({"path": "notes/definitions.md", "offset": 0, "limit": 60}) ok 959c 
  step 2 stop=tool_use  tok in/out=767/32 total=1281  read_file({"path": "notes/definitions.md", "offset": 20, "limit": 60) ok 797c 
  step 3 stop=tool_use  tok in/out=1043/32 total=2356  read_file({"path": "notes/definitions.md", "offset": 40, "limit": 60) ok 417c 
  step 4 stop=tool_use  tok in/out=1219/32 total=3607  read_file({"path": "notes/definitions.md", "offset": 60, "limit": 60) ok 37c 
  -> stop=token_budget steps=4 tokens=3607 answer=''`, "Real output (excerpt of the scenario run, scenarios 3 to 5). Two runs show two different problems. Run 3: identical web_search calls, the third and fourth returned the warning and the fifth was stopped. Run 5: a different read_file offset each step, results of a few hundred characters that all stay in history, stopped by the budget after crossing it. Scenario 4 sits between them and is a plain step-limit stop."),
        p("Run 3 has one signature: the same call and arguments repeated, and the result size did not change (176 characters for the first two). The model is not learning anything from the call. Look at the tool result it was getting: two lines of qualitative summary with no revenue figures, because web_search is for qualitative background and the question needed numbers. The fix is not in the loop. It is in the tool description (say it does not return figures; use sql_query for numbers) and a hint in the empty or irrelevant result. The loop did its job: it stopped in five steps instead of twelve."),
        p("Run 5 has a different signature: arguments differ each time, so loop detection never fires, but the input tokens per step climb (450, 767, 1,043, 1,219) because each step adds roughly 175 to 320 tokens that stay in history. The fix is again upstream: smaller default page size, a summary-first tool, and an offload pattern where the agent keeps notes in a file instead of re-reading. This is the entry point to context engineering, the next topic."),
        p("The pattern across both: read the stop reason, then the per-step token growth, then the repeated or growing signature, then the last tool result the model saw. In most cases the cause is something the model was shown, not something it decided out of nowhere. That is why logging the tool results, not only the calls, is non-negotiable."),
        callout('practice', "In practice: transcripts and traces are the debugging tool", "Anthropic's tool-writing guide describes the evaluation loop as running tasks, reading the transcripts, and having an agent such as Claude Code refactor tools from them, and it recommends tracking tool-call counts and errors per task: frequent redundant calls point to pagination or limits, frequent invalid-parameter errors point to unclear descriptions. That maps one-to-one onto the two runs above. The OpenAI guide's human-intervention triggers (exceeding failure thresholds and high-risk actions) are also defined in terms of what the logged run did. Sources: both documents, opened."),
      ],
    },
    {
      id: 'connections',
      title: "11. How this connects, and what to remember",
      blocks: [
        list(["**Topic 5, context engineering.** Scenario 5 is the beginning of it: every result stays in history and is re-billed. The 40-step experiment in that topic starts from this agent.", "**Topic 6, harness engineering.** The executor's hook points (before a call, after a call, on error) are where hooks, permissions and sensors attach.", "**Topics 8 and 9, evals and observability.** The JSON step log is a trace. Stop reasons, steps per task and tool error rate are the metrics.", "**Topic 10, security.** Read-versus-write classification is the first cut of the Rule of Two analysis; web_search and read_file are untrusted-content sources.", "**Topic 13 and 15, orchestration and reliability.** The approval callback becomes a durable pause, and the rails become budgets across the whole run.", "**Vertical 1.** The tools are services with timeouts, idempotency and least privilege. Your backend instincts apply, with a non-deterministic caller.", "**Your Deep Research Agent.** Its graph is a workflow with agentic steps, the orchestrator-workers pattern in section 3, with the call budget and loop guards from section 6."]),
        callout('note', "If you only remember five things", "1. An agent is a loop over a stateless API; you own the state, the limits and the stopping. 2. Prefer a workflow when the path is known; add agency where the path truly varies. 3. Tools are interfaces for a model: consolidate, name clearly, describe like a briefing, return small, and make errors say what to do next. 4. Classify tools by risk and enforce approval in the executor, not in the prompt. 5. Log every step with tokens and the results the model saw; when a run goes wrong, the cause is usually in what it was shown."),
      ],
    },
  ],
  sources: [
    { title: "Anthropic: Building effective agents", url: "https://www.anthropic.com/engineering/building-effective-agents", note: "Opened. Workflows vs agents, the five patterns, start with the API, tool design as an agent-computer interface, stopping conditions." },
    { title: "Anthropic: Writing tools for agents", url: "https://www.anthropic.com/engineering/writing-tools-for-agents", note: "Opened. Consolidation, namespacing, high-signal results, token efficiency, description engineering and the evaluation loop." },
    { title: "Anthropic: Handle tool calls", url: "https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls", note: "Opened. tool_use and tool_result shapes, is_error, formatting requirements, untrusted tool results warning." },
    { title: "Anthropic: Parallel tool use", url: "https://platform.claude.com/docs/en/agents-and-tools/tool-use/parallel-tool-use", note: "Opened (read in part). Execution semantics, one result per call, ordering of result blocks, the not-executed error example." },
    { title: "Anthropic: Define tools", url: "https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools", note: "Opened. Tool definition fields, description guidance, consolidation, namespacing, input_examples and their token cost." },
    { title: "Anthropic: Tool runner (SDK)", url: "https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-runner", note: "Opened (read in part). What the runner automates, max_iterations, and when to use the manual loop instead." },
    { title: "OpenAI: Function calling guide", url: "https://developers.openai.com/api/docs/guides/function-calling", note: "Opened. Responses API loop, function_call_output, parallel_tool_calls, strict mode, tool-count and definition guidance." },
    { title: "OpenAI: A practical guide to building agents", url: "https://cdn.openai.com/business-guides-and-resources/a-practical-guide-to-building-agents.pdf", note: "Opened (PDF, pages 13-22 and 29-33). The run loop and exit conditions, single vs multi-agent, tool overload, human-intervention triggers." },
    { title: "Pydantic AI documentation: usage limits and deferred tool approval", url: "https://pydantic.dev/docs/ai/core-concepts/agent/", note: "Read through Context7 excerpts: UsageLimits behaviour (request_limit, tool_calls_limit, checked after the response) and requires_approval." },
    { title: "LangGraph documentation: recursion limit and interrupts", url: "https://docs.langchain.com/oss/python/langgraph/graph-api-control-flow", note: "Read through Context7 excerpts: GraphRecursionError after a superstep limit, and interrupt inside tools for approval." },
  ],
}
