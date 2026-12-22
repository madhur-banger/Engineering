import type { Chain, CodeSnippet, Step, Topic } from '../schema'

type Draft = Step extends infer S ? (S extends unknown ? Omit<S, 'id'> : never) : never
type Pushback = { challenge: string; answer: string }
type OpenMore = { bridge?: string; code?: CodeSnippet; extra?: string; pushbacks?: Pushback[]; hint?: string }
type Lang = CodeSnippet['lang']

const code = (lang: Lang, caption: string, source: string): CodeSnippet => ({ lang, caption, source })

const open = (interviewer: string, modelAnswer: string, keyPoints: string[], more: OpenMore = {}): Draft => ({
  kind: 'open', interviewer, modelAnswer, keyPoints, ...more,
})

const mcq = (
  interviewer: string,
  options: [string, string][],
  answerIndex: number,
  more: { bridge?: string; code?: CodeSnippet } = {},
): Draft => ({
  kind: 'mcq', interviewer, options: options.map(([text, why]) => ({ text, why })), answerIndex, ...more,
})

const oneword = (interviewer: string, accepted: string[], explanation: string, bridge?: string): Draft => ({
  kind: 'oneword', interviewer, accepted, explanation, ...(bridge ? { bridge } : {}),
})

const bug = (
  interviewer: string,
  snippet: CodeSnippet,
  bugLines: number[],
  explanation: string,
  more: { bridge?: string; fixedSource?: string } = {},
): Draft => ({ kind: 'code-bug', interviewer, code: snippet, bugLines, explanation, ...more })

const fill = (
  interviewer: string,
  lang: Lang,
  template: string,
  blanks: string[][],
  explanation: string,
  bridge?: string,
): Draft => ({ kind: 'code-fill', interviewer, lang, template, blanks, explanation, ...(bridge ? { bridge } : {}) })

const chain = (
  id: string,
  level: Chain['level'],
  title: string,
  setup: string,
  takeaway: string,
  steps: Draft[],
): Chain => ({
  id,
  title,
  level,
  setup,
  takeaway,
  steps: steps.map((s, i) => ({ ...s, id: `${id}-${i + 1}` }) as Step),
})
const pythonConcepts: Chain[] = [
  chain(
    'ifd-py-mutability',
    'warmup',
    'Python: mutable vs immutable, is vs ==, copy vs deepcopy',
    'The most common Python warm-up. It sounds trivial, and the follow-ups are where weak candidates give themselves away: aliasing, identity, shallow copies.',
    'Names point at objects. Mutable objects change in place, so aliases see the change; == compares values, is compares identity; copy() is one level deep.',
    [
      open(
        'What is the difference between mutable and immutable types in Python, and why does it matter?',
        `Immutable objects cannot change after creation: int, float, str, tuple, frozenset, bytes. Mutable ones can: list, dict, set, and most classes I write. It matters because a variable is a name pointing at an object, not a box holding a value. If two names point at the same list, a change through one shows through the other. A tuple is only shallowly immutable: it can hold a list, and that list can still change.`,
        ['Names refer to objects; assignment never copies', 'Immutable: int, str, tuple, frozenset, bytes; mutable: list, dict, set', 'Tuples are shallowly immutable', 'Hashability follows immutability for dict keys and set members'],
        {
          code: code('python', 'A tuple does not stop its list from changing', `t = (1, [2, 3])
t[1].append(4)
print(t)  # (1, [2, 3, 4])
try:
    t[0] = 9
except TypeError as e:
    print(e)  # 'tuple' object does not support item assignment`),
          extra: `Why it matters in real code: a function that receives a list and mutates it changes the caller's data, and a default argument that is a list is shared across calls (see the mutable default chain). A tuple containing a list is not hashable, so it cannot be a dict key even though tuples usually can.`,
          pushbacks: [{ challenge: 'So when I write x = x + 1 on an int, you are saying the int changed?', answer: `No. Ints are immutable, so x + 1 creates a new int object and the name x is rebound to it. The old object is untouched. The same line on a list with += is different: list += mutates in place, so every alias sees it. That difference between rebinding and mutating is the whole topic.` }],
        },
      ),
      open(
        'What is the difference between == and is? When would you use is?',
        `== asks whether two objects are equal by value, and it calls __eq__. is asks whether two names point at the very same object, which compares identity, effectively the memory address. Two separate lists with the same items are == but not is. I use is for singletons, almost always None: x is None, never x == None, because a class can override __eq__ and make that comparison lie.`,
        ['== is value equality via __eq__; is is object identity', 'Use is None / is not None', 'Never use is for ints or strings'],
        {
          bridge: 'Follow-up: Why not use is for small integers? I thought Python caches them.',
          code: code('python', 'Identity versus equality', `a = [1, 2]
b = [1, 2]
c = a
print(a == b, a is b, a is c)  # True False True
x = None
print(x is None)  # True`),
          extra: `Small-int caching (-5 to 256 in CPython) and string interning are implementation details, not language guarantees. 'a is b' can be True for 256 and False for 257, and the result can differ between the REPL and a script. Relying on it is a bug waiting for a different interpreter or version. Since Python 3.8, comparing with a literal using is raises a SyntaxWarning.`,
          pushbacks: [{ challenge: 'But a is b worked for 100 in my test. Why is that wrong?', answer: `It worked because CPython happens to cache small integers. That is an optimisation, not a promise. Use == for values and is only for None, True, False and sentinel objects I created myself.` }],
        },
      ),
      mcq(
        'What does this print?',
        [
          ['[[1], [2]]', 'That would need a deep copy; copy() leaves the inner lists shared.'],
          ['[[1, 9], [2, 9]]', 'Only the first inner list was appended to, and the print shows the original list a, whose second inner list is untouched.'],
          ['[[1, 9], [2]]', 'Correct. list.copy() is shallow: the outer list is new, but both lists contain the same inner list objects.'],
          ['An error, because lists cannot be copied', 'list.copy() exists and works; the catch is that it copies only the outer list, not what it contains.'],
        ],
        2,
        {
          bridge: 'Follow-up on that: Now a copy question. Predict the output.',
          code: code('python', 'Shallow copy', `a = [[1], [2]]
b = a.copy()
b[0].append(9)
print(a)`),
        },
      ),
      oneword(
        'What property must an object have to be used as a dict key or set member?',
        ['hashable', 'hash', '__hash__'],
        `It must be hashable: it has a __hash__ that never changes during its lifetime and is consistent with __eq__. That is why strings, numbers and tuples of hashables work, and lists, dicts and sets do not.`,
        'Last one on this: dict and set lookups depend on a single property of the key.',
      ),
    ],
  ),

  chain(
    'ifd-py-mutable-default',
    'core',
    'Python: the mutable default argument trap',
    'The classic Python trap question. Interviewers show you the function and watch whether you can predict the output and explain when the default is evaluated.',
    'Defaults are evaluated once, at def time. Use None as the sentinel, create the container inside, and use default_factory in dataclasses.',
    [
      bug(
        'This function should return a fresh list for each call that does not pass one. It does not. Which line is the bug?',
        code('python', 'Buggy', `def add_item(item, bucket=[]):
    bucket.append(item)
    return bucket

print(add_item("a"))
print(add_item("b"))  # ['a', 'b'], not ['b']`),
        [1],
        `The default [] is evaluated once, when the def statement runs, and that same list object is reused by every call that omits the argument. So the second call appends to the first call's list.`,
        { fixedSource: `def add_item(item, bucket=None):
    if bucket is None:
        bucket = []
    bucket.append(item)
    return bucket` },
      ),
      open(
        'Explain why it happens and how you would fix it.',
        `A def statement is executed when the module is loaded, and default values are evaluated right then, once. The function object stores that one list in its defaults, so every call without an argument gets the same list. The fix is a None sentinel: default to None, and inside the function create a new list if the argument is None.`,
        ['Defaults are evaluated once at definition time', 'Sentinel None, create inside the body', 'Test is None, not truthiness, so an intentional empty list is respected'],
        {
          bridge: 'Follow-up: Is there ever a good reason to rely on this behaviour?',
          code: code('python', 'Fixed version and the stored default', `def add_item(item, bucket=None):
    if bucket is None:
        bucket = []
    bucket.append(item)
    return bucket

def f(x=[]): ...
print(f.__defaults__)  # ([],) -- one shared list lives on the function`),
          extra: `Deliberate use exists as a cheap memo cache (def fib(n, _memo={})), but a module-level dict or functools.cache is clearer, so I would not write it that way in new code. Immutable defaults (ints, strings, None, tuples) are safe. Linters flag this: ruff rule B006 (mutable-argument-default).`,
          pushbacks: [{ challenge: 'Why not just copy the list at the start of the function instead of using None?', answer: `Copying protects the caller's list from being mutated, which is a different problem, but it does not fix the shared default. If the default is still [], the first call mutates the shared object unless I copy it too. Using None as the default is cleaner: there is nothing shared to protect.` }],
        },
      ),
      open(
        'Does the same trap exist in dataclasses or Pydantic models?',
        `Dataclasses guard against it: writing tags: list = [] raises a ValueError at class creation and tells you to use default_factory. So I write tags: list[str] = field(default_factory=list), and the factory runs for each instance. Pydantic is more forgiving: it copies mutable defaults for each instance, so tags: list[str] = [] is safe there, though I still prefer Field(default_factory=list) because it states the intent.`,
        ['dataclass: ValueError for list/dict/set defaults; use field(default_factory=list)', 'Pydantic copies mutable defaults per instance', 'Class-level mutable attributes are shared across instances'],
        {
          bridge: 'Follow-up on that: What about dataclasses and Pydantic, do they have the same problem?',
          code: code('python', 'dataclass refuses a bare list default', `from dataclasses import dataclass, field

@dataclass
class Order:
    tags: list[str] = field(default_factory=list)

try:
    @dataclass
    class Bad:
        tags: list[str] = []
except ValueError as e:
    print(e)  # mutable default <class 'list'> for field tags is not allowed: use default_factory`),
        },
      ),
      oneword(
        'Which argument of dataclasses.field() gives each instance its own fresh list?',
        ['default_factory', 'field(default_factory=list)'],
        `default_factory takes a zero-argument callable and calls it for every new instance, so each one gets its own list, dict or set.`,
        'Quick check: the name of the field() argument.',
      ),
    ],
  ),

  chain(
    'ifd-py-containers',
    'core',
    'Python: list, dict and set internals and complexity',
    'Big-O for the built-in containers, and what a hash table actually does. Asked as a warm-up for any data-heavy role.',
    'List: O(1) index and append, O(n) membership and insert-at-front. Dict and set: O(1) average via hashing. deque for queues.',
    [
      open(
        'What is the time complexity of the common operations on a list, a dict and a set?',
        `A list is a dynamic array. Index and append are O(1), append amortised. Membership with "in", remove and insert at the front are O(n). A dict and a set are hash tables: lookup, insert, delete and membership are O(1) on average, and O(n) in the worst case if many keys collide. So if I test membership repeatedly in a loop, I convert the list to a set first.`,
        ['list: O(1) index/append, O(n) in/insert(0)/remove', 'dict/set: O(1) average, O(n) worst case', 'Convert to a set for repeated membership tests', 'Dict order is insertion order, guaranteed since 3.7'],
        {
          code: code('python', 'Same question, very different cost', `ids = list(range(1_000_000))
fast = set(ids)

999_999 in ids   # scans up to 1,000,000 items: O(n)
999_999 in fast  # one hash lookup: O(1) on average`),
          extra: `A dict stores keys in a sparse hash table plus a compact entries array (that is how it keeps insertion order). Keys must be hashable and equal keys must have equal hashes. Resizing happens when the table gets about two thirds full, which is why a single insert can be O(n) but the amortised cost stays O(1). A set is the same structure without values.`,
        },
      ),
      mcq(
        'You need a FIFO queue with many pops from the front. Which structure is best?',
        [
          ['collections.deque with popleft()', 'Correct. A deque is a doubly linked block structure with O(1) appends and pops at both ends.'],
          ['list with pop(0)', 'pop(0) shifts every remaining element: O(n) per pop.'],
          ['set', 'A set is unordered and has no popleft, so it cannot give first-in, first-out behaviour.'],
          ['dict', 'A dict maps keys to values; it has no operation that removes the oldest item cheaply as a queue does.'],
        ],
        0,
        { bridge: 'Follow-up: Your list-based queue is slow at a million items. What is wrong with it?' },
      ),
      fill(
        'Fill in the queue operations.',
        'python',
        `from collections import deque

q = ___([1, 2, 3])
q.append(4)
first = q.___()   # 1, removed from the left`,
        [['deque'], ['popleft']],
        `deque([...]) builds the queue and popleft() removes from the left in O(1). A list's pop(0) would shift all the other elements.`,
        'Next: Write it.',
      ),
      open(
        'Why do dict keys need to be hashable, and what happens if I mutate an object used as a key?',
        `The dict computes hash(key) to pick a slot, then uses == to confirm the match, so the hash has to stay the same for the key's whole life and equal keys must hash equally. Lists are mutable, so Python refuses to hash them. If I define a hash from mutable fields and then mutate them, the dict would look in the wrong slot and the key would seem to vanish. So keys should be immutable.`,
        ['hash picks the slot, == confirms the key', 'Equal objects must have equal hashes', 'Defining __eq__ alone makes a class unhashable', 'Mutating a key after insertion breaks lookup'],
        {
          bridge: 'Follow-up on that: You said keys must be hashable. Why, and what breaks if I mutate a key?',
          pushbacks: [{ challenge: 'Then why can a tuple be a key sometimes and not other times?', answer: `A tuple's hash is built from its items' hashes. A tuple of ints or strings is hashable. A tuple that contains a list is not, because hashing the list fails. So the tuple type is hashable only when all of its contents are.` }],
        },
      ),
    ],
  ),

  chain(
    'ifd-py-generators',
    'core',
    'Python: comprehensions, generators and iterators',
    'Memory, laziness and the iterator protocol. The follow-up traps are "consumed twice" and "what does a for loop really call".',
    'A generator is a lazy one-shot iterator. Comprehensions build everything now; generator expressions produce on demand and can be consumed only once.',
    [
      open(
        'What is the difference between a list comprehension and a generator expression, and when would you pick each?',
        `A list comprehension builds the whole list in memory right now. A generator expression, with parentheses, produces items one at a time, on demand, so memory stays constant no matter how many items there are. I use a generator when I loop once over something large or streamed, like lines in a file, or when I feed it straight into sum, any or max. The trade-off: a generator is one-shot. Once consumed, it is empty.`,
        ['List comprehension: eager, in memory, reusable', 'Generator expression: lazy, O(1) memory, one pass only', 'Feeds naturally into sum, any, all, max, join'],
        {
          code: code('python', 'Eager versus lazy', `squares_list = [n * n for n in range(5)]   # built now
squares_gen = (n * n for n in range(5))    # nothing computed yet

print(sum(squares_gen))  # 30
print(list(squares_gen)) # [] : already exhausted`),
          pushbacks: [{ challenge: `Generators seem like extra complexity. Why not always build a list?`, answer: `Because a list holds everything in memory at once and I often need only one pass. Reading a large file line by line or streaming rows from a query with a list would cost memory for nothing. When I need len, indexing or several passes, I use a list. It is a choice per use, not a rule.` }],
        },
      ),
      bug(
        'The second print should show the squares, but it prints an empty list. Which line is the root cause?',
        code('python', 'Buggy', `squares = (n * n for n in range(5))
total = sum(squares)
print(total)
print(list(squares))  # expected [0, 1, 4, 9, 16]`),
        [1],
        `The root cause is line 1: a generator expression can be consumed only once, but the code needs two passes. sum() on line 2 uses it up, so list(squares) on line 4 gets nothing. Build a list with square brackets if it is needed twice, or create the generator again.`,
        { bridge: 'Follow-up: Spot the bug.', fixedSource: `squares = [n * n for n in range(5)]
total = sum(squares)
print(total)
print(squares)` },
      ),
      open(
        'What does a for loop actually do? Explain the iterator protocol.',
        `for x in obj first calls iter(obj), which calls obj.__iter__() and returns an iterator. Then it calls next() on that iterator, which calls __next__(), repeatedly. When the iterator has nothing left it raises StopIteration, and the loop catches that and ends quietly. An iterable is anything with __iter__. An iterator is an iterable that also has __next__ and returns itself from __iter__.`,
        ['iter() then repeated next(); StopIteration ends the loop', 'Iterable has __iter__; iterator also has __next__', 'A generator function returns an iterator'],
        {
          bridge: 'Follow-up on that: So what is under the hood of a for loop? Write it by hand.',
          code: code('python', 'A for loop, unrolled', `items = [10, 20]
it = iter(items)
while True:
    try:
        x = next(it)
    except StopIteration:
        break
    print(x)`),
          extra: `Lists are iterables but not iterators: you can iterate a list many times because each for loop calls iter() and gets a fresh iterator. A file object or a generator is its own iterator, so it can be walked once. A StopIteration raised inside a generator body is turned into a RuntimeError (PEP 479), so write return rather than raising it yourself.`,
        },
      ),
      oneword(
        'What exception signals that an iterator has no more items?',
        ['StopIteration', 'stopiteration'],
        `StopIteration is raised by next() when the iterator is exhausted, and the for statement catches it to end the loop.`,
        'Rapid fire: the signal.',
      ),
    ],
  ),

  chain(
    'ifd-py-closures-scope',
    'core',
    'Python: closures, LEGB scoping, nonlocal and late binding',
    'Scope questions show up as small puzzles. The two classic ones are UnboundLocalError and lambdas in a loop.',
    'Python resolves names Local, Enclosing, Global, Built-in. Assignment makes a name local unless declared nonlocal or global. Closures capture variables, not values.',
    [
      open(
        'Explain Python name resolution. What is LEGB, and what is a closure?',
        `When I use a name, Python looks in the local scope, then any enclosing function scope, then the module's global scope, then the built-ins: Local, Enclosing, Global, Built-in. A closure is a function that remembers variables from the enclosing function after that function has returned. The key detail is that assignment inside a function makes that name local for the whole function, unless I declare it global or nonlocal. That is where UnboundLocalError comes from.`,
        ['L, E, G, B lookup order', 'A closure keeps its enclosing variables alive', 'Assigning anywhere in a function makes the name local to it', 'nonlocal for enclosing, global for module level'],
        {
          code: code('python', 'A closure over a counter', `def make_counter():
    n = 0
    def inc():
        nonlocal n
        n += 1
        return n
    return inc

c = make_counter()
print(c(), c(), c())  # 1 2 3`),
        },
      ),
      bug(
        'This raises UnboundLocalError when called. Which line is the problem?',
        code('python', 'Buggy', `def make_counter():
    n = 0
    def inc():
        n += 1
        return n
    return inc

c = make_counter()
c()`),
        [4],
        `n += 1 assigns to n, so Python treats n as a local of inc(). The local has no value yet when it is read, so it raises UnboundLocalError. Declare nonlocal n before the increment.`,
        { bridge: 'Follow-up: Find the bug.', fixedSource: `def make_counter():
    n = 0
    def inc():
        nonlocal n
        n += 1
        return n
    return inc` },
      ),
      mcq(
        'What does this print?',
        [
          ['[0, 1, 2]', 'That is what many people expect, but the lambdas look up i when they are called.'],
          ['[3, 3, 3]', 'The loop variable stops at 2, the last value from range(3).'],
          ['An error', 'The code runs without error; the surprise is the output, which comes from late binding.'],
          ['[2, 2, 2]', 'Correct. All three lambdas share the same variable i, which is 2 once the loop is over. This is late binding.'],
        ],
        3,
        {
          bridge: 'Follow-up on that: Predict the output.',
          code: code('python', 'Late binding', `fns = [lambda: i for i in range(3)]
print([f() for f in fns])`),
        },
      ),
      open(
        'How do you fix that, and what is a decorator in terms of closures?',
        `To fix late binding I bind the value at definition time with a default argument: lambda i=i: i. Then each function keeps its own number. A decorator is the same idea applied on purpose: a function that takes a function and returns a new function, which is a closure over the original. Writing @log above def f is exactly f = log(f).`,
        ['Bind with a default argument: lambda i=i: i', 'Closures capture variables, not values', '@dec above def f means f = dec(f)'],
        {
          bridge: 'Follow-up on that: How do you fix it? And what does it have to do with decorators?',
          code: code('python', 'Fixed by binding the value', `fns = [lambda i=i: i for i in range(3)]
print([f() for f in fns])  # [0, 1, 2]`),
          pushbacks: [{ challenge: 'Why not make i global and avoid all this?', answer: `Making it global would not help: a global is still one variable shared by every function, so they would all see the final value, and I would add shared mutable state on top. The right fix is to bind the current value at creation time.` }],
        },
      ),
    ],
  ),

  chain(
    'ifd-py-gil-concurrency',
    'deep',
    'Python: the GIL, threads vs processes vs asyncio, and blocking the loop',
    'Concurrency is asked in two layers: what the GIL is, and which tool you pick for which workload. Your ChefPulse work gives you a real example, so use it.',
    'The GIL limits CPU parallelism in threads, not I/O waiting. I/O-bound: asyncio or threads. CPU-bound: processes. Never block the event loop.',
    [
      open(
        'What is the GIL, and when do you choose threads, processes or asyncio?',
        `The GIL is a lock in standard CPython that lets only one thread run Python bytecode at a time. So threads do not speed up CPU-bound Python code. They still help with I/O, because a thread waiting on the network releases the lock. My rule: I/O-bound with many connections, use asyncio, or threads when the libraries are blocking. CPU-bound, use processes, via multiprocessing or ProcessPoolExecutor, or move the hot loop into native code like NumPy.`,
        ['GIL: one thread executes bytecode at a time in CPython', 'Threads still help with I/O because they release the GIL while waiting', 'I/O-bound: asyncio or threads; CPU-bound: processes or native code', 'Processes pay for pickling and separate memory'],
        {
          extra: `Free-threaded CPython, a separate build that runs without the GIL (PEP 703), arrived as experimental in 3.13 and has been officially supported since 3.14 (PEP 779), but it is still an optional build, not the default, and some C extensions need updating for it. The GIL is also released inside many C extensions, such as NumPy and hashlib, for large operations.`,
          pushbacks: [{ challenge: 'So threads are useless in Python?', answer: `No. They are useless for speeding up pure-Python CPU work. For I/O they are fine: ten threads waiting on ten HTTP responses overlap properly. They are also the simplest way to put a blocking library behind an async server, which is what I did with to_thread.` }],
        },
      ),
      mcq(
        'Match the workload to the tool: calling 500 slow HTTP endpoints and combining the results.',
        [
          ['multiprocessing, one process per request', 'Far too heavy; the work is waiting, not computing.'],
          ['asyncio with an async HTTP client, or a thread pool', 'Correct. The time is spent waiting on the network, so many in-flight requests on one loop or a thread pool overlap well.'],
          ['A single synchronous for loop', 'It works, but the waits add up one after another.'],
          ['Rewrite it in Cython', 'Faster bytecode does not make the network faster.'],
        ],
        1,
        { bridge: 'Follow-up: Which tool for this workload?' },
      ),
      bug(
        'This FastAPI handler is async, yet under load every other request stalls. Which line is the problem?',
        code('python', 'Buggy', `import time
from fastapi import FastAPI

app = FastAPI()

@app.get("/report")
async def report():
    time.sleep(2)  # stands in for a blocking client or driver call
    return {"ok": True}`),
        [8],
        `time.sleep blocks the thread that runs the event loop, so no other coroutine can run for those two seconds. Use await asyncio.sleep(2) for a real wait, await asyncio.to_thread(blocking_call) for a blocking library, or declare the endpoint with plain def so FastAPI runs it in a threadpool.`,
        { bridge: 'Follow-up on that: Spot what is wrong.', fixedSource: `import asyncio

@app.get("/report")
async def report():
    await asyncio.sleep(2)
    return {"ok": True}` },
      ),
      open(
        'Where did you hit this in your own work?',
        `In ChefPulse the prediction endpoint is async, but it also used blocking model and database code. We moved those parts off the loop with asyncio.to_thread, and the code releases the pooled database connection before the slow call, because holding it across an await let a burst of requests exhaust the pool. Any throughput figure from that work comes from a synthetic benchmark with a simulated LLM, and I label it that way.`,
        ['asyncio.to_thread for blocking calls from async code', 'Release pooled connections before long awaits', 'Say synthetic benchmark; do not quote the number as production'],
        {
          bridge: 'Follow-up on that: Have you actually met this in a project, or only read about it?',
          code: code('python', 'Pattern used in ChefPulse app/api/predictions.py (shape, simplified)', `import asyncio

def load_recipe(recipe_id: int):
    ...  # blocking SQLAlchemy query

async def create_prediction(recipe_id: int):
    recipe = await asyncio.to_thread(load_recipe, recipe_id)
    return recipe`),
          extra: `[confirm: your exact role in these changes before saying "I"; the repo shows the pattern in app/api/predictions.py and app/agent/providers/local_llm.py.] The repo comment in predictions.py describes the pool-exhaustion deadlock. Keep the simulated-benchmark label whenever a throughput or latency number is spoken.`,
        },
      ),
    ],
  ),

  chain(
    'ifd-py-exceptions-contextmanagers',
    'core',
    'Python: exceptions, try/except/else/finally and context managers',
    'Error-handling hygiene, the order of try/except/else/finally, and what with really does.',
    'Catch the narrowest exception, use else for the success path, finally for cleanup, and with for guaranteed release.',
    [
      open(
        'How do you handle exceptions in Python? Explain try, except, else and finally.',
        `try holds the code that might fail. except catches a specific exception type. else runs only if the try block raised nothing, and finally always runs, whether there was an error or not, even after a return. I catch the narrowest type that I can handle, never a bare except, because that also catches KeyboardInterrupt and SystemExit. When I convert one error into another I use raise NewError(...) from err, so the chain is kept.`,
        ['except specific types; never bare except', 'else = no exception happened; finally = always', 'Keep the try block small', 'raise ... from err keeps the cause'],
        {
          code: code('python', 'The four clauses', `def parse_port(raw: str) -> int:
    try:
        port = int(raw)
    except ValueError as err:
        raise ValueError(f"bad port: {raw!r}") from err
    else:
        return port
    finally:
        print("parsed once")`),
          pushbacks: [{ challenge: `Is it acceptable to catch Exception at the top of a request handler?`, answer: `At a boundary, yes: a web handler or a job loop should catch broad errors, log them with the traceback and return a clean 500, so one bad request does not kill the process. What I avoid is catching broadly in the middle of the code and carrying on silently, which hides bugs.` }],
        },
      ),
      mcq(
        'What does this print?',
        [
          ['try', 'The return value is computed first, but finally runs before the function actually returns.'],
          ['try, then finally', 'finally cannot run after the function has already returned.'],
          ['Only finally', 'finally runs as well, so its print happens; the return value is still returned afterwards.'],
          ['finally, then try', 'Correct. The return expression is evaluated, then finally runs, then the value is returned.'],
        ],
        3,
        {
          bridge: 'Follow-up: What is printed, and in what order?',
          code: code('python', 'finally and return', `def f():
    try:
        return "try"
    finally:
        print("finally")

print(f())`),
        },
      ),
      bug(
        'This helper is meant to read a file. Callers sometimes get an empty string and no error at all. Which line is the bug?',
        code('python', 'Buggy', `def read_text(path):
    try:
        with open(path) as f:
            return f.read()
    finally:
        return ""`),
        [6],
        `A return inside finally overrides the earlier return and also swallows any exception that was in flight, so a missing file silently returns an empty string. finally should only clean up, and the with block already does that for the file.`,
        { bridge: 'Follow-up on that: Find the bug.', fixedSource: `def read_text(path):
    with open(path) as f:
        return f.read()` },
      ),
      open(
        'What does the with statement do, and how do you write your own context manager?',
        `with calls __enter__ on the object when the block starts, binds its return value to the name after as, and always calls __exit__ when the block ends, even after an exception. I can write a class with those two methods, or, much shorter, a generator decorated with contextlib.contextmanager: code before the yield is the setup, the yielded value is what as receives, and the cleanup goes in a finally block after the yield.`,
        ['__enter__ / __exit__ run on both success and error', 'contextlib.contextmanager with try/finally around yield', 'Use for files, locks, transactions, temporary state'],
        {
          bridge: 'Follow-up on that: And what does with really do?',
          code: code('python', 'A context manager from a generator', `from contextlib import contextmanager
import time

@contextmanager
def timer(label):
    start = time.perf_counter()
    try:
        yield
    finally:
        print(label, round(time.perf_counter() - start, 3))

with timer("work"):
    sum(range(1_000_000))`),
          extra: `If __exit__ returns a truthy value, it suppresses the exception, which is how contextlib.suppress works. Without try/finally around the yield, an exception inside the with block would skip the cleanup lines in a generator-based manager.`,
        },
      ),
    ],
  ),

  chain(
    'ifd-py-dataclass-pydantic-typing',
    'core',
    'Python: dataclasses vs Pydantic vs TypedDict, and what type hints really do',
    'The "what are type hints actually for" question, and the choice between three ways to describe data. You use Pydantic daily in FastAPI, so be precise.',
    'Type hints are not enforced at runtime. dataclass is a plain data class; Pydantic validates and coerces at runtime; mypy checks statically.',
    [
      open(
        'What is the difference between a dataclass, a Pydantic model and a TypedDict?',
        `A dataclass saves me writing __init__, __repr__ and __eq__ for a class that mainly holds data, but it does no validation: a string in an int field is accepted. A Pydantic model validates and coerces input at runtime, gives clear errors, and can serialise to JSON, so I use it at boundaries: request bodies, config, LLM output. A TypedDict is just a type description of a plain dict. At runtime it is a dict, with nothing checked.`,
        ['dataclass: boilerplate removal, no validation', 'Pydantic: runtime validation, coercion, serialisation; use at boundaries', 'TypedDict: static-only shape of a dict', 'Validate at the edge, plain types inside'],
        {
          code: code('python', 'Same field, three behaviours', `from dataclasses import dataclass
from pydantic import BaseModel, ValidationError

@dataclass
class A:
    age: int

class B(BaseModel):
    age: int

print(A(age="abc"))      # A(age='abc'): accepted, wrong
try:
    B(age="abc")
except ValidationError:
    print("B rejected it")
print(B(age="42"))       # age=42, coerced in lax mode`),
          extra: `Pydantic v2 is lax by default: the string "42" is coerced to 42. Turn on strict mode with model_config = ConfigDict(strict=True) or Field(strict=True) when coercion would hide a bug. In your repos: ChefPulse pins pydantic 2.5.3 in backend/requirements.txt and the Deep Research agent resolves 2.13.x in uv.lock; both are Pydantic v2.`,
          pushbacks: [{ challenge: 'Python has type hints, so why do I need Pydantic to check them?', answer: `Because the interpreter ignores annotations at runtime. They exist for tools like mypy and for libraries that read them. Data from a request or from an LLM arrives as untrusted JSON, and nothing checks it unless something like Pydantic does it at that boundary.` }],
        },
      ),
      mcq(
        'Which statement about type hints is correct?',
        [
          ['Python raises TypeError if a function receives the wrong annotated type', 'It does not; the interpreter stores annotations as metadata and never checks them against the arguments.'],
          ['They make the code faster', 'Annotations are not used to optimise execution, so they have no effect on speed.'],
          ['They are checked by tools such as mypy before the program runs; the interpreter does not enforce them', 'Correct. Static checkers read them; libraries like Pydantic and FastAPI also read them at runtime.'],
          ['They are required for the code to run', 'They are optional, so code without any annotations runs exactly the same.'],
        ],
        2,
        { bridge: 'Follow-up: What do the hints do for a plain function?' },
      ),
      open(
        'How do you use mypy in a project, and what does it not catch?',
        `I run mypy in CI next to the tests, so a type regression fails the build. In the Deep Research agent, mypy is one of the gates, configured in pyproject with ignore_missing_imports for libraries without stubs. It catches wrong argument types, missing None checks, and misspelled attributes. It does not catch bad data at runtime, such as a malformed API response, and any Any in the code switches checking off.`,
        ['Run mypy in CI as a gate', 'Catches static mismatches and missing None checks', 'Does not validate runtime data; Any disables checking'],
        {
          bridge: 'Follow-up on that: Do you use mypy, and what would it miss?',
          extra: `The Deep Research pyproject lists mypy and ruff in the dev group and sets python_version 3.12 with ignore_missing_imports. [confirm: that the mypy gate runs in your CI workflow; the repo claim is in your resume bullet, so check the workflow file before saying it.]`,
        },
      ),
      oneword(
        'Name the most common static type checker for Python.',
        ['mypy', 'pyright'],
        `mypy is the reference checker (pyright is the other common one). Both read annotations and report mismatches without running the code.`,
        'Name it: the tool.',
      ),
    ],
  ),

  chain(
    'ifd-py-packaging',
    'core',
    'Python: virtualenvs, pip, uv, pyproject, editable installs and namespace packages',
    'Environment and packaging questions come up for anyone who says Docker and reproducibility. Your Mercor work is a direct example, so tie it in.',
    'A venv isolates dependencies, pyproject.toml declares the project, a lock file pins everything, and an editable install links the source tree into site-packages.',
    [
      open(
        'What is a virtual environment, and how do pip, uv and pyproject.toml fit together?',
        `A virtual environment is an isolated Python install with its own site-packages, so one project's dependencies do not collide with another's. pyproject.toml is the project's declaration: name, Python version, dependencies and the build backend. uv is a much faster tool that does the same job, creates the environment, and writes a uv.lock file that pins exact versions for every platform.`,
        ['venv isolates site-packages per project', 'pyproject.toml declares; a lock file pins', 'uv is a fast pip/venv/lock tool; uv.lock is its lock file', 'Same pinned versions in CI, Docker and dev'],
        {
          code: code('bash', 'A typical uv flow', `uv sync                       # create .venv and install from uv.lock
uv run pytest                 # run inside that environment
uv add "httpx>=0.27"          # add a dependency, update pyproject and uv.lock`),
          extra: `Confirmed in your repo: Deep Research has pyproject.toml (requires-python >=3.11, setuptools build backend) and uv.lock; ChefPulse's backend uses a pinned requirements.txt. A requirements file with == pins is a lock in spirit; a pyproject with ranges is not, because ranges resolve differently over time.`,
          pushbacks: [{ challenge: 'Why use uv at all? pip works.', answer: `pip works, and I would not switch a working project just for fashion. I chose uv for two practical reasons: installs and resolution are much faster, and uv.lock records exact versions with hashes in one file so every machine gets the same tree. If a team standardised on pip-tools or poetry, I would use that.` }],
        },
      ),
      open(
        'What does pip install -e . do, and what goes wrong without a pyproject.toml or setup.py?',
        `An editable install puts a link to my source directory into the environment, so imports resolve to my working tree and changes show up without reinstalling. It needs a build definition, a pyproject.toml or setup.py; without one pip fails with an error that the directory is not a Python project. In the Mercor work I packaged each environment in Docker so it reproduced on a clean machine, which is exactly where a missing install shows up.`,
        ['Editable install = link to the source tree', 'Needs pyproject.toml or setup.py', 'PYTHONPATH and cwd hide missing installs; test in a clean container', 'Verify packaging from a clean image'],
        {
          bridge: 'Follow-up: In your Mercor work you restored old repos. What do you actually do about installs?',
          extra: `Correction to a common belief: pip install -e . without a project definition does not silently do nothing; it errors. Say that it errors; code that seems to work without an install is usually importable only because of the working directory. Keep Mercor details generic: techniques, not the client or the repos.`,
        },
      ),
      open(
        'What is a namespace package, and how can it break an import?',
        `A regular package is a directory with an __init__.py. A namespace package has none; under PEP 420 Python still imports it and can merge same-named directories from different places on the path. It breaks when a stray directory shadows the package I expect, or when setup.py find_packages skips a directory without __init__.py and the package is left out of the install. I check what actually got installed.`,
        ['PEP 420: a directory without __init__.py is still importable', 'Same-named directories can merge or shadow', 'find_packages skips directories without __init__.py; find_namespace_packages includes them'],
        {
          bridge: 'Follow-up on that: What is a namespace package, and how did it bite you?',
          extra: `[confirm: whether you personally hit this in a Mercor repo before saying it happened; as an answer it is a mechanism you know, not a story.]`,
        },
      ),
      fill(
        'Fill in the build-system table of a pyproject.toml, as in your Deep Research repo.',
        'toml',
        `[build-system]
requires = ["___>=68"]
___ = "setuptools.build_meta"`,
        [['setuptools'], ['build-backend']],
        `requires lists what is needed to build the project, and build-backend names the entry point that pip calls. setuptools.build_meta is the standard setuptools backend.`,
        'Now: Write the section that tells pip how to build the project.',
      ),
    ],
  ),
]
const pythonSyntax: Chain[] = [
  chain(
    'ifd-sx-args-kwargs',
    'core',
    'Syntax: *args, **kwargs, keyword-only (*) and positional-only (/) parameters',
    'Can you read and write a function signature with every parameter kind, and predict which call raises TypeError?',
    'Parameters before / are positional-only, parameters after * are keyword-only; *args and **kwargs collect the rest, and the same stars unpack at the call site.',
    [
      fill(
        'Complete the signature: host must be positional-only, port is a normal parameter with a default, timeout must be passed by keyword, and extra keywords are collected.',
        'python',
        `def connect(host, ___, port=5432, ___, timeout, **options):
    ...`,
        [['/'], ['*']],
        `The / ends the positional-only parameters (host), and the bare * starts the keyword-only ones (timeout). Everything after the star must be passed by name, and a keyword-only parameter may have no default even after one that has a default.`,
      ),
      mcq(
        'With the signature def connect(host, /, port=5432, *, timeout, **options), which call is valid?',
        [
          ['connect("db", timeout=3, ssl=True)', 'Correct. host by position, timeout by keyword, and ssl lands in **options.'],
          ['connect("db", 5432, 3)', 'timeout is keyword-only, so the third positional value raises TypeError.'],
          ['connect(host="db", timeout=3)', 'host is positional-only, so passing it by name raises TypeError (it ends up in **options, and host is then missing).'],
          ['connect()', 'host is positional-only and timeout is keyword-only and has no default, so a bare call is missing both.'],
        ],
        0,
        { bridge: 'Follow-up: Which of these calls works?' },
      ),
      open(
        'Explain *args and **kwargs, and what the stars do at a call site.',
        `In a definition, *args collects extra positional arguments into a tuple, and **kwargs collects extra keyword arguments into a dict. At a call site the stars go the other way: f(*items) unpacks a sequence into positional arguments, and f(**options) unpacks a dict into keyword arguments. I use them for wrappers, like decorators, that forward everything untouched, and I avoid them in public functions where an explicit signature documents itself better and lets tools check it.`,
        ['*args is a tuple, **kwargs is a dict', 'Stars at the call site unpack', 'Forwarding wrappers use both; explicit signatures are better elsewhere'],
        {
          bridge: 'Follow-up on that: Explain what they do, in a definition and in a call.',
          code: code('python', 'Collect and unpack', `def show(*args, **kwargs):
    print(args, kwargs)

show(1, 2, a=3)            # (1, 2) {'a': 3}
show(*[1, 2], **{"a": 3})  # same call, unpacked

def log_call(fn):
    def wrapper(*args, **kwargs):
        print("calling", fn.__name__)
        return fn(*args, **kwargs)
    return wrapper`),
          extra: `Merging dicts: {**a, **b} (later keys win) or a | b on Python 3.9+. Passing the same keyword twice, such as f(a=1, **{"a": 2}), raises TypeError. In FastAPI, you do not use **kwargs for parameters; the declared names and types drive validation and docs.`,
          pushbacks: [{ challenge: `Why not make every function take **kwargs so it is flexible?`, answer: `Flexible means unchecked. A typo in a keyword name would be silently accepted, the signature stops documenting itself, and type checkers and IDEs cannot help. I use **kwargs for forwarding wrappers and keep explicit parameters for everything that has meaning.` }],
        },
      ),
    ],
  ),

  chain(
    'ifd-sx-decorator-args',
    'core',
    'Syntax: write a decorator, with and without arguments',
    'The whiteboard question is "write a retry decorator". The follow-ups probe functools.wraps, the return value, and the three nested functions.',
    'A decorator with arguments is a function that returns a decorator that returns a wrapper. Always use functools.wraps and always return the wrapped result.',
    [
      open(
        'Write a decorator retry(times) that retries a function when it raises.',
        `A decorator with an argument needs three levels. The outer function takes the argument and returns the real decorator. The decorator takes the function and returns a wrapper. The wrapper takes any arguments, calls the original in a loop, and returns its result, or re-raises the last error once the attempts run out. I add functools.wraps so the wrapped function keeps its name and docstring, which matters for logs, debuggers and frameworks that inspect functions, FastAPI among them.`,
        ['Three levels: args, function, wrapper', '@functools.wraps(fn) keeps metadata', 'Return the result and re-raise after the last attempt', 'Catch specific exceptions in real code'],
        {
          code: code('python', 'retry(times) decorator', `import functools
import time

def retry(times=3, delay=0.0):
    def decorator(fn):
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            last = None
            for _ in range(times):
                try:
                    return fn(*args, **kwargs)
                except Exception as err:
                    last = err
                    time.sleep(delay)
            raise last
        return wrapper
    return decorator

@retry(times=2)
def flaky():
    ...`),
          extra: `@retry(times=2) means flaky = retry(times=2)(flaky). A decorator used without parentheses (@retry) would pass the function as times, a classic mistake. In real code, retry only on errors that are transient and add backoff with jitter; libraries such as tenacity do this properly.`,
          pushbacks: [{ challenge: 'What does functools.wraps actually buy you? The decorator works without it.', answer: `It copies __name__, __doc__, __module__ and sets __wrapped__ on the wrapper. Without it, every decorated function reports its name as "wrapper", which makes logs and tracebacks confusing, drops the docstring, and can break tools that inspect the signature, such as FastAPI's dependency and parameter detection.` }],
        },
      ),
      bug(
        'This timing decorator works, but every decorated function now returns None. Which line is wrong?',
        code('python', 'Buggy', `import time

def timed(fn):
    def wrapper(*args, **kwargs):
        start = time.perf_counter()
        fn(*args, **kwargs)
        print(fn.__name__, time.perf_counter() - start)
    return wrapper`),
        [6],
        `The wrapper calls fn but drops its return value, so the decorated function always returns None. Store the result, print the time, and return it.`,
        { bridge: 'Follow-up: Here is a timing decorator. Find the bug.', fixedSource: `def timed(fn):
    def wrapper(*args, **kwargs):
        start = time.perf_counter()
        result = fn(*args, **kwargs)
        print(fn.__name__, time.perf_counter() - start)
        return result
    return wrapper` },
      ),
      fill(
        'Fill in the missing pieces of the decorator factory.',
        'python',
        `import functools

def retry(times):
    def decorator(fn):
        @functools.___(fn)
        def wrapper(*args, **kwargs):
            return fn(*args, **kwargs)
        return ___
    return decorator`,
        [['wraps'], ['wrapper']],
        `functools.wraps(fn) copies the original function's metadata onto the wrapper, and decorator returns the wrapper so that the decorated name is bound to it.`,
        'Then: Fill in the skeleton.',
      ),
    ],
  ),

  chain(
    'ifd-sx-contextmanager',
    'core',
    'Syntax: write a context manager with contextlib and as a class',
    'The syntax follow-up to the with-statement question: write both forms and spot the missing try/finally.',
    'Use @contextmanager with try/finally around the yield, or a class with __enter__ and __exit__. Cleanup must run even when the body raises.',
    [
      open(
        'Write a context manager that opens a database transaction and rolls back on error. Show it both ways.',
        `The short form is a generator with contextlib.contextmanager: set up, yield the resource, commit after the yield, and roll back in an except clause that re-raises. The class form has __enter__ that returns the resource and __exit__, which receives the exception type, value and traceback. It commits if there was no exception, rolls back if there was one, and returns False so the exception is not swallowed.`,
        ['@contextmanager: code before yield is __enter__, after is __exit__', 'try/except/else around yield for commit and rollback', '__exit__ receives exc_type, exc, tb; returning True suppresses it', 'Re-raise after rollback'],
        {
          code: code('python', 'Generator form and class form', `from contextlib import contextmanager

@contextmanager
def transaction(conn):
    try:
        yield conn
    except Exception:
        conn.rollback()
        raise
    else:
        conn.commit()

class Transaction:
    def __init__(self, conn):
        self.conn = conn
    def __enter__(self):
        return self.conn
    def __exit__(self, exc_type, exc, tb):
        if exc_type is None:
            self.conn.commit()
        else:
            self.conn.rollback()
        return False`),
          pushbacks: [{ challenge: 'Why not just call commit and rollback by hand in a try/except?', answer: `You can, and it works for one place. The context manager puts the rule in one function, so every caller gets the same guarantee and nobody forgets the rollback on an early return or exception. It is the same reason that I use with open(...) instead of calling close.` }],
        },
      ),
      bug(
        'This helper leaks the file when the body of the with block raises. Which lines are the problem?',
        code('python', 'Buggy', `from contextlib import contextmanager

@contextmanager
def opened(path):
    f = open(path)
    yield f
    f.close()`),
        [6, 7],
        `If the with block raises, the exception is thrown into the generator at the yield and line 7 never runs. The close has to be in a finally block: try: yield f, finally: f.close().`,
        { bridge: 'Follow-up: Find the problem.', fixedSource: `@contextmanager
def opened(path):
    f = open(path)
    try:
        yield f
    finally:
        f.close()` },
      ),
      oneword(
        'Which special method does the with statement call when the block ends?',
        ['__exit__', 'exit'],
        `__exit__(exc_type, exc, tb) is always called when the block ends, with all three set to None when no exception occurred.`,
        'Before we move on: the name.',
      ),
    ],
  ),

  chain(
    'ifd-sx-comprehensions-slicing',
    'warmup',
    'Syntax: comprehensions with conditions, slicing and unpacking',
    'Short syntax reads: write the comprehension, predict the slice, use star unpacking.',
    'Comprehension: expression, for, optional if. Slices are start:stop:step with stop excluded; one star target in unpacking collects the rest.',
    [
      open(
        'Write a dict comprehension that keeps only the positive values, and a nested comprehension that flattens a list of lists.',
        `For the dict: {k: v for k, v in prices.items() if v > 0}. The if filter goes at the end. For flattening, the loops read in the same order as nested for statements: [n for row in rows for n in row]. I keep comprehensions to one condition and two loops; beyond that a normal loop is clearer.`,
        ['Filter goes at the end: for ... if cond', 'Conditional expression goes at the front: a if c else b', 'Nested loops read left to right like nested statements'],
        {
          code: code('python', 'Three comprehensions', `prices = {"a": 3, "b": -1, "c": 5}
positive = {k: v for k, v in prices.items() if v > 0}   # {'a': 3, 'c': 5}
flat = [n for row in [[1, 2], [3]] for n in row]        # [1, 2, 3]
clipped = [p if p > 0 else 0 for p in prices.values()]  # [3, 0, 5]`),
          pushbacks: [{ challenge: `A nested comprehension with two conditions is still one line. Why avoid it?`, answer: `One line is not the same as readable. Once a comprehension needs a second loop and a condition, the reader has to parse it in their head, and a bug is harder to see. A plain loop or a small named helper costs a few lines and is much easier to debug and review.` }],
        },
      ),
      mcq(
        'Given a = [0, 1, 2, 3, 4, 5], what is a[::-2]?',
        [
          ['[4, 2, 0]', 'It starts from the last item, 5, not the second to last.'],
          ['[5, 3, 1]', 'Correct. A negative step walks backwards from the end, taking every second item.'],
          ['[0, 2, 4]', 'That is a[::2], which walks forwards from the start; the negative step reverses the direction.'],
          ['[1, 3, 5]', 'That is a[1::2], which moves forwards from index 1; a negative step starts from the last item.'],
        ],
        1,
        { bridge: 'Follow-up: Now a slice. What is a[::-2]?' },
      ),
      fill(
        'Fill in the unpacking and the filter.',
        'python',
        `first, ___ = [1, 2, 3, 4]        # first=1, rest=[2, 3, 4]
d = {"a": 1, "b": -2}
kept = {k: v for k, v in d.items() ___ v > 0}`,
        [['*rest'], ['if']],
        `A starred target in an assignment collects the remaining items into a list, and the filter condition in a comprehension is introduced by if.`,
        'Okay, now: Fill in the blanks.',
      ),
    ],
  ),

  chain(
    'ifd-sx-generator-send',
    'deep',
    'Syntax: a generator with yield, send() and yield from',
    'A deeper syntax check: generators as coroutines, priming, and delegation.',
    'A generator pauses at yield. send() resumes it with a value, but the first call must be next() (or send(None)) to reach the first yield. yield from delegates to another iterable.',
    [
      open(
        'Write a generator that keeps a running total and accepts new numbers with send().',
        `The generator keeps total in a local variable and loops forever. At the yield it hands the current total out, and when the caller uses send(5), the value arrives as the result of the yield expression, which I add to the total. One subtlety: a new generator has not started, so the first call has to be next(g), called priming, to run it up to the first yield. After that, each send returns the next yielded total.`,
        ['x = yield total: yield is an expression that receives the sent value', 'Prime with next(g) before the first send', 'send returns the next yielded value'],
        {
          code: code('python', 'Running total with send', `def running_total():
    total = 0
    while True:
        x = yield total
        total += x

g = running_total()
next(g)            # prime: runs to the first yield, returns 0
print(g.send(5))   # 5
print(g.send(3))   # 8`),
          pushbacks: [{ challenge: `Is send() used in real code now that we have async and await?`, answer: `Rarely by hand. Native coroutines replaced it for concurrency, and a class is clearer for running state. It still matters because async and await are built on the same machinery, and some libraries and older code use generator coroutines, so understanding it explains how pausing and resuming works.` }],
        },
      ),
      bug(
        'This raises a TypeError. Which line causes it?',
        code('python', 'Buggy', `def running_total():
    total = 0
    while True:
        x = yield total
        total += x

g = running_total()
print(g.send(5))`),
        [8],
        `A just-started generator can only receive None. send(5) before the generator has reached its first yield raises TypeError: can't send non-None value to a just-started generator. Call next(g) first.`,
        { bridge: 'Follow-up: Find the bug.', fixedSource: `g = running_total()
next(g)
print(g.send(5))` },
      ),
      oneword(
        'Which expression delegates to another generator or iterable from inside a generator?',
        ['yield from', 'yield-from'],
        `yield from sub passes every value of sub through, forwards send() and throw(), and gives the sub-generator's return value as the expression's result.`,
        'One word for me: the delegation form.',
      ),
    ],
  ),

  chain(
    'ifd-sx-fstrings',
    'warmup',
    'Syntax: f-strings, format specs and conversions',
    'A common quick syntax check: build the format spec for money, zero padding and percent.',
    'f"{value:spec}" with spec width.precision type; !r calls repr; {x=} prints expression and value. Never build SQL with an f-string.',
    [
      fill(
        'Fill in the format specs so each line prints the commented result.',
        'python',
        `price, n, ratio = 1234.5, 7, 0.256
print(f"{price:___}")  # 1,234.50
print(f"{n:___}")      # 007
print(f"{ratio:___}")  # 25.6%`,
        [[',.2f'], ['03d'], ['.1%']],
        `The comma adds thousands separators and .2f fixes two decimals; 03d zero-pads an integer to width three; .1% multiplies by 100, shows one decimal and adds the percent sign.`,
      ),
      open(
        'What else can an f-string do? Name three things beyond plain substitution.',
        `Alignment and width, like {name:>10} for right-aligned in ten characters. A conversion, like {name!r}, which uses repr, so quotes show and trailing spaces are visible, and that is what I want in error messages. And the self-documenting form, {x=}, which prints the expression and its value, handy for quick debugging. Two things I do not use f-strings for: log messages, where logger.info with %s arguments is lazy, and SQL, where I always use parameters.`,
        ['Width and alignment, :>10', '!r for repr, {x=} for debugging', 'Doubled braces for literal braces', 'Not for logging calls or SQL'],
        {
          bridge: 'Follow-up: What else can an f-string do?',
          code: code('python', 'More than substitution', `name = "ada"
x = 3
print(f"{name!r:>8}|")   # 'ada'|  with padding
print(f"{x=}")           # x=3
print(f"{{literal}}")    # {literal}`),
          pushbacks: [{ challenge: 'Why not use an f-string in a logger call? It is shorter.', answer: `The f-string is built every time, even when that log level is disabled, so I pay for string formatting that nobody sees. With logger.debug("x=%s", x) the formatting only happens if the record is emitted. For SQL it is worse: an f-string puts user data straight into the query text, which is injection.` }],
        },
      ),
      oneword(
        'Which conversion flag inside an f-string makes it use repr()?',
        ['!r', 'r'],
        `{value!r} calls repr(value) instead of str(value). !s is str and !a is ascii.`,
        'Just the term: the flag.',
      ),
    ],
  ),

  chain(
    'ifd-sx-dataclass',
    'core',
    'Syntax: dataclass with field(), frozen, slots and ordering rules',
    'Write the dataclass, then spot the "non-default argument follows default argument" error.',
    'Dataclass fields without defaults must come first, unless kw_only. Use field(default_factory=...) for mutable defaults, frozen=True for immutability.',
    [
      fill(
        'Make an immutable dataclass with a list field that defaults to a new empty list per instance.',
        'python',
        `from dataclasses import dataclass, ___

@dataclass(___=True)
class Job:
    name: str
    tags: list[str] = field(default_factory=list)`,
        [['field'], ['frozen']],
        `field() configures one attribute, here with default_factory so each instance gets its own list, and frozen=True makes assignment to the instance raise FrozenInstanceError.`,
      ),
      bug(
        'This class definition raises a TypeError at import time. Which line?',
        code('python', 'Buggy', `from dataclasses import dataclass

@dataclass
class Job:
    retries: int = 3
    name: str`),
        [6],
        `The generated __init__ would need a required parameter after one with a default, so Python rejects it: non-default argument 'name' follows default argument. Move name above retries, or use @dataclass(kw_only=True).`,
        { bridge: 'Follow-up: Here is a class that will not import. Which line is wrong?', fixedSource: `@dataclass
class Job:
    name: str
    retries: int = 3` },
      ),
      open(
        'What do frozen, slots and __post_init__ do on a dataclass?',
        `frozen=True makes instances immutable, so assigning to a field raises an error, and together with eq it makes the instance hashable. slots=True, available since Python 3.10, generates __slots__, which uses less memory and blocks accidental new attributes. __post_init__ runs right after the generated __init__, and I use it for derived fields or extra validation, since dataclasses do no type checking. Also order=True generates comparison methods based on the field order.`,
        ['frozen: immutable and hashable with eq', 'slots=True (3.10+): less memory, no stray attributes', '__post_init__ for derived fields and checks', 'order=True compares field by field'],
        {
          bridge: 'Follow-up on that: And what do frozen, slots and __post_init__ do?',
          code: code('python', 'Options in one place', `from dataclasses import dataclass, field

@dataclass(frozen=True, slots=True, order=True)
class Version:
    major: int
    minor: int = 0
    label: str = field(default="", compare=False)

    def __post_init__(self):
        if self.major < 0:
            raise ValueError("major must be >= 0")

print(Version(1, 2) < Version(1, 3))  # True`),
          pushbacks: [{ challenge: `Why a dataclass and not a plain class, a namedtuple or just a dict?`, answer: `A dict has no fixed fields and no type checking help. A namedtuple is immutable and indexable like a tuple, which is rarely what I want. A dataclass gives named, typed fields, a generated init, repr and equality, and I can opt into frozen or slots. It removes boilerplate without hiding behaviour.` }],
        },
      ),
    ],
  ),

  chain(
    'ifd-sx-typing',
    'core',
    'Syntax: Optional, Union, X | None, TypedDict, Protocol and Generic',
    'Typing vocabulary and syntax, including what changed in modern Python.',
    'Optional[X] is X | None; the | spelling is current (3.10+). Protocol is structural, TypedDict describes dict shapes, TypeVar or the 3.12 [T] syntax makes generics.',
    [
      open(
        'Write the types for: a function that may return a user or nothing, a dict shape for a movie, an interface with a close method, and a generic box.',
        `A maybe-user is User | None, the modern spelling of Optional[User]. Optional means "or None", not "has a default". A movie dict is a TypedDict with title and year. An interface that anything with a close method satisfies is a Protocol, which is structural, so a class does not have to inherit from it. A generic box uses a TypeVar, or since Python 3.12 the shorter class Box[T] syntax.`,
        ['X | None is Optional[X]; Optional does not mean optional argument', 'TypedDict: shape of a dict, static only', 'Protocol: structural typing', 'TypeVar, or class Box[T] on 3.12+'],
        {
          code: code('python', 'The four constructs', `from typing import Generic, Protocol, TypedDict, TypeVar

class Movie(TypedDict):
    title: str
    year: int

class Closeable(Protocol):
    def close(self) -> None: ...

T = TypeVar("T")

class Box(Generic[T]):
    def __init__(self, item: T) -> None:
        self.item = item

def first(xs: list[T]) -> T | None:
    return xs[0] if xs else None`),
          extra: `On Python 3.12+ you can write class Box[T]: and def first[T](xs: list[T]) -> T | None: without importing TypeVar. Your repos target 3.11 and 3.12 (Deep Research requires >=3.11), so the TypeVar form is the portable one.`,
          pushbacks: [{ challenge: `Type hints are not enforced at runtime. Why bother writing them?`, answer: `Because they are checked before runtime, by mypy or the editor, which catches wrong arguments and missing None handling early. They are also documentation that cannot silently drift as easily as a comment. And libraries such as Pydantic and FastAPI read them at runtime to validate data and generate docs.` }],
        },
      ),
      bug(
        'mypy rejects this function. Which line, and why?',
        code('python', 'Buggy', `def greet(name: str = None) -> str:
    return "hello " + name`),
        [1],
        `The default None does not match str. Modern mypy does not treat a None default as an implicit Optional. Annotate the parameter as str | None and handle None inside the function, or give it a string default.`,
        { bridge: 'Follow-up: What does a type checker say about this one?', fixedSource: `def greet(name: str | None = None) -> str:
    return "hello " + (name or "there")` },
      ),
      fill(
        'Fill in the interface so that any object with a close() method is accepted, without inheriting from it.',
        'python',
        `from typing import ___

class Closeable(___):
    def close(self) -> None: ...

def shutdown(res: Closeable) -> None:
    res.close()`,
        [['Protocol'], ['Protocol']],
        `A Protocol class describes the needed methods, and any object that has them satisfies it. This is structural typing, the static-typing form of duck typing.`,
        'And now: Define the structural interface.',
      ),
      mcq(
        'What is the main difference between a Protocol and an abstract base class (ABC)?',
        [
          ['An ABC is checked statically; a Protocol only at runtime', 'Roughly the reverse: a Protocol is checked by static checkers by default.'],
          ['Protocols cannot have methods', 'Protocols consist of method and attribute signatures; that is exactly what they describe.'],
          ['A Protocol matches by shape (methods); an ABC requires explicit inheritance or registration', 'Correct. That is structural versus nominal typing.'],
          ['There is no difference', 'They solve a similar problem in different ways: one by shape, the other by declared inheritance.'],
        ],
        2,
        { bridge: 'Follow-up on that: Protocol or ABC, what is the difference?' },
      ),
    ],
  ),

  chain(
    'ifd-sx-pytest',
    'core',
    'Syntax: pytest fixtures, yield cleanup, parametrize and conftest',
    'Testing syntax: write the fixture with teardown, parametrize a table, and know where shared fixtures live. Both of your Python repos use this layout.',
    'A fixture builds a dependency and yields it so teardown runs after the test; parametrize runs one test over a table; conftest.py shares fixtures.',
    [
      open(
        'Write a pytest fixture that provides a database session and cleans up, and a parametrized test.',
        `A fixture is a function decorated with pytest.fixture. I do setup, yield the object, then do the cleanup after the yield, and pytest runs that part when the test finishes, even if it failed. For tables of cases, pytest.mark.parametrize takes the argument names as one string and a list of tuples, and generates one test per row, with each failure reported separately. Shared fixtures go in conftest.py, which pytest loads automatically.`,
        ['yield fixture: setup, yield, teardown', 'Request fixtures by parameter name', 'parametrize("a,b", [...]) generates one test per row', 'conftest.py shares fixtures without imports'],
        {
          code: code('python', 'Fixture with teardown and a parametrized test', `import pytest

def parse(raw: str) -> int:
    return int(raw.strip())

@pytest.fixture
def conn():
    c = {"open": True}
    yield c
    c["open"] = False

@pytest.mark.parametrize("raw, expected", [("1", 1), ("42", 42), (" 7 ", 7)])
def test_parse(raw, expected, conn):
    assert conn["open"]
    assert parse(raw) == expected`),
          extra: `Confirmed in your repos: ChefPulse's backend/tests/conftest.py defines db_session and client fixtures (client builds a FastAPI TestClient); Deep Research has conftest.py at the repository root. Fixture scopes (function, module, session) control how often setup runs; the default is per test.`,
          pushbacks: [{ challenge: `Why not write plain test functions with the setup inside each one?`, answer: `For one test, I would. As soon as three tests need the same setup and teardown, a fixture removes the duplication and guarantees cleanup even when a test fails. It also makes the dependency visible in the signature, and pytest handles scope, so an expensive resource can be shared.` }],
        },
      ),
      bug(
        'The cleanup in this fixture never runs. Which line?',
        code('python', 'Buggy', `import pytest

@pytest.fixture
def conn():
    c = make_connection()
    return c
    c.close()`),
        [6, 7],
        `Code after return is unreachable, so c.close() never runs. A fixture that needs teardown must yield the resource, and put the cleanup after the yield.`,
        { bridge: 'Follow-up: Find the bug.', fixedSource: `@pytest.fixture
def conn():
    c = make_connection()
    yield c
    c.close()` },
      ),
      fill(
        'Fill in the decorator that runs the test once per row.',
        'python',
        `import pytest

@pytest.mark.___("a, b, total", [(1, 2, 3), (0, 0, 0), (-1, 1, 0)])
def test_add(a, b, total):
    assert a + b == total`,
        [['parametrize']],
        `pytest.mark.parametrize takes a comma-separated string of argument names and a list of value tuples, and creates one test case for each tuple.`,
        'Moving on: Write the table-driven form.',
      ),
      oneword(
        'What is the name of the file in which pytest looks for shared fixtures?',
        ['conftest.py', 'conftest'],
        `conftest.py is collected automatically, and its fixtures are available to the tests in that directory and below, with no import needed.`,
        'Terminology check: the file.',
      ),
    ],
  ),
]
const fastapiChains: Chain[] = [
  chain(
    'ifd-fa-async-vs-def',
    'deep',
    'FastAPI: async def vs def, the threadpool, and blocking calls',
    'The single most common FastAPI interview question. Your ChefPulse and Deep Research repos show both styles, so you have real examples.',
    'async def runs on the event loop and must not block; def runs in a threadpool and may block. Pick by what the body calls.',
    [
      open(
        'What is the difference between async def and def for a FastAPI endpoint?',
        `An async def endpoint runs directly on the event loop, so it must only await non-blocking things; any blocking call freezes every other request on that worker. A plain def endpoint is run by FastAPI in a threadpool, so a blocking call there only ties up one thread. So with a synchronous database driver or a blocking SDK, I use def. With an async driver or an async HTTP client, async def.`,
        ['async def runs on the loop; def runs in a threadpool', 'Blocking inside async def stalls all requests', 'Choose by what the body calls', 'Dependencies follow the same rule'],
        {
          extra: `The threadpool is AnyIO's worker pool, with a default limit of about 40 threads, so def endpoints are concurrent up to that number, not unlimited. Confirmed in your repos: Deep Research's endpoints in api.py are plain def with a ThreadPoolExecutor for the graph runs; ChefPulse's prediction endpoint is async def and pushes blocking work to threads with asyncio.to_thread, while its sessions endpoints are plain def.`,
          pushbacks: [{ challenge: 'So I should just make everything def and stop worrying?', answer: `def is the safe default with blocking libraries, and a wrong def costs a thread, not correctness. It does not scale to a huge number of idle connections, like streaming or websockets, because each takes a thread from a limited pool. The worst combination is async def with blocking code inside, which looks modern and performs worst.` }],
        },
      ),
      bug(
        'This endpoint is declared async, and under load the whole API gets slow. Which line is the problem?',
        code('python', 'Buggy', `@app.get("/users")
async def list_users(db: Session = Depends(get_db)):
    return db.query(User).all()  # synchronous SQLAlchemy`),
        [3],
        `The synchronous SQLAlchemy query blocks the event loop thread for the whole round trip, so nothing else runs. Declare the endpoint with plain def so it runs in the threadpool, or use an async engine and await, or call asyncio.to_thread.`,
        { bridge: 'Follow-up: Find the problem in this endpoint.', fixedSource: `@app.get("/users")
def list_users(db: Session = Depends(get_db)):
    return db.query(User).all()` },
      ),
      open(
        'How did you handle a blocking call inside an async handler in your own code?',
        `In ChefPulse the prediction route is async because it awaits the model call, but it also reads recipes through synchronous SQLAlchemy, so I wrapped those pieces in asyncio.to_thread. There was a second problem: the request held a pooled database connection while awaiting the slow call, so a burst of requests could use up the pool. The fix was to read what is needed, release the connection, and only then await.`,
        ['asyncio.to_thread for sync SQLAlchemy and model loading', 'Do not hold a pooled connection across a slow await', 'Pool exhaustion plus blocking waiters can deadlock'],
        {
          bridge: 'Follow-up on that: How did you deal with it in your own project?',
          code: code('python', 'From ChefPulse app/api/predictions.py (abridged)', `recipe = await asyncio.to_thread(_load_recipe, db, body.recipe_id)
...
result = await _orchestrator.run(db, recipe, body.weight, body.pieces)
...
await asyncio.to_thread(_persist, db, prediction)`),
          extra: `[confirm: which of these changes you made yourself versus the team; the resume bullet says you fixed a connection-pool deadlock.] Any throughput number from this work is from a synthetic benchmark with a simulated LLM: say that in the same sentence.`,
        },
      ),
      oneword(
        'Where does FastAPI run a plain def endpoint so that it does not block the event loop?',
        ['threadpool', 'thread pool', 'a threadpool', 'thread-pool'],
        `Plain def path operations and dependencies are run in an external threadpool, which is then awaited.`,
        'Short one: where does a def endpoint run?',
      ),
    ],
  ),

  chain(
    'ifd-fa-pydantic-validation',
    'core',
    'FastAPI: Pydantic validation, 422 errors, coercion and v1 to v2',
    'What happens between the raw request and your function, and the Pydantic v2 migration vocabulary.',
    'FastAPI builds validators from type hints, returns 422 with a list of errors, coerces in lax mode, and uses Pydantic v2 names such as model_dump and field_validator.',
    [
      open(
        'How does FastAPI validate a request body, and what does the client get if it is wrong?',
        `FastAPI reads the type hints of the endpoint. A Pydantic model parameter is read as the JSON body, and FastAPI validates it before my function runs. If validation fails, my code is never called, and the client gets a 422 Unprocessable Entity with a detail list, where each entry has the location, such as body then field name, a message and the error type. For stricter behaviour I use strict fields or ConfigDict(strict=True).`,
        ['Body is validated before the handler runs; failure is 422', 'detail lists loc, msg and type for each error', 'Lax mode coerces numeric strings; strict mode does not', 'Handler never sees invalid data'],
        {
          code: code('python', 'A 422 in a test', `from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

app = FastAPI()

class Item(BaseModel):
    qty: int

@app.post("/items")
def create(item: Item):
    return item

client = TestClient(app)
print(client.post("/items", json={"qty": "3"}).json())    # {'qty': 3}
r = client.post("/items", json={"qty": "abc"})
print(r.status_code, r.json()["detail"][0]["loc"])         # 422 ['body', 'qty']`),
          pushbacks: [{ challenge: 'Why 422 and not 400?', answer: `The request is syntactically valid JSON but semantically wrong, which is what 422 means, and it is the status FastAPI uses for request validation. Many APIs use 400 for the same thing; it is a convention. If a client contract needs 400, I can register an exception handler for RequestValidationError.` }],
        },
      ),
      mcq(
        'The model has qty: int. The client sends {"qty": "42"} to a default FastAPI endpoint. What happens?',
        [
          ['The handler receives qty == 42 as an int', 'Correct. Pydantic v2 lax mode coerces a numeric string to int.'],
          ['422, because a string is not an int', 'Only in strict mode; the default lax mode coerces a numeric string to an int.'],
          ['The handler receives the string "42"', 'The declared type wins: Pydantic converts the string, so the handler sees the int 42.'],
          ['500 error', 'A failed validation is a client error answered with 422; 500 would mean the server itself failed.'],
        ],
        0,
        { bridge: 'Follow-up: What does the handler receive?' },
      ),
      open(
        'What changed between Pydantic v1 and v2 that you would notice in code?',
        `The renames. .dict() became model_dump(), .json() became model_dump_json(), parse_obj became model_validate. The validator decorator became field_validator, which must be stacked over classmethod, and root_validator became model_validator. The inner class Config became model_config = ConfigDict(...), and orm_mode became from_attributes. v2's core is written in Rust, so it is much faster. And the version matters at the pins: ChefPulse pins pydantic 2.5.3 and the Deep Research agent resolves 2.13, both v2.`,
        ['model_dump, model_validate, model_dump_json', 'field_validator and model_validator', 'ConfigDict and from_attributes', 'Both your repos are v2'],
        {
          bridge: 'Follow-up on that: What changed in Pydantic v2?',
          code: code('python', 'v2 vocabulary', `from pydantic import BaseModel, ConfigDict

class Row(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int

# row = Row.model_validate(orm_object)
# row.model_dump(exclude_none=True)`),
          extra: `Deep Research's resume endpoint uses decision.model_dump(exclude_none=True) when it builds the resume Command, so the call is in your own code.`,
        },
      ),
    ],
  ),

  chain(
    'ifd-fa-depends',
    'core',
    'FastAPI: dependency injection with Depends, yield and overrides',
    'Dependency injection is FastAPI-specific enough to be asked every time. Both of your repos use it for the DB session and for auth.',
    'Depends declares what a handler needs; FastAPI resolves it per request, caches within a request, runs yield cleanup afterwards, and tests can override it.',
    [
      open(
        'What is Depends in FastAPI, and what do you use it for?',
        `Depends lets a handler declare what it needs, a database session, the current user, an API key check, and FastAPI calls that function for each request and passes the result in. A dependency can itself depend on others. If it uses yield, the code after the yield runs when the request is done, which is how I close a database session. If it raises HTTPException, the handler never runs, which is how auth checks work.`,
        ['Declared per parameter; resolved per request', 'yield dependencies get teardown after the response', 'Raising HTTPException in a dependency blocks the handler', 'Same dependency used twice in one request is cached'],
        {
          code: code('python', 'ChefPulse app/core/db.py, the session dependency', `def get_session() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# used as:
# def create_session(session_data: SessionCreate, db: Session = Depends(get_session)): ...`),
          extra: `Newer FastAPI documentation prefers Annotated: db: Annotated[Session, Depends(get_session)]. Both forms work in your repos' versions. Depends(get_session) passes the function itself; a common bug is Depends(get_session()), which calls it once at import time.`,
          pushbacks: [{ challenge: 'Why not just import a global session or a global config?', answer: `A global session is shared across requests, which breaks isolation and transactions. A dependency gives one session per request with guaranteed cleanup, and tests can swap it out. For configuration, a module-level settings object is fine, because it is read-only.` }],
        },
      ),
      bug(
        'This module fails at import time with: TypeError: <generator object get_session at 0x...> is not a callable object. Which line is the problem?',
        code('python', 'Buggy', `@app.get("/tasks")
def tasks(db: Session = Depends(get_session())):
    return db.query(Task).all()`),
        [2],
        `Depends(get_session()) calls the function while the module is being imported and hands Depends its result instead of the function itself. For a generator dependency that result is a generator object, which FastAPI cannot call, so route registration raises TypeError: <generator object get_session ...> is not a callable object. Write Depends(get_session) so FastAPI calls it for each request.`,
        { bridge: 'Follow-up: Find the problem in this endpoint.', fixedSource: `@app.get("/tasks")
def tasks(db: Session = Depends(get_session)):
    return db.query(Task).all()` },
      ),
      open(
        'How do you test an endpoint that depends on a database or on auth?',
        `I override the dependency. app.dependency_overrides maps the real dependency function to a replacement, for example a session bound to an in-memory SQLite database, or an auth function that always passes. ChefPulse's tests do this in conftest: a fixture creates a test session and a client, and the override makes the app use it. I clear the overrides after the test so they do not leak.`,
        ['app.dependency_overrides[real] = fake', 'Build the test client in a fixture and clear overrides after', 'No live DB, no real credentials in tests'],
        {
          bridge: 'Follow-up on that: How do you test it without a real database?',
          code: code('python', 'Override and clean up', `import pytest
from fastapi.testclient import TestClient

@pytest.fixture
def client(db_session):
    app.dependency_overrides[get_session] = lambda: db_session
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()`),
          extra: `Confirmed in ChefPulse backend/tests/conftest.py: the client fixture sets app.dependency_overrides[get_session] to a generator that yields the test db_session, enters TestClient(app) as a context manager, and clears the overrides afterwards. The session behind it is SQLite in tests, which differs from Postgres in types and locking; mention that if asked about the gap.`,
        },
      ),
      oneword(
        'Which dictionary on the FastAPI app do tests use to replace a dependency?',
        ['dependency_overrides', 'app.dependency_overrides'],
        `app.dependency_overrides maps the original dependency callable to the replacement callable.`,
        'Quick check: the attribute.',
      ),
    ],
  ),

  chain(
    'ifd-fa-lifespan-background',
    'core',
    'FastAPI: lifespan, BackgroundTasks and long-running work',
    'Startup and shutdown, and the question "where does the long job go". Your two APIs answer it in different ways.',
    'Use lifespan for startup and shutdown resources; use BackgroundTasks only for short follow-up work; durable long jobs need a queue or a checkpointed worker.',
    [
      open(
        'How do you run code at startup and shutdown in FastAPI?',
        `With a lifespan function: an async context manager passed to FastAPI(lifespan=...). Everything before the yield runs at startup, everything after runs at shutdown. It replaced the older on_event startup and shutdown hooks. ChefPulse's lifespan creates the tables, configures tracing, attaches Redis if configured, and loads the model in a thread, so the first request does not pay for training. Deep Research opens its checkpointer connection and a thread pool there and closes them on the way out.`,
        ['Async context manager passed as lifespan=', 'Before yield = startup; after yield = shutdown', 'Replaces on_event hooks', 'Put shared resources on app.state'],
        {
          code: code('python', 'Lifespan shape (from ChefPulse, abridged)', `from contextlib import asynccontextmanager
from fastapi import FastAPI

@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.executor = make_executor()   # startup
    yield
    app.state.executor.shutdown()          # shutdown

app = FastAPI(lifespan=lifespan)`),
          extra: `Lifespan runs only when the server starts it. In tests, use with TestClient(app) as client so startup and shutdown run; a bare TestClient(app) skips them. Deep Research's tests do use the with form.`,
        },
      ),
      open(
        'A request needs to start a research run that takes minutes. How do you design that endpoint?',
        `I would not make the client wait on one HTTP request. The endpoint validates the request, starts the job, and returns 202 Accepted with a job id right away; the client polls a status endpoint, or gets a callback. My Deep Research API does that: POST /research returns 202 and a thread id, and the graph runs on an executor thread. BackgroundTasks would be too weak here, because it runs in the same process and is lost if that process restarts.`,
        ['202 Accepted plus a job id, then poll', 'Checkpointed state makes runs resumable by id', 'BackgroundTasks: same process, no retries, lost on restart', 'Cap concurrency per caller'],
        {
          bridge: 'Follow-up: And what would you use for that, BackgroundTasks?',
          code: code('python', 'BackgroundTasks, good for small follow-up work', `from fastapi import BackgroundTasks, FastAPI

app = FastAPI()

def send_receipt(email: str) -> None:
    ...

@app.post("/orders", status_code=201)
def create_order(email: str, background: BackgroundTasks):
    background.add_task(send_receipt, email)  # runs after the response is sent
    return {"ok": True}`),
          extra: `Deep Research's handler also returns 429 when a caller exceeds the concurrency cap and 409 when a resume is requested for a run that is not waiting. For retries, scheduling or fan-out across machines, use a real queue and workers (SQS, Celery, Arq); the trade-off is another moving part.`,
          pushbacks: [{ challenge: 'Why not just use asyncio.create_task inside the handler?', answer: `It has the same weakness as BackgroundTasks: the task lives in that one process, nothing retries it if the process dies, and an unreferenced task can be garbage-collected. For a job that matters I want it persisted or queued, with a status I can query.` }],
        },
      ),
      mcq(
        'A report takes 20 minutes to build and must survive a server restart. Which design fits best?',
        [
          ['BackgroundTasks in the request handler', 'It runs in the web process and is lost on restart.'],
          ['Hold the HTTP request open for 20 minutes', 'Proxies and clients time out, and a restart kills it.'],
          ['Use a global dict to store the progress', 'It disappears on restart and is not shared across workers.'],
          ['Enqueue a job, return 202 with an id, let a worker process it and store the result', 'Correct. The job is durable and the client polls or is notified.'],
        ],
        3,
        { bridge: 'Follow-up on that: Pick the design.' },
      ),
    ],
  ),

  chain(
    'ifd-fa-auth-deploy',
    'deep',
    'FastAPI: auth, rate limits and running it in production',
    'Auth and deployment questions for an API you built. Be precise about what your repos do, which is API-key auth and a single uvicorn process.',
    'Know what your repos do (API key, constant-time compare, in-memory or Redis limiter) and say how OAuth2/JWT and multi-worker deployment would differ.',
    [
      open(
        'How is authentication done in your FastAPI projects, and how would it differ with OAuth2 and JWT?',
        `In Deep Research, the API accepts a bearer key in the Authorization header, and a dependency compares it against the configured keys with hmac.compare_digest, a constant-time comparison, so response timing does not leak a prefix. If no keys are configured, auth is off, for local development. ChefPulse has the same idea with an X-API-Key header. For users I would use OAuth2 with short-lived JWT access tokens: FastAPI's OAuth2PasswordBearer extracts the token and a dependency verifies the signature and expiry and loads the user.`,
        ['Bearer or X-API-Key checked in a dependency', 'hmac.compare_digest for constant-time comparison', 'Users: OAuth2 password or code flow, short-lived JWTs', 'Never decode a JWT without verifying signature, expiry and algorithm'],
        {
          code: code('python', 'Deep Research src/research_agent/security.py (abridged)', `def _is_valid_key(token: str) -> bool:
    return any(hmac.compare_digest(token, key) for key in settings.api_key_set)

def require_api_key(authorization: str | None = Depends(_bearer_header)) -> str:
    if not settings.api_key_set:
        return "anonymous"
    token = _extract_bearer_token(authorization)
    if not token or not _is_valid_key(token):
        raise HTTPException(status_code=401, detail="Missing or invalid API key")
    return token`),
          extra: `Be exact about the limits: both are API keys, not user login, and "auth off when no keys are configured" is a development convenience that needs a deployment guard in production. For JWT: pin the accepted algorithms, check exp, keep secrets in the environment or a secret store, and never put sensitive data in the payload because it is only encoded, not encrypted.`,
        },
      ),
      open(
        'How would you run this in production? One process, several workers?',
        `Uvicorn is the ASGI server. My Dockerfile runs a single uvicorn process and scales by running more containers, which suits ECS or Kubernetes. On one machine I could use uvicorn --workers N, or gunicorn managing uvicorn workers. The catch is per-process state: an in-memory rate limiter is not shared, so with N workers the real limit is N times higher, which is why the limiter can take a Redis URL.`,
        ['Uvicorn serves ASGI; one process per container, scale containers', '--workers or a process manager for several cores on one host', 'In-memory state is per worker: limits multiply', 'Move shared state to Redis'],
        {
          bridge: 'Follow-up: And how do you deploy it? One process or several workers?',
          extra: `The comment in Deep Research's security.py says exactly this about the memory:// storage. The Dockerfile runs .venv/bin/uvicorn research_agent.api:api directly. Do not claim Gunicorn in your deployment; say it as an option.`,
          pushbacks: [{ challenge: 'If your limiter is per process, is it even a limit?', answer: `With memory storage and one process it is exact. With several processes it is only approximate, each worker enforcing its own count. For a real limit across workers or replicas I would configure the Redis storage, which the code supports, or put the limit at the gateway or load balancer.` }],
        },
      ),
      oneword(
        'Which function in the hmac module compares two secrets in constant time?',
        ['compare_digest', 'hmac.compare_digest'],
        `hmac.compare_digest takes the same time regardless of where the first difference is, so an attacker cannot learn a correct prefix from response timing. Do not compare secrets with ==.`,
        'Rapid fire: the function name.',
      ),
    ],
  ),

  chain(
    'ifd-fa-sx-path-operation',
    'core',
    'FastAPI syntax: a path operation with path, query and body parameters',
    'Write the endpoint: where does each parameter come from, and what do response_model and status_code do?',
    'A name in the path template is a path parameter; a scalar is a query parameter; a Pydantic model is the JSON body; response_model filters and documents the output.',
    [
      fill(
        'Complete the decorator so the endpoint returns 201 and filters the output through ItemOut.',
        'python',
        `@app.post("/shops/{shop_id}/items", ___=ItemOut, ___=201)
async def create_item(shop_id: int, item: ItemIn, dry_run: bool = False):
    return {"id": 1, "name": item.name, "secret": "x"}`,
        [['response_model'], ['status_code']],
        `response_model validates and filters what the function returns (the secret key is dropped) and is used for the docs. status_code sets the success status, here 201 Created.`,
      ),
      open(
        'In that function, where does each parameter come from?',
        `shop_id appears in the path template, so it is a path parameter, converted to int. item is a Pydantic model, so it is read from the JSON body. dry_run is a plain scalar with a default and not in the path, so it is a query parameter, an optional ?dry_run=true. If one of them is wrong, FastAPI answers 422 and tells the client which parameter and where, path, query or body.`,
        ['Name in the path template = path parameter', 'Pydantic model = JSON body', 'Other scalars = query parameters; default makes them optional', 'Errors name the location: path, query or body'],
        {
          bridge: 'Follow-up: In that function, where does each parameter come from?',
          code: code('python', 'Full example', `from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI()

class ItemIn(BaseModel):
    name: str
    price: float

class ItemOut(BaseModel):
    id: int
    name: str

@app.post("/shops/{shop_id}/items", response_model=ItemOut, status_code=201)
async def create_item(shop_id: int, item: ItemIn, dry_run: bool = False):
    return {"id": 1, "name": item.name, "secret": "x"}

# POST /shops/7/items?dry_run=true   body: {"name": "a", "price": 1.5}`),
          extra: `Use Query(...), Path(...) and Body(...) when you need constraints such as ge, max_length or an alias: shop_id: Annotated[int, Path(ge=1)]. A single body field that is not a model must be wrapped with Body(embed=True) if the client sends a JSON object with that name.`,
          pushbacks: [{ challenge: `The function already returns the right data. Why declare a response_model?`, answer: `Because it is a filter and a contract. It drops fields I did not mean to expose, such as a password hash on a user object, validates the output, and documents the response in the OpenAPI schema. Without it, whatever the function returns is serialised as is.` }],
        },
      ),
      mcq(
        'What happens when a client sends a body that fails ItemIn validation?',
        [
          ['The function runs with partial data', 'Validation runs first, so the function never receives an invalid body.'],
          ['422 Unprocessable Entity with a detail list', 'Correct. Validation runs before the handler and the detail list names each error.'],
          ['500 Internal Server Error', '500 means the server failed; a bad body is the client\'s mistake and is answered with 422.'],
          ['404 Not Found', '404 means no route matched; here the route exists and the body is what is wrong.'],
        ],
        1,
        { bridge: 'Follow-up on that: What does the client get when the body is invalid?' },
      ),
    ],
  ),

  chain(
    'ifd-fa-sx-pydantic-model',
    'core',
    'FastAPI syntax: a Pydantic v2 model with Field, field_validator and model_config',
    'Write a model with constraints and a custom validator, and recognise v1-style code that is deprecated.',
    'v2 style: ConfigDict in model_config, Field for constraints, @field_validator over @classmethod, model_validate and model_dump.',
    [
      open(
        'Write a Pydantic v2 model for a user with a bounded name, an age from 0 to 150, and an email that must contain @ and be lower-cased. Reject unknown fields.',
        `I use Field for simple constraints: min and max length for the name, ge and le for the age. For the email I add a field_validator, stacked over classmethod, that raises ValueError if there is no @ and returns the lower-cased value, because a validator must return the value. Settings go in model_config with ConfigDict: extra forbid rejects unknown keys, and str_strip_whitespace trims strings first. A failed validator becomes a normal validation error, which FastAPI turns into a 422.`,
        ['Field(min_length, max_length, ge, le)', '@field_validator("field") then @classmethod, and return the value', 'model_config = ConfigDict(extra="forbid")', 'ValueError in a validator becomes a validation error'],
        {
          code: code('python', 'Pydantic v2 model', `from pydantic import BaseModel, ConfigDict, Field, field_validator

class UserIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=50)
    age: int = Field(ge=0, le=150)
    email: str

    @field_validator("email")
    @classmethod
    def must_have_at(cls, v: str) -> str:
        if "@" not in v:
            raise ValueError("not an email")
        return v.lower()`),
          extra: `For real email validation use pydantic's EmailStr (needs the email-validator package). Cross-field rules go in @model_validator(mode="after"). Inputs: UserIn.model_validate(data) for a dict; output: user.model_dump().`,
          pushbacks: [{ challenge: `Why put validation in the model instead of in the endpoint code?`, answer: `Because the model runs before the endpoint, in one place, and every route that uses it gets the same rules and the same 422 format. Validation in each handler is repeated, forgotten, and mixed with business logic. The model also drives the OpenAPI docs and the client-side contract.` }],
        },
      ),
      bug(
        'This validator uses the Pydantic v1 API, deprecated in v2. Which lines?',
        code('python', 'Legacy', `from pydantic import BaseModel, validator

class User(BaseModel):
    name: str

    @validator("name")
    def not_empty(cls, v):
        return v.strip()`),
        [1, 6],
        `validator is the v1 decorator (imported on line 1, applied on line 6). v2 uses @field_validator, stacked over @classmethod. The old name still works in v2 with a deprecation warning, but it is slated for removal in a future major version.`,
        { bridge: 'Follow-up: Which part of this class looks like the old Pydantic?', fixedSource: `from pydantic import BaseModel, field_validator

class User(BaseModel):
    name: str

    @field_validator("name")
    @classmethod
    def not_empty(cls, v: str) -> str:
        return v.strip()` },
      ),
      fill(
        'Fill in the v2 decorator and the config.',
        'python',
        `class User(BaseModel):
    model_config = ___(from_attributes=True)
    name: str

    @___("name")
    @classmethod
    def clean(cls, v: str) -> str:
        return v.strip()`,
        [['ConfigDict'], ['field_validator']],
        `ConfigDict builds the model_config dict, and field_validator registers a validator for the named field; it goes above @classmethod.`,
        'Next: Write the v2 form.',
      ),
    ],
  ),

  chain(
    'ifd-fa-sx-router-yield',
    'core',
    'FastAPI syntax: APIRouter, include_router and a yield dependency',
    'Structure code with routers and a session dependency, then spot the ordering mistake.',
    'Routers group endpoints with a prefix and tags; include_router copies the routes that exist at the time of the call.',
    [
      open(
        'Show how you structure routes with an APIRouter and a database session dependency.',
        `I put related endpoints in a module with an APIRouter that has a prefix and tags, then mount it on the app with include_router, optionally adding a prefix like /v1. The session is a generator dependency: open it, yield it, close it in a finally. Each endpoint asks for it with Depends. ChefPulse is laid out this way: app/api has one router per resource, such as sessions, feedback and predictions.`,
        ['APIRouter(prefix=..., tags=[...]) per resource', 'app.include_router(router, prefix="/v1")', 'yield dependency with try/finally closes the session', 'One router per module keeps main.py small'],
        {
          code: code('python', 'Router plus session dependency', `from fastapi import APIRouter, Depends, FastAPI
from sqlalchemy.orm import Session

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

router = APIRouter(prefix="/tasks", tags=["tasks"])

@router.get("/{task_id}")
def read_task(task_id: int, db: Session = Depends(get_db)):
    ...

app = FastAPI()
app.include_router(router, prefix="/v1")   # GET /v1/tasks/{task_id}`),
          extra: `Habit worth keeping: define a router's routes before calling include_router. On FastAPI 0.136 (the Deep Research lock file) routes added to a router after it was included are not served (404), while newer releases may serve them, so the behaviour is version-dependent and not something to rely on. The prefix must start with a slash and not end with one.`,
          pushbacks: [{ challenge: `One main.py file is easier to read. Why split into routers?`, answer: `It is easier until about a dozen endpoints. Routers group endpoints by resource, give each group a prefix, tags and shared dependencies, and let different people work on different files without conflicts. For a tiny service, one file is fine, and I would split when it stops fitting on a screen or two.` }],
        },
      ),
      bug(
        'This module fails at import time with an AssertionError. Which line?',
        code('python', 'Buggy', `from fastapi import APIRouter, FastAPI

app = FastAPI()
router = APIRouter(prefix="tasks")

@router.get("/{task_id}")
def read_task(task_id: int):
    return {"id": task_id}

app.include_router(router)`),
        [4],
        `A router prefix must start with a slash and must not end with one: APIRouter asserts "A path prefix must start with '/'". Write prefix="/tasks".`,
        { bridge: 'Follow-up: This module fails when it is imported. Find the line.', fixedSource: `router = APIRouter(prefix="/tasks")` },
      ),
      fill(
        'Fill in the call that mounts the router under /v1.',
        'python',
        `app.___(router, prefix="/v1")`,
        [['include_router']],
        `include_router registers all routes of an APIRouter on the app, with an optional extra prefix, tags and dependencies.`,
        'Now: Mount it.',
      ),
    ],
  ),

  chain(
    'ifd-fa-sx-errors-middleware',
    'core',
    'FastAPI syntax: HTTPException, exception handlers and middleware',
    'Error handling and cross-cutting code. The trap is returning an exception instead of raising it.',
    'raise HTTPException for expected errors, register exception handlers for your own types, and use middleware for cross-cutting work with call_next.',
    [
      open(
        'Show how you return a 404, map a custom exception to a 409, and add a header to every response.',
        `For the 404 I raise HTTPException with a status code and detail inside the endpoint. For my own domain error I register a handler with app.exception_handler that returns a JSONResponse with status 409. For a header on every response I write an HTTP middleware that awaits call_next, modifies the response and returns it; it runs on every request, so I keep it small.`,
        ['raise HTTPException(status_code, detail); never return it', '@app.exception_handler(MyError) returns a response', '@app.middleware("http") with call_next', 'Middleware runs on every request: keep it cheap'],
        {
          code: code('python', 'Three pieces', `from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse

app = FastAPI()

class OutOfStock(Exception):
    def __init__(self, sku: str):
        self.sku = sku

@app.exception_handler(OutOfStock)
async def out_of_stock(request: Request, exc: OutOfStock):
    return JSONResponse(status_code=409, content={"detail": f"{exc.sku} out of stock"})

@app.middleware("http")
async def add_header(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response

@app.get("/items/{item_id}")
async def get_item(item_id: int):
    if item_id != 1:
        raise HTTPException(status_code=404, detail="Item not found")
    return {"id": 1}`),
          extra: `Deep Research adds exactly this kind of header middleware (nosniff, X-Frame-Options, Referrer-Policy) in api.py, and ChefPulse's middleware records a request-latency metric labelled with the route template, so the path /recipes/1 and /recipes/2 share one series. The decorator-based middleware is built on Starlette's BaseHTTPMiddleware, which has known limits with streaming and contextvars; for heavy or performance-critical middleware, write a pure ASGI middleware.`,
          pushbacks: [{ challenge: 'Why register an exception handler? Just catch the error in each endpoint.', answer: `Catching it in every endpoint repeats the same mapping and some endpoint will forget it. A handler turns a domain error into one consistent HTTP response everywhere, and the business code stays free of HTTP details.` }],
        },
      ),
      bug(
        'The client receives a 200 with a weird body instead of a 404. Which line?',
        code('python', 'Buggy', `@app.get("/items/{item_id}")
async def get_item(item_id: int):
    if item_id != 1:
        return HTTPException(status_code=404, detail="Item not found")
    return {"id": 1}`),
        [4],
        `HTTPException is an exception, not a response. It only takes effect when it is raised. Returning it just serialises the object with status 200. Use raise.`,
        { bridge: 'Follow-up: This returns 200 for a missing item. Find the line.', fixedSource: `        raise HTTPException(status_code=404, detail="Item not found")` },
      ),
      fill(
        'Fill in the middleware decorator and the call that passes control on.',
        'python',
        `@app.___("http")
async def timing(request, call_next):
    response = await ___(request)
    return response`,
        [['middleware'], ['call_next']],
        `@app.middleware("http") registers a function-style middleware, and call_next(request) runs the rest of the stack and returns the response.`,
        'Then: Write the skeleton.',
      ),
    ],
  ),

  chain(
    'ifd-fa-sx-upload-oauth-test',
    'deep',
    'FastAPI syntax: UploadFile, Form, OAuth2PasswordBearer and a TestClient test',
    'The remaining syntax questions: file upload with form fields, a bearer-token dependency and a test that goes through the whole stack.',
    'File and Form need python-multipart; OAuth2PasswordBearer only extracts the token (you verify it); use TestClient as a context manager to run lifespan.',
    [
      open(
        'Write an endpoint that accepts a file upload plus a form field and requires a bearer token.',
        `I declare the file as UploadFile, which streams to a temporary file, and the extra field with Form. For the token, OAuth2PasswordBearer with a tokenUrl reads the Authorization header and returns the token string; it verifies nothing, so my own dependency must check it. File and form parameters need python-multipart, and a request cannot mix a JSON body with form data.`,
        ['UploadFile for files; Form for form fields', 'python-multipart must be installed', 'OAuth2PasswordBearer extracts the token only', 'No JSON body and form data in the same request'],
        {
          code: code('python', 'Upload with form field and token', `from typing import Annotated
from fastapi import Depends, FastAPI, Form, UploadFile
from fastapi.security import OAuth2PasswordBearer

app = FastAPI()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="token")

@app.post("/upload")
async def upload(
    file: UploadFile,
    note: Annotated[str, Form()],
    token: Annotated[str, Depends(oauth2_scheme)],
):
    data = await file.read()
    return {"filename": file.filename, "size": len(data), "note": note}`),
          extra: `Check size and content type before trusting an upload, and never use file.filename as a path on disk without sanitising it. Reading a large file with await file.read() loads it all into memory; read in chunks for big uploads.`,
          pushbacks: [{ challenge: `If I use OAuth2PasswordBearer, is my endpoint secure?`, answer: `No. It only reads the Authorization header and returns the token string, and it makes the docs UI show a login button. Security comes from the dependency I write that verifies the signature, expiry and claims, and loads the user. Without that, any string in the header would be accepted.` }],
        },
      ),
      fill(
        'Fill in the security scheme that extracts a bearer token from the login URL /token.',
        'python',
        `oauth2_scheme = ___(tokenUrl="___")`,
        [['OAuth2PasswordBearer'], ['token']],
        `OAuth2PasswordBearer takes the URL where clients obtain a token and returns a dependency that reads the Authorization: Bearer header; the docs UI uses the URL to show the login button.`,
        'Okay, now: Write the scheme.',
      ),
      open(
        'Write a test for that endpoint. Why use TestClient as a context manager?',
        `TestClient wraps the app and sends real requests through it, in process, with no server. Using it in a with block matters because that is what runs the lifespan startup and shutdown; without it, resources created in the lifespan do not exist. I assert on the status code and the JSON body, and in a separate test I check the failure case, like a missing token.`,
        ['TestClient sends requests in process', 'files= and data= for multipart; headers= for auth', 'with TestClient(app) runs lifespan', 'Test the 401/422 paths too'],
        {
          bridge: 'Follow-up on that: How do you test it?',
          code: code('python', 'TestClient test', `from fastapi.testclient import TestClient

def test_upload():
    with TestClient(app) as client:
        r = client.post(
            "/upload",
            files={"file": ("a.txt", b"hello")},
            data={"note": "x"},
            headers={"Authorization": "Bearer t"},
        )
        assert r.status_code == 200
        assert r.json()["size"] == 5

def test_upload_requires_token():
    with TestClient(app) as client:
        r = client.post("/upload", files={"file": ("a.txt", b"hi")}, data={"note": "x"})
        assert r.status_code == 401`),
          extra: `TestClient is built on an HTTP client library (httpx at the versions in your repos), so it must be installed as a dev dependency; very recent Starlette releases are moving to a successor, so follow the install hint in the warning. In the missing-token case OAuth2PasswordBearer raises 401 itself by default, since auto_error is true.`,
        },
      ),
      oneword(
        'Which package must be installed for FastAPI to parse Form and File parameters?',
        ['python-multipart', 'python_multipart', 'multipart'],
        `FastAPI needs python-multipart to parse multipart and form-encoded bodies; without it, declaring Form or File parameters raises an error at startup.`,
        'Name it: the dependency.',
      ),
    ],
  ),
]
const typescriptChains: Chain[] = [
  chain(
    'ifd-ts-types-interfaces',
    'warmup',
    'TypeScript: type vs interface, and the utility types',
    'The first TypeScript question in nearly every interview, plus the utility types that follow it.',
    'Both describe shapes; interface merges and suits object contracts, type also does unions and mapped types. Partial, Pick, Omit and Record build new types from old ones.',
    [
      open(
        'What is the difference between a type alias and an interface in TypeScript?',
        `For object shapes they are nearly interchangeable. The differences: an interface can be declared more than once and the declarations merge, which is how libraries are extended, and classes can implement it. A type alias can name anything: unions, tuples, primitives, mapped and conditional types, which an interface cannot. My rule is to use interface for public object contracts and type for everything else, and to follow whatever the codebase already does.`,
        ['Interfaces merge; type aliases do not', 'Only type can name unions, tuples and mapped types', 'extends vs & intersection', 'Be consistent with the codebase'],
        {
          code: code('typescript', 'The differences in code', `interface User { id: number; name: string }
interface User { email?: string }              // merges into one User

type Id = number | string                      // a union: type only
type Admin = User & { role: 'admin' }          // intersection`),
          pushbacks: [{ challenge: 'Interfaces are faster for the compiler, aren\'t they? Why would you use type at all?', answer: `The compiler caches interface relationships, so deeply nested intersections of type aliases can be slower in huge codebases, but I would not choose on that basis for ordinary code. I use type where I need what only it can do, such as unions and mapped types, and I would only change the style in a measured performance problem.` }],
        },
      ),
      mcq(
        'Which of these can only be written as a type alias, not an interface?',
        [
          ['A union of string literals, like "open" | "closed"', 'Correct. Interfaces describe object shapes and cannot be unions.'],
          ['An object with two properties', 'An interface describes object shapes directly, so it can do this.'],
          ['An object with an optional method', 'Interfaces can declare optional methods, so a type alias is not required.'],
          ['A class contract', 'A class can implement an interface, so this is not unique to type aliases.'],
        ],
        0,
        { bridge: 'Follow-up: Which one is only possible with type?' },
      ),
      fill(
        'Fill in the utility types.',
        'typescript',
        `interface User { id: number; name: string; email: string }

type Draft = ___<User>                       // every key optional
type Preview = ___<User, 'id' | 'name'>      // only these keys
type NoEmail = ___<User, 'email'>            // everything except email
type ById = ___<string, User>                // object with string keys, User values`,
        [['Partial'], ['Pick'], ['Omit'], ['Record']],
        `Partial makes all properties optional, Pick keeps the listed keys, Omit removes them, and Record builds an object type from a key type and a value type.`,
        'And now: Which utility types do you use to derive a create-DTO from an entity?',
      ),
    ],
  ),

  chain(
    'ifd-ts-unknown-any-never',
    'core',
    'TypeScript: any vs unknown vs never, and type erasure',
    'Why unknown is the safe top type, what never is for, and the fact that types do not exist at runtime.',
    'any turns checking off, unknown forces you to narrow, never is the empty type. All types are erased at compile time, so external data needs runtime validation.',
    [
      open(
        'What is the difference between any, unknown and never?',
        `any switches type checking off for that value: I can call anything on it, and the error shows up at runtime. unknown is the type-safe version: it accepts any value, but I cannot use it until I narrow it with typeof, instanceof or a check. never is the type with no values; it is what remains in an exhaustive switch, so the compiler tells me when I forget a case.`,
        ['any: unchecked, spreads silently', 'unknown: must narrow before use', 'never: no possible value; used for exhaustiveness and for throwing functions', 'Catch variables can be unknown with strict'],
        {
          code: code('typescript', 'Narrowing an unknown', `function describe(x: unknown): string {
  if (typeof x === 'string') return x.toUpperCase()
  if (typeof x === 'number') return x.toFixed(2)
  if (x instanceof Date) return x.toISOString()
  return 'unsupported'
}`),
          extra: `With strict (useUnknownInCatchVariables, on since TS 4.4), the caught error in catch (e) is unknown, so write if (e instanceof Error). Zod's parse and safeParse give you narrowed types from unknown input, which is how the AstriX API handles request bodies.`,
          pushbacks: [{ challenge: `Isn't any fine when I am in a hurry? I can tighten it later.`, answer: `In practice later never comes, and any spreads: a value of type any assigned to other variables makes them any too, so one shortcut quietly switches off checking in many places. unknown costs one narrowing step and keeps the safety. If I really must, I use a narrow assertion with a comment, not any.` }],
        },
      ),
      bug(
        'This compiles, then crashes in production when the body is missing a field. Which line is the root cause?',
        code('typescript', 'Buggy', `const data: any = JSON.parse(body)
const name: string = data.user.name.toUpperCase()`),
        [1],
        `The any annotation on line 1 is what disables checking, so the unchecked access on line 2 compiles. JSON.parse returns any, and the annotation keeps it that way. Declare it as unknown and validate the shape (a type guard or a zod schema) before reading fields.`,
        { bridge: 'Follow-up: Where is the real problem here?', fixedSource: `const data: unknown = JSON.parse(body)
const parsed = UserEnvelope.parse(data)   // zod schema
const name = parsed.user.name.toUpperCase()` },
      ),
      mcq(
        'What does TypeScript say about this function body?',
        [
          ['It compiles, because unknown has all the string methods', 'unknown has no members until it is narrowed, so calling a string method on it is an error.'],
          ['It compiles but returns undefined', 'It does not compile: the compiler rejects the member access, so there is no runtime behaviour to describe.'],
          ['Error: x is of type unknown', 'Correct. You must narrow it first, for example with typeof x === "string".'],
          ['Error: toUpperCase does not exist on never', 'The parameter is typed unknown, not never; never would mean no value can reach this code.'],
        ],
        2,
        { bridge: 'Follow-up on that: And this one?', code: code('typescript', 'unknown', `function f(x: unknown) {
  return x.toUpperCase()
}`) },
      ),
      oneword(
        'Complete the sentence: TypeScript types are erased at ___ time, so they do not exist when the code runs.',
        ['compile', 'compile time', 'compile-time', 'build'],
        `The compiler removes all type annotations when it emits JavaScript, so a type cannot validate a request at runtime. External data needs runtime validation (zod, a type guard).`,
        'Before we move on: when are the types removed?',
      ),
    ],
  ),

  chain(
    'ifd-ts-structural-satisfies',
    'core',
    'TypeScript: structural typing, excess property checks, as vs satisfies',
    'Why TypeScript lets some extra properties through and not others, and when to use satisfies instead of as.',
    'Typing is structural: shape matters, not name. Fresh object literals get excess property checks. satisfies validates without widening; as overrides the compiler.',
    [
      open(
        'What does structural typing mean, and how is it different from Java or C#?',
        `In TypeScript, a value is assignable to a type if it has the required shape, whatever it was declared as. Two unrelated types with the same members are compatible. Java and C# are nominal: the name and the declared inheritance decide. The downside is that two different concepts with the same shape, like UserId and OrderId as plain strings, are interchangeable, so for those I use branded types.`,
        ['Assignability depends on shape, not declared name', 'Extra properties are fine on a variable but not on a fresh literal', 'Same-shaped IDs are interchangeable; use branded types'],
        {
          code: code('typescript', 'Shape-based compatibility', `interface Point { x: number; y: number }
class P3 { constructor(public x: number, public y: number, public z: number) {} }

const p: Point = new P3(1, 2, 3)   // fine: P3 has x and y

type UserId = string & { readonly __brand: 'UserId' }`),
        },
      ),
      mcq(
        'Which line does the compiler reject?',
        [
          ['Line 3: const a: Point = p', 'Not an error: p is a variable, so no excess property check applies.'],
          ['Line 4: const b: Point = { x: 1, y: 2, z: 3 }', 'Correct. A fresh object literal is checked for excess properties and z is not in Point.'],
          ['Both', 'Only the fresh literal on line 4 is rejected; the variable on line 3 is not checked for excess properties.'],
          ['Neither', 'The fresh object literal on line 4 is rejected because z is not a property of Point.'],
        ],
        1,
        {
          bridge: 'Follow-up: Which of these two lines fails to compile?',
          code: code('typescript', 'Excess property check', `interface Point { x: number; y: number }
const p = { x: 1, y: 2, z: 3 }
const a: Point = p
const b: Point = { x: 1, y: 2, z: 3 }`),
        },
      ),
      open(
        'What is the difference between as and satisfies?',
        `as is an assertion: I tell the compiler to treat a value as that type, and it only checks that the types sufficiently overlap, so I can lie. satisfies, added in TypeScript 4.9, checks that the value matches a type but keeps the more specific inferred type. So with satisfies I get validation of the object and still know that routes.list.method is the literal "GET".`,
        ['as overrides the compiler and can be wrong', 'satisfies checks without widening (TS 4.9+)', 'satisfies catches typos in keys and keeps literal types', 'Prefer a type guard or schema over as'],
        {
          bridge: 'Follow-up on that: What are as and satisfies, and when would you use each?',
          code: code('typescript', 'satisfies keeps the literal types', `type Route = { path: string; method: 'GET' | 'POST' }

const routes = {
  list: { path: '/tasks', method: 'GET' },
  create: { path: '/tasks', method: 'POST' },
} satisfies Record<string, Route>

routes.list.method   // type is 'GET', not string`),
          pushbacks: [{ challenge: 'as is just a lie to the compiler. Why does it exist?', answer: `Because sometimes I know more than the compiler, for example after parsing and validating data, or with DOM queries. It is a tool for those cases, and it is dangerous when used to silence an error. as unknown as T is the worst form. Where I can, I use a type guard so that the check is real.` }],
        },
      ),
    ],
  ),

  chain(
    'ifd-ts-async-event-loop',
    'core',
    'TypeScript and Node: the event loop, promises and Promise combinators',
    'Execution order and async pitfalls are common in JavaScript and TypeScript interviews, at every level.',
    'The call stack finishes, then microtasks (promise callbacks), then the next macrotask (timers). Promise.all fails fast, allSettled never rejects, race takes the first to settle, any the first to fulfil.',
    [
      open(
        'Explain the JavaScript event loop in a few sentences.',
        `JavaScript runs on one thread with a call stack. Asynchronous work, like timers and I/O, is handled outside, and its callback is queued. When the stack is empty, the event loop first runs all queued microtasks, which are promise callbacks and queueMicrotask, and only then takes the next macrotask, such as a setTimeout callback. The practical consequence is that a long synchronous computation blocks everything, including incoming requests in a Node server.`,
        ['One thread; callbacks are queued', 'Microtasks (promises) run before the next macrotask (timers)', 'Long synchronous work blocks the loop'],
        {
          code: code('typescript', 'Order of execution', `console.log(1)
setTimeout(() => console.log(2), 0)
Promise.resolve().then(() => console.log(3))
console.log(4)
// prints 1, 4, 3, 2`),
          pushbacks: [{ challenge: `So is JavaScript concurrent or parallel?`, answer: `Concurrent. Your JavaScript code runs on one thread, so two pieces of it never run at the same instant. The runtime does the waiting in parallel, since the operating system handles sockets and timers, and worker threads give real parallelism if I ask for it. Single-threaded code also means no data races on ordinary variables.` }],
        },
      ),
      mcq(
        'What does the code in your previous answer print, in order?',
        [
          ['1 2 3 4', 'The synchronous lines run first, then microtasks, then timers.'],
          ['1 4 3 2', 'Correct. Sync 1 and 4, then the promise microtask 3, then the timer 2.'],
          ['1 4 2 3', 'Promise callbacks are microtasks and run before the next timer callback, so 3 comes before 2.'],
          ['1 3 4 2', 'The promise callback cannot interrupt the running synchronous code.'],
        ],
        1,
        { bridge: 'Follow-up: Predict the order.' },
      ),
      open(
        'When do you use Promise.all, allSettled, race and any?',
        `Promise.all waits for every promise and rejects as soon as one fails, so I use it when I need all the results. allSettled never rejects and gives me a status for each, which suits best-effort work. race settles with the first promise to settle, which I use for a timeout. any resolves with the first success and rejects only if all fail. None of them cancels the losers.`,
        ['all: parallel, fail fast', 'allSettled: results with status, never rejects', 'race: first to settle (timeouts)', 'any: first success; AggregateError if all fail', 'None of them cancels the losers'],
        {
          bridge: 'Follow-up on that: You have four promises. When would you use all, allSettled, race or any?',
          code: code('typescript', 'The four combinators', `declare function getUser(): Promise<{ id: number }>
declare function getOrders(): Promise<string[]>

async function demo() {
  const [user, orders] = await Promise.all([getUser(), getOrders()])
  const results = await Promise.allSettled([getUser(), getOrders()])
  const first = await Promise.race([getUser(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 2000))])
  const fastest = await Promise.any([getUser(), getUser()])
  return { user, orders, results, first, fastest }
}`),
        },
      ),
      bug(
        'The log says done before any record is saved, and failures are lost. Which line is the problem?',
        code('typescript', 'Buggy', `async function saveAll(items: Item[]) {
  items.forEach(async (item) => {
    await save(item)
  })
  console.log('done')
}`),
        [2],
        `forEach ignores the promises that the async callback returns, so saveAll does not wait for them and rejections become unhandled. Use await Promise.all(items.map(save)) for parallel work, or a for...of loop with await for sequential work.`,
        { bridge: 'Follow-up on that: Find the async bug.', fixedSource: `async function saveAll(items: Item[]) {
  await Promise.all(items.map((item) => save(item)))
  console.log('done')
}` },
      ),
    ],
  ),

  chain(
    'ifd-ts-this-modules',
    'core',
    'TypeScript: this, closures in loops, ESM vs CommonJS, null vs undefined',
    'Short JavaScript fundamentals that TypeScript interviews often start with.',
    'this depends on how a function is called, except for arrow functions. let is block-scoped. ESM uses import/export, CommonJS uses require. ?? only replaces null and undefined.',
    [
      open(
        'How is this determined in JavaScript, and how do arrow functions change it?',
        `For a normal function, this is decided by the call site: obj.method() sets it to obj, a plain call gives undefined in strict mode, and call, apply and bind set it explicitly. A method pulled off an instance and called alone loses this. Arrow functions have no this of their own; they use the surrounding one, so an arrow property on a class stays bound to the instance.`,
        ['Normal function: this is set by the call site', 'A detached method loses this', 'Arrow functions take this from where they are defined', 'bind, call, apply set it explicitly'],
        {
          code: code('typescript', 'Method versus arrow property', `class Counter {
  n = 0
  inc = () => { this.n++ }   // bound to the instance
  dec() { this.n-- }         // depends on the call site
}
const c = new Counter()
const inc = c.inc
inc()                        // fine
const dec = c.dec
// dec()                     // TypeError: cannot read properties of undefined`),
          pushbacks: [{ challenge: `Why not just use arrow functions everywhere and forget about this?`, answer: `Arrow properties are created again for every instance, so they cost memory and cannot be overridden through super the way prototype methods can. Arrow functions are also unsuitable as object methods when I do want the caller's this, and as constructors. I use them for callbacks, and normal methods for the class API.` }],
        },
      ),
      mcq(
        'What does this print?',
        [
          ['0 1 2', 'That is the result with let, which creates a new binding for each iteration; var shares one.'],
          ['2 2 2', 'The loop stops when i becomes 3, so the shared var ends at 3, not 2.'],
          ['3 3 3', 'Correct. var is function-scoped, so all three callbacks share one i, which is 3 when the timers fire.'],
          ['undefined three times', 'i is a defined variable that holds 3 when the timers fire.'],
        ],
        2,
        {
          bridge: 'Follow-up: And this loop?',
          code: code('typescript', 'var in a loop', `for (var i = 0; i < 3; i++) {
  setTimeout(() => console.log(i))
}`),
        },
      ),
      open(
        'What is the difference between ES modules and CommonJS, and which does your backend use?',
        `CommonJS uses require and module.exports, loads synchronously, and is the original Node format. ES modules use import and export, are static so tools can tree-shake, support top-level await, and are the standard in browsers. My AstriX backend compiles TypeScript to CommonJS, per its tsconfig, with esModuleInterop on; it still writes import statements, and the compiler turns them into require.`,
        ['require/module.exports vs import/export', 'ESM: static, top-level await, extensions in Node, no __dirname', 'TypeScript source can use import and emit CommonJS', 'AstriX tsconfig module is commonjs'],
        {
          bridge: 'Follow-up on that: ES modules or CommonJS, and what is the difference?',
          extra: `Confirmed in /astrix/backend/tsconfig.json: "module": "commonjs", "esModuleInterop": true, strict true. Mixing is the usual pain: a CommonJS file cannot require() an ESM-only package on older Node versions, and you use dynamic import() instead. Newer Node versions relaxed some of this; check the Node version before making claims.`,
        },
      ),
      oneword(
        'Which operator returns its right-hand side only when the left is null or undefined, so that 0 and "" are kept?',
        ['??', 'nullish coalescing', 'nullish coalescing operator'],
        `a ?? b returns b only when a is null or undefined. a || b would also replace 0, "" and false, which is usually a bug for numbers like a port or a count.`,
        'One word for me: the operator.',
      ),
    ],
  ),

  chain(
    'ifd-ts-strict-enums',
    'core',
    'TypeScript: strict mode, tsconfig essentials and enum vs union',
    'Configuration and the enum question. Your AstriX backend has strict on.',
    'strict is a bundle of flags led by strictNullChecks and noImplicitAny. Prefer a union of literals or an as const object over enum when you can.',
    [
      open(
        'What does "strict": true turn on, and which flags matter most?',
        `strict is a bundle. The ones that matter most are strictNullChecks, where null and undefined are not assignable to everything, so a missing value becomes a compile error instead of a runtime crash; and noImplicitAny, which stops untyped parameters becoming any. It also includes strictFunctionTypes, strictPropertyInitialization, noImplicitThis, alwaysStrict and useUnknownInCatchVariables. Two useful flags are not in the bundle: noUncheckedIndexedAccess, which makes array indexing return T | undefined, and exactOptionalPropertyTypes. AstriX's tsconfig has strict true.`,
        ['strictNullChecks and noImplicitAny are the big two', 'strict also includes strictFunctionTypes, strictPropertyInitialization, useUnknownInCatchVariables', 'noUncheckedIndexedAccess is separate', 'Turning strict on late is hard: do it from the start'],
        {
          code: code('json', 'A sensible tsconfig starting point', `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "outDir": "dist"
  }
}`),
          extra: `Confirmed in /astrix/backend/tsconfig.json: strict true, module commonjs, target ES2021. The snippet above is a modern default, not what AstriX uses.`,
        },
      ),
      open(
        'Enum, union of literals or as const object: which do you choose?',
        `I default to a union of string literals or an as const object. They are erased to nothing or plain JavaScript, and the values stay readable in logs and the database. A regular enum generates runtime code and, with numeric enums, any number is assignable to it in older versions, which is a hole. The as const pattern gives me both the runtime object, for iteration, and a union type derived from it.`,
        ['Unions and as const objects compile to plain JS', 'Numeric enums accept arbitrary numbers in older TS', 'Enums are not erasable syntax; keep that in mind for type stripping', 'as const + keyof typeof for a derived union'],
        {
          bridge: 'Follow-up: Enum, union or as const object? Pick one.',
          code: code('typescript', 'as const object and its union', `const Role = { Owner: 'OWNER', Admin: 'ADMIN', Member: 'MEMBER' } as const
type Role = (typeof Role)[keyof typeof Role]   // 'OWNER' | 'ADMIN' | 'MEMBER'

function canInvite(r: Role) {
  return r === Role.Owner || r === Role.Admin
}`),
          pushbacks: [{ challenge: 'Enums give you a name for the type and the values in one declaration. Isn\'t your version just more code?', answer: `It is two lines instead of one, yes. I accept that for plain JavaScript output, string values that match the database, and no surprises with numeric enums. If a team prefers enums and uses string enums consistently, that is a fine and safe choice too.` }],
        },
      ),
      fill(
        'Fill in the object-as-enum pattern.',
        'typescript',
        `const Role = { Owner: 'OWNER', Admin: 'ADMIN' } ___
type Role = (typeof Role)[___ typeof Role]`,
        [['as const'], ['keyof']],
        `as const freezes the literal types and makes the properties readonly, and keyof typeof Role gives the union of keys that indexes the values.`,
        'Moving on: Write it.',
      ),
      oneword(
        'Which compiler flag makes null and undefined a separate type that must be handled?',
        ['strictNullChecks', 'strictnullchecks'],
        `With strictNullChecks, string does not include null or undefined, so you must narrow string | undefined before using the value. It is part of strict.`,
        'Just the term: the flag.',
      ),
    ],
  ),

  chain(
    'ifd-ts-sx-generics',
    'core',
    'TypeScript syntax: generic functions with constraints',
    'Write the generic function, constrain it, and fix the compile error.',
    'A type parameter is declared in angle brackets; extends constrains it; keyof T and T[K] relate a key to its value type.',
    [
      fill(
        'Complete a function that returns the property of an object, typed so that the result has the right type for the given key.',
        'typescript',
        `function getProp<T, K ___ ___ T>(obj: T, key: K): T[K] {
  return obj[key]
}`,
        [['extends'], ['keyof']],
        `K extends keyof T restricts the key to the object's real keys, and the return type T[K] is the type of that property, so getProp({ id: 1 }, 'id') is a number.`,
      ),
      bug(
        'The compiler reports "Property length does not exist on type T". Which line needs to change?',
        code('typescript', 'Buggy', `function longest<T>(a: T, b: T): T {
  return a.length >= b.length ? a : b
}`),
        [1],
        `The bug is the unconstrained type parameter on line 1: T could be any type, even one with no length, so the access on line 2 is rejected. Constrain it: T extends { length: number }.`,
        { bridge: 'Follow-up: Find the compile error and fix it.', fixedSource: `function longest<T extends { length: number }>(a: T, b: T): T {
  return a.length >= b.length ? a : b
}` },
      ),
      open(
        'What is a generic, and when do you reach for one?',
        `A generic is a type parameter, so one function or type works with many types while keeping the relationship between them: this function returns the same type it was given. I reach for one when the output type depends on the input type, like a first-item function or a typed API response wrapper. I do not add generics for show: a type parameter that appears once in the signature usually does nothing.`,
        ['Type parameter keeps input/output types linked', 'extends constrains what T may be', 'A type parameter used once is usually unnecessary', 'Defaults: <T = string>'],
        {
          bridge: 'Follow-up on that: In plain words, what is a generic for?',
          code: code('typescript', 'Typed response wrapper and a generic function', `interface ApiResponse<T> {
  data: T
  error?: string
}

function first<T>(items: readonly T[]): T | undefined {
  return items[0]
}

const n = first([1, 2, 3])        // number | undefined
const s = first(['a', 'b'])       // string | undefined`),
          pushbacks: [{ challenge: `Couldn't you use any or a union type instead of a generic?`, answer: `any loses the relationship: the result type becomes any, so nothing downstream is checked. A union such as string or number says it could be either, but not that the output matches the input. A generic keeps that link, so first of a number array is a number or undefined, and the compiler can check the rest.` }],
        },
      ),
    ],
  ),

  chain(
    'ifd-ts-sx-mapped-conditional',
    'deep',
    'TypeScript syntax: mapped types, conditional types and infer',
    'The advanced-types syntax questions. Know how to read and write the small ones.',
    'A mapped type loops over keys with [K in keyof T]; a conditional type is T extends U ? X : Y; infer captures a part of a matched type. Conditionals distribute over unions.',
    [
      open(
        'Write a mapped type that makes every property readonly, a conditional type that unwraps an array, and your own ReturnType.',
        `A mapped type iterates over the keys: readonly in front of the bracket adds the modifier, and T[K] keeps each value type. A conditional type reads like a ternary on types: T extends (infer U)[] ? U : T, which says if T is an array, give me its element type U, otherwise T itself. infer introduces a type variable that the compiler fills in from the match.`,
        ['Mapped: { [K in keyof T]: ... }, with readonly or ? modifiers', 'Conditional: T extends U ? X : Y', 'infer U captures a type from the match', 'Used mostly in shared helpers'],
        {
          code: code('typescript', 'Three small type-level tools', `type MyReadonly<T> = { readonly [K in keyof T]: T[K] }

type ElementType<T> = T extends (infer U)[] ? U : T

type MyReturn<F> = F extends (...args: any[]) => infer R ? R : never

type A = ElementType<string[]>        // string
type B = MyReturn<() => Promise<number>>   // Promise<number>`),
          pushbacks: [{ challenge: `Are these advanced types worth the complexity in application code?`, answer: `Mostly not. I use the built-in utility types, which are made from these tools, and write my own only for a shared helper where it removes real duplication, like deriving a type from a schema. If a type needs a paragraph of explanation, a simple explicit type is the better choice for the next reader.` }],
        },
      ),
      fill(
        'Fill in the two keywords.',
        'typescript',
        `type Nullable<T> = { [K ___ keyof T]: T[K] | null }
type ElementType<T> = T extends (___ U)[] ? U : T`,
        [['in'], ['infer']],
        `A mapped type iterates with K in keyof T, and infer U declares a type variable that is inferred from the matched position.`,
        'Next: Complete the mapped and conditional types.',
      ),
      mcq(
        'Given type ElementType<T> = T extends (infer U)[] ? U : T, what is ElementType<string[] | number>?',
        [
          ['string | number', 'Correct. Conditional types distribute over a naked union: string[] gives string, and number gives number.'],
          ['string[] | number', 'The conditional is applied to each member of the union.'],
          ['never', 'Each union member maps to a type: string[] gives string, and number stays number, so nothing is never.'],
          ['string', 'number is not dropped; it falls to the false branch and stays number.'],
        ],
        0,
        { bridge: 'Follow-up on that: What is the result for a union?' },
      ),
    ],
  ),

  chain(
    'ifd-ts-sx-discriminated-union',
    'core',
    'TypeScript syntax: discriminated unions, exhaustive switch and type guards',
    'The modelling pattern that makes TypeScript worth using, and its syntax traps.',
    'A shared literal tag lets the compiler narrow; assigning the leftover to never makes a missing case a compile error; is and asserts write custom guards.',
    [
      open(
        'Model a shape that is either a circle or a rectangle and write area() so that adding a new shape forces you to update it.',
        `I give each variant a literal kind field, a discriminant: circle has a radius, rect has width and height. Inside a switch on shape.kind, the compiler narrows to the matching variant, so the fields are typed correctly. In the default branch the remaining type is never; I assign it to a never variable. If I later add a triangle and forget the case, the assignment fails to compile, and the error lands exactly where the missing case is.`,
        ['Shared literal field as the discriminant', 'switch narrows each case', 'default: const _x: never = s gives exhaustiveness', 'Adding a variant breaks the build until handled'],
        {
          code: code('typescript', 'Discriminated union and exhaustive switch', `type Shape =
  | { kind: 'circle'; r: number }
  | { kind: 'rect'; w: number; h: number }

function area(s: Shape): number {
  switch (s.kind) {
    case 'circle':
      return Math.PI * s.r ** 2
    case 'rect':
      return s.w * s.h
    default: {
      const unreachable: never = s
      return unreachable
    }
  }
}`),
          pushbacks: [{ challenge: `Why not use class inheritance and polymorphism for shapes?`, answer: `Classes are fine when behaviour belongs with the data. A discriminated union keeps plain data, which serialises cleanly to JSON, and the compiler checks every case in one switch. Adding a new variant forces me to update the switch, while adding a new operation does not require touching every class.` }],
        },
      ),
      bug(
        'A triangle variant was added, but the compiler did not complain and area(triangle) returns 0. Which line hides the problem?',
        code('typescript', 'Buggy', `type Shape =
  | { kind: 'circle'; r: number }
  | { kind: 'rect'; w: number; h: number }
  | { kind: 'tri'; b: number; h: number }

function area(s: Shape): number {
  switch (s.kind) {
    case 'circle': return Math.PI * s.r ** 2
    case 'rect': return s.w * s.h
    default: return 0
  }
}`),
        [10],
        `The default branch silently handles every unlisted variant, so the new tri case compiles and returns a wrong number. Replace it with an exhaustiveness check that assigns s to a never variable, and add the tri case.`,
        { bridge: 'Follow-up: Find the line that hides the missing case.', fixedSource: `    case 'tri': return (s.b * s.h) / 2
    default: {
      const unreachable: never = s
      return unreachable
    }` },
      ),
      open(
        'What are type guards with is and asserts?',
        `A function with a return type like x is string is a user-defined type guard: it returns a boolean, and the compiler uses it to narrow the type in the branch where it returned true. An assertion function, with asserts x is T, either returns normally, after which x is treated as T, or throws. The compiler trusts the guard body, so a wrong one makes the types lie; I keep them small and test them.`,
        ['x is T: narrowing based on a boolean return', 'asserts x is T: narrowing after the call, or throw', 'The compiler trusts the guard body', 'Common: filter(isDefined)'],
        {
          bridge: 'Follow-up on that: How do you write your own narrowing function?',
          code: code('typescript', 'is and asserts', `function isString(x: unknown): x is string {
  return typeof x === 'string'
}

function assertDefined<T>(x: T | undefined, msg = 'missing'): asserts x is T {
  if (x === undefined) throw new Error(msg)
}

const maybe: (string | undefined)[] = ['a', undefined]
const clean = maybe.filter((x): x is string => x !== undefined)   // string[]`),
        },
      ),
      oneword(
        'What is the name for a return type like "x is string"?',
        ['type predicate', 'type guard', 'predicate'],
        `x is string is a type predicate: the function is a user-defined type guard that narrows its argument when it returns true.`,
        'Terminology check: what is that return type called?',
      ),
    ],
  ),

  chain(
    'ifd-ts-sx-classes-declarations',
    'core',
    'TypeScript syntax: class modifiers, abstract classes, declaration merging and .d.ts',
    'Class syntax, optional chaining, and how an Express Request gets a user property. AstriX has exactly that augmentation.',
    'public, private, protected and readonly are compile-time only; # is a runtime-private field. Augment third-party types with declare global or declare module in a .d.ts or a module file.',
    [
      open(
        'Write an abstract repository class with a private readonly constructor parameter and a subclass that implements it. What do the modifiers do?',
        `public, protected and private only exist at compile time, and the emitted JavaScript has no protection at all. For real runtime privacy, I use a hash-prefixed field. readonly stops reassignment after construction. A constructor parameter with a modifier, like private readonly table: string, declares and assigns the property in one go. An abstract class cannot be instantiated and can declare abstract methods that subclasses must implement, while still providing shared methods.`,
        ['private/protected are compile-time only; #field is runtime-private', 'Parameter properties: private readonly x in the constructor', 'abstract: cannot instantiate; subclasses implement abstract members', 'Use ?. and ?? for optional values'],
        {
          code: code('typescript', 'Abstract class and subclass', `interface User { id: string; name: string }

abstract class Repo<T> {
  constructor(private readonly table: string) {}

  abstract find(id: string): Promise<T | undefined>

  describe(): string {
    return 'repo for ' + this.table
  }
}

class UserRepo extends Repo<User> {
  constructor() {
    super('users')
  }

  async find(id: string): Promise<User | undefined> {
    return id === '1' ? { id, name: 'Ada' } : undefined
  }
}`),
          pushbacks: [{ challenge: `If private is erased at compile time, it is not really private, is it?`, answer: `Correct, and I say so. TypeScript private stops mistakes in my own code but any JavaScript caller can still read the field at runtime. If I need real privacy I use the hash-prefixed field, which the engine enforces, and I still would not rely on privacy for security, only for encapsulation.` }],
        },
      ),
      open(
        'How do you add a user property to Express\'s Request type, and what is a .d.ts file?',
        `A .d.ts file holds only type declarations, no runtime code. To extend a library's types I use declaration merging: in a file that is a module, I write declare global, namespace Express, and add the property to the Request interface. AstriX does this in its @types folder: user is optional, because it exists only after the authenticate middleware has run.`,
        ['.d.ts: types only, no emitted code', 'declare global { namespace Express { interface Request {...} } }', 'The file must be a module (an import or export)', 'Optional property: only set after middleware ran', 'declare module "x" for untyped packages'],
        {
          bridge: 'Follow-up: Your middleware sets req.user. How does TypeScript know that property exists?',
          code: code('typescript', 'Augmenting Express Request (as in AstriX src/@types/index.d.ts)', `declare global {
  namespace Express {
    interface Request {
      user?: { id: string; sessionId: string }
    }
  }
}

export {}`),
          extra: `The AstriX file also contains declare module "swagger-ui-express" to silence the missing-types error for that package. Make sure the folder is included in tsconfig, or the augmentation is silently not applied.`,
        },
      ),
      fill(
        'Fill in the operators.',
        'typescript',
        `const port = config.port ___ 3000          // only when null or undefined
const city = user___address___city          // stops at undefined`,
        [['??'], ['?.'], ['?.']],
        `?? supplies the default only for null or undefined, so a port of 0 is kept. ?. short-circuits to undefined when the thing before it is null or undefined.`,
        'Now: Write the safe access and the default.',
      ),
    ],
  ),

  chain(
    'ifd-ts-sx-async-typing',
    'core',
    'TypeScript syntax: async function types and Promise.all',
    'The return type of an async function is always a Promise, and Promise.all returns a typed tuple.',
    'async functions return Promise<T>; Promise.all over a tuple of promises gives a tuple of results; await unwraps one level.',
    [
      fill(
        'Complete the signature and the parallel await.',
        'typescript',
        `async function load(id: string): ___<[User, Order[]]> {
  const [user, orders] = await Promise.___([getUser(id), getOrders(id)])
  return [user, orders]
}`,
        [['Promise'], ['all']],
        `An async function always returns a promise, so the annotation is Promise<T>. Promise.all given an array literal of promises produces a tuple type, so user and orders have their own types.`,
      ),
      bug(
        'The compiler rejects this declaration. Which line?',
        code('typescript', 'Buggy', `async function count(): number {
  return 42
}`),
        [1],
        `The return type of an async function must be Promise<T>. Write Promise<number>, or remove the annotation and let it be inferred.`,
        { bridge: 'Follow-up: Find the error.', fixedSource: `async function count(): Promise<number> {
  return 42
}` },
      ),
      open(
        'How do you type and handle errors in async code?',
        `The return type is Promise of the success type; failures are rejections, which are not part of the type, so I document and test them. I use try and catch around await. With strict mode the caught value is unknown, so I check instanceof Error before reading message. In Express 4 an async handler that throws is not caught by the framework, which is why AstriX wraps controllers in an asyncHandler that forwards errors to next.`,
        ['Promise<T> for async return types; errors are not in the type', 'catch (e) is unknown with strict: narrow before use', 'all vs allSettled by failure policy', 'Express 4 needs a wrapper for async handlers'],
        {
          bridge: 'Follow-up on that: How do you handle an error from an awaited call, and how is it typed?',
          code: code('typescript', 'Typed error handling', `async function safeLoad(id: string): Promise<User | null> {
  try {
    return await getUser(id)
  } catch (e) {
    if (e instanceof Error) console.error(e.message)
    return null
  }
}`),
          pushbacks: [{ challenge: `The Promise type does not describe errors. Isn't that a hole in the type system?`, answer: `Yes, TypeScript has no checked exceptions, so a rejection is invisible in the signature. I handle it with documentation, tests and a consistent error type at the boundary. Where I want errors in the type, I return a result union such as ok or error, and let the caller narrow it.` }],
        },
      ),
    ],
  ),
]
const expressChains: Chain[] = [
  chain(
    'ifd-ex-middleware-order',
    'core',
    'Express: middleware, order, and the error-handler signature',
    'Every Express interview starts here. Your AstriX app has a real, ordered middleware stack to describe.',
    'Middleware runs in registration order; each calls next() or ends the response. Error handlers take four arguments and go last.',
    [
      open(
        'What is middleware in Express, and why does the order matter?',
        `Middleware is a function with request, response and next. It can read or change the request, end the response, or call next to pass control on. Express runs them in the order they are registered, so order is behaviour: the JSON body parser must come before any route that reads req.body, CORS and helmet before the routes, and the error handler last.`,
        ['(req, res, next): end the response or call next', 'Order of registration is the order of execution', 'Body parser before routes; error handler last', 'Per-router middleware: app.use(path, authenticate, router)'],
        {
          code: code('typescript', 'AstriX src/app.ts, the shape of the stack (abridged)', `app.use(helmet())
app.use(pinoHttp({ logger }))
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())
app.use(cors({ origin: allowedOrigins, credentials: true }))
app.use(apiLimiter)

app.use(BASE_PATH + '/auth', authRoutes)                  // public
app.use(BASE_PATH + '/task', authenticate, taskRoutes)    // protected

app.use((req, res) => { res.status(404).json({ error: 'Not Found' }) })
app.use(errorHandler)`),
          extra: `Confirmed in /astrix/backend/src/app.ts. Note that the rate limiter is applied app-wide and /health is skipped. express.urlencoded is deliberately not mounted because the API is JSON-only.`,
          pushbacks: [{ challenge: 'Why put the rate limiter after CORS and not first?', answer: `A rejected cross-origin request should still carry the right CORS headers, otherwise the browser shows a CORS failure instead of the real 429. The cost is that the limiter runs after the cheap parsing steps. For a hard abuse defence, I would also limit earlier, at the load balancer or CDN.` }],
        },
      ),
      bug(
        'This error handler is never called; errors fall through to Express\'s default HTML response. Which line?',
        code('typescript', 'Buggy', `const errorHandler: ErrorRequestHandler = (err, req, res) => {
  res.status(500).json({ message: 'Internal Server Error' })
}
app.use(errorHandler)`),
        [1],
        `Express recognises error-handling middleware by its arity: it must declare four parameters (err, req, res, next). With three, it is treated as ordinary middleware and skipped for errors. Keep next in the signature even if unused. The AstriX handler does this, with a comment.`,
        { bridge: 'Follow-up: The error handler does not run. Find the line.', fixedSource: `const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  res.status(500).json({ message: 'Internal Server Error' })
}` },
      ),
      mcq(
        'Where must the error-handling middleware be registered?',
        [
          ['Before all routes', 'Errors thrown in routes registered later would never reach it.'],
          ['Inside each route', 'It is registered once, globally, with app.use, after the routes; it is not part of each route.'],
          ['Anywhere; order does not matter', 'Order matters in Express: middleware runs in registration order, and an error handler placed too early misses later errors.'],
          ['After all routes and other middleware', 'Correct. It must come after the code that can produce errors.'],
        ],
        3,
        { bridge: 'Follow-up on that: And where does it go?' },
      ),
      oneword(
        'How many parameters must an Express error-handling middleware declare?',
        ['4', 'four'],
        `Four: (err, req, res, next). Express checks the function's declared length to tell error handlers from normal middleware.`,
        'Short one: the count.',
      ),
    ],
  ),

  chain(
    'ifd-ex-async-errors',
    'deep',
    'Express: async handlers, errors, and Express 4 vs 5',
    'The classic Express 4 trap. Your AstriX backend is on Express 4.22 with an asyncHandler wrapper, and you should be able to explain why.',
    'Express 4 does not catch rejected promises in async handlers; wrap them and call next(err). Express 5 forwards them automatically.',
    [
      open(
        'What happens if an async route handler throws in Express, and how do you handle it?',
        `In Express 4, nothing handles it: the handler returns a rejected promise that Express ignores, so the request hangs and the process logs an unhandled rejection. The fix is to catch and call next(error), which I do with a small asyncHandler wrapper around every controller; AstriX is on Express 4.22 and does exactly that. In Express 5 a rejected promise calls next automatically.`,
        ['Express 4: async errors are not forwarded; request hangs, unhandled rejection', 'Wrap and call next(err), or catch in each handler', 'Express 5 forwards rejected promises automatically', 'AstriX package.json has express ^4.22.3, so it needs the wrapper'],
        {
          code: code('typescript', 'AstriX asyncHandler (src/middlewares/asyncHandler.middleware.ts)', `type AsyncController = (req: Request, res: Response, next: NextFunction) => Promise<unknown>

export const asyncHandler =
  (controller: AsyncController): AsyncController =>
  async (req, res, next) => {
    try {
      await controller(req, res, next)
    } catch (error) {
      next(error)
    }
  }`),
          extra: `Express 5 behaviour verified in the official 5.x error-handling guide: route handlers and middleware that return a promise call next(value) when they reject or throw. The AstriX package.json lists express ^4.22.3 but @types/express ^5, which is a mismatch worth knowing about if someone asks. [confirm: which one you would say you use; the runtime package is 4.x.]`,
          pushbacks: [{ challenge: 'Why not upgrade to Express 5 and delete the wrapper?', answer: `I would consider it. The wrapper is small and works, and an upgrade has its own costs: changed path-matching syntax, removed deprecated APIs and a retest of every route. If I were starting fresh I would pick 5. For a working app I would upgrade deliberately with the tests as the safety net, not as a side effect of other work.` }],
        },
      ),
      bug(
        'In Express 4, this handler hangs when getTask rejects. Which line?',
        code('typescript', 'Buggy', `app.get('/tasks/:id', async (req, res) => {
  const task = await getTask(req.params.id)
  res.json(task)
})`),
        [1],
        `The async callback's rejection is not passed to next in Express 4, so no error response is sent. Wrap the handler (asyncHandler), or add try/catch with next(err). In Express 5 this code would work as written.`,
        { bridge: 'Follow-up: This handler hangs on a database error. Find the line.', fixedSource: `app.get('/tasks/:id', asyncHandler(async (req, res) => {
  const task = await getTask(req.params.id)
  res.json(task)
}))` },
      ),
      fill(
        'Complete a minimal wrapper that forwards rejections to the error middleware.',
        'typescript',
        `const wrap = (fn: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.___(fn(req, res, next)).catch(___)
}`,
        [['resolve'], ['next']],
        `Promise.resolve turns the handler's return value into a promise, and .catch(next) passes any rejection to Express as an error.`,
        'Then: Write a minimal version of the wrapper.',
      ),
      oneword(
        'Which Express major version forwards rejected promises from handlers to next automatically?',
        ['5', 'express 5', 'five', 'v5'],
        `Express 5. In 4.x you need a wrapper or try/catch.`,
        'Quick check: the version.',
      ),
    ],
  ),

  chain(
    'ifd-ex-security-setup',
    'core',
    'Express: express.json, CORS, helmet and rate limiting',
    'The standard hardening set. AstriX uses all four, with Redis behind the rate limiter.',
    'express.json with a limit, helmet for headers, CORS as an allow-list with credentials, and a shared-store rate limiter. CORS is a browser rule, not authentication.',
    [
      open(
        'What do express.json, helmet, cors and a rate limiter do, and how are they set up in your API?',
        `express.json parses JSON bodies into req.body, and I set an explicit size limit rather than rely on the default. cors tells browsers which other origins may call the API; I give it an allow-list from configuration and credentials true because the refresh token is a cookie. The rate limiter uses express-rate-limit with a Redis store, so the counters are shared across every running task and survive restarts, and stricter limiters guard the login routes.`,
        ['express.json({ limit }) for size control', 'helmet() for headers', 'cors: allow-list of origins, credentials: true for cookies', 'express-rate-limit + Redis store for shared counters', 'trust proxy set because it runs behind CloudFront and an ALB'],
        {
          code: code('typescript', 'AstriX src/app.ts (abridged)', `app.set('trust proxy', 1)
app.use(helmet())
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())
app.use(
  cors({
    origin: allowedOrigins,          // from FRONTEND_ORIGIN, comma-separated
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
)
app.use(createRateLimiter('api', { max: config.API_RATE_LIMIT_MAX }))`),
          extra: `trust proxy matters for rate limiting: behind a proxy, req.ip is the proxy's address unless Express is told how many proxy hops to trust, so every user would share one limit. Setting it to a wrong value lets clients spoof X-Forwarded-For.`,
        },
      ),
      mcq(
        'A browser app on another origin sends cookies with fetch(..., { credentials: "include" }). Which CORS response is acceptable?',
        [
          ['Access-Control-Allow-Origin: * and Allow-Credentials: true', 'Browsers reject a wildcard origin when credentials are included.'],
          ['Access-Control-Allow-Origin: https://app.example.com and Allow-Credentials: true', 'Correct. The origin must be explicit, and credentials must be allowed.'],
          ['No CORS headers at all', 'The browser blocks the response from being read.'],
          ['Access-Control-Allow-Origin: null', 'The null origin is sent by sandboxed pages and files, so allowing it opens the API to them; it does not name an app origin.'],
        ],
        1,
        { bridge: 'Follow-up: What must the CORS response look like?' },
      ),
      open(
        'Does CORS protect your API from attackers?',
        `No. CORS is enforced by the browser, not the server. It stops a page from another origin from reading responses, but the request can still be sent, and curl or a script ignores CORS entirely. So it is not authentication or authorisation. What protects the API is the token check, validation and rate limiting. Preflight is the OPTIONS request the browser sends first for non-simple requests, such as ones with an Authorization header or JSON content type.`,
        ['CORS is browser-enforced, not a server defence', 'Simple requests are still sent; only reading the response is blocked', 'CSRF is a separate problem: SameSite, tokens', 'Preflight = OPTIONS before non-simple requests'],
        {
          bridge: 'Follow-up on that: So does CORS protect your API?',
          pushbacks: [{ challenge: 'If CORS does not protect the server, why configure it so carefully?', answer: `Because it protects the user's browser session: without it, any website the user visits could read authenticated responses from my API with their cookies. It is part of defence in depth, with real server checks as the actual access control.` }],
        },
      ),
      oneword(
        'Which HTTP method does the browser use for a CORS preflight request?',
        ['OPTIONS', 'options'],
        `The browser sends an OPTIONS request with Access-Control-Request-* headers before a non-simple cross-origin request, and the server answers with what is allowed.`,
        'Rapid fire: the method.',
      ),
    ],
  ),

  chain(
    'ifd-ex-cookies-validation',
    'core',
    'Express: setting cookies, and a zod-validated route',
    'Cookie options and input validation, with the units trap. AstriX stores the refresh token in an httpOnly cookie and validates with zod.',
    'httpOnly, secure and sameSite harden a cookie; Express maxAge is in milliseconds. Validate req.body with zod safeParse at the edge.',
    [
      open(
        'Show how you set a refresh-token cookie and what each option does.',
        `res.cookie takes a name, a value and options. httpOnly keeps JavaScript from reading the cookie, which limits damage from XSS. secure sends it only over HTTPS. sameSite lax or strict limits cross-site sending, which helps against CSRF. path says where the browser sends it, and maxAge sets the lifetime, in milliseconds in Express. To read cookies back I mount cookie-parser, which fills req.cookies. In AstriX the refresh token is an httpOnly cookie and the access token stays in memory.`,
        ['httpOnly: not readable by JS', 'secure: HTTPS only', 'sameSite: limits cross-site sending', 'maxAge is in milliseconds in Express', 'cookie-parser fills req.cookies'],
        {
          code: code('typescript', 'A generic refresh-token cookie (AstriX: path "/", secure unless NODE_ENV is development)', `res.cookie('refresh_token', token, {
  httpOnly: true,
  secure: process.env.NODE_ENV !== 'development',
  sameSite: 'lax',
  path: '/',
  maxAge: 7 * 24 * 60 * 60 * 1000,   // 7 days, in milliseconds
})

res.clearCookie('refresh_token', { path: '/' })   // path must match`),
          extra: `Express documents maxAge in milliseconds (expires takes a Date). clearCookie needs the same path and domain as when the cookie was set. Confirmed in AstriX config: httpOnly true, SameSite lax, path "/", secure whenever NODE_ENV is not development, an optional COOKIE_DOMAIN. SameSite is not a cure-all: a "site" is the registrable domain, so an app and an API on different registrable domains make the cookie cross-site; the AstriX guide lists that as its weakest point.`,
          pushbacks: [{ challenge: `Why not keep the token in localStorage? It is much simpler.`, answer: `localStorage is readable by any script on the page, so one XSS bug exposes every token, while an httpOnly cookie cannot be read by script. The cost is cookies bring CSRF concerns, which SameSite and origin checks handle. In AstriX the short-lived access token is in memory and only the refresh token is in the cookie.` }],
        },
      ),
      bug(
        'The refresh cookie disappears after about ten minutes instead of seven days. Which line is wrong?',
        code('typescript', 'Buggy', `res.cookie('refresh_token', token, {
  httpOnly: true,
  maxAge: 7 * 24 * 60 * 60,
})`),
        [3],
        `Express maxAge is in milliseconds, so 604800 is about ten minutes, not seven days. Multiply by 1000.`,
        { bridge: 'Follow-up: The cookie expires far too early. Find the line.', fixedSource: `  maxAge: 7 * 24 * 60 * 60 * 1000,` },
      ),
      open(
        'Write a route that validates its body with zod.',
        `I define a schema, then call safeParse on req.body. safeParse returns a result object instead of throwing, so I can respond with 400 and the list of issues when it fails, and on success I use parsed.data, which is typed and already coerced. Validation belongs at the edge, before any business logic, because TypeScript types vanish at runtime and the body is just untrusted JSON.`,
        ['safeParse returns { success, data | error }', 'Use parsed.data, not req.body, after validation', 'Respond 400 with the issues', 'Types do not validate input at runtime'],
        {
          bridge: 'Follow-up on that: Show me a route that validates its body.',
          code: code('typescript', 'zod-validated route', `import { z } from 'zod'

const CreateTask = z.object({
  title: z.string().min(1).max(200),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
})

app.post('/tasks', (req, res) => {
  const parsed = CreateTask.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ errors: parsed.error.issues })
  }
  res.status(201).json({ ...parsed.data, id: 1 })
})`),
          extra: `AstriX uses zod ^4.6.7, and its errorHandler formats a ZodError into 400 { message: "Validation failed", errors: [{ field, message }] }. In zod 4, validation issues are on error.issues.`,
        },
      ),
      fill(
        'Fill in the schema builders.',
        'typescript',
        `const Login = z.___({
  email: z.___().min(3),
  remember: z.boolean().default(false),
})`,
        [['object'], ['string']],
        `z.object defines an object schema from a shape, and z.string() is the string schema that min, max and other checks chain onto.`,
        'Okay, now: Fill in the schema.',
      ),
    ],
  ),

  chain(
    'ifd-ex-event-loop-streams',
    'deep',
    'Node: event loop phases, nextTick, streams and scaling beyond one thread',
    'Node internals, one level below the JavaScript event loop answer. Interviewers use it to tell users from understanders.',
    'Node runs JavaScript on one thread plus a libuv threadpool for some I/O. nextTick runs before promise microtasks. Streams give backpressure. For more cores use processes or worker threads.',
    [
      open(
        'How does Node handle many connections with one thread, and what blocks it?',
        `Node runs my JavaScript on one thread and uses the operating system's non-blocking I/O for sockets, so thousands of idle connections cost almost nothing. File system calls, DNS lookups and some crypto go to libuv's small threadpool, four threads by default. What blocks it is my own synchronous work, like a big JSON parse or a CPU loop, so CPU-heavy work goes to worker threads or another service.`,
        ['Single JavaScript thread with non-blocking OS I/O', 'libuv threadpool (4 by default) for fs, DNS lookup, some crypto', 'Synchronous CPU work blocks every request', 'Offload CPU work to worker threads or another service'],
        {
          extra: `Loop phases in order: timers, pending callbacks, poll (I/O), check (setImmediate), close callbacks; process.nextTick and promise microtasks run between the phases' callbacks, with the nextTick queue drained first.`,
        },
      ),
      mcq(
        'In a CommonJS script, which of these prints first?',
        [
          ['setTimeout(..., 0)', 'Timer callbacks run in the timers phase, after the nextTick and microtask queues have been drained.'],
          ['setImmediate(...)', 'It runs in the check phase, after the poll phase.'],
          ['process.nextTick(...)', 'Correct. The nextTick queue is drained before promise microtasks and before the loop moves on.'],
          ['Promise.resolve().then(...)', 'It is a microtask, but the nextTick queue is drained before promise microtasks.'],
        ],
        2,
        {
          bridge: 'Follow-up: Four callbacks are scheduled. Which one runs first?',
          code: code('typescript', 'Scheduling', `setTimeout(() => console.log('timeout'), 0)
setImmediate(() => console.log('immediate'))
Promise.resolve().then(() => console.log('promise'))
process.nextTick(() => console.log('tick'))`),
        },
      ),
      open(
        'How would you use more than one CPU core with Node, and what are streams for?',
        `Three ways. Run several processes, either with the cluster module or, in my case, by running more containers, which is how AstriX scales: stateless API tasks behind a load balancer. Use worker_threads for CPU-heavy work inside one process, since workers have their own event loops and can share memory. Streams process data in chunks instead of loading it all, and pipeline connects them with backpressure, so a slow consumer slows the producer instead of filling memory.`,
        ['Processes: cluster, containers; AstriX scales by tasks', 'worker_threads for CPU-bound work', 'Streams: chunked, with backpressure', 'Use stream/promises pipeline so errors and cleanup are handled'],
        {
          bridge: 'Follow-up on that: And if you need more CPU? What are streams for?',
          code: code('typescript', 'Compress a file without loading it into memory', `import { createReadStream, createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'

async function main() {
  await pipeline(
    createReadStream('big.log'),
    createGzip(),
    createWriteStream('big.log.gz'),
  )
}

main().catch(console.error)`),
          pushbacks: [{ challenge: 'Why not just read the file with readFile? It is simpler.', answer: `For small files it is simpler and fine. For a large file, readFile holds the whole thing in memory, so concurrent requests could exhaust memory, and the response cannot start until everything is read. A stream starts sending immediately and uses a constant amount of memory.` }],
        },
      ),
      oneword(
        'Which Node module lets you run CPU-heavy JavaScript in parallel threads inside one process?',
        ['worker_threads', 'worker threads', 'workerthreads'],
        `worker_threads runs JavaScript in separate threads, each with its own event loop, and supports message passing and shared memory.`,
        'Name it: the module name.',
      ),
    ],
  ),

  chain(
    'ifd-ex-graceful-shutdown',
    'core',
    'Express: graceful shutdown on SIGTERM',
    'What happens when the orchestrator stops your container. AstriX has a real implementation to describe line by line.',
    'On SIGTERM, stop accepting connections, let in-flight requests finish, close pools, exit, with a hard timeout as a backstop.',
    [
      open(
        'What happens when ECS stops your API task, and how does your server handle it?',
        `ECS sends SIGTERM, waits for a grace period, then kills the container with SIGKILL. So the server listens for SIGTERM and SIGINT, calls server.close, which stops accepting connections and lets in-flight requests finish, then closes the Postgres pool and Redis and exits. As a backstop, a ten-second timer in AstriX forces exit if shutdown hangs, and it is unref'd so it does not keep the process alive.`,
        ['SIGTERM, grace period, then SIGKILL', 'server.close stops new connections, waits for in-flight ones', 'Close DB pool and Redis, then exit', 'Hard timeout, unref()', 'Health check fails or deregistration stops new traffic'],
        {
          code: code('typescript', 'AstriX src/index.ts (abridged)', `const shutdown = (signal: string) => {
  logger.info(signal + ' received, shutting down gracefully')

  server.close(async (closeError) => {
    await pool.end()
    redis.disconnect()
    process.exit(closeError ? 1 : 0)
  })

  setTimeout(() => {
    logger.error('Graceful shutdown timed out, forcing exit')
    process.exit(1)
  }, 10_000).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))`),
          extra: `Keep-alive connections can hold server.close open until they time out, which is why the forced-exit timer exists. Newer Node versions add server.closeIdleConnections() and closeAllConnections() for this. The ECS stop timeout defaults to 30 seconds, so the shutdown timer should be shorter than it.`,
          pushbacks: [{ challenge: `Why bother? The load balancer will retry failed requests anyway.`, answer: `A load balancer does not safely retry every request; a non-idempotent POST that was half done may not be retried at all, and the user sees an error. Draining takes seconds to implement and means a deploy costs no failed requests. It also closes database connections cleanly instead of leaving them for the server to time out.` }],
        },
      ),
      bug(
        'Deploys cause a burst of 502s from the load balancer. Which line is the problem?',
        code('typescript', 'Buggy', `process.on('SIGTERM', () => {
  console.log('stopping')
  process.exit(0)
})`),
        [3],
        `process.exit(0) ends the process immediately, dropping every in-flight request and open connection. Call server.close first, wait for it to finish, close the database pool, and only then exit.`,
        { bridge: 'Follow-up: Find the line that causes dropped requests during deploys.', fixedSource: `process.on('SIGTERM', () => {
  server.close(() => process.exit(0))
})` },
      ),
      fill(
        'Fill in the two calls.',
        'typescript',
        `server.___(async () => {
  await pool.end()
  process.exit(0)
})
setTimeout(() => process.exit(1), 10_000).___()`,
        [['close'], ['unref']],
        `server.close stops accepting connections and calls back when the existing ones have finished; unref() lets the process exit naturally even if this timer is still pending.`,
        'And now: Fill in the shutdown skeleton.',
      ),
      oneword(
        'Which signal do ECS and Kubernetes send first to ask a container to stop?',
        ['SIGTERM', 'sigterm', 'TERM'],
        `SIGTERM is the polite request to stop; SIGKILL, which cannot be caught, follows after the grace period.`,
        'Before we move on: the signal.',
      ),
    ],
  ),

  chain(
    'ifd-ex-sx-routing-typing',
    'core',
    'Express syntax: Router, typed params, query and body, and route order',
    'How you write routes in TypeScript, and the route-ordering trap.',
    'Request takes type parameters for params, response body, request body and query. Query values are strings. Routes match in order, so specific paths go before parameterised ones.',
    [
      open(
        'Write a router with typed route params and a typed body. Which values are strings at runtime?',
        `Express's Request type takes four type parameters, in order: the params, the response body, the request body and the query. These types are only a promise: Express does not check them, so I validate the body at runtime with zod. Params and query values are always strings at runtime, even if they look like numbers, so ?page=2 gives "2" and I convert and validate it before use.`,
        ['Request<Params, ResBody, ReqBody, Query>', 'Types are not runtime validation', 'params and query values are strings', 'Mount a router with app.use(path, router)'],
        {
          code: code('typescript', 'Typed Router', `import { Request, Response, Router } from 'express'

const router = Router()

router.get('/:id', (req: Request<{ id: string }>, res: Response) => {
  res.json({ id: req.params.id })
})

router.post('/', (req: Request<{}, {}, { title: string }>, res: Response) => {
  res.status(201).json({ title: req.body.title })
})

router.get('/', (req: Request<{}, {}, {}, { page?: string }>, res: Response) => {
  const page = Number(req.query.page ?? '1')
  res.json({ page })
})

export default router`),
          pushbacks: [{ challenge: `If the Request generics are not checked at runtime, why write them?`, answer: `They make the code inside the handler type-safe and self-documenting, and they catch mistakes such as reading a field that does not exist. They are a promise to the compiler, not a guarantee about the data, so I pair them with runtime validation at the boundary.` }],
        },
      ),
      bug(
        'GET /tasks/stats returns 404 with "task not found". Which line is the problem?',
        code('typescript', 'Buggy', `router.get('/:id', getTask)
router.get('/stats', getStats)`),
        [1],
        `Routes are matched in registration order. /:id also matches /stats, with id = "stats", so getTask runs and the stats route is never reached. Register the static route first, or give it a distinct prefix.`,
        { bridge: 'Follow-up: One route never responds correctly. Which line causes it?', fixedSource: `router.get('/stats', getStats)
router.get('/:id', getTask)` },
      ),
      fill(
        'Fill in the accessors.',
        'typescript',
        `router.___('/:id', (req, res) => {
  const id = req.___.id
  res.json({ id })
})`,
        [['get'], ['params']],
        `router.get registers a handler for GET requests, and req.params holds the values captured from path segments such as :id.`,
        'Moving on: Fill in the blanks.',
      ),
      oneword(
        'What is the runtime type of a value read from req.query, such as the 2 in ?page=2?',
        ['string', 'a string'],
        `Query-string values arrive as strings (or arrays or objects when repeated or nested), so convert and validate numbers yourself.`,
        'One word for me: the type.',
      ),
    ],
  ),

  chain(
    'ifd-ex-sx-supertest',
    'core',
    'Express syntax: testing with supertest and an app factory',
    'How to test routes without starting a server. AstriX does this with buildApp and supertest.',
    'Export an app factory that does not call listen; supertest drives it in process; test the status, the body and the failure paths.',
    [
      open(
        'How do you test an Express API without starting a real server?',
        `I split the app from the server. A buildApp function assembles middleware and routes and returns the Express app without calling listen, and index.ts calls listen and handles signals. In tests I pass the app to supertest, which opens an ephemeral port itself, sends the request, and lets me assert on status and body. AstriX has unit tests, service-level integration tests and end-to-end route tests with supertest against real Postgres and Redis containers, run with vitest.`,
        ['App factory without listen(); server startup separate', 'supertest drives the app in process', 'Cover happy path and failure responses', 'AstriX: vitest + supertest, real Postgres and Redis in e2e'],
        {
          code: code('typescript', 'A supertest test (vitest)', `import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { buildApp } from '../src/app'

describe('POST /api/auth/register', () => {
  it('rejects an invalid body with 400', async () => {
    const res = await request(buildApp())
      .post('/api/auth/register')
      .send({ email: 'not-an-email' })
      .expect(400)
    expect(res.body.errors).toBeDefined()
  })
})`),
          extra: `Confirmed: backend/src/app.ts exports buildApp with a comment that it keeps listen() out so tests can build a fully wired app, and backend/tests has e2e, integration and unit folders with supertest ^7 in devDependencies. Protected routes need a token: authenticate runs before the task routes, so an unauthenticated POST to /api/task returns 401, not 400. The e2e tests get a token from tests/setup/e2eAuth.ts (registerAndLogin); the public register route is the simplest place to test a 400. [confirm: that register rejects this exact body with 400 in your validation schema; run it once.]`,
          pushbacks: [{ challenge: `Why test against a real Postgres and Redis? Mocking is faster.`, answer: `Mocks verify that my code calls the mock the way I expect, not that the SQL or the Redis script actually works. Real containers catch constraint errors, transaction behaviour and wrong queries that a mock cannot see. The cost is slower tests, so I keep unit tests for logic and a smaller set of e2e tests.` }],
        },
      ),
      fill(
        'Fill in the request chain.',
        'typescript',
        `const res = await ___(app)
  .post('/api/auth/login')
  .___({ email: 'a@b.co', password: 'secret123' })
  .expect(200)`,
        [['request'], ['send']],
        `supertest's default export, usually imported as request, wraps the app; .send sets the JSON body; .expect asserts the status.`,
        'Next: Write the request.',
      ),
      bug(
        'The test file passes but Vitest never exits, printing that something is keeping the process alive. Which line?',
        code('typescript', 'Buggy', `import request from 'supertest'
import app from '../src/server'   // this module calls app.listen(3000)

it('responds', async () => {
  await request(app).get('/health').expect(200)
})`),
        [2],
        `Importing a module that calls listen starts a real server as a side effect of the import, and it keeps the port and the event loop open. Import a factory (buildApp) that has no side effects, and keep listen in the entry point only.`,
        { bridge: 'Follow-up: Find the line that keeps the process alive.', fixedSource: `import { buildApp } from '../src/app'
it('responds', async () => {
  await request(buildApp()).get('/health').expect(200)
})` },
      ),
    ],
  ),
]
const sqlChains: Chain[] = [
  chain(
    'ifd-sql-joins',
    'warmup',
    'SQL: joins, and the LEFT JOIN that silently becomes an INNER JOIN',
    'The join question and its classic trap. Your AstriX queries use left joins on nullable columns.',
    'INNER keeps matches only, LEFT keeps every left row. A WHERE filter on the right table of a LEFT JOIN removes the null rows; put the condition in ON.',
    [
      open(
        'Explain the different joins and when you would use each.',
        `INNER JOIN returns only rows that have a match on both sides. LEFT JOIN returns every row from the left table, with nulls for the right-hand columns when nothing matches, which is what I want for "all projects, with their task counts, including projects with none". FULL JOIN keeps unmatched rows from both sides. In AstriX the task list uses a left join to users, because assigned_to is nullable and an inner join would drop unassigned tasks.`,
        ['INNER: matches only; LEFT: all left rows plus matches', 'FULL: unmatched from both; CROSS: all combinations', 'Use LEFT when the relationship is optional', 'Count a right-table column, not *, to get zero for no matches'],
        {
          code: code('sql', 'All projects with task counts, including empty projects', `SELECT p.name, count(t.id) AS tasks
FROM projects p
LEFT JOIN tasks t ON t.project_id = p.id
GROUP BY p.id, p.name;`),
          extra: `count(t.id) counts only non-null ids, so a project with no tasks shows 0. count(*) would count the single null-padded row as 1, a common mistake. In AstriX task.service, a code comment says it uses leftJoin rather than innerJoin because assignedTo is nullable.`,
          pushbacks: [{ challenge: `Isn't a subquery with IN simpler than a join?`, answer: `For a simple yes-or-no membership test, IN or EXISTS is fine and sometimes clearer, and the planner often produces the same plan. A join is better when I need columns from the other table, or an outer join for optional matches. I pick for the question I am answering and check the plan if it is slow.` }],
        },
      ),
      bug(
        'This query is meant to list every project with its count of finished tasks, including projects with none. Projects with no finished tasks are missing. Which line?',
        code('sql', 'Buggy', `SELECT p.name, count(t.id) AS done
FROM projects p
LEFT JOIN tasks t ON t.project_id = p.id
WHERE t.status = 'DONE'
GROUP BY p.name;`),
        [4],
        `The WHERE runs after the join, and for a project with no matching task t.status is NULL, so the comparison is not true and the row is dropped, which turns the LEFT JOIN into an INNER JOIN. Move the condition into the join: LEFT JOIN tasks t ON t.project_id = p.id AND t.status = 'DONE'.`,
        { bridge: 'Follow-up: Projects without finished tasks vanish. Find the line.', fixedSource: `SELECT p.name, count(t.id) AS done
FROM projects p
LEFT JOIN tasks t ON t.project_id = p.id AND t.status = 'DONE'
GROUP BY p.name;` },
      ),
      fill(
        'Write the anti-join: projects that have no tasks at all.',
        'sql',
        `SELECT p.id
FROM projects p
WHERE ___ EXISTS (SELECT 1 FROM tasks t WHERE t.project_id = p.id);`,
        [['NOT']],
        `NOT EXISTS is the safe anti-join: it is not affected by NULLs the way NOT IN is, and the planner can turn it into an efficient anti-join.`,
        'Now: Now the reverse. Projects without any task.',
      ),
      oneword(
        'Which join returns unmatched rows from both tables?',
        ['FULL', 'FULL JOIN', 'FULL OUTER JOIN', 'full outer'],
        `A FULL OUTER JOIN keeps all rows from both tables and fills the missing side with NULLs. It is rare in application code, but common in data reconciliation.`,
        'Just the term: the join.',
      ),
    ],
  ),

  chain(
    'ifd-sql-null',
    'core',
    'SQL: NULL semantics, NOT IN with NULL, IS NULL and aggregates',
    'The trap questions about NULL, which is not a value but "unknown".',
    'Comparisons with NULL give unknown, and WHERE keeps only true. Use IS NULL, prefer NOT EXISTS over NOT IN, and know which aggregates skip NULLs.',
    [
      mcq(
        'The subquery returns the values 1, 2 and NULL. How many rows does the outer query return when t has ids 1 to 5?',
        [
          ['0 rows', 'Correct. id NOT IN (1, 2, NULL) can never be true: for 3 it evaluates to unknown, because 3 = NULL is unknown.'],
          ['3 rows (3, 4, 5)', 'That is the naive expectation; NULL makes NOT IN evaluate to unknown for every row.'],
          ['5 rows', 'The values 1 and 2 are excluded, or at least the result is not true for them.'],
          ['An error', 'There is no error; the query runs and returns zero rows, which is what makes the bug hard to spot.'],
        ],
        0,
        { code: code('sql', 'NOT IN with a NULL in the list', `SELECT id FROM t
WHERE id NOT IN (SELECT ref FROM u);   -- u.ref contains 1, 2 and NULL`) },
      ),
      open(
        'Explain how NULL behaves in comparisons, aggregates and constraints.',
        `NULL means unknown, so any comparison with it, even NULL = NULL, is unknown, and WHERE keeps only true. So I test with IS NULL and IS NOT NULL, or IS DISTINCT FROM for a null-safe comparison. Aggregates skip NULLs, except count(*), which counts rows. And NOT IN with a NULL in the list returns nothing, so I use NOT EXISTS.`,
        ['Any comparison with NULL is unknown; WHERE keeps true only', 'IS NULL, IS DISTINCT FROM', 'count(*) vs count(col); SUM/AVG skip NULLs', 'UNIQUE allows multiple NULLs (NULLS NOT DISTINCT in PG 15+)', 'NOT IN with NULL: use NOT EXISTS'],
        {
          bridge: 'Follow-up: Why does that happen? How does NULL behave in general?',
          code: code('sql', 'Null-safe checks', `SELECT count(*), count(assigned_to) FROM tasks;           -- rows vs assigned rows
SELECT * FROM tasks WHERE assigned_to IS NULL;             -- unassigned
SELECT * FROM tasks WHERE assigned_to IS DISTINCT FROM $1; -- null-safe inequality`),
          pushbacks: [{ challenge: 'Why does the database not treat NULL = NULL as true? It would be simpler.', answer: `Because NULL means "I do not know the value". Whether two unknowns are the same is itself unknown. Treating them as equal would make joins and unique constraints match rows on missing data. IS NOT DISTINCT FROM exists for the cases where I do want them to match.` }],
        },
      ),
      bug(
        'This query is meant to list unassigned tasks but always returns zero rows. Which line?',
        code('sql', 'Buggy', `SELECT id, title
FROM tasks
WHERE assigned_to = NULL;`),
        [3],
        `= NULL evaluates to unknown for every row, so nothing passes the filter. Use assigned_to IS NULL.`,
        { bridge: 'Follow-up on that: This returns nothing. Find the line.', fixedSource: `WHERE assigned_to IS NULL;` },
      ),
      oneword(
        'Which keyword do you use to test a column for NULL?',
        ['IS', 'IS NULL', 'is null'],
        `Write column IS NULL (or IS NOT NULL). The = operator never matches NULL.`,
        'Terminology check: the operator.',
      ),
    ],
  ),

  chain(
    'ifd-sql-aggregate-window',
    'core',
    'SQL: GROUP BY, HAVING, FILTER, window functions and the WHERE rn = 1 mistake',
    'Aggregation versus window functions, and the evaluation-order trap that catches everyone once.',
    'GROUP BY collapses rows, a window function keeps them. WHERE runs before windows exist, so filter on a window result in an outer query or CTE.',
    [
      open(
        'What is the difference between WHERE and HAVING, and between GROUP BY and a window function?',
        `WHERE filters rows before grouping, HAVING filters groups after the aggregates are computed, so a condition on count(*) has to go in HAVING. GROUP BY collapses rows into one per group. A window function computes over a group of related rows but keeps every row, so I can show each task next to its project's total, or rank rows inside a group. AstriX's project stats query uses FILTER to compute overdue and completed counts in one pass.`,
        ['WHERE before grouping; HAVING after aggregation', 'GROUP BY collapses rows; windows keep them', 'FILTER restricts a single aggregate', 'Logical order: FROM, WHERE, GROUP BY, HAVING, SELECT/window, ORDER BY, LIMIT'],
        {
          code: code('sql', 'Aggregates with FILTER and HAVING (the AstriX stats idea)', `SELECT project_id,
       count(*)                                                      AS total,
       count(*) FILTER (WHERE due_date < now() AND status <> 'DONE') AS overdue,
       count(*) FILTER (WHERE status = 'DONE')                       AS completed
FROM tasks
GROUP BY project_id
HAVING count(*) > 5;`),
          extra: `Confirmed in /astrix/backend/src/services/project.service.ts: count(*) filter (where ...) for overdue and completed tasks. Remember count(*) returns bigint, which the node driver gives as a string, so the AstriX query casts it with ::int.`,
          pushbacks: [{ challenge: `Why not fetch the rows and do the aggregation in application code?`, answer: `Because the database can do it next to the data, with indexes, and send back a handful of numbers instead of every row. Doing it in application code moves a lot of data over the network and uses more memory. Complex business rules still belong in code, but counts, sums and rankings belong in SQL.` }],
        },
      ),
      fill(
        'Write the latest task per project using ROW_NUMBER.',
        'sql',
        `WITH ranked AS (
  SELECT t.*,
         ___() OVER (___ BY project_id ORDER BY created_at DESC) AS rn
  FROM tasks t
)
SELECT * FROM ranked WHERE rn = 1;`,
        [['ROW_NUMBER'], ['PARTITION']],
        `ROW_NUMBER numbers the rows inside each partition in the given order, so rn = 1 is the newest task of each project. The outer query filters on rn because a window result cannot be used in the WHERE of the same query level.`,
        'Then: Write the query for the newest task per project.',
      ),
      bug(
        'This fails with "column rn does not exist" or a window-function-not-allowed error. Which line?',
        code('sql', 'Buggy', `SELECT id,
       ROW_NUMBER() OVER (PARTITION BY project_id ORDER BY created_at DESC) AS rn
FROM tasks
WHERE rn = 1;`),
        [4],
        `WHERE is evaluated before window functions, and an output alias is not visible there. Compute the window in a subquery or CTE and filter in the outer query.`,
        { bridge: 'Follow-up on that: Someone wrote it this way. What is wrong?', fixedSource: `SELECT * FROM (
  SELECT id,
         ROW_NUMBER() OVER (PARTITION BY project_id ORDER BY created_at DESC) AS rn
  FROM tasks
) x
WHERE rn = 1;` },
      ),
      open(
        'What is the difference between ROW_NUMBER, RANK and DENSE_RANK, and when would you use LAG?',
        `ROW_NUMBER gives a unique number to each row, breaking ties arbitrarily. RANK gives tied rows the same rank and then skips numbers: 1, 1, 3. DENSE_RANK gives ties the same rank without gaps: 1, 1, 2. LAG looks at a previous row in the window order, so I can compute a change from the last period without a self-join, like today's revenue minus yesterday's.`,
        ['ROW_NUMBER: unique; RANK: ties with gaps; DENSE_RANK: ties without gaps', 'LAG/LEAD: previous/next row in order', 'Give ORDER BY a tie-breaker for deterministic results'],
        {
          bridge: 'Follow-up on that: And the difference between the ranking functions? When do you use LAG?',
          code: code('sql', 'LAG for a day-over-day change', `SELECT day,
       revenue,
       revenue - LAG(revenue) OVER (ORDER BY day) AS change
FROM daily_revenue;`),
        },
      ),
    ],
  ),

  chain(
    'ifd-sql-cte-upsert',
    'core',
    'SQL: CTEs and upserts with ON CONFLICT',
    'Syntax you are expected to write from memory: WITH, and INSERT ... ON CONFLICT.',
    'A CTE names a subquery; ON CONFLICT DO UPDATE with EXCLUDED makes an atomic upsert, and it needs a unique constraint to target.',
    [
      open(
        'What is a CTE, and how do you write an upsert in Postgres?',
        `A common table expression, WITH name AS (query), gives a subquery a name so that a long query reads top to bottom, and it can be recursive for trees. An upsert is INSERT with ON CONFLICT: I name the unique column or constraint, then either DO NOTHING or DO UPDATE SET, where the pseudo-table EXCLUDED holds the row I tried to insert. It is atomic, so two concurrent inserts do not race the way a select-then-insert would.`,
        ['WITH name AS (...) names a subquery; WITH RECURSIVE for trees', 'ON CONFLICT (col) DO NOTHING | DO UPDATE SET ...', 'EXCLUDED = the proposed row', 'Needs a unique constraint or index to target', 'RETURNING gives back the row'],
        {
          code: code('sql', 'Upsert examples', `INSERT INTO roles (name) VALUES ('ADMIN')
ON CONFLICT (name) DO NOTHING;

INSERT INTO users (email, name)
VALUES ('a@b.co', 'Ada')
ON CONFLICT (email)
DO UPDATE SET name = EXCLUDED.name, updated_at = now()
RETURNING id;`),
          extra: `Confirmed in /astrix/backend/src/db/seed-roles.ts: onConflictDoNothing({ target: roles.name }), with a schema comment about the need for a real constraint to target. With DO NOTHING, RETURNING returns nothing for the skipped row.`,
        },
      ),
      fill(
        'Complete the upsert.',
        'sql',
        `INSERT INTO users (email, name)
VALUES ('a@b.co', 'Ada')
ON CONFLICT (email)
DO ___ SET name = ___.name;`,
        [['UPDATE'], ['EXCLUDED']],
        `DO UPDATE changes the existing row, and EXCLUDED refers to the row that was proposed for insertion, so EXCLUDED.name is the new name.`,
        'Okay, now: Write the upsert that overwrites the name.',
      ),
      open(
        'Does a CTE act as an optimisation fence in Postgres?',
        `Not any more. Before Postgres 12, a CTE was always computed once and materialised, which blocked the planner from pushing conditions into it. From 12, a non-recursive CTE that has no side effects and is referenced once is inlined like a subquery. If it is referenced more than once, or has side effects such as INSERT ... RETURNING inside it, it is materialised. So I write CTEs for readability and look at EXPLAIN only if it is slow.`,
        ['PG 12+: single-reference, side-effect-free CTEs are inlined', 'Referenced twice or with side effects: materialised', 'MATERIALIZED / NOT MATERIALIZED override', 'Readability first, measure second'],
        {
          bridge: 'Follow-up: Is a CTE slower than a subquery?',
          pushbacks: [{ challenge: 'So a CTE is free? I have heard they are slow.', answer: `That was true before Postgres 12 because of forced materialisation. Today a simple CTE is planned like a subquery. A CTE can still be slow if it is materialised and large, or referenced several times, and the way to know is EXPLAIN ANALYZE.` }],
        },
      ),
      oneword(
        'What is the name of the pseudo-table that holds the proposed row in ON CONFLICT DO UPDATE?',
        ['EXCLUDED', 'excluded'],
        `EXCLUDED refers to the row that could not be inserted because of the conflict, so SET col = EXCLUDED.col takes the new value.`,
        'Short one: the name.',
      ),
    ],
  ),

  chain(
    'ifd-sql-indexes',
    'deep',
    'SQL: indexes, composite order, covering and partial indexes, EXPLAIN ANALYZE',
    'Index questions escalate quickly: what is a B-tree, why does column order matter, how do you know an index is used. Your AstriX schema has real composite indexes.',
    'A B-tree index serves equality, ranges and sorting on its leading columns. Column order matters, INCLUDE makes it covering, a WHERE makes it partial, EXPLAIN ANALYZE shows whether it is used.',
    [
      open(
        'How do indexes work, and how do you decide which columns to index and in what order?',
        `The default index is a B-tree: a sorted tree structure that finds a value, a range, or an ordering without scanning the table. For a composite index, the order matters: it helps queries that use the leftmost columns, so (workspace_id, status) serves workspace_id alone or both, but not status alone. I put equality columns first and the range or sort column last. Postgres does not create an index on the referencing side of a foreign key automatically.`,
        ['B-tree: equality, range, ORDER BY on the leading columns', 'Composite: leftmost-prefix rule; equality columns first', 'Foreign-key columns are not indexed automatically', 'Indexes cost writes and space', 'Partial index: WHERE; covering: INCLUDE'],
        {
          code: code('sql', 'AstriX-style indexes and a partial, covering variant', `-- composite: serves WHERE workspace_id = $1 [AND status = $2]
CREATE INDEX tasks_workspace_status_idx ON tasks (workspace_id, status);

-- FK column that the composite indexes cannot serve
CREATE INDEX tasks_project_id_idx ON tasks (project_id);

-- partial and covering
CREATE INDEX tasks_open_idx ON tasks (workspace_id, due_date) INCLUDE (title)
WHERE status <> 'DONE';`),
          extra: `Confirmed in /astrix/backend/src/db/schema.ts: composite indexes (workspace_id, project_id), (workspace_id, status), (workspace_id, created_at), and a separate tasks_project_id_idx, with a comment that the composite indexes lead with workspace_id and cannot serve project deletes. The partial and INCLUDE variant above is illustrative, not in the repo. INCLUDE needs Postgres 11 or later.`,
          pushbacks: [{ challenge: 'Why not just index every column to be safe?', answer: `Every index must be updated on each insert, update and delete, takes disk and cache space, and the planner has more choices to get wrong. Unused indexes are pure cost. I add indexes for known query patterns, check them with EXPLAIN, and drop the ones pg_stat_user_indexes shows are never used.` }],
        },
      ),
      mcq(
        'There is an index on (workspace_id, status). Which query can use it best?',
        [
          ['WHERE status = $1', 'It does not constrain the leading column, so the index is of little use.'],
          ['WHERE workspace_id = $1 AND status = $2', 'Correct. Both columns match in order, so the index finds exactly those rows.'],
          ['WHERE status = $1 AND workspace_id > $2 ORDER BY id', 'Only partly usable, and the sort on id is not served.'],
          ['WHERE lower(status) = $1', 'A function on the column prevents the plain index from being used.'],
        ],
        1,
        { bridge: 'Follow-up: Which of these queries can use that composite index best?' },
      ),
      fill(
        'Write the statement that builds the composite index without blocking writes on a live table.',
        'sql',
        `CREATE INDEX ___ tasks_ws_status_idx
  ON tasks (workspace_id, status);`,
        [['CONCURRENTLY']],
        `CREATE INDEX CONCURRENTLY builds the index without taking a lock that blocks writes. It takes longer, cannot run inside a transaction block, and can leave an invalid index if it fails.`,
        'And now: Add it to a production table without blocking writes.',
      ),
      open(
        'How do you check that a query uses the index? How do you read EXPLAIN ANALYZE?',
        `I run EXPLAIN (ANALYZE, BUFFERS) on the query. EXPLAIN alone shows the chosen plan; ANALYZE actually runs it and adds real row counts and times. I read it from the innermost node outwards and compare estimated rows with actual rows: a big gap means stale statistics, so I run ANALYZE on the table. And EXPLAIN ANALYZE on an INSERT or UPDATE really executes it, so I wrap it in a transaction and roll back.`,
        ['EXPLAIN = plan; EXPLAIN ANALYZE = plan plus real execution', 'Compare estimated and actual rows', 'Seq Scan vs Index Scan vs Index Only Scan vs Bitmap', 'ANALYZE runs the statement: use BEGIN/ROLLBACK for writes'],
        {
          bridge: 'Follow-up on that: How do you know your query is using it?',
          code: code('sql', 'Inspect a plan safely', `EXPLAIN (ANALYZE, BUFFERS)
SELECT id, title FROM tasks
WHERE workspace_id = '3f0c9c1e-0000-0000-0000-000000000001' AND status = 'TODO';`),
        },
      ),
      oneword(
        'Which keyword makes CREATE INDEX avoid blocking writes?',
        ['CONCURRENTLY', 'concurrently'],
        `CREATE INDEX CONCURRENTLY avoids the write-blocking lock, at the cost of a slower build and the restriction that it cannot run in a transaction.`,
        'Quick check: the keyword.',
      ),
    ],
  ),

  chain(
    'ifd-sql-transactions',
    'deep',
    'SQL: ACID, isolation levels, lost updates, locks, deadlocks and SAVEPOINT',
    'Transactions escalate from the acronym to the anomaly that actually bites. AstriX wraps registration in a transaction.',
    'Postgres default is READ COMMITTED. A read-modify-write can lose updates; fix with an atomic UPDATE or FOR UPDATE. Deadlocks are avoided with consistent lock order.',
    [
      open(
        'What does ACID mean, and what isolation levels does Postgres offer?',
        `ACID: a transaction is all or nothing, constraints hold at the end, concurrent transactions are isolated from each other's half-done work, and a commit is durable through the write-ahead log. Postgres defaults to READ COMMITTED, where each statement sees what was committed before it began; REPEATABLE READ gives one snapshot per transaction; SERIALIZABLE behaves as if transactions ran one at a time and can fail with a serialization error to retry. AstriX registration runs in one transaction.`,
        ['ACID in plain words', 'Default READ COMMITTED; REPEATABLE READ = one snapshot; SERIALIZABLE retries on 40001', 'Postgres never allows dirty reads', 'A transaction is the unit for multi-row invariants'],
        {
          extra: `Postgres REPEATABLE READ also prevents phantom reads, which is stronger than the SQL standard requires. Under REPEATABLE READ or SERIALIZABLE, a conflicting concurrent update raises error 40001 serialization_failure and the client must retry the whole transaction. Confirmed: AstriX auth.service.ts uses db.transaction for registration, so the user, account, workspace and related rows are written together.`,
        },
      ),
      mcq(
        'Two requests run this at the same time under READ COMMITTED. The balance starts at 100 and each adds 10. What can the final balance be?',
        [
          ['Always 120', 'That result needs the updates to be serialised or atomic; two plain read-then-write sequences can interleave.'],
          ['Always 110', '110 happens only when the two reads overlap; with no overlap the result is 120, so it is not always 110.'],
          ['An error is raised', 'READ COMMITTED does not raise an error here; both transactions commit and one update silently disappears.'],
          ['110 or 120, depending on timing: one update can be lost', 'Correct. Both can read 100 and write 110. This is a lost update.'],
        ],
        3,
        {
          bridge: 'Follow-up: Predict the outcome.',
          code: code('sql', 'Read-modify-write in application code', `-- both sessions run:
SELECT balance FROM accounts WHERE id = 1;          -- 100
-- application computes 100 + 10
UPDATE accounts SET balance = 110 WHERE id = 1;`),
        },
      ),
      open(
        'How do you fix a lost update, and what is a deadlock?',
        `The simplest fix is an atomic UPDATE: SET balance = balance + 10 takes the row lock and uses the current value. When I must read first, I use SELECT ... FOR UPDATE to lock the row until commit, or a higher isolation level with a retry. A deadlock is two transactions each holding a lock the other needs; Postgres detects it after deadlock_timeout, one second by default, and aborts one. I prevent them by locking rows in a consistent order and keeping transactions short.`,
        ['Atomic UPDATE col = col + 10', 'SELECT ... FOR UPDATE locks the row', 'Deadlock: circular wait; Postgres aborts one transaction', 'Prevent: consistent order, short transactions; retry on failure'],
        {
          bridge: 'Follow-up on that: How do you prevent it, and what if two transactions wait on each other?',
          code: code('sql', 'Two safe patterns', `UPDATE accounts SET balance = balance + 10 WHERE id = 1;

BEGIN;
SELECT balance FROM accounts WHERE id = 1 FOR UPDATE;
UPDATE accounts SET balance = balance + 10 WHERE id = 1;
COMMIT;`),
          pushbacks: [{ challenge: 'Why not just use SERIALIZABLE everywhere and stop thinking about it?', answer: `It is correct and often fine for small, low-contention systems, but it can abort transactions that were not actually conflicting, and every caller must be ready to retry. It also costs some throughput. I choose the lowest level that protects the invariant, and I use SERIALIZABLE where reasoning about every interleaving is too risky.` }],
        },
      ),
      fill(
        'Write the partial-rollback statements.',
        'sql',
        `BEGIN;
INSERT INTO orders (id) VALUES (1);
___ sp1;
INSERT INTO orders (id) VALUES (1);   -- fails: duplicate key
ROLLBACK ___ SAVEPOINT sp1;
COMMIT;`,
        [['SAVEPOINT'], ['TO']],
        `SAVEPOINT marks a point inside the transaction, and ROLLBACK TO SAVEPOINT undoes everything after it while keeping the earlier work, so the transaction can still commit.`,
        'Moving on: A statement fails in the middle of a transaction. Keep the earlier work.',
      ),
      oneword(
        'What is the default transaction isolation level in PostgreSQL?',
        ['read committed', 'READ COMMITTED', 'read_committed', 'readcommitted'],
        `READ COMMITTED: each statement sees only data committed before that statement began.`,
        'Rapid fire: the default level.',
      ),
    ],
  ),

  chain(
    'ifd-sql-mvcc-vacuum',
    'deep',
    'Postgres: MVCC, VACUUM, bloat, and DELETE vs TRUNCATE',
    'How Postgres lets readers and writers coexist, and the housekeeping that results.',
    'An update writes a new row version; old versions linger as dead tuples until VACUUM removes them. TRUNCATE empties a table fast and is transactional, but takes a strong lock.',
    [
      open(
        'What is MVCC, and why does Postgres need VACUUM?',
        `MVCC means Postgres keeps several versions of a row. An UPDATE writes a new version and marks the old one ended, and each transaction sees the versions visible at its snapshot, so readers do not block writers. The cost is dead versions that take space until VACUUM reclaims them; autovacuum does that in the background, and a long-running transaction can hold them alive.`,
        ['Updates create new row versions; readers do not block writers', 'Dead tuples accumulate until VACUUM', 'Autovacuum runs in the background; tune for hot tables', 'Long transactions hold back cleanup', 'VACUUM FULL rewrites the table and locks it'],
        {
          extra: `VACUUM marks space reusable inside the table but does not normally shrink the file; VACUUM FULL rewrites it and takes an ACCESS EXCLUSIVE lock. Watch pg_stat_user_tables.n_dead_tup and "idle in transaction" sessions.`,
          pushbacks: [{ challenge: `Autovacuum uses CPU and I/O. Can't I just turn it off?`, answer: `No. Without it, dead tuples pile up, tables and indexes bloat, queries slow down, and eventually transaction ID wraparound protection can force the database into a protective shutdown. The right move is to tune it, for example more aggressive settings on hot tables, and to kill long idle transactions that block cleanup.` }],
        },
      ),
      mcq(
        'Which statement about DELETE FROM t versus TRUNCATE t in Postgres is correct?',
        [
          ['TRUNCATE cannot be rolled back', 'In Postgres, TRUNCATE is transactional and can be rolled back.'],
          ['DELETE without WHERE is faster than TRUNCATE for big tables', 'DELETE visits every row and leaves dead tuples; TRUNCATE just discards the storage.'],
          ['TRUNCATE is fast, takes an ACCESS EXCLUSIVE lock, and does not fire row-level DELETE triggers', 'Correct. That is why it is fast, and why it blocks other sessions.'],
          ['They are identical', 'They differ in locking, triggers, speed and cleanup.'],
        ],
        2,
        { bridge: 'Follow-up: DELETE or TRUNCATE to empty a table?' },
      ),
      open(
        'When would you use each, and is there any catch with TRUNCATE?',
        `DELETE with a WHERE removes some rows, fires row triggers and leaves dead tuples, so on a big table it is slow and bloats. TRUNCATE empties the whole table without scanning, returns the space immediately, and can reset sequences with RESTART IDENTITY, so I use it for staging tables and test resets. The catches: it takes an ACCESS EXCLUSIVE lock, needs CASCADE for tables referenced by foreign keys, and is not fully MVCC-safe for older snapshots.`,
        ['DELETE: row by row, triggers, dead tuples', 'TRUNCATE: whole table, instant, strong lock', 'Foreign keys need CASCADE or truncating together', 'TRUNCATE is not fully MVCC-safe for concurrent snapshots', 'RESTART IDENTITY resets sequences'],
        {
          bridge: 'Follow-up on that: And is there any catch with TRUNCATE?',
          code: code('sql', 'Test reset', `TRUNCATE TABLE tasks, projects RESTART IDENTITY CASCADE;`),
        },
      ),
      oneword(
        'Which command reclaims the space held by dead row versions in Postgres?',
        ['VACUUM', 'vacuum'],
        `VACUUM (usually run automatically by autovacuum) removes dead tuples so their space can be reused.`,
        'Name it: the command.',
      ),
    ],
  ),

  chain(
    'ifd-sql-pagination-nplus1',
    'core',
    'SQL: offset vs keyset pagination, and the N+1 query problem',
    'Two performance traps asked in every backend interview. AstriX uses offset; ChefPulse uses eager loading.',
    'OFFSET pages get slower the deeper you go and can skip rows; keyset pagination uses the last seen key. N+1 is one query per row; fix it with a join or batched eager loading.',
    [
      open(
        'What is wrong with OFFSET pagination, and what is the alternative?',
        `OFFSET n makes the database produce and discard n rows, so page 10,000 is far slower than page 1, and rows can shift between pages. Keyset pagination remembers the sort key of the last row and asks for rows after it: WHERE (created_at, id) is less than the last pair, ORDER BY the same columns, LIMIT 20; with an index, every page costs the same. AstriX uses limit and offset with a count query, which is fine at its size.`,
        ['OFFSET reads and discards rows: cost grows with depth', 'Rows can shift between pages', 'Keyset: WHERE (sort cols) < (last values) ORDER BY ... LIMIT', 'Needs a unique tie-breaker (id) and a matching index', 'Cost: no jump to page N'],
        {
          code: code('sql', 'Keyset page', `SELECT id, created_at, title
FROM tasks
WHERE workspace_id = $1
  AND (created_at, id) < ($2, $3)
ORDER BY created_at DESC, id DESC
LIMIT 20;`),
          extra: `Confirmed in /astrix/backend/src/services/project.service.ts: .limit(pageSize).offset(skip) alongside a separate count(*) query, returning totalPages. That supports "jump to page N" UI, which keyset cannot do. Say it is a deliberate fit for the size, not a scale claim.`,
          pushbacks: [{ challenge: 'Your own project uses OFFSET. Isn\'t that hypocritical?', answer: `It is the right tool for a small list with page numbers, and I know where it stops working. I would not defend it for a feed with millions of rows. Knowing the limit and choosing the simple option at the current size is a trade-off, not a mistake.` }],
        },
      ),
      fill(
        'Fill in the keyset comparison and the tie-breaker.',
        'sql',
        `SELECT id, created_at FROM tasks
WHERE (created_at, id) ___ ($1, $2)
ORDER BY created_at DESC, ___ DESC
LIMIT 20;`,
        [['<'], ['id']],
        `For descending order, the next page holds rows whose (created_at, id) tuple is smaller than the last row's. The id tie-breaker makes the order total, so rows with the same timestamp are neither skipped nor repeated.`,
        'Next: Write the next-page query for a descending list.',
      ),
      bug(
        'This code runs one query for the projects and then one more per project. Which line causes the N+1?',
        code('python', 'Buggy (SQLAlchemy)', `projects = db.query(Project).all()
for p in projects:
    print(p.name, len(p.tasks))   # lazy-loads tasks`),
        [3],
        `p.tasks is a lazy relationship, so the first access in each loop iteration issues a separate SELECT: 1 query for projects plus N for the tasks. Load them together with .options(selectinload(Project.tasks)), or a join, or a single aggregate query if only the count is needed.`,
        { bridge: 'Follow-up: What is the N+1 problem? Find it in this loop.', fixedSource: `from sqlalchemy.orm import selectinload

projects = db.query(Project).options(selectinload(Project.tasks)).all()
for p in projects:
    print(p.name, len(p.tasks))` },
      ),
      open(
        'How do you fix an N+1 in an ORM, and where did you see it?',
        `First I notice it: the query log shows the same statement repeated with a different id. The fix is to load related rows together: a join for a to-one relation, or selectinload, which runs one extra query with an IN list, for a to-many relation. If I only need counts, a GROUP BY is cheaper. ChefPulse loads a recipe with its phases through selectinload.`,
        ['Detect: repeated similar statements in the log', 'Fix: join, selectinload (IN batch), or an aggregate', 'Do not load rows when you only need a count', 'ChefPulse recipe+phases uses selectinload'],
        {
          bridge: 'Follow-up on that: How do you fix it, and have you seen it?',
          code: code('python', 'ChefPulse predictions.py, the eager load', `recipe = (
    db.query(Recipe)
    .options(selectinload(Recipe.phases))
    .filter(Recipe.id == recipe_id)
    .first()
)`),
          extra: `[confirm: that you are describing the code as read, not claiming a measured speed-up; the repo shows the selectinload call, not a before-and-after number.]`,
        },
      ),
    ],
  ),

  chain(
    'ifd-sql-injection-pooling',
    'core',
    'SQL: injection, parameterised queries and connection pooling',
    'Security and operational basics for anyone who touches a database from code.',
    'Send values separately from SQL text with placeholders. A pool reuses a bounded number of connections; size it against the database limit, and never hold one across slow work.',
    [
      open(
        'What is SQL injection, and how do you prevent it?',
        `SQL injection is when user input becomes part of the SQL text, so an attacker can change the query, for example with ' OR '1'='1. The fix is parameterised queries: placeholders such as $1 in node-postgres or %s in psycopg, with values sent separately so they are never parsed as SQL. ORMs like Drizzle and SQLAlchemy parameterise by default, but identifiers such as column names cannot be parameters, so I take those from an allow-list.`,
        ['Never build SQL by concatenating or f-strings', 'Placeholders: $1 (node-postgres), %s (psycopg), :name (SQLAlchemy text)', 'Identifiers cannot be parameters: allow-list them', 'Least-privilege DB user'],
        {
          code: code('typescript', 'Parameterised query with node-postgres', `const { rows } = await pool.query(
  'SELECT id, name FROM users WHERE email = $1',
  [email],
)`),
          extra: `Drizzle's sql tagged template also turns interpolated values into parameters: sql\`select ... where email = \${email}\` is safe, but sql.raw(userInput) is not.`,
          pushbacks: [{ challenge: `Doesn't the ORM make injection impossible?`, answer: `Not impossible, only unlikely by default. The ORM parameterises values it builds, but raw fragments are still dangerous: text queries built with f-strings, sql.raw with user input, or an unvalidated column name in an ORDER BY. I review any raw SQL for interpolation and allow-list identifiers.` }],
        },
      ),
      bug(
        'A security review flags this function. Which line, and what is the fix?',
        code('python', 'Buggy', `def find_user(cur, email):
    cur.execute(f"SELECT id FROM users WHERE email = '{email}'")
    return cur.fetchone()`),
        [2],
        `The f-string places raw input in the SQL text, so an email like ' OR '1'='1 changes the query. Pass the value as a parameter: cur.execute("SELECT id FROM users WHERE email = %s", (email,)).`,
        { bridge: 'Follow-up: Review this function. What is the vulnerability?', fixedSource: `def find_user(cur, email):
    cur.execute("SELECT id FROM users WHERE email = %s", (email,))
    return cur.fetchone()` },
      ),
      open(
        'What is connection pooling, and how do you size it?',
        `Opening a Postgres connection is expensive, and each one is a server process, with a server-wide limit. A pool keeps a bounded set of open connections and lends one per query. I size it from max_connections divided by the number of app instances, leaving room for admin and migrations; AstriX defaults to 15 per task. And I never hold a connection during something slow: in ChefPulse that exhausted the pool.`,
        ['Pool = reuse a bounded set of connections', 'Total = pool size x instances must stay under max_connections', 'Release the connection before slow external calls', 'AstriX: PG_MAX_POOL_SIZE default 15, min 2', 'ChefPulse: pool_size, max_overflow, pool_timeout=10'],
        {
          bridge: 'Follow-up on that: What is a connection pool, and how big should it be?',
          code: code('typescript', 'AstriX src/db/client.ts', `export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  max: config.PG_MAX_POOL_SIZE,   // default 15
  min: config.PG_MIN_POOL_SIZE,   // default 2
})
export const db = drizzle(pool, { schema })`),
          extra: `Multiply: 4 tasks x 15 = 60 connections against a default Postgres max_connections of 100, so scaling out can hit the limit before CPU does; the fix is a smaller per-task pool or a pooler such as PgBouncer or RDS Proxy. [confirm: the real task count and database tier; the AstriX docs do not state them.]`,
        },
      ),
      oneword(
        'In node-postgres, what is the placeholder for the first query parameter?',
        ['$1', '1'],
        `node-postgres uses numbered placeholders: $1, $2, and so on, with the values passed as an array.`,
        'Before we move on: the placeholder.',
      ),
    ],
  ),

  chain(
    'ifd-sql-jsonb-nosql',
    'core',
    'SQL: JSONB, normalisation, and Postgres vs MongoDB vs DynamoDB',
    'The "why a relational database" question, and the JSONB syntax that goes with it. A resume that lists all three databases invites this question.',
    'Normalise for integrity and flexible queries; use JSONB for semi-structured fields with GIN indexes; choose DynamoDB when access patterns are known and scale is the driver.',
    [
      open(
        'Postgres, MongoDB or DynamoDB: how do you choose?',
        `Postgres fits relational data where I need joins, constraints and transactions and the queries will change: most application backends, and it handles JSON through JSONB. MongoDB fits document-shaped data read as a whole, with a flexible schema; integrity then falls more on the application. DynamoDB fits known access patterns and predictable low latency at scale, but I design tables around the queries, with no ad hoc joins. For AstriX I moved to Postgres because tasks, projects and roles are relational.`,
        ['Relational data, joins, constraints: Postgres', 'Document-shaped, flexible schema: MongoDB', 'Known access patterns at scale: DynamoDB, designed around partition and sort keys', 'JSONB covers semi-structured fields inside Postgres'],
        {
          extra: `Be exact about the three databases: the AstriX project uses Postgres and Redis, and it started on MongoDB before the migration (see the AstriX interview topic). [confirm: any hands-on DynamoDB work; if it was study only, say "I know the model: partition key, sort key, GSIs" and do not claim production use.]`,
          pushbacks: [{ challenge: 'Postgres can store JSON, so why would anyone use MongoDB?', answer: `Mostly operational reasons: native sharding and a document-first API and tooling, and a team that already knows it. For a single-node app, Postgres with JSONB covers most cases. I would pick MongoDB if documents are the natural unit and the schema changes constantly, and I would accept weaker cross-document integrity.` }],
        },
      ),
      fill(
        'Fill in the JSONB containment operator and the index type.',
        'sql',
        `SELECT payload->'user'->>'email' AS email
FROM events
WHERE payload ___ '{"type": "login"}';

CREATE INDEX events_payload_idx ON events USING ___ (payload);`,
        [['@>'], ['GIN']],
        `@> tests whether the left JSONB contains the right one, and a GIN index accelerates containment and key-existence queries on JSONB.`,
        'Now: Write a JSONB containment query and the index that supports it.',
      ),
      mcq(
        'In Postgres, what is the difference between payload->\'email\' and payload->>\'email\'?',
        [
          ['None', 'They are different operators: -> returns jsonb and ->> returns text.'],
          ['-> returns jsonb, ->> returns text', 'Correct. Use ->> when comparing to a string or when you need plain text.'],
          ['-> works only on arrays', 'Both operators work on objects with a key, and on arrays with an index.'],
          ['->> returns an integer', '->> returns text, not an integer; a cast is needed to compare numerically.'],
        ],
        1,
        { bridge: 'Follow-up on that: What is the difference between the two arrow operators?' },
      ),
      open(
        'What is normalisation, and when do you denormalise on purpose?',
        `Normalisation means storing each fact once, in tables linked by keys, so an update changes one place; the cost is joins at read time. I denormalise on purpose when a read path is hot and the join or aggregate is measurably expensive: a stored counter, a copied name, a materialised view. Then I own keeping the copy in sync, and I say which table is the source of truth.`,
        ['Normalise: one fact in one place', 'Joins are the read-time cost', 'Denormalise for measured read hot spots', 'Keep a single source of truth and a sync plan'],
        {
          bridge: 'Follow-up on that: What is normalisation, and when do you break it?',
        },
      ),
    ],
  ),

  chain(
    'ifd-sql-constraints-migrations',
    'core',
    'SQL: keys, constraints, UNION vs UNION ALL and safe migrations',
    'Schema design and change questions. Your AstriX history has a real migration lesson, restoring unique constraints that a port missed.',
    'Constraints are the last line of defence for integrity. UNION removes duplicates and costs a sort or hash; UNION ALL does not. Migrations should be backward compatible.',
    [
      open(
        'What constraints do you put on a table, and what do the ON DELETE options do?',
        `A primary key; foreign keys, so a task cannot point at a missing project; NOT NULL for required fields, UNIQUE for natural keys like email, and CHECK for simple rules. For deletes, CASCADE removes the child rows, SET NULL clears the reference, and the default blocks the delete. In AstriX a project delete cascades to its tasks and a deleted user's tasks become unassigned. The database constraint is what stops a race or a bug from corrupting data.`,
        ['PK, FK, NOT NULL, UNIQUE, CHECK', 'ON DELETE CASCADE vs SET NULL vs NO ACTION/RESTRICT', 'Constraints beat application checks for races', 'Index foreign key columns you delete or join by'],
        {
          extra: `Confirmed in AstriX schema.ts: tasks.assigned_to references users with onDelete set null, and project deletes cascade to tasks. Migration 0003_restore_unique_constraints.sql exists because the Mongo-to-Postgres port missed three unique constraints; say that plainly, it shows constraints matter and that you found the gap.`,
          pushbacks: [{ challenge: `The application already validates everything. Why add database constraints?`, answer: `Because the application is not the only writer: there are scripts, migrations, other services and race conditions where two requests pass the check at the same time. A unique constraint is the only thing that reliably stops duplicates. The AstriX port that lost three unique constraints is a concrete example of what goes wrong without them.` }],
        },
      ),
      fill(
        'Complete the table definition.',
        'sql',
        `CREATE TABLE tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL ___ projects(id) ON DELETE CASCADE,
  priority text NOT NULL ___ (priority IN ('LOW', 'MEDIUM', 'HIGH')),
  assigned_to uuid REFERENCES users(id) ON DELETE ___ ___
);`,
        [['REFERENCES'], ['CHECK'], ['SET'], ['NULL']],
        `REFERENCES declares a foreign key, CHECK enforces a boolean rule on each row, and ON DELETE SET NULL clears the assignee when the user row is deleted.`,
        'Then: Write the table with the constraints.',
      ),
      mcq(
        'What is the difference between UNION and UNION ALL?',
        [
          ['UNION ALL removes duplicates; UNION keeps them', 'That is the reverse: UNION removes duplicates and UNION ALL keeps them.'],
          ['UNION works on one table only', 'Both combine result sets of compatible columns from any number of tables or queries.'],
          ['There is no difference in results', 'The results differ whenever duplicates exist, since UNION removes them and UNION ALL keeps every row.'],
          ['UNION removes duplicate rows, which costs a sort or hash; UNION ALL just appends', 'Correct. Use UNION ALL when duplicates are impossible or acceptable.'],
        ],
        3,
        { bridge: 'Follow-up: One quick one: UNION or UNION ALL?' },
      ),
      open(
        'How do you change a live schema safely, for example add a required column?',
        `I change the schema in small, backward-compatible steps so old and new code both run during a deploy. For a new required column: add it nullable or with a default, deploy code that writes it, backfill in batches, then add NOT NULL. In Postgres 11 and later a constant default is a metadata-only change. I create indexes with CONCURRENTLY, and AstriX generates SQL migration files with Drizzle and runs a migrate step in the deploy pipeline.`,
        ['Expand then contract; old and new code both work', 'Nullable or default, backfill, then NOT NULL', 'PG 11+: constant default is a fast metadata change', 'CREATE INDEX CONCURRENTLY', 'Migrations are versioned files, run in the pipeline'],
        {
          bridge: 'Follow-up on that: How do you add a required column on a table that is in use?',
          code: code('sql', 'Add a required column in steps', `ALTER TABLE tasks ADD COLUMN estimate_minutes integer;          -- step 1: nullable
-- deploy code that writes it, then backfill in batches
UPDATE tasks SET estimate_minutes = 0 WHERE estimate_minutes IS NULL AND id IN (SELECT id FROM tasks WHERE estimate_minutes IS NULL LIMIT 1000);
ALTER TABLE tasks ALTER COLUMN estimate_minutes SET NOT NULL;   -- step 3`),
          extra: `SET NOT NULL scans the table under a strong lock unless a valid CHECK (col IS NOT NULL) constraint exists first (Postgres 12+ uses it to skip the scan). Drizzle: drizzle-kit generate writes the SQL files into backend/src/db/migrations; the repo has a db/migrate.ts. Do not claim zero-downtime deploys that you have not verified.`,
        },
      ),
    ],
  ),
]
const basicsChains: Chain[] = [
  chain(
    'ifd-bc-http-rest',
    'warmup',
    'Basics: HTTP methods, idempotency and status codes',
    'The REST fundamentals that every backend interview opens with. Your FastAPI and Express APIs use a spread of these codes.',
    'GET is safe; GET, PUT and DELETE are idempotent; POST is not. Pick the status code that tells the client what to do next.',
    [
      open(
        'Explain the main HTTP methods, and what safe and idempotent mean.',
        `GET reads, POST creates or triggers an action, PUT replaces a resource completely, PATCH changes part of it, DELETE removes it. Safe means the method does not change server state: GET, HEAD and OPTIONS. Idempotent means repeating the request leaves the same final state as sending it once: GET, PUT and DELETE are, while POST is not, because two POSTs can create two orders. For a POST that must be safe to retry, such as a payment, I use an idempotency key.`,
        ['Safe: no state change (GET, HEAD, OPTIONS)', 'Idempotent: GET, PUT, DELETE; not POST', 'PUT replaces, PATCH changes part', 'Retries are why idempotency matters; idempotency keys for POST'],
        {
          extra: `Idempotent does not mean the same response: a second DELETE can return 404, but the state is the same. An idempotency key means the server stores the key with the result and returns that result if the same key arrives again.`,
          pushbacks: [{ challenge: 'DELETE returns 204 the first time and 404 the second. How is that idempotent?', answer: `Idempotency is about the server state, not the response code. After one DELETE or ten, the resource is gone, which is the same final state. The status code may differ, and that is allowed.` }],
        },
      ),
      mcq(
        'Which set contains only idempotent methods?',
        [
          ['GET, POST, DELETE', 'POST is not idempotent: repeating it can create a second resource, so this set is wrong.'],
          ['GET, PUT, DELETE', 'Correct. Repeating any of them leaves the same server state.'],
          ['POST, PATCH, PUT', 'POST is not idempotent, and PATCH only sometimes is, so this set is wrong.'],
          ['PUT, POST, OPTIONS', 'POST is not idempotent: repeating it can create a second resource, so this set is wrong.'],
        ],
        1,
        { bridge: 'Follow-up: Which of these sets are all idempotent?' },
      ),
      open(
        'Which status codes do you use for success and for the common failures?',
        `200 for success, 201 for a created resource, 202 when work is accepted but not finished, as my Deep Research API does, and 204 for success with no body. For client errors: 400 malformed, 401 not authenticated, 403 authenticated but not allowed, 404 not found, 409 conflict, 422 valid syntax but invalid data, as FastAPI uses, and 429 rate limited. For server errors, 500 for my bug and 502 or 503 when something upstream is down or I am overloaded.`,
        ['2xx: 200, 201, 202, 204', '401 not authenticated vs 403 not allowed', '400 vs 422 vs 409', '429 rate limited; 5xx the server\'s fault', '202 for accepted async work'],
        {
          bridge: 'Follow-up on that: Which codes do you use, and for what?',
          code: code('text', 'Codes used by your own APIs', `Deep Research:  POST /research -> 202   resume wrong state -> 409   unknown id -> 404
                caller over its cap -> 429   bad or missing key -> 401
AstriX:         validation failure -> 400   body too large -> 413   unknown route -> 404`),
          extra: `Confirmed in the repos: Deep Research's api.py uses 202, 404, 409 and 429; AstriX's errorHandler maps Zod errors to 400 and oversize bodies to 413. Do not leak internals in 500 bodies: AstriX returns "Unknown error occurred" in production.`,
        },
      ),
      oneword(
        'A caller sends a valid token, but their role does not permit the action. Which status code should the API return?',
        ['403', '403 Forbidden', 'forbidden'],
        `403 Forbidden means the identity is known but lacks permission. 401 means no valid credentials (the name, "Unauthorized", is misleading).`,
        'One word for me: the code.',
      ),
    ],
  ),

  chain(
    'ifd-bc-auth-web-security',
    'core',
    'Basics: sessions vs tokens, JWT, hashing vs encryption, XSS, CSRF and CORS',
    'The web-security vocabulary, mapped onto your AstriX design: access JWT, refresh cookie, bcrypt.',
    'A JWT is signed, not encrypted. Passwords get a slow salted hash. XSS runs attacker script, CSRF abuses automatic cookies, CORS is a browser read rule.',
    [
      open(
        'Sessions or tokens? And what is in a JWT?',
        `A server session keeps state on the server behind an opaque id: easy to revoke, but it needs shared storage. A JWT is a signed token of three base64url parts: header, payload claims such as the user id and expiry, and signature. Any server with the key can verify it without a lookup, but it cannot be revoked before expiry and the payload is encoded, not encrypted. AstriX combines both: a fifteen-minute access JWT plus a refresh token tied to a Redis session, so logout really revokes.`,
        ['Session: server state, easy to revoke', 'JWT: header.payload.signature; signed, not encrypted', 'Stateless verification, but no revocation before expiry', 'Short access token plus revocable refresh session'],
        {
          extra: `When verifying a JWT, always pin the allowed algorithms, check exp, and reject "alg: none". HS256 uses a shared secret; RS256 uses a key pair, which suits several services verifying tokens signed by one issuer. Confirmed in AstriX: a 15-minute access JWT and 7-day refresh JWT, both carrying the user and session ids.`,
          pushbacks: [{ challenge: 'If you keep a session in Redis anyway, why use JWTs at all?', answer: `The access token lets most requests be authenticated by signature, with a session lookup for revocation. It is a hybrid, and a fair challenge: a plain opaque session id would also work and be simpler. I would defend the hybrid only where the lookup cost or multiple services matter.` }],
        },
      ),
      open(
        'What are XSS and CSRF, and how does CORS relate?',
        `Defences: escape output, a Content-Security-Policy, and keeping tokens in httpOnly cookies or in memory. CSRF is when another site makes the victim's browser send a request to mine with their cookies attached automatically. Defences: SameSite cookies, CSRF tokens, and checking the origin on state-changing requests. CORS is neither: it only controls whether a page from another origin may read a response.`,
        ['XSS: attacker script in my page; escape, CSP, httpOnly', 'CSRF: browser attaches cookies automatically; SameSite, tokens', 'CORS: browser rule about reading cross-origin responses', 'Bearer tokens in headers are not sent automatically, so not CSRF-prone'],
        {
          bridge: 'Follow-up: What attacks does your cookie setup have to think about?',
          extra: `AstriX keeps the access token in memory and the refresh token in an httpOnly SameSite=Lax cookie. Name the weak point the AstriX guide names: with the app and API on different registrable domains, the cookie is cross-site and Lax will not send it on cross-site fetches, so silent refresh is expected to fail in that deployment; say it is reasoned, not observed.`,
        },
      ),
      mcq(
        'How should a service store user passwords?',
        [
          ['Encrypted with AES, with the key in the app config', 'Encryption is reversible; a key leak exposes every password.'],
          ['As a fast hash such as SHA-256 of the password', 'Fast hashes are cheap to brute-force, and unsalted ones are vulnerable to rainbow tables.'],
          ['As a slow, salted hash such as bcrypt or argon2', 'Correct. It is one-way, salted per user and deliberately slow.'],
          ['In plain text, protected by database access control', 'Never acceptable: one leak exposes every password.'],
        ],
        2,
        { bridge: 'Follow-up on that: And how do you store the passwords?' },
      ),
      oneword(
        'Which cookie attribute stops JavaScript from reading the cookie?',
        ['HttpOnly', 'httpOnly', 'http-only', 'http only'],
        `HttpOnly keeps the cookie out of document.cookie, which limits what an XSS attack can steal, though the attacker can still make requests that carry it.`,
        'Just the term: the attribute.',
      ),
    ],
  ),

  chain(
    'ifd-bc-concurrency-caching',
    'core',
    'Basics: concurrency vs parallelism, caching and cache invalidation, big-O',
    'Systems basics, with your ChefPulse caching work as a concrete case.',
    'Concurrency is dealing with many things at once, parallelism is doing many at once. Caches trade freshness for speed; stampedes need coalescing.',
    [
      open(
        'What is the difference between concurrency and parallelism, and between a process and a thread?',
        `Concurrency is structuring a program so that many tasks make progress in overlapping time, even on one core, like a single-threaded event loop handling many sockets. Parallelism is actually executing at the same instant on several cores. A process has its own memory space, so it is isolated and heavier. Threads live inside one process and share memory, which makes sharing easy and races possible, so shared mutable state needs locks.`,
        ['Concurrency: overlapping progress; parallelism: simultaneous execution', 'Process: isolated memory; thread: shared memory, needs synchronisation', 'I/O-bound: concurrency; CPU-bound: parallelism'],
      ),
      open(
        'How does caching work, and what is hard about it?',
        `A cache keeps a copy of expensive results close by so repeated requests skip the slow path. The usual pattern is cache-aside: check the cache, on a miss load from the source and store with a time to live. The hard parts are invalidation, handled with a short TTL, explicit invalidation on writes or accepted staleness, and stampedes, when a popular key expires and many requests recompute it. ChefPulse used an in-process cache plus Redis, with coalescing so identical concurrent requests share one LLM call.`,
        ['Cache-aside: check, load on miss, store with TTL', 'Invalidation: TTL, explicit delete, or accept staleness', 'Stampede: coalesce identical in-flight requests', 'Two layers: in-process (fast, per instance) and Redis (shared)'],
        {
          bridge: 'Follow-up: You mentioned a cache in ChefPulse. How does caching work and what goes wrong?',
          code: code('python', 'Cache-aside', `def get_user(uid: int):
    key = f"user:{uid}"
    hit = cache.get(key)
    if hit is not None:
        return hit
    user = db.fetch_user(uid)
    cache.set(key, user, ex=300)   # 5-minute TTL
    return user`),
          extra: `Confirmed in ChefPulse: app/agent/singleflight.py keeps a dict of in-flight futures so that concurrent callers with the same key await one computation, and cache_agent attaches Redis as a second layer. The throughput and call-reduction numbers on your resume come from a synthetic benchmark with a simulated LLM; say so in the same sentence. [confirm: your own part in this work.]`,
          pushbacks: [{ challenge: 'There are only two hard things in computer science: cache invalidation and naming things. Why add a cache then?', answer: `Because the speed-up or cost saving was measurable and the staleness was acceptable for the data: predictions for the same inputs. I would not cache anything where a stale answer is harmful, like permissions or balances, without an explicit invalidation path.` }],
        },
      ),
      mcq(
        'What is the time complexity of binary search in a sorted array of n items?',
        [
          ['O(log n)', 'Correct. Each step halves the remaining range.'],
          ['O(n)', 'That is the cost of scanning every item, which is what binary search avoids.'],
          ['O(1)', 'That is the average cost of a hash lookup; binary search is not constant time.'],
          ['O(n log n)', 'That is the cost of sorting; binary search assumes the data is already sorted.'],
        ],
        0,
        { bridge: 'Follow-up on that: A quick complexity check.' },
      ),
      oneword(
        'What do you call many requests all recomputing a popular cache entry at the moment it expires?',
        ['cache stampede', 'stampede', 'thundering herd', 'dogpile', 'dog-pile'],
        `A cache stampede, also called a thundering herd or dogpile. Request coalescing (single-flight), jittered TTLs or a lock on recompute prevent it.`,
        'Terminology check: the name of the problem.',
      ),
    ],
  ),

  chain(
    'ifd-bc-devops-testing',
    'core',
    'Basics: Docker image vs container, git rebase vs merge, the testing pyramid and 12-factor config',
    'The delivery fundamentals behind your Docker, GitHub Actions and testing lines.',
    'An image is the template, a container is a running instance. Rebase rewrites, merge preserves. Many unit tests, fewer integration, fewest end-to-end. Config lives in the environment.',
    [
      open(
        'What is the difference between a Docker image and a container, and how do you keep builds fast?',
        `An image is an immutable, layered template; a container is a running instance of it with a thin writable layer and its own process and network namespace. The same image runs the same way anywhere, which is why I used Docker to make the Mercor environments reproducible. For fast builds I copy the dependency manifest and install first so that layer is cached, then copy the source, and I keep secrets out of the image.`,
        ['Image: immutable layered template; container: running instance', 'Layer caching: manifests first, source last', 'Slim base images, no secrets in layers', 'Reproducibility across machines'],
        {
          code: code('dockerfile', 'Layer order for caching', `FROM node:24-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY dist ./dist
CMD ["node", "dist/index.js"]`),
          extra: `Keep Mercor details generic: you built environments so that results reproduce on a clean machine. Do not name the client or the repositories.`,
          pushbacks: [{ challenge: `Why use Docker at all? A virtualenv and a README would do.`, answer: `A virtualenv fixes Python packages but not the operating system libraries, the interpreter build or the system tools, and a README drifts. A container image captures all of it, so the same artefact runs on a laptop, in CI and in production. That was the point of the Mercor environments: results that reproduce on a clean machine.` }],
        },
      ),
      open(
        'Git merge versus rebase: which do you use?',
        `Merge joins two histories with a merge commit and keeps history as it happened, which is safe for shared branches. Rebase replays my commits on top of another branch for a linear history, but it rewrites commits. I rebase my own personal branch to stay current and merge, or squash merge, through a pull request into main; I never rebase shared history or force-push to a shared branch.`,
        ['Merge: preserves history, merge commit', 'Rebase: replays commits, linear, rewrites hashes', 'Never rebase shared history', 'PR with squash or merge into main'],
        {
          bridge: 'Follow-up: And in git, when do you rebase and when do you merge?',
        },
      ),
      mcq(
        'In the testing pyramid, which layer should have the most tests?',
        [
          ['End-to-end tests', 'They are slow and brittle, so they sit at the top of the pyramid and are kept few.'],
          ['Unit tests', 'Correct. They are fast and precise, so you have many of them, with fewer integration tests and the fewest end-to-end tests above.'],
          ['Integration tests', 'They are valuable, but they are slower than unit tests, so there are fewer of them.'],
          ['Manual tests', 'Manual testing is outside the automated pyramid, so it is not the layer with most tests.'],
        ],
        1,
        { bridge: 'Follow-up on that: Where do you put most of your tests?' },
      ),
      oneword(
        'In the twelve-factor app, where should configuration that varies between deploys be stored?',
        ['environment', 'environment variables', 'env vars', 'env', 'the environment'],
        `Config belongs in environment variables, strictly separated from code. That is how AstriX and your FastAPI apps read secrets and URLs, and why a boot guard can refuse to start with missing production config.`,
        'Short one: where does config live?',
      ),
    ],
  ),
]

const pythonMore: Chain[] = [
  chain(
    'ifd-py-oop',
    'core',
    'Python OOP: dunder methods, @property, classmethod vs staticmethod, super() and the MRO',
    'The object-model questions behind every Python class-design interview: what the special methods do, how super() really chooses the next class, and what __slots__ costs.',
    'Dunder methods hook your class into the language; property, classmethod and staticmethod differ in what they receive; super() follows the MRO, not just the parent; __slots__ trades flexibility for memory.',
    [
      open(
        'Explain @property, @classmethod and @staticmethod, and what __repr__ is for.',
        `A property makes a method read like an attribute, and with a setter I can validate on assignment without changing callers. A classmethod receives the class as cls, so it works as an alternative constructor and still works for subclasses. A staticmethod receives nothing: it is a plain function that lives in the class namespace for organisation. __repr__ is the unambiguous string for developers, shown in logs and the REPL, and ideally looks like the code that rebuilds the object.`,
        ['property: computed or validated attribute; setter for writes', 'classmethod: gets cls; alternative constructors', 'staticmethod: no self or cls', '__repr__ for developers, __str__ for users'],
        {
          code: code('python', 'property, classmethod, staticmethod', `class Temperature:
    def __init__(self, celsius: float):
        self._celsius = celsius

    @property
    def celsius(self) -> float:
        return self._celsius

    @celsius.setter
    def celsius(self, value: float) -> None:
        if value < -273.15:
            raise ValueError("below absolute zero")
        self._celsius = value

    @classmethod
    def from_fahrenheit(cls, f: float) -> "Temperature":
        return cls((f - 32) * 5 / 9)

    @staticmethod
    def is_valid(c: float) -> bool:
        return c >= -273.15

    def __repr__(self) -> str:
        return f"Temperature({self._celsius!r})"`),
          extra: `If __str__ is missing, print() falls back to __repr__, so defining __repr__ first is the useful habit. A property without a setter raises AttributeError on assignment, which is a cheap way to make a field read-only.`,
          pushbacks: [{ challenge: 'Why not just use public attributes and getters and setters like in Java?', answer: `In Python I start with a plain public attribute. If I later need validation or a computed value, I turn it into a property and no caller changes, because attribute syntax stays the same. Writing getters up front adds code that buys nothing yet.` }],
        },
      ),
      mcq(
        'With class D(B, C), where B and C both extend A and each calls super().hi(), which order does D().hi() visit the classes?',
        [
          ['D, B, A, C', 'That would visit A before C, but A must come after all of its subclasses in the MRO.'],
          ['D, B, C, A', 'Correct. C3 linearisation puts each class before its parents and keeps the order of the bases, so super() in B continues to C, not to A.'],
          ['D, C, B, A', 'The bases are listed B first, then C, so B comes before C.'],
          ['D, A, B, C', 'A is the common parent and always comes after B and C.'],
        ],
        1,
        { bridge: 'Say a diamond: B and C both extend A, and D extends both. In what order does super() walk them?' },
      ),
      bug(
        'Child("a", 3).name raises AttributeError. Which line is the bug?',
        code('python', 'Buggy', `class Base:
    def __init__(self, name):
        self.name = name

class Child(Base):
    def __init__(self, name, age):
        self.age = age`),
        [7],
        `Child.__init__ replaces Base.__init__ and never calls it, so self.name is never set. Call super().__init__(name) first, which also keeps cooperative multiple inheritance working.`,
        { bridge: 'A subclass is missing an attribute that its parent sets. Find the line.', fixedSource: `class Child(Base):
    def __init__(self, name, age):
        super().__init__(name)
        self.age = age` },
      ),
      open(
        'What does defining __eq__ do to hashing, and what does __slots__ buy you?',
        `If I define __eq__ without __hash__, Python sets __hash__ to None, so instances become unhashable and cannot be dict keys or set members. If I want them hashable, I define __hash__ from the same immutable fields that __eq__ compares. __slots__ replaces the per-instance dict with fixed storage, which saves memory when there are millions of small objects and blocks accidental new attributes, at the price of flexibility and some inheritance quirks.`,
        ['__eq__ alone makes the class unhashable', 'Equal objects must have equal hashes; hash from immutable fields', '__slots__: less memory, no new attributes, no __dict__'],
        {
          bridge: 'You mentioned equality. How does that interact with using the objects as dict keys? And where does __slots__ fit?',
          code: code('python', '__eq__, __hash__ and __slots__ together', `class Point:
    __slots__ = ("x", "y")

    def __init__(self, x, y):
        self.x, self.y = x, y

    def __eq__(self, other):
        return isinstance(other, Point) and (self.x, self.y) == (other.x, other.y)

    def __hash__(self):
        return hash((self.x, self.y))

print({Point(1, 2): "a"}[Point(1, 2)])   # a`),
          pushbacks: [{ challenge: 'Should I put __slots__ on every class to make it faster?', answer: `No. The saving matters only with very many instances, and slots remove the instance dict, so I lose dynamic attributes and weak references unless I add them. I measure first, and for plain data classes I would use dataclass(slots=True) rather than hand-writing it.` }],
        },
      ),
    ],
  ),

  chain(
    'ifd-py-asyncio',
    'deep',
    'Python asyncio core: gather, create_task, cancellation, Semaphore and timeouts',
    'Beyond "what is async": how to run coroutines concurrently, limit them, cancel them and bound their time. This builds on the event-loop chain.',
    'Awaiting a coroutine runs it; create_task or gather schedules it concurrently. Bound concurrency with a Semaphore, bound time with asyncio.timeout, and let CancelledError propagate.',
    [
      open(
        'How do you run many I/O calls concurrently with asyncio, limit the concurrency, and put a timeout on them?',
        `I wrap each call in a coroutine and run them with asyncio.gather, or a TaskGroup on Python 3.11 and later, which cancels the siblings if one fails. To limit how many hit a service at once I take an asyncio.Semaphore inside each coroutine. For time limits I use asyncio.timeout as a context manager, or wait_for on older versions, which cancels the awaited work on expiry. With gather I choose return_exceptions=True when one failure should not hide the other results.`,
        ['gather / TaskGroup for concurrency; TaskGroup cancels siblings on error', 'Semaphore bounds concurrent work', 'asyncio.timeout (3.11+) or wait_for', 'return_exceptions=True keeps partial results'],
        {
          code: code('python', 'gather with a Semaphore, a timeout, cancellation and a TaskGroup', `import asyncio

sem = asyncio.Semaphore(3)

async def fetch(i: int) -> int:
    async with sem:                     # at most 3 run at once
        await asyncio.sleep(0.01)
        if i == 4:
            raise ValueError("bad item")
        return i * 2

async def main():
    results = await asyncio.gather(*(fetch(i) for i in range(6)), return_exceptions=True)
    print(results)   # [0, 2, 4, 6, ValueError('bad item'), 10]

    try:
        async with asyncio.timeout(0.05):
            await asyncio.sleep(1)
    except TimeoutError:
        print("timed out")

    task = asyncio.create_task(asyncio.sleep(10))
    await asyncio.sleep(0)
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        print("cancelled", task.cancelled())

    async with asyncio.TaskGroup() as tg:
        a = tg.create_task(fetch(1))
        b = tg.create_task(fetch(2))
    print(a.result(), b.result())

asyncio.run(main())`),
          extra: `Cancellation is delivered as a CancelledError raised at the await point. Code that catches it must re-raise after cleanup, otherwise the task cannot be cancelled and timeouts stop working. In ChefPulse, the orchestrator uses asyncio.wait_for around the LLM call (app/agent/loop.py), the same idea with an explicit timeout.`,
          pushbacks: [{ challenge: 'Why not just create a task per item and await them in a loop? What does gather add?', answer: `A loop of awaits runs them one after another, which is not concurrent. Creating tasks does start them together, but then I must collect results and handle failures myself. gather does that in one call, keeps result order, and with a TaskGroup the cleanup on failure is automatic.` }],
        },
      ),
      bug(
        'This prints "done" but never prints "saved", and Python warns that a coroutine was never awaited. Which line?',
        code('python', 'Buggy', `import asyncio

async def save(item):
    await asyncio.sleep(0.01)
    print("saved", item)

async def main():
    for item in [1, 2]:
        save(item)
    print("done")

asyncio.run(main())`),
        [9],
        `Calling a coroutine function only creates a coroutine object; nothing runs until it is awaited or scheduled. Use await save(item) for sequential work, or await asyncio.gather(*(save(i) for i in items)) to run them concurrently.`,
        { bridge: 'A coroutine appears to be silently skipped. Find the line.', fixedSource: `async def main():
    await asyncio.gather(*(save(i) for i in [1, 2]))
    print("done")` },
      ),
      fill(
        'Fill in the primitives that limit concurrency and bound the time.',
        'python',
        `sem = asyncio.___(3)

async def call():
    async with sem:
        async with asyncio.___(5):
            return await fetch()`,
        [['Semaphore'], ['timeout']],
        `A Semaphore with a count of 3 lets three holders in at a time, and asyncio.timeout(5) raises TimeoutError and cancels the inner await if it takes longer than five seconds (Python 3.11 and later).`,
        'Write the guard rails for a fan-out of calls:',
      ),
      oneword(
        'Which exception class does asyncio raise inside a task when it is cancelled, and must normally be re-raised?',
        ['CancelledError', 'asyncio.CancelledError'],
        `CancelledError is raised at the await point when task.cancel() is called. Since Python 3.8 it derives from BaseException, so a plain except Exception does not swallow it by accident.`,
        'What does a cancelled task see?',
      ),
    ],
  ),

  chain(
    'ifd-py-functools-itertools',
    'core',
    'Python functools and itertools: lru_cache, partial, groupby, islice, chain',
    'Standard-library toolkit questions: memoisation and its limits, partial application, and the groupby trap.',
    'lru_cache needs hashable arguments and memory limits; partial pre-fills arguments; itertools.groupby only groups adjacent equal keys, so sort first.',
    [
      open(
        'What does functools.lru_cache do, what are its limits, and what is partial?',
        `lru_cache memoises a function: it stores results by arguments and returns the stored one on a repeat call, evicting the least recently used when it hits maxsize. Arguments must be hashable, so a list argument raises TypeError. It is only correct for pure functions, and on methods it keeps instances alive. partial builds a new callable with some arguments already filled in, like partial(int, base=2) for a binary parser.`,
        ['lru_cache: memoise by hashable args, bounded by maxsize', 'Pure functions only; methods keep self alive', 'cache_info() and cache_clear()', 'partial pre-fills arguments'],
        {
          code: code('python', 'lru_cache and partial', `from functools import lru_cache, partial

@lru_cache(maxsize=128)
def fib(n: int) -> int:
    return n if n < 2 else fib(n - 1) + fib(n - 2)

print(fib(80))            # 23416728348467685, instant
print(fib.cache_info())   # CacheInfo(hits=78, misses=81, maxsize=128, currsize=81)

int_from_binary = partial(int, base=2)
print(int_from_binary("1010"))   # 10`),
          pushbacks: [{ challenge: 'Why not use a dict as a cache and skip lru_cache?', answer: `A dict is fine for a small, fixed set of keys. lru_cache gives a bounded size with eviction, thread-safe access and statistics for free. An unbounded dict cache in a long-running service is a memory leak waiting for the next unusual input.` }],
        },
      ),
      bug(
        'This is meant to group rows by key, but key "a" appears twice in the output. Which line?',
        code('python', 'Buggy', `from itertools import groupby

rows = [("a", 1), ("b", 2), ("a", 3)]
for key, group in groupby(rows, key=lambda r: r[0]):
    print(key, [v for _, v in group])`),
        [4],
        `groupby only groups consecutive items with the same key, so non-adjacent "a" rows form separate groups. Sort by the same key first: groupby(sorted(rows, key=...), key=...).`,
        { bridge: 'A grouping helper gives duplicate keys. Find the line.', fixedSource: `key_fn = lambda r: r[0]
for key, group in groupby(sorted(rows, key=key_fn), key=key_fn):
    print(key, [v for _, v in group])` },
      ),
      mcq(
        'Which call raises TypeError?',
        [
          ['fib(10) where fib is decorated with @lru_cache', 'Integers are hashable, so this is cached normally.'],
          ['total((1, 2)) where total is decorated with @lru_cache', 'A tuple of ints is hashable, so it works.'],
          ['total([1, 2]) where total is decorated with @lru_cache', 'Correct. A list is unhashable, so it cannot be used as a cache key: TypeError: unhashable type: list.'],
          ['list(islice(chain([1, 2], [3, 4]), 3))', 'This returns [1, 2, 3]; islice stops lazily.'],
        ],
        2,
        { bridge: 'Which of these fails?' },
      ),
      oneword(
        'Which itertools function takes the first n items of any iterator without consuming the rest?',
        ['islice', 'itertools.islice'],
        `islice(iterable, n) is lazy slicing for iterators: it takes items from the front and stops, without building a list.`,
        'Slicing a generator, which tool?',
      ),
    ],
  ),

  chain(
    'ifd-py-mocking',
    'core',
    'Python testing: monkeypatch, unittest.mock and where to patch',
    'Test-double questions: the tools, and the classic mistake of patching the wrong name.',
    'Use monkeypatch for environment and attributes, Mock for call assertions, and patch the name where it is looked up, not where it is defined.',
    [
      open(
        'How do you replace a dependency in a pytest test? When do you use monkeypatch and when unittest.mock?',
        `monkeypatch is a pytest fixture for temporary changes, like setting an environment variable or replacing an attribute, and it undoes them after the test. unittest.mock gives me objects that record how they were called, so I can assert on the call, and patch swaps a name for a mock inside a with block. The rule that trips people up is patching where the name is looked up, not where it is defined.`,
        ['monkeypatch: env vars, attributes, auto-undo', 'Mock/patch: record calls and assert them', 'Patch the name where it is used', 'Mock the edges, not internals'],
        {
          code: code('python', 'Patch where it is looked up', `# service.py
from payments import charge

def checkout(amount):
    return charge(amount)["status"]

# test_service.py
from unittest import mock
import service

def test_checkout():
    with mock.patch("service.charge", return_value={"status": "ok"}) as fake:
        assert service.checkout(5) == "ok"
    fake.assert_called_once_with(5)

def test_env(monkeypatch):
    monkeypatch.setenv("API_URL", "http://x")`),
          extra: `Patching "payments.charge" in this example would not affect service.checkout, because service already holds its own reference from the from-import. I ran both versions: the second still reaches the real function. Over-mocking makes tests pass while the real integration is broken, which is why AstriX keeps a smaller set of tests against real Postgres and Redis.`,
          pushbacks: [{ challenge: 'If everything is mocked, what are your tests actually testing?', answer: `Only the logic around the edges. That is why I mock sparingly: the network and the clock, not my own functions. For the database I prefer a real or in-memory instance in a fixture, and I keep a few end-to-end tests that wire the real pieces together.` }],
        },
      ),
      bug(
        'The test still calls the real payments.charge and fails with "real network call". Which line is wrong?',
        code('python', 'Buggy', `# service.py:  from payments import charge
# test_service.py
import service

def test_checkout(monkeypatch):
    monkeypatch.setattr("payments.charge", lambda amount: {"status": "ok"})
    assert service.checkout(5) == "ok"`),
        [6],
        `service did "from payments import charge", so it holds its own reference to the original function. Patching payments.charge changes the other module's name, not that reference. Patch "service.charge", the name that checkout actually looks up.`,
        { bridge: 'A mock exists but is ignored. Find the line.', fixedSource: `    monkeypatch.setattr("service.charge", lambda amount: {"status": "ok"})` },
      ),
      fill(
        'Fill in the assertion that the dependency was called exactly once with these arguments.',
        'python',
        `fake = mock.Mock()
fake.get.return_value.json.return_value = {"name": "Ada"}
assert fetch_user(fake, 7) == "Ada"
fake.get.___("/users/7")`,
        [['assert_called_once_with']],
        `assert_called_once_with checks both the number of calls and the arguments. A Mock records every attribute access and call, so nested return_value chains can fake a client library.`,
        'Complete the verification line:',
      ),
    ],
  ),
]

const fastapiMore: Chain[] = [
  chain(
    'ifd-fa-streaming-websocket',
    'deep',
    'FastAPI: streaming responses, server-sent events and WebSockets',
    'Long-lived connections: when to stream, what SSE is, and how a WebSocket endpoint differs from a normal route. Relevant to any LLM-token-streaming API.',
    'StreamingResponse sends chunks as they are produced; SSE is a text/event-stream format over plain HTTP; WebSockets are two-way and stateful, so they need disconnect handling and shared state for scaling.',
    [
      open(
        'How would you stream a long response from FastAPI, and how is a WebSocket different?',
        `For one-way streaming, like LLM tokens or progress, I return a StreamingResponse from an async generator. For server-sent events the media type is text/event-stream and each message is "data: ..." followed by a blank line; SSE is plain HTTP, one direction, with automatic reconnect. A WebSocket upgrades to a two-way, long-lived connection, so I loop on receive and handle WebSocketDisconnect.`,
        ['StreamingResponse + async generator', 'SSE: text/event-stream, "data: ...\\n\\n", one-way, auto-reconnect', 'WebSocket: upgrade, two-way, handle WebSocketDisconnect', 'Proxies and load balancers need streaming and idle timeouts configured'],
        {
          code: code('python', 'SSE and WebSocket endpoints', `import asyncio

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse

app = FastAPI()

async def event_source():
    for i in range(3):
        yield f"data: tick {i}\\n\\n"
        await asyncio.sleep(0)

@app.get("/events")
async def events():
    return StreamingResponse(event_source(), media_type="text/event-stream")

@app.websocket("/ws")
async def chat(ws: WebSocket):
    await ws.accept()
    try:
        while True:
            text = await ws.receive_text()
            await ws.send_text(f"echo: {text}")
    except WebSocketDisconnect:
        pass`),
          extra: `I ran both with TestClient: the stream returns the three data lines and websocket_connect round-trips a message. Scaling a WebSocket service is harder than plain HTTP: connections are pinned to one process, so broadcasting across instances needs a shared channel such as Redis pub/sub, and buffering proxies can swallow a stream unless they are configured not to buffer.`,
          pushbacks: [{ challenge: 'Why not just use WebSockets for everything, since they do both directions?', answer: `Because most streaming needs are one-way, and SSE is simpler: it rides on ordinary HTTP, works through most proxies and auth, and the browser reconnects on its own. I choose a WebSocket only when the client really sends a stream of messages back, as in chat or collaborative editing.` }],
        },
      ),
      mcq(
        'A dashboard needs live progress of a server-side job, one direction only, through ordinary HTTP infrastructure. Which fits best?',
        [
          ['Server-sent events from a StreamingResponse', 'Correct. It is one-way, works over plain HTTP, and reconnects automatically.'],
          ['A WebSocket', 'It works, but it is heavier than needed when the client never sends messages.'],
          ['Polling every 50 ms', 'It wastes requests and still adds latency.'],
          ['Holding a normal JSON response open until the job ends', 'Timeouts and buffering make a single long response fragile.'],
        ],
        0,
        { bridge: 'Which transport do you pick for a one-way progress feed?' },
      ),
      bug(
        'This WebSocket handler prints a traceback every time a client closes the tab. Which lines are the problem?',
        code('python', 'Buggy', `@app.websocket("/ws")
async def chat(ws: WebSocket):
    await ws.accept()
    while True:
        text = await ws.receive_text()
        await ws.send_text(text)`),
        [4, 5],
        `receive_text raises WebSocketDisconnect when the client leaves, and nothing catches it. Wrap the loop in try/except WebSocketDisconnect and clean up there.`,
        { bridge: 'A WebSocket route logs an error on every normal disconnect. Find the lines.', fixedSource: `    try:
        while True:
            text = await ws.receive_text()
            await ws.send_text(text)
    except WebSocketDisconnect:
        pass` },
      ),
    ],
  ),

  chain(
    'ifd-fa-annotated-deps',
    'core',
    'FastAPI: Annotated dependencies, reusable type aliases and parameter constraints',
    'The current FastAPI style, with Annotated, and how it removes repeated Depends boilerplate.',
    'Annotated[T, Depends(...)] or Query(...) attaches the metadata to the type, so a named alias like CurrentUser can be reused across every route.',
    [
      open(
        'What is the Annotated style in FastAPI, and why is it preferred over default values like = Depends(...)?',
        `Annotated lets me put FastAPI's metadata in the type: db: Annotated[Session, Depends(get_session)] instead of db: Session = Depends(get_session). The default value stays a real default, so the function signature is valid Python outside FastAPI, editors and type checkers understand it, and I can define an alias once, like CurrentUser = Annotated[User, Depends(get_user)], and reuse it in every route. The same works for constraints: Annotated[int, Query(ge=1, le=100)] for a bounded page number.`,
        ['Annotated[T, Depends(...)] moves metadata into the type', 'Real defaults stay real; fewer surprises for tools', 'Aliases: CurrentUser, Page', 'Same for Query, Path, Header, Body'],
        {
          code: code('python', 'Reusable aliases', `from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, Query

app = FastAPI()

def get_user(x_user: Annotated[str | None, Header()] = None) -> str:
    if x_user is None:
        raise HTTPException(status_code=401, detail="Missing user")
    return x_user

CurrentUser = Annotated[str, Depends(get_user)]
Page = Annotated[int, Query(ge=1, le=100)]

@app.get("/me")
def me(user: CurrentUser, page: Page = 1):
    return {"user": user, "page": page}`),
          extra: `I ran this with TestClient: no header gives 401, page=0 gives 422, and a valid call returns the user and page. The two repos use the older default-value style (Depends(get_session)), which still works; mention Annotated as the current documented style rather than calling the old one wrong.`,
          pushbacks: [{ challenge: 'The old style already works. Is switching to Annotated worth a code change?', answer: `I would not rewrite a working codebase for it. For new code I use Annotated, because it removes the repeated Depends on every route through aliases and keeps signatures valid Python. In an existing project I would convert gradually, as files are touched.` }],
        },
      ),
      fill(
        'Complete the reusable alias and the bounded query parameter.',
        'python',
        `CurrentUser = ___[str, Depends(get_user)]
Page = Annotated[int, ___(ge=1, le=100)]`,
        [['Annotated'], ['Query']],
        `Annotated attaches extra metadata to a type, and FastAPI reads Depends(...) or Query(...) from it. The constraints ge=1 and le=100 produce a 422 when violated.`,
        'Write the two aliases:',
      ),
      mcq(
        'In the example, a request GET /me?page=0 with a valid X-User header returns what?',
        [
          ['200 with page 0', 'The constraint ge=1 rejects 0.'],
          ['401 Unauthorized', 'The user header is present, so the auth dependency passes.'],
          ['500 Internal Server Error', 'Invalid input is a client error, not a server failure.'],
          ['422 Unprocessable Entity', 'Correct. page violates Query(ge=1) and FastAPI returns a validation error before the handler runs.'],
        ],
        3,
        { bridge: 'What does the bounded page parameter do with page=0?' },
      ),
    ],
  ),
]

const typescriptMore: Chain[] = [
  chain(
    'ifd-ts-nodenext-modules',
    'core',
    'TypeScript: NodeNext module resolution, file extensions and ESM vs CommonJS output',
    'Why imports suddenly need .js, what moduleResolution NodeNext does, and how it differs from the CommonJS setup AstriX uses.',
    'NodeNext follows Node: the nearest package.json "type" decides ESM or CommonJS, ESM relative imports need explicit extensions (.js for .ts files), and TypeScript checks against that.',
    [
      open(
        'What does "module": "NodeNext" do, and why do relative imports need a .js extension?',
        `NodeNext makes TypeScript model Node's real behaviour. The nearest package.json decides whether a file is ESM, with "type": "module", or CommonJS. In ESM, Node requires the full file extension on relative imports, so I write import './util.js' even though the source is util.ts, because the extension refers to the emitted file. If I forget it, the compiler reports error 2835 instead of letting the program fail at runtime. My AstriX backend does not use this: its tsconfig says module commonjs.`,
        ['NodeNext follows Node: package.json "type" selects ESM or CJS', 'ESM relative imports need explicit extensions: ./util.js for util.ts', 'TS2835 is the compile-time error', 'AstriX uses module commonjs instead'],
        {
          code: code('typescript', 'tsconfig and an import that compiles under NodeNext', `// tsconfig.json: { "compilerOptions": { "module": "NodeNext", "moduleResolution": "NodeNext", "strict": true } }
// package.json:   { "type": "module" }

import { double } from './util.js'      // file on disk is util.ts
import { readFile } from 'node:fs/promises'`),
          extra: `I checked this with tsc: './util' fails with TS2835 "Did you mean './util.js'?", and './util.js' compiles. For a library that ships both formats, "exports" in package.json and dual builds enter the picture; keep the answer at the level of the project you actually run.`,
          pushbacks: [{ challenge: 'Writing .js in a TypeScript import is silly. Why does the compiler not just fix it for me?', answer: `Because TypeScript does not rewrite import paths; it emits them as written, and Node needs the real emitted file name at runtime. Requiring the .js extension in source keeps what I type identical to what runs. Bundlers and the older bundler resolution hide this, which is why the rule feels odd.` }],
        },
      ),
      bug(
        'With "module": "NodeNext" and "type": "module", tsc reports TS2835. Which line?',
        code('typescript', 'Buggy', `import { double } from './util'
console.log(double(2))`),
        [1],
        `Relative imports in ESM must include the file extension: import { double } from './util.js'. The extension names the emitted JavaScript file.`,
        { bridge: 'A relative import fails to compile. Find the line.', fixedSource: `import { double } from './util.js'` },
      ),
      mcq(
        'Which TypeScript module setting fits a project that targets modern Node and uses "type": "module" in package.json?',
        [
          ['"module": "commonjs"', 'That emits require/module.exports, which does not match an ESM package.'],
          ['"module": "NodeNext" with "moduleResolution": "NodeNext"', 'Correct. It mirrors Node ESM and CommonJS rules and checks the extensions.'],
          ['"module": "AMD"', 'AMD is a legacy browser module format.'],
          ['"module": "None"', 'That disables modules entirely.'],
        ],
        1,
        { bridge: 'What would you set for a modern Node ESM project?' },
      ),
    ],
  ),

  chain(
    'ifd-ts-readonly-asynciter',
    'core',
    'TypeScript: readonly arrays, as const tuples and async iterators',
    'Immutability in types, literal tuples, and the for await loop that shows up with paginated APIs and streams.',
    'readonly blocks mutation at compile time only; as const makes literals and readonly tuples; async generators and for await consume paginated or streamed data lazily.',
    [
      open(
        'What do readonly arrays and as const give you, and what do they not do?',
        `readonly number[] is a compile-time promise: the compiler rejects push and index assignment. as const on an array literal makes a readonly tuple of literal types, so I can derive a union with typeof ROLES[number]. None of it exists at runtime and nothing is frozen, so for real immutability I use Object.freeze or copy defensively.`,
        ['readonly T[]: no push or index assignment (compile time)', 'as const: readonly tuple, literal types', 'Derive a union: (typeof ROLES)[number]', 'Not enforced at runtime; Object.freeze is separate'],
        {
          code: code('typescript', 'readonly and as const', `const ROLES = ['OWNER', 'ADMIN', 'MEMBER'] as const
type Role = (typeof ROLES)[number]          // 'OWNER' | 'ADMIN' | 'MEMBER'

function total(xs: readonly number[]): number {
  return xs.reduce((a, b) => a + b, 0)
}

const point = [10, 20] as const              // readonly [10, 20]
const [x, y] = point`),
          extra: `I compiled this under strict tsc. A common design rule: accept readonly T[] in function parameters, since mutable arrays are assignable to it, and return plain arrays only when callers are meant to change them.`,
        },
      ),
      bug(
        'The compiler rejects this function. Which line breaks the readonly promise?',
        code('typescript', 'Buggy', `function addOne(xs: readonly number[]) {
  xs.push(1)
}`),
        [2],
        `A readonly array has no push method: the parameter type promises the function will not change its argument. Return a new array instead: [...xs, 1].`,
        { bridge: 'A readonly parameter is being mutated. Which line?', fixedSource: `function addOne(xs: readonly number[]): number[] {
  return [...xs, 1]
}` },
      ),
      open(
        'What is an async generator, and how do you consume one with for await?',
        `An async generator is an async function* that yields values over time, awaiting between them. The consumer uses for await...of, which pulls the next value, waits for it, and runs the loop body, so memory stays flat even when the source is a long paginated API or a stream. It is the natural way to hide pagination: the caller just loops over items, and the generator fetches the next page when it needs it.`,
        ['async function* yields lazily with awaits in between', 'for await (const x of gen) consumes one at a time', 'Hides pagination; constant memory', 'Break out of the loop to stop early; the generator is closed'],
        {
          bridge: 'You said streams and pagination. How do you consume results lazily?',
          code: code('typescript', 'Async generator and for await', `async function* pages(total: number): AsyncGenerator<number[], void, undefined> {
  for (let page = 1; page <= total; page++) {
    await new Promise((r) => setTimeout(r, 1))   // stands in for a fetch
    yield [page * 10, page * 10 + 1]
  }
}

async function main() {
  for await (const items of pages(3)) {
    console.log(items)
  }
}
main()`),
          pushbacks: [{ challenge: 'Why not fetch all pages with Promise.all and process the array?', answer: `That loads everything into memory and fires every request at once, which can hit rate limits or exhaust memory on a big dataset. An async generator pulls the next page only when the loop needs it, keeps memory flat and lets me stop early. If I need every page and the count is small, Promise.all is fine.` }],
        },
      ),
    ],
  ),
]

const sqlMore: Chain[] = [
  chain(
    'ifd-sql-whiteboard-classics',
    'core',
    'SQL whiteboard classics: second-highest salary, de-duplication with DISTINCT ON or ROW_NUMBER, LATERAL',
    'The three questions that appear in nearly every live SQL screen. Know two ways to write each and what they do with ties.',
    'Decide how ties count (DENSE_RANK versus ROW_NUMBER), keep one row per key with DISTINCT ON or ROW_NUMBER, and use LATERAL when a subquery needs a column from the row before it.',
    [
      open(
        'Write a query for the second-highest salary. Then the second-highest per department. What about ties?',
        `First I ask how ties count. If two people share the top salary, the second-highest distinct salary is the next lower value, so I use DISTINCT salary ordered descending with OFFSET 1 LIMIT 1, or DENSE_RANK equal to 2. For per department, DENSE_RANK with PARTITION BY dept in a subquery, then filter on the rank. ROW_NUMBER would return the second row, not the second value, so a tie at the top would give the wrong answer.`,
        ['Clarify ties and the empty case first', 'DISTINCT + ORDER BY DESC OFFSET 1 LIMIT 1, or DENSE_RANK() = 2', 'Per group: PARTITION BY in a subquery, filter after', 'ROW_NUMBER counts rows, not distinct values'],
        {
          code: code('sql', 'Second-highest salary, two ways, and per department', `SELECT DISTINCT salary
FROM employees
ORDER BY salary DESC
OFFSET 1 LIMIT 1;

SELECT salary
FROM (SELECT salary, DENSE_RANK() OVER (ORDER BY salary DESC) AS r FROM employees) t
WHERE r = 2
LIMIT 1;

SELECT dept, salary
FROM (SELECT dept, salary,
             DENSE_RANK() OVER (PARTITION BY dept ORDER BY salary DESC) AS r
      FROM employees) t
WHERE r = 2
GROUP BY dept, salary;`),
          extra: `I ran these on Postgres 17 with salaries 100, 200, 200 in one department and 150, 90 in another: the answer is 150 overall and 100 and 90 per department, where ROW_NUMBER would have returned 200 for the first group. The max(salary) < (SELECT max(salary)) form also works and avoids window functions.`,
        },
      ),
      fill(
        'Keep only the newest row per email with DISTINCT ON.',
        'sql',
        `SELECT ___ ON (email) id, email
FROM contacts
ORDER BY email, created_at ___, id DESC;`,
        [['DISTINCT'], ['DESC']],
        `DISTINCT ON keeps the first row of each email group according to the ORDER BY, so the ORDER BY must start with the DISTINCT ON column and then the tie-breakers; DESC puts the newest first.`,
        'Complete the de-duplication query:',
      ),
      open(
        'How do you delete duplicate rows but keep one, and what does LATERAL do?',
        `To delete duplicates I number the rows in each group with ROW_NUMBER, partitioned by the key and ordered by the row I want to keep, then delete the ids with a number above one. LATERAL lets a subquery in the FROM clause refer to columns from tables before it, so it runs per row. The common use is top-N per group: for each department, the highest-paid employee, with ORDER BY and LIMIT inside the lateral subquery.`,
        ['ROW_NUMBER() OVER (PARTITION BY key ORDER BY keep-first) then delete rn > 1', 'Preview with SELECT before deleting', 'LATERAL: the subquery sees earlier FROM items, runs per row', 'Top-N per group with ORDER BY ... LIMIT N inside'],
        {
          bridge: 'And for the duplicates themselves, delete all but one. What is LATERAL for?',
          code: code('sql', 'Delete duplicates, and LATERAL top-1 per department', `DELETE FROM contacts
WHERE id IN (
  SELECT id FROM (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY email ORDER BY created_at DESC, id DESC) AS rn
    FROM contacts
  ) d
  WHERE rn > 1
);

SELECT d.dept, top.name, top.salary
FROM (SELECT DISTINCT dept FROM employees) d
CROSS JOIN LATERAL (
  SELECT name, salary FROM employees e
  WHERE e.dept = d.dept
  ORDER BY salary DESC
  LIMIT 1
) top;`),
          pushbacks: [{ challenge: 'Why LATERAL? I could write this with a window function.', answer: `I can, and for simple top-N a ROW_NUMBER subquery is just as good. LATERAL shines when the per-row subquery should use an index and stop early, such as the latest 3 rows per customer on a big table, where the window version has to number everything first.` }],
        },
      ),
    ],
  ),

  chain(
    'ifd-sql-skip-locked-write-skew',
    'deep',
    'Postgres: FOR UPDATE SKIP LOCKED queues and write skew',
    'Two concurrency questions that separate people who have read about transactions from people who have used them: a work queue in Postgres, and an anomaly that REPEATABLE READ allows.',
    'SKIP LOCKED lets many workers pull different rows without blocking; write skew happens when two transactions read the same condition and update different rows, and only SERIALIZABLE (with retry) stops it.',
    [
      open(
        'How would you build a job queue in Postgres so that several workers never take the same job?',
        `Each worker claims one job in a single statement: select the next queued row ordered by id with FOR UPDATE SKIP LOCKED, and update it to running in the same query. FOR UPDATE locks the chosen row, and SKIP LOCKED makes other workers skip locked rows instead of waiting, so they take the next job. Dead workers need a requeue path, and for high volume a broker like SQS is better.`,
        ['Claim with one atomic statement', 'FOR UPDATE locks; SKIP LOCKED avoids waiting on locked rows', 'Needs a requeue path for dead workers', 'Queue tables bloat: delete or partition finished jobs'],
        {
          code: code('sql', 'Claim the next job', `WITH next_job AS (
  SELECT id FROM jobs
  WHERE status = 'queued'
  ORDER BY id
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
UPDATE jobs SET status = 'running'
FROM next_job
WHERE jobs.id = next_job.id
RETURNING jobs.id, jobs.payload;`),
          extra: `I ran this on Postgres 17. The Postgres documentation recommends SKIP LOCKED for queue-like tables but notes it gives an inconsistent view of the data, which is acceptable for a queue and wrong for general reads.`,
          pushbacks: [{ challenge: 'Why not just use SQS or Redis for the queue?', answer: `If I already run SQS or Redis, and need delivery guarantees, fan-out or high throughput, I would. A Postgres queue is attractive when volume is modest and enqueueing must be in the same transaction as the business write, which gets me exactly-once handoff without a second system.` }],
        },
      ),
      mcq(
        'Two doctors are on call, and the rule is that at least one must remain on call. Each runs: check count of on-call doctors, see 2, then set themselves off call. Under which isolation level can both succeed and leave zero on call in Postgres?',
        [
          ['REPEATABLE READ', 'Correct. Each transaction sees its own snapshot and updates a different row, so there is no row-level conflict. This is write skew, and only SERIALIZABLE detects it.'],
          ['SERIALIZABLE', 'Postgres aborts one of them with a serialization failure (40001), so the rule holds.'],
          ['None; READ COMMITTED prevents it', 'READ COMMITTED does not either: both read the count of 2 before either commits.'],
          ['Only if autocommit is on', 'Each transaction here is explicit; autocommit is not the factor.'],
        ],
        0,
        { bridge: 'Here is a classic anomaly. At which isolation level can both succeed?' },
      ),
      open(
        'How do you prevent write skew?',
        `The clean fix is SERIALIZABLE isolation: Postgres tracks the read and write dependencies between transactions and aborts one with a serialization failure, error 40001, so the application must retry the whole transaction. Alternatives are to lock the rows that the decision depends on with SELECT FOR UPDATE, or to enforce the rule in the database with a constraint or a single atomic statement.`,
        ['SERIALIZABLE aborts one transaction (40001); retry', 'Or lock the rows the decision reads: FOR UPDATE', 'Or enforce the invariant with a constraint or atomic statement', 'Retry logic is part of the contract'],
        {
          bridge: 'You said only one level stops it. How do you actually prevent it?',
          code: code('sql', 'The two sessions, simplified', `BEGIN ISOLATION LEVEL SERIALIZABLE;
SELECT count(*) FROM doctors WHERE on_call;     -- 2
UPDATE doctors SET on_call = false WHERE name = 'alice';
COMMIT;   -- the second concurrent transaction fails with 40001`),
          extra: `I reproduced it with two psql sessions on Postgres 17: under REPEATABLE READ both committed and zero doctors remained on call; under SERIALIZABLE one failed with "could not serialize access due to read/write dependencies among transactions".`,
        },
      ),
    ],
  ),
]

const redisChains: Chain[] = [
  chain(
    'ifd-redis-basics',
    'core',
    'Redis: data types, TTL, eviction, persistence and how AstriX uses it',
    'Redis appears on your resume through AstriX (sessions, one-time tokens, rate limits) and ChefPulse (cache). Know the model, and its limits.',
    'Redis is an in-memory data-structure server with single-threaded command execution. Choose the structure for the access pattern, set a TTL on everything temporary, and treat persistence and eviction as deliberate choices.',
    [
      open(
        'What is Redis good for, which data types does it have, and how do you use it in AstriX?',
        `Redis is an in-memory store with strings, hashes, lists, sets, sorted sets and streams, and very fast single-key operations. I use it for temporary shared state. In AstriX a session is a hash plus a per-user set of session ids with a seven-day TTL, one-time tokens are consumed atomically with GETDEL, and the rate limiter keeps its counters there so every task shares them.`,
        ['Strings, hashes, lists, sets, sorted sets, streams', 'AstriX: session hash + per-user set, TTLs', 'One-time tokens with GETDEL (atomic single use)', 'Shared rate-limit counters across tasks', 'Everything temporary gets an expiry'],
        {
          code: code('text', 'Commands in the shapes AstriX uses (verified on a local Redis)', `HSET session:abc userId 7 isValid 1 refreshTokenHash h1
EXPIRE session:abc 604800
SADD user:7:sessions abc
SET pwreset:<hash> 7 EX 3600
GETDEL pwreset:<hash>          -- returns 7 once, then nil
INCR rl:ip1                    -- rate-limit counter
PEXPIRE rl:ip1 60000`),
          extra: `Confirmed in /astrix/backend/src/services/redis: session.service.ts (hash plus set, and a Lua compare-and-rotate script for refresh tokens), token.service.ts (SET with EX and GET, GETDEL), cache.ts (cache-aside with EX). The rate limiter uses rate-limit-redis. Redis is a hard dependency of the API: with Redis down, the health check reports DEGRADED and requests that need a session fail. [confirm: which managed Redis provider and plan the deployment uses; the repo config only holds a REDIS_URL parameter.]`,
          pushbacks: [{ challenge: 'Redis is in memory. Do you not lose all your sessions when it restarts?', answer: `Possibly, depending on persistence and failover. Everything in it is rebuildable, so the worst case is that users log in again, not data loss. If that is not acceptable I would run a replicated managed Redis with AOF persistence, and accept that an asynchronous failover can still lose the most recent writes.` }],
        },
      ),
      mcq(
        'A leaderboard needs the top 10 players by score, updated constantly. Which Redis structure fits?',
        [
          ['A list', 'A list keeps insertion order, not score order, so ranking would need a full sort.'],
          ['A hash', 'A hash maps fields to values but has no ordering by score.'],
          ['A sorted set (ZADD, ZREVRANGE)', 'Correct. Members are ordered by score, so top-N is a range query.'],
          ['A string holding JSON', 'Reading and rewriting the whole blob on each update is slow and racy.'],
        ],
        2,
        { bridge: 'Which structure would you choose for ranking by score?' },
      ),
      fill(
        'Take a distributed lock for 30 seconds only if nobody else holds it.',
        'text',
        `SET lock:job1 worker-a ___ ___ 30`,
        [['NX'], ['EX']],
        `NX sets the key only if it does not exist, and EX sets the time to live in seconds, so a crashed holder cannot block others forever. I ran it: the second SET with NX returns nil.`,
        'Write the lock command:',
      ),
      open(
        'What happens when Redis runs out of memory, and how does persistence work?',
        `It depends on maxmemory and the eviction policy. Open-source Redis defaults to noeviction, which refuses writes when full; allkeys-lru or volatile-lru evict keys instead, and managed services may default differently. For persistence, RDB snapshots are compact but can lose the last minutes, and the append-only file logs every write and loses about a second at most with everysec. Many caches use neither.`,
        ['maxmemory + eviction policy; default noeviction in open-source Redis', 'allkeys-lru / volatile-lru for caches', 'RDB snapshots vs AOF; fsync policy sets the loss window', 'Cache: persistence optional; sessions: decide on purpose'],
        {
          bridge: 'What happens when it is full, and what survives a restart?',
          extra: `I checked CONFIG GET maxmemory-policy on a local open-source Redis: noeviction. Managed offerings differ, so state the default for the service in use before claiming it. Commands run one at a time on a single thread, which is why INCR and GETDEL are atomic without locks, and why one slow command such as KEYS * on a big database blocks everyone.`,
        },
      ),
    ],
  ),
]

const basicsMore: Chain[] = [
  chain(
    'ifd-bc-rate-limit-algorithms',
    'core',
    'Basics: rate-limiting algorithms (fixed window, sliding window, token bucket) and 429',
    'Rate limiting shows up in both of your APIs. Know what each algorithm trades off and how a shared store keeps limits correct across instances.',
    'Fixed window is simplest but allows a double burst at the boundary; sliding window is smoother; token bucket allows controlled bursts at an average rate. Counters must be atomic and shared.',
    [
      open(
        'Explain fixed window, sliding window and token bucket rate limiting. Which do your projects use?',
        `Fixed window counts requests per calendar window and rejects past the limit; it is simple, but a client can send the limit at the end of one window and again at the start of the next. A sliding window counts over the last N seconds, smoother but with more state. A token bucket refills at a steady rate up to a capacity, so it allows bursts but caps the average. Deep Research and AstriX both use fixed windows.`,
        ['Fixed window: simple; boundary burst up to 2x', 'Sliding window: smoother, more state', 'Token bucket: average rate plus a bounded burst', 'Deep Research: limits library, FixedWindowRateLimiter', 'AstriX: express-rate-limit with a Redis store'],
        {
          code: code('python', 'A token bucket', `import time

class TokenBucket:
    def __init__(self, rate: float, capacity: int):
        self.rate = rate              # tokens added per second
        self.capacity = capacity      # largest burst
        self.tokens = float(capacity)
        self.updated = time.monotonic()

    def allow(self, cost: int = 1) -> bool:
        now = time.monotonic()
        self.tokens = min(self.capacity, self.tokens + (now - self.updated) * self.rate)
        self.updated = now
        if self.tokens >= cost:
            self.tokens -= cost
            return True
        return False`),
          extra: `I ran this: with rate 5 and capacity 10, the first 12 calls allow 10, and after half a second one more is allowed. Confirmed in the repos: Deep Research security.py builds a FixedWindowRateLimiter from the limits package with storage from REDIS_URL or memory://; its comment says that memory storage multiplies the limit across workers. AstriX's createRateLimiter wraps express-rate-limit with RedisStore and a 15-minute window.`,
          pushbacks: [{ challenge: 'If fixed window allows a double burst, why would you ever use it?', answer: `Because it is cheap and predictable: one counter per key and window. For protecting a login route or an LLM endpoint from abuse, a boundary burst of twice the limit is acceptable. If the limit protects a fragile backend, I would use a token bucket or sliding window instead.` }],
        },
      ),
      mcq(
        'Several API instances each keep their own in-memory counter for a limit of 100 per minute. A client round-robins across 4 instances. What can the client actually send per minute?',
        [
          ['About 100', 'That would need a shared counter.'],
          ['About 25', 'Each instance would still allow its own 100.'],
          ['About 400', 'Correct. Each instance enforces 100 separately, so the effective limit is multiplied by the instance count.'],
          ['Unlimited', 'Each instance still enforces its own limit.'],
        ],
        2,
        { bridge: 'Now scale that out. What does a per-process limiter actually enforce?' },
      ),
      open(
        'What should the API return when the limit is hit, and how do you make the counter correct under concurrency?',
        `A 429 Too Many Requests, ideally with a Retry-After header. The counter must be atomic: with Redis, INCR and set the expiry when the count becomes one, in a Lua script or a library that does it, so two requests cannot race and a key never lives without a TTL. The key is the API key when there is one, otherwise the client IP, which behind a proxy needs the trust-proxy setting right.`,
        ['429 with Retry-After', 'INCR + set expiry atomically (Lua or a library)', 'Key by API key, else IP; get proxy settings right', 'Shared store across instances'],
        {
          bridge: 'And what do you send back, and how do you make the counting correct?',
          code: code('text', 'The atomic counter, verified on a local Redis', `EVAL "local c = redis.call('INCR', KEYS[1]); if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return c" 1 rl:ip1 60`),
        },
      ),
    ],
  ),

  chain(
    'ifd-bc-rest-pagination-versioning',
    'core',
    'Basics: REST pagination, filtering, versioning and backward compatibility',
    'Design questions about the shape of an API that has to live for years.',
    'Page with limit and a cursor; filter and sort with query parameters; version in the path or header; make changes additive so old clients keep working.',
    [
      open(
        'How do you design pagination, filtering and sorting for a list endpoint?',
        `I take a limit with a sensible maximum, and either a page number or a cursor. Page and offset are simple and allow jumping to page N, but they get slow and unstable on big, changing data. A cursor, an opaque token with the last sort key, gives stable and fast paging, and I return it in the response as next_cursor. Filters and sort are query parameters on a whitelist of allowed fields, validated at the edge.`,
        ['limit with a maximum; page or cursor', 'Cursor: stable and fast; offset: simple, jumpable', 'Whitelist filter and sort fields', 'Consistent envelope with next cursor or total'],
        {
          code: code('json', 'Cursor response shape', `{
  "items": [{ "id": "t_01", "title": "Write spec" }],
  "next_cursor": "eyJjcmVhdGVkX2F0IjoiMjAyNi0xMi0xNSJ9",
  "has_more": true
}`),
          extra: `AstriX's project list uses limit/offset with a count and returns totalPages, which supports page numbers but not deep paging at scale. Name it as a deliberate fit for its size, as in the pagination chain. An opaque cursor lets you change what it encodes later without breaking clients.`,
          pushbacks: [{ challenge: 'Clients like page numbers. Why would you give them a cursor?', answer: `For a small admin table, page numbers are friendlier and I would keep them. For a large or fast-changing list they cost more with depth and can skip or repeat rows, and no real user jumps to page 5000. A cursor serves feeds and exports better.` }],
        },
      ),
      mcq(
        'Which change to an existing JSON response is backward compatible for old clients?',
        [
          ['Renaming a field from "title" to "name"', 'Old clients reading "title" break.'],
          ['Changing "id" from a number to a string', 'Old clients parsing a number break.'],
          ['Removing an optional field', 'Clients that read it, even when optional, can break.'],
          ['Adding a new optional field', 'Correct. Tolerant clients ignore unknown fields, so additive changes are safe.'],
        ],
        3,
        { bridge: 'Which API change is safe to ship without a new version?' },
      ),
      open(
        'How do you version an API?',
        `The common options are a version in the URL path, like /v1/tasks, or in a header; the path is the easiest to route, cache and debug, so I default to it. The real discipline is to avoid needing a new version: make changes additive, never repurpose a field, announce deprecations with a date. If a break is unavoidable I add /v2 for the changed resources and keep /v1 for a documented period. In FastAPI that is an APIRouter with a prefix.`,
        ['URL path version is the pragmatic default', 'Additive changes avoid new versions', 'Deprecate with a date; measure old-version traffic', 'FastAPI: app.include_router(router, prefix="/v1")'],
        {
          bridge: 'And if you do have to break something? How do you version it?',
          code: code('python', 'Versioned routers in FastAPI', `from fastapi import APIRouter, FastAPI

v1 = APIRouter(prefix="/v1")
v2 = APIRouter(prefix="/v2")

@v1.get("/tasks")
def list_tasks_v1(): ...

@v2.get("/tasks")
def list_tasks_v2(): ...

app = FastAPI()
app.include_router(v1)
app.include_router(v2)`),
        },
      ),
    ],
  ),

  chain(
    'ifd-bc-logging-observability',
    'core',
    'Basics: logging, structured logs, correlation ids and the three pillars of observability',
    'Operations questions for anyone who lists Prometheus, OpenTelemetry and Grafana. Start with plain logging, then metrics and traces.',
    'Log events with levels and lazy formatting, never secrets; use structured JSON and a correlation id; metrics answer how much and how fast; traces answer where the time went.',
    [
      open(
        'How do you do logging in a service, and what do you log or not log?',
        `I use the standard logging module in Python, or pino in Node, with a named logger per module and consistent levels, and logger.exception inside an except block to include the traceback. I pass values as arguments so formatting happens only if the level is on, and in production I want structured JSON logs. I never log passwords, tokens or full request bodies; AstriX redacts credential fields in its logger.`,
        ['Named loggers; consistent levels', 'Lazy formatting: logger.info("x %s", x)', 'logger.exception includes the traceback', 'Structured JSON logs in production', 'Never log secrets; redact'],
        {
          code: code('python', 'Standard-library logging', `import logging

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")
log = logging.getLogger("app.payments")

log.info("login attempt user=%s", "ada")
log.debug("hidden at INFO level")
log.warning("retrying after %d ms", 250)

try:
    1 / 0
except ZeroDivisionError:
    log.exception("calculation failed")   # logs the traceback too`),
          extra: `Confirmed in AstriX: pino with a redact path list and a "[Redacted]" censor, JSON logs everywhere, silent during tests, and pino-http with a per-request id. In AstriX, an incoming x-request-id is only trusted if it matches a short safe pattern; otherwise a random UUID is generated, so a client cannot inject odd content into log lines. I ran the Python snippet: debug is not printed at INFO.`,
          pushbacks: [{ challenge: 'Why not use print for debugging? It is simpler.', answer: `print has no levels, no timestamps, no destination control and cannot be switched off in production without editing code. A logger costs one line to set up, lets me raise or lower verbosity with configuration, and ships structured records to the log system.` }],
        },
      ),
      bug(
        'A security review flags this log line. Which line, and why?',
        code('python', 'Buggy', `import logging

log = logging.getLogger("auth")

def login(email: str, password: str):
    log.info(f"login attempt {email} {password}")`),
        [6],
        `The password is written to the log in clear text, where it will be copied to log storage and read by anyone with log access. Log the user identifier only, and use lazy formatting: log.info("login attempt user=%s", email).`,
        { bridge: 'Review this logging call. What is wrong with it?', fixedSource: `    log.info("login attempt user=%s", email)` },
      ),
      open(
        'What are the three pillars of observability, and how did you use them?',
        `Logs are individual events, metrics are numbers over time like request rate, errors and latency percentiles, and traces follow one request across services. For a service I start with rate, errors and duration per route, labelled by route template so the series count stays bounded. Both APIs expose a Prometheus metrics endpoint and ChefPulse has OpenTelemetry tracing, but ChefPulse's own code notes that no Prometheus server or alerting is deployed with the repo.`,
        ['Logs: events; metrics: numbers over time; traces: one request across services', 'Request rate, errors, duration per route', 'Label by route template to bound cardinality', 'Be honest that a scrape target is not a deployed alerting stack'],
        {
          bridge: 'You listed Prometheus and OpenTelemetry. Explain what each gives you, and what you actually have running.',
          extra: `Confirmed: AstriX registers a Prometheus registry with an in-flight gauge and a duration histogram labelled by route pattern, with the /metrics endpoint gated by METRICS_AUTH_TOKEN when set. ChefPulse app/main.py has a /metrics route with a docstring saying that no Prometheus server, Grafana or alerting is deployed with the repo. The resume bullet mentions Grafana, so say exactly what exists: instrumentation and dashboards definitions, not a monitored production system. [confirm: whether a Grafana dashboard JSON exists in the repo and what it showed.]`,
          pushbacks: [{ challenge: 'Metrics, logs, traces: that is a lot of tooling. What would you add first to a new service?', answer: `Structured logs with a request id, and three metrics per route: rate, errors and duration. That answers most "is it up and is it slow" questions. I add tracing when requests cross several services, because a single process rarely needs it.` }],
        },
      ),
    ],
  ),
]

export const topic: Topic = {
  slug: 'interview-fundamentals',
  number: 89,
  title: 'Python, TypeScript, FastAPI, Express, Postgres and SQL: theory, then interview questions',
  tier: 'Interview',
  emoji: '🧱',
  blurb: 'The fundamentals questions your resume invites: language, framework and database basics, with follow-ups, code and pushback, tied to your own projects.',
  chains: [
    ...pythonConcepts,
    ...pythonSyntax,
    ...pythonMore,
    ...fastapiChains,
    ...fastapiMore,
    ...typescriptChains,
    ...typescriptMore,
    ...expressChains,
    ...sqlChains,
    ...sqlMore,
    ...redisChains,
    ...basicsChains,
    ...basicsMore,
  ],
}
