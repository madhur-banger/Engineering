import type { Block, Guide } from '../guide-schema'

type Lang = Extract<Block, { type: 'code' }>['lang']
type Tone = Extract<Block, { type: 'callout' }>['tone']

const p = (text: string): Block => ({ type: 'p', text })
const code = (lang: Lang, caption: string, source: string): Block => ({ type: 'code', lang, caption, source: source.trim() })
const callout = (tone: Tone, title: string, text: string): Block => ({ type: 'callout', tone, title, text })
const list = (items: string[], ordered = false): Block => ({ type: 'list', ordered, items })
const table = (caption: string, head: string[], rows: string[][]): Block => ({ type: 'table', caption, head, rows })

export const guide: Guide = {
  slug: 'interview-fundamentals',
  intro: `This is the textbook that sits above the practice chains on this page. Your resume lists Python, FastAPI, TypeScript, Express, Postgres, SQL and Redis, so an interviewer can start anywhere: a syntax question on decorators, a tactical question on why an endpoint blocks, a whiteboard query for the second highest salary. The guide teaches each area in the same rhythm. A short explanation says why the feature exists, how it works, the one-line rule and the usual trap. Runnable code follows straight away, with the output pasted from a real run. Python 3.12, Node 20, TypeScript 5.9, FastAPI 0.168, Pydantic 2.14, Express 4.22, Zod 4, Postgres 17 and Redis 7.2 were used for every snippet marked as run. Where a snippet was not run, the caption says so. Your own projects appear throughout: ChefPulse for FastAPI and Python, AstriX for Express, TypeScript, Postgres, Drizzle and Redis. Read a part, then drill the chains below on the same topic until you can explain the idea without looking.`,
  readingMinutes: 90,
  sections: [
    {
      id: 'python-objects',
      title: 'Part 1, Python (1 of 4): names, objects, mutability and the built-in containers',
      blocks: [
        p(`Python variables are names that point at objects. Assignment never copies; it binds a second name to the same object. That one fact explains most of the "predict the output" questions. An object is either mutable (list, dict, set, most classes) or immutable (int, str, tuple, frozenset, bytes). Mutating through one name is visible through every alias. Rebinding a name affects only that name.`),
        code('python', 'Aliasing, shallow copy and deep copy (run on Python 3.12)', String.raw`
a = [1, 2]
b = a
b.append(3)
print(a, a is b)

grid = [[0] * 2] * 2          # two references to ONE inner list
grid[0][0] = 9
print(grid)

import copy
nested = [[1], [2]]
shallow = nested.copy()        # new outer list, same inner lists
deep = copy.deepcopy(nested)   # everything copied
nested[0].append(99)
print(shallow, deep)
`),
        code('text', 'Output', `[1, 2, 3] True
[[9, 0], [9, 0]]
[[1, 99], [2]] [[1], [2]]`),
        p(`The mutable default argument is the classic trap. A default value is evaluated once, when the def statement runs, and the same object is reused on every call that omits the argument. The fix is a None sentinel and a fresh object created inside the body. The same reasoning is why a dataclass field uses default_factory=list and refuses a bare [] default.`),
        code('python', 'The trap and the fix (run)', String.raw`
def add(item, bucket=[]):
    bucket.append(item)
    return bucket
print(add(1), add(2))          # [1, 2] [1, 2]  shared list

def add_ok(item, bucket=None):
    if bucket is None:
        bucket = []
    bucket.append(item)
    return bucket
print(add_ok(1), add_ok(2))    # [1] [2]
`),
        p(`The built-in containers have costs you should be able to quote. A list is a dynamic array: index and append are O(1) amortised, insert or delete at the front and "x in list" are O(n). A dict and a set are hash tables: lookup, insert and delete are O(1) on average, keys must be hashable, and since Python 3.7 a dict keeps insertion order. A tuple is an immutable sequence and is hashable only if everything inside it is hashable. collections.deque gives O(1) appends and pops at both ends, which is what a queue wants.`),
        table('Choosing a container', ['Need', 'Use', 'Cost to remember'], [
          ['Ordered, index by position, grow at the end', 'list', 'index O(1), append O(1) amortised, membership O(n)'],
          ['Fast membership or de-duplication', 'set', 'in O(1) average; elements must be hashable'],
          ['Look up by key', 'dict', 'get O(1) average; keeps insertion order'],
          ['Queue or sliding window', 'collections.deque', 'append and popleft O(1); list.pop(0) is O(n)'],
          ['Fixed record, usable as a dict key', 'tuple', 'immutable; hashable if its contents are'],
          ['Count things', 'collections.Counter', 'dict subclass; most_common(n)'],
        ]),
        callout('example', 'In ChefPulse', `The prediction cache in app/services/agents/cache_agent.py builds its key as a string from the recipe id, a weight rounded to a 0.25 kg bucket and the piece count (the _key method). A string is hashable, so it works as a dict key in the in-memory layer and as a Redis key in the second layer. The same three values as a tuple would be hashable too; a list would raise TypeError: unhashable type. The bucket width is a deliberate trade: coarser buckets raise the hit rate and lower accuracy.`),
        code('python', 'Why the table says what it says (run; timings are machine-dependent)', String.raw`
import timeit
data = list(range(100_000)); s = set(data)
print("list in:", round(timeit.timeit(lambda: 99_999 in data, number=1000), 3), "s")
print("set  in:", round(timeit.timeit(lambda: 99_999 in s, number=1000), 5), "s")
from collections import deque
l = list(range(100_000)); d = deque(l)
print("list.pop(0):", round(timeit.timeit(lambda: (l.append(0), l.pop(0)), number=2000), 4), "s")
print("deque.popleft:", round(timeit.timeit(lambda: (d.append(0), d.popleft()), number=2000), 4), "s")
try: {[1]: 1}
except TypeError as e: print("TypeError:", e)
`),
        code('text', 'Output', `list in: 1.493 s
set  in: 8e-05 s
list.pop(0): 0.0659 s
deque.popleft: 0.0002 s
TypeError: unhashable type: 'list'`),
      ],
    },
    {
      id: 'python-functions',
      title: 'Part 1, Python (2 of 4): scope, closures, decorators, generators and context managers',
      blocks: [
        p(`Name lookup follows LEGB: Local, Enclosing function, Global, Built-in. Assigning to a name anywhere in a function makes it local for the whole function, which is why reading a global and then assigning to it raises UnboundLocalError. Use nonlocal to rebind an enclosing variable and global for a module variable, and prefer neither; return values and objects are easier to follow.`),
        p(`A closure is a function that keeps references to variables from the scope that created it. The references are to the variables, not to the values at creation time. That is the late-binding trap: a lambda created in a loop sees the final value of the loop variable. Bind the current value with a default argument or functools.partial.`),
        code('python', 'Closures and the two scope errors (run)', String.raw`
def make_counter():
    count = 0
    def inc():
        nonlocal count
        count += 1
        return count
    return inc
c = make_counter()
print(c(), c(), c())

fns = [lambda: i for i in range(3)]
print([f() for f in fns])                 # all see the final i
fixed = [lambda i=i: i for i in range(3)]
print([f() for f in fixed])               # bind now with a default

total = 0
def bump():
    total += 1                            # assignment makes total local
try:
    bump()
except UnboundLocalError as e:
    print("UnboundLocalError:", e)
`),
        code('text', 'Output', `1 2 3
[2, 2, 2]
[0, 1, 2]
UnboundLocalError: cannot access local variable 'total' where it is not associated with a value`),
        p(`A decorator is a function that takes a function and returns a function. The at-sign is syntax for f = decorator(f). Three layers appear when the decorator takes arguments: the outer function takes the arguments, the middle takes the function, the inner is the wrapper. Always apply functools.wraps to the wrapper so the name, docstring and signature survive; without it every decorated function is called "wrapper" in tracebacks and in FastAPI's generated docs.`),
        code('python', 'A retry decorator with arguments, the standard whiteboard question (run)', String.raw`
import functools, time

def retry(times=3, delay=0.0, exceptions=(Exception,)):
    def decorator(fn):
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            for attempt in range(1, times + 1):
                try:
                    return fn(*args, **kwargs)
                except exceptions as exc:
                    if attempt == times:
                        raise
                    print(f"attempt {attempt} failed: {exc!r}")
                    time.sleep(delay)
        return wrapper
    return decorator

calls = {"n": 0}
@retry(times=3)
def flaky():
    """Succeeds on the third call."""
    calls["n"] += 1
    if calls["n"] < 3:
        raise ConnectionError("down")
    return "ok"

print(flaky(), flaky.__name__, flaky.__doc__)
`),
        code('text', 'Output', `attempt 1 failed: ConnectionError('down')
attempt 2 failed: ConnectionError('down')
ok flaky Succeeds on the third call.`),
        p(`An iterable can be looped over; an iterator is the object that does the work, with __next__ raising StopIteration when it is exhausted. A generator is the easy way to write an iterator: any function containing yield returns a generator object, runs lazily, and keeps its local state between yields. Generators are single-pass and use constant memory, which is why a pipeline of generator expressions can process a file larger than RAM. yield from delegates to another iterable, and send() turns a generator into a coroutine, which is the historical root of async.`),
        p(`A context manager guarantees setup and cleanup around a block. The with statement calls __enter__ and, always, __exit__, even when the block raises. You can write one as a class with those two methods, or as a generator decorated with contextlib.contextmanager; the code before yield is setup and the code after, in a finally block, is cleanup. Forgetting the try/finally around yield is the usual bug, because an exception inside the with block is raised at the yield.`),
        code('python', 'Generators and a context manager (run)', String.raw`
def gen():
    yield 1
    yield 2
g = gen()
print(next(g), next(g))
try:
    next(g)
except StopIteration:
    print("exhausted")
print(sum(x * x for x in range(5)))       # generator expression, no list built

from contextlib import contextmanager
@contextmanager
def timer(label):
    try:
        yield
    finally:
        print(f"{label}: done")
with timer("block"):
    pass
`),
        code('text', 'Output', `1 2
exhausted
30
block: done`),
        callout('practice', 'The one-line rules', `Decorator: a function that wraps a function, with wraps() preserving its identity. Generator: lazy and single-pass. Context manager: cleanup that runs even on exceptions. Closure: captures variables, not values. Type hints: ignored at runtime, enforced only by tools and by Pydantic at the boundary.`),
      ],
    },
    {
      id: 'python-classes',
      title: 'Part 1, Python (3 of 4): classes, dunder methods, dataclasses, exceptions and typing',
      blocks: [
        p(`Dunder (double underscore) methods are the hooks that make your objects work with the language. __repr__ is for developers and appears in the REPL and in logs; __str__ is for display and falls back to __repr__. __eq__ defines ==, and defining it without __hash__ makes the class unhashable, so objects that are equal must also hash equal if you want them in sets or dict keys. __add__, __len__, __iter__, __getitem__ and __enter__ give operators, len(), loops, indexing and with-blocks. A property exposes a method as an attribute, a classmethod receives the class (good for alternative constructors), and a staticmethod receives neither.`),
        p(`Method resolution follows the MRO, computed by C3 linearisation. super() does not mean "my parent"; it means "the next class in the MRO of the instance". In a diamond, each class that calls super() is visited once, in a consistent order. That is why cooperative multiple inheritance works only if every class calls super().`),
        code('python', 'Dunder methods, classmethod, property and the MRO (run)', String.raw`
class Money:
    def __init__(self, cents):
        self.cents = cents
    def __repr__(self):
        return f"Money({self.cents})"
    def __eq__(self, other):
        return isinstance(other, Money) and self.cents == other.cents
    def __hash__(self):
        return hash(self.cents)
    def __add__(self, other):
        return Money(self.cents + other.cents)
    @property
    def dollars(self):
        return self.cents / 100
    @classmethod
    def from_dollars(cls, d):
        return cls(round(d * 100))

print(Money(150) + Money(50), Money.from_dollars(1.5).dollars, {Money(1), Money(1)})

class A:
    def hi(self): return "A"
class B(A):
    def hi(self): return "B>" + super().hi()
class C(A):
    def hi(self): return "C>" + super().hi()
class D(B, C):
    def hi(self): return "D>" + super().hi()
print(D().hi(), [k.__name__ for k in D.__mro__])
`),
        code('text', 'Output', `Money(200) 1.5 {Money(1)}
D>B>C>A ['D', 'B', 'C', 'A', 'object']`),
        p(`A dataclass generates __init__, __repr__ and __eq__ from annotated fields. frozen=True makes instances immutable and hashable; slots=True removes the per-instance __dict__ to save memory; mutable defaults need field(default_factory=list). A dataclass does not validate anything, and neither do type hints: Python ignores annotations at runtime. Pydantic models read the same annotations and do validate and coerce, which is why you use Pydantic at the API boundary and a dataclass or plain class inside.`),
        table('Three ways to describe data', ['Tool', 'Validates at runtime', 'Typical use'], [
          ['TypedDict', 'No, it is a type-checker hint over a plain dict', 'Typing a JSON-shaped dict you already have'],
          ['dataclass', 'No, only generates methods', 'Internal value objects and records'],
          ['Pydantic BaseModel', 'Yes, parses and coerces, raises ValidationError', 'API request and response bodies, settings'],
        ]),
        code('python', 'A frozen dataclass and exception chaining (run)', String.raw`
from dataclasses import dataclass
@dataclass(frozen=True, slots=True)
class Point:
    x: int
    y: int = 0
print(Point(1), Point(1) == Point(1))
try:
    Point(1).x = 5
except Exception as e:
    print(type(e).__name__)

try:
    try:
        1 / 0
    except ZeroDivisionError as e:
        raise ValueError("bad input") from e
except ValueError as e:
    print(repr(e), "caused by", repr(e.__cause__))

def f():
    try:
        return "try"
    finally:
        print("finally runs")
print(f())
`),
        code('text', 'Output', `Point(x=1, y=0) True
FrozenInstanceError
ValueError('bad input') caused by ZeroDivisionError('division by zero')
finally runs
try`),
        p(`Exceptions: try runs the code, except handles named exception types, else runs only if nothing was raised, and finally always runs, even after a return. Catch the narrowest type you can handle. A bare except also catches KeyboardInterrupt and SystemExit. Use raise ... from e to keep the cause, and a bare raise to re-raise inside an except block with the original traceback.`),
        p(`Type hints are for tools and readers: mypy, pyright and your editor check them, and FastAPI and Pydantic read them at runtime to build validators. Since Python 3.10 you write unions as X | Y and, since 3.9, list[int] and dict[str, int] directly. Since 3.12 generics have their own syntax: class Box[T] and def first[T](xs: list[T]). A Protocol describes structure: anything with a close method satisfies it, no inheritance needed.`),
        code('python', 'Modern typing syntax (run on 3.12; the last call is accepted at runtime)', String.raw`
from typing import Protocol, TypedDict

class Closer(Protocol):
    def close(self) -> None: ...

class Movie(TypedDict):
    title: str
    year: int

class Box[T]:
    def __init__(self, item: T) -> None:
        self.item = item
    def get(self) -> T:
        return self.item

def first[T](xs: list[T]) -> T | None:
    return xs[0] if xs else None

class F:
    def close(self) -> None: print("closed")
def shut(c: Closer) -> None: c.close()
shut(F())
print(Box(3).get(), first(["a"]), Movie(title="x", year=1))
def bad(n: int) -> int: return n
print(bad("hi"))     # no error at runtime: hints are not enforced
`),
        code('text', 'Output', `closed
3 a {'title': 'x', 'year': 1}
hi`),
        code('python', 'A class-based context manager, and Pydantic v2 validation and serialisation (run)', String.raw`
import time
from pydantic import BaseModel, Field, ValidationError

class Timer:
    def __enter__(self):
        self.start = time.perf_counter()
        return self
    def __exit__(self, exc_type, exc, tb):
        print("exit sees:", exc_type.__name__ if exc_type else None)
        return exc_type is KeyError          # True swallows the exception
with Timer():
    pass
with Timer():
    raise KeyError("swallowed")
try:
    with Timer():
        raise ValueError("propagates")
except ValueError as e:
    print("caught outside:", e)

class Task(BaseModel):
    title: str = Field(min_length=1)
    points: int = Field(ge=0, le=13)
print(Task.model_validate({"title": "x", "points": "5"}))      # "5" is coerced to 5
try:
    Task.model_validate({"title": "", "points": 99})
except ValidationError as e:
    print([(x["loc"], x["type"]) for x in e.errors()])
print(Task(title="x", points=3).model_dump_json())
`),
        code('text', 'Output', `exit sees: None
exit sees: KeyError
exit sees: ValueError
caught outside: propagates
title='x' points=5
[(('title',), 'string_too_short'), (('points',), 'less_than_equal')]
{"title":"x","points":3}`),
        code('python', 'A pytest fixture with teardown (run with pytest -s; each test gets its own connection)', String.raw`
import pytest

@pytest.fixture
def conn():
    print("setup")
    c = {"open": True}
    yield c
    c["open"] = False
    print("teardown")

def test_a(conn): assert conn["open"]
def test_b(conn): assert conn["open"]
`),
        code('text', 'Output', `setup
.teardown
setup
.teardown`),
      ],
    },
    {
      id: 'python-runtime',
      title: 'Part 1, Python (4 of 4): standard library toolkit, the GIL and concurrency, packaging and testing',
      blocks: [
        p(`Four modules answer most "write it in two lines" questions. collections gives Counter, defaultdict and deque. functools gives lru_cache for memoisation (arguments must be hashable, and the cache grows until maxsize), partial for fixing arguments, and wraps for decorators. itertools gives lazy building blocks: chain, islice, groupby and product. groupby is the famous trap: it groups only consecutive items, so sort by the same key first.`),
        code('python', 'collections, functools, itertools (run)', String.raw`
from collections import Counter, defaultdict, deque
from functools import lru_cache, partial
from itertools import groupby, islice, chain

print(Counter("banana").most_common(2))
d = defaultdict(list)
for k, v in [("a", 1), ("b", 2), ("a", 3)]:
    d[k].append(v)
print(dict(d))
q = deque([1, 2, 3], maxlen=3); q.append(4); print(q)

@lru_cache(maxsize=None)
def fib(n): return n if n < 2 else fib(n - 1) + fib(n - 2)
print(fib(80), fib.cache_info())

data = [("a", 1), ("b", 2), ("a", 3)]
print([(k, [v for _, v in g]) for k, g in groupby(data, key=lambda t: t[0])])
print([(k, [v for _, v in g]) for k, g in groupby(sorted(data), key=lambda t: t[0])])
print(list(islice(chain([1, 2], [3, 4]), 3)), partial(int, base=2)("101"))
`),
        code('text', 'Output', `[('a', 3), ('n', 2)]
{'a': [1, 3], 'b': [2]}
deque([2, 3, 4], maxlen=3)
23416728348467685 CacheInfo(hits=78, misses=81, maxsize=None, currsize=81)
[('a', [1]), ('b', [2]), ('a', [3])]
[('a', [1, 3]), ('b', [2])]
[1, 2, 3] 5`),
        p(`The GIL (global interpreter lock) is a CPython lock that lets only one thread execute Python bytecode at a time. The Python glossary adds the two details that matter: the GIL is always released during I/O, and some extension modules release it during heavy computation such as hashing. So threads help I/O-bound work and do not speed up pure-Python CPU work. For CPU-bound work use processes (multiprocessing or ProcessPoolExecutor), each with its own interpreter and GIL. asyncio is a third model: one thread, one event loop, tasks that yield control at each await. It handles thousands of waiting connections cheaply, but a single blocking call stalls every task.`),
        code('python', 'Measured on an 8-core Mac, Python 3.12. Timings are machine-dependent and vary between runs (the CPU rows were 2.35 s and 1.23 s for the serial case on two runs); the ratios are the point', String.raw`
import asyncio, time
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor

def cpu(n): return sum(i * i for i in range(n))
def io(_): time.sleep(0.2)

def timed(label, fn):
    t = time.perf_counter(); fn(); print(f"{label}: {time.perf_counter() - t:.2f}s")

if __name__ == "__main__":
    timed("io x8 serial   ", lambda: [io(i) for i in range(8)])
    with ThreadPoolExecutor(8) as ex:
        timed("io x8 threads  ", lambda: list(ex.map(io, range(8))))
    N = 3_000_000
    timed("cpu x4 serial  ", lambda: [cpu(N) for _ in range(4)])
    with ThreadPoolExecutor(4) as ex:
        timed("cpu x4 threads ", lambda: list(ex.map(cpu, [N] * 4)))
    with ProcessPoolExecutor(4) as ex:
        timed("cpu x4 procs   ", lambda: list(ex.map(cpu, [N] * 4)))

    async def fetch(i):
        await asyncio.sleep(0.2)
        return i
    async def main():
        return await asyncio.gather(*(fetch(i) for i in range(8)))
    timed("io x8 asyncio  ", lambda: asyncio.run(main()))

    async def bad():
        time.sleep(0.2)          # blocking call inside a coroutine
        await asyncio.sleep(0)
    async def main2():
        await asyncio.gather(*(bad() for _ in range(4)))
    timed("blocking in async x4", lambda: asyncio.run(main2()))
`),
        code('text', 'Output', `io x8 serial   : 1.62s
io x8 threads  : 0.21s
cpu x4 serial  : 1.23s
cpu x4 threads : 1.36s
cpu x4 procs   : 0.73s
io x8 asyncio  : 0.22s
blocking in async x4: 0.82s`),
        callout('example', 'Reading the numbers', `Eight 0.2 s waits take 1.6 s serially and 0.2 s with threads or asyncio, so I/O overlaps. Four CPU jobs take 1.23 s serially and 1.36 s with threads: no gain, because of the GIL. Processes cut it to 0.73 s, not a quarter, because process start-up and pickling cost real time on small jobs. The last line is the FastAPI lesson: four coroutines that each block for 0.2 s took 0.82 s, which is serial. One blocking call in async code removes all the concurrency.`),
        p(`Testing: pytest finds test_ functions, uses plain assert, and gives you fixtures for setup (a yield fixture cleans up after itself) and parametrize for tables of cases. unittest.mock.patch replaces a name for the duration of a test. The classic mistake is patching where a function is defined instead of where it is looked up. If mymod does "from helpers import fetch", mymod holds its own reference named fetch, so you patch "mymod.fetch".`),
        code('python', 'Patch where the name is used (run with pytest 9)', String.raw`
# helpers.py
def fetch(name): return {"temp": 21}

# mymod.py
from helpers import fetch
def report():
    return f"temp={fetch('oven-1')['temp']}"

# test_demo.py
from unittest.mock import patch
import pytest, mymod

def test_patch_where_used():
    with patch("mymod.fetch", return_value={"temp": 99}) as m:
        assert mymod.report() == "temp=99"
        m.assert_called_once_with("oven-1")

def test_patching_the_source_misses():
    with patch("helpers.fetch", return_value={"temp": 99}):
        assert mymod.report() == "temp=21"      # still the real function

@pytest.mark.parametrize("a,b,expected", [(1, 2, 3), (2, 2, 4)])
def test_add(a, b, expected):
    assert a + b == expected
`),
        code('text', 'Output of pytest -q', `....                                                                     [100%]
4 passed in 0.05s`),
        callout('practice', 'Tie it to your work', `ChefPulse wraps its blocking model training and its database calls in asyncio.to_thread (app/main.py and app/api/predictions.py), which is exactly the cure for the last timing line above. Say that: you kept the event loop free by moving blocking work to worker threads, and you know threads are the right tool because the work waits on I/O, while CPU-bound training would need a process.`),
        { type: 'terms', items: [
          { term: 'GIL', meaning: 'A CPython lock allowing one thread to run Python bytecode at a time; released during I/O.' },
          { term: 'MRO', meaning: 'Method resolution order, the linear order Python searches classes for an attribute; super() follows it.' },
          { term: 'Hashable', meaning: 'An object with a stable hash and an equality check, so it can be a dict key or set member.' },
          { term: 'Closure', meaning: 'A function plus references to the variables of the scope that created it.' },
          { term: 'Late binding', meaning: 'A closure reads a variable when it runs, not when it was defined, so loop variables surprise you.' },
        ] },
      ],
    },
    {
      id: 'ts-types',
      title: 'Part 2, TypeScript and JavaScript (1 of 3): the type system you will be asked about',
      blocks: [
        p(`TypeScript is JavaScript plus a static type checker. The types are erased when the code compiles, so nothing you write in a type exists at runtime. That single fact answers many interview questions: why a cast does not validate anything, why you cannot check "x instanceof SomeInterface", and why you still need runtime validation at the edge of your API.`),
        p(`type and interface both describe object shapes. Interfaces can be extended and merged by declaring them twice (declaration merging); type aliases can also name unions, tuples and mapped types, which interfaces cannot. The rule of thumb used by most teams: interface for the public shape of an object that others may extend, type for everything else, and be consistent. Interviewers care more that you know the difference than which you pick.`),
        p(`A union (A | B) says a value is one of several types. You may only use what all members share until you narrow. Narrowing is the compiler following your checks: typeof, truthiness, equality, the in operator, instanceof, and a shared literal field. The TypeScript handbook calls the last one a discriminated union and recommends ending a switch with an assignment to never, so adding a new member without handling it becomes a compile error.`),
        code('typescript', 'Discriminated union with exhaustiveness check, unknown narrowing and a generic constraint (run with tsx)', String.raw`
type Shape =
  | { kind: 'circle'; r: number }
  | { kind: 'rect'; w: number; h: number }

function area(s: Shape): number {
  switch (s.kind) {
    case 'circle': return Math.PI * s.r ** 2
    case 'rect': return s.w * s.h
    default: {
      const _never: never = s     // compile error if a new kind is added
      return _never
    }
  }
}
console.log(area({ kind: 'rect', w: 2, h: 3 }))

function parse(input: unknown): string {
  if (typeof input === 'string') return input.toUpperCase()
  if (Array.isArray(input)) return input.join(',')
  throw new Error('unsupported')
}
console.log(parse('abc'), parse([1, 2]))

function pluck<T, K extends keyof T>(obj: T, key: K): T[K] { return obj[key] }
console.log(pluck({ id: 1, name: 'x' }, 'name'))
`),
        code('text', 'Output', `6
ABC 1,2
x`),
        p(`any switches the checker off for that value and spreads silently. unknown is the safe counterpart: you can assign anything to it, but you must narrow before you use it. Prefer unknown for data that comes from outside (JSON, caught errors, third-party calls). never is the type of values that cannot exist: a function that always throws, or what is left after exhausting a union. Generics let one function or type work over many types while keeping the relationship: pluck returns the type of the property you asked for, not "any". Use extends to constrain what a type parameter may be.`),
        p(`Utility types transform types, and you should be able to name six: Partial makes every field optional, Required the reverse, Pick selects fields, Omit removes fields, Record builds an object type from a key type and a value type, and ReturnType and Awaited extract function results. readonly stops assignment to a property at compile time; Readonly of T applies it to every property; "as const" freezes a literal into its narrowest readonly type, which is how you derive a union from an array.`),
        code('typescript', 'Utility types and as const (compiles under strict; the errors below come from a real tsc run)', String.raw`
interface User { readonly id: number; name: string; email?: string }

type Patch = Partial<Pick<User, 'name' | 'email'>>   // update payload
type Public = Omit<User, 'email'>
type Lookup = Record<string, User>

const roles = ['admin', 'user'] as const
type Role = (typeof roles)[number]                   // 'admin' | 'user'

function getUser(): Promise<User> { return Promise.resolve({ id: 1, name: 'a' }) }
type Resolved = Awaited<ReturnType<typeof getUser>>  // User
`),
        code('text', 'Seven mistakes and what tsc says (npx tsc, TypeScript 5.9, strict on)', `err.ts(2,37): error TS2353: Object literal may only specify known properties, and 'extra' does not exist in type 'User'.
err.ts(3,3): error TS2540: Cannot assign to 'id' because it is a read-only property.
err.ts(4,49): error TS18047: 'x' is possibly 'null'.
err.ts(6,1): error TS18046: 'v' is of type 'unknown'.
err.ts(8,7): error TS2339: Property 'push' does not exist on type 'readonly ["admin", "user"]'.
err.ts(10,7): error TS2322: Type 'number | undefined' is not assignable to type 'number'.
err.ts(11,23): error TS2834: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Consider adding an extension to the import path.`),
        table('Enum or union', ['Choice', 'What you get', 'When to pick it'], [
          ['String union: "a" | "b"', 'Zero runtime code, works with as const arrays, erased on compile', 'The default for most code'],
          ['enum Color { Red }', 'A real runtime object, emitted JavaScript, reverse mapping for numeric enums', 'When you need to iterate or pass the object at runtime, or match a codebase that uses them'],
          ['const object plus as const', 'A runtime object and a derived union type', 'When you need both the values at runtime and the type'],
        ]),
      ],
    },
    {
      id: 'ts-runtime',
      title: 'Part 2, TypeScript and JavaScript (2 of 3): the event loop, promises, this and the JavaScript gotchas',
      blocks: [
        p(`JavaScript runs your code on one thread. A call stack executes synchronous code; when it empties, the event loop picks the next queued job. Microtasks (promise callbacks, queueMicrotask) run to completion before the loop moves on, and in Node, process.nextTick callbacks run before promise microtasks in a CommonJS file. Timers and I/O callbacks are macrotasks scheduled by the loop phases. The practical rule: synchronous code always finishes first, then nextTick, then promises, then timers and immediates.`),
        code('typescript', 'Ordering in a CommonJS file (run with node loop.cjs)', String.raw`
console.log('1 sync')
setTimeout(() => console.log('5 timeout'), 0)
setImmediate(() => console.log('6 immediate'))
process.nextTick(() => console.log('3 nextTick'))
Promise.resolve().then(() => console.log('4 promise'))
console.log('2 sync')
`),
        code('text', 'Output (CommonJS). From the main module the order of timeout and immediate is not guaranteed; this was the result each of three runs', `1 sync
2 sync
3 nextTick
4 promise
5 timeout
6 immediate`),
        callout('warning', 'The ESM surprise', `Run the same lines as an ES module (package.json with "type": "module") and the promise callback printed before nextTick when tested with Node 20, because an ES module body itself runs inside a promise job. The Node documentation also says that setTimeout and setImmediate called from the main module have a non-deterministic order; inside an I/O callback setImmediate always goes first. Say "usually" about the 5-before-6 order and you will not be caught out.`),
        p(`A promise is an object for a value that is not ready yet: pending, then fulfilled or rejected. async functions always return a promise, and await pauses only that function, not the thread. Four combinators come up in every interview. Promise.all rejects as soon as one input rejects. Promise.allSettled waits for all and reports each outcome. Promise.race settles with the first to settle. Promise.any fulfils with the first success. Running independent awaits one after another instead of with Promise.all is the most common performance bug in beginner async code.`),
        code('typescript', 'Combinators (run with tsx)', String.raw`
import { setTimeout as sleep } from 'node:timers/promises'

async function main() {
  const results = await Promise.allSettled([
    Promise.resolve(1),
    Promise.reject(new Error('boom')),
    sleep(10).then(() => 3),
  ])
  console.log(results.map((r) => r.status))
  console.log(await Promise.race([sleep(30).then(() => 'slow'), sleep(5).then(() => 'fast')]))
  try { await Promise.all([sleep(5), Promise.reject(new Error('first failure'))]) }
  catch (e) { console.log((e as Error).message) }
}
main()
`),
        code('text', 'Output', `[ 'fulfilled', 'rejected', 'fulfilled' ]
fast
first failure`),
        p(`this depends on how a function is called, not where it is written. A method called as obj.method() gets obj; the same function detached and called alone gets undefined in strict mode, which modules and classes always use. Arrow functions have no this of their own; they use the one from where they were written, which is why they are the fix for callbacks inside class methods. bind, call and apply set this explicitly.`),
        code('typescript', 'Losing this, and the coercion questions (run)', String.raw`
const obj = { name: 'o', regular() { if (this === undefined) return 'lost'; return this.name } }
const detached = obj.regular
console.log(obj.regular(), detached())

const pick = (n: number | null) => [n || 'd', n ?? 'd']
console.log(typeof null, 0.1 + 0.2, '5' + 2, 0 === -0, [10, 9, 1].sort().join(), pick(0))
`),
        code('text', 'Output', `o lost
object 0.30000000000000004 52 true 1,10,9 [ 'd', 0 ]`),
        list([
          `typeof null is "object", a historical quirk. Test for null explicitly.`,
          `== coerces types and === does not. Use === everywhere; the one common exception is x == null to match both null and undefined.`,
          `0.1 + 0.2 is not 0.3 in any language that uses IEEE 754 doubles. Compare money in integer cents.`,
          `sort() with no comparator sorts as strings, so [10, 9, 1] becomes 1,10,9. Pass (a, b) => a - b for numbers.`,
          `The or operator falls through on any falsy value, including 0 and the empty string; the nullish operator (two question marks) falls through only on null and undefined. Use the nullish one for defaults.`,
          `var is function-scoped and hoisted; let and const are block-scoped. Use const by default.`,
        ]),
      ],
    },
    {
      id: 'ts-modules-validation',
      title: 'Part 2, TypeScript and JavaScript (3 of 3): modules, tsconfig essentials and runtime validation with Zod',
      blocks: [
        p(`Node has two module systems. CommonJS uses require and module.exports and loads synchronously; ES modules use import and export, are statically analysable, and support top-level await. A .js file is ESM when the nearest package.json has "type": "module", and CommonJS otherwise; .mjs and .cjs force one or the other. The TypeScript module setting must match what Node will do with the emitted file: "module": "NodeNext" with "moduleResolution": "NodeNext" follows Node's rules, including the requirement that relative imports in ESM carry the file extension (write ./local.js even though the source is ./local.ts).`),
        table('tsconfig options worth knowing by heart', ['Option', 'What it does', 'Note'], [
          ['strict', 'Turns on the strict family: strictNullChecks, noImplicitAny and others', 'AstriX has it on; always start with it'],
          ['target', 'The JavaScript version emitted', 'ES2022 is a safe baseline for Node 20'],
          ['module / moduleResolution', 'Output module format and how imports are resolved', 'NodeNext for modern Node; AstriX still emits commonjs'],
          ['noUncheckedIndexedAccess', 'arr[i] becomes T | undefined', 'Not part of strict; catches real bugs'],
          ['skipLibCheck', 'Skips type-checking of .d.ts files', 'Speeds up builds; hides errors in dependencies'],
          ['esModuleInterop', 'Lets you default-import CommonJS modules', 'Why "import express from express" works'],
        ]),
        callout('example', 'In AstriX', `The AstriX backend (astrix/backend/tsconfig.json) has "strict": true and "module": "commonjs", and the code uses plain import syntax that tsc compiles to require. That is a legitimate setup for an Express 4 service on Node. If an interviewer asks about ESM, say you chose the CommonJS output because every dependency you used worked with it, you know the NodeNext alternative, and that the extension rule is the main migration cost.`),
        p(`Types are erased, so request bodies need a runtime check. Zod defines a schema once and gives you both the validator and the inferred type, so the two cannot drift. safeParse returns a result object instead of throwing, trim and coerce transform inputs, and an enum with a default replaces a hand-written check. Put the schema at the boundary and trust the data after it.`),
        code('typescript', 'A Zod schema as the single source of truth (run with Zod 4.6)', String.raw`
import { z } from 'zod'

const CreateTask = z.object({
  title: z.string().trim().min(1).max(80),
  dueDate: z.coerce.date().optional(),
  priority: z.enum(['low', 'high']).default('low'),
})
type CreateTask = z.infer<typeof CreateTask>

const ok = CreateTask.safeParse({ title: '  Write spec ', dueDate: '2026-01-02' })
console.log(ok.success && ok.data)
const bad = CreateTask.safeParse({ title: '', priority: 'urgent' })
if (!bad.success) console.log(bad.error.issues.map((i) => [i.path.join('.'), i.code]))
`),
        code('text', 'Output', `{
  title: 'Write spec',
  dueDate: 2026-01-02T00:00:00.000Z,
  priority: 'low'
}
[ [ 'title', 'too_small' ], [ 'priority', 'invalid_value' ] ]`),
        { type: 'terms', items: [
          { term: 'Type erasure', meaning: 'Types exist only at compile time; the emitted JavaScript has none, so they cannot validate input.' },
          { term: 'Discriminated union', meaning: 'A union whose members share a literal field, such as kind, that lets the compiler narrow each case.' },
          { term: 'Microtask', meaning: 'A promise callback queued to run as soon as the current code finishes, before the next timer or I/O callback.' },
          { term: 'NodeNext', meaning: 'A TypeScript module setting that follows Node rules for ESM and CommonJS, including explicit file extensions.' },
        ] },
        p(`Three more type-level tools appear in "read this and explain it" questions. A conditional type picks a type by a test: T extends U then X else Y, and infer captures a part of the matched type. A mapped type builds a new object type by looping over keys: the modifiers readonly and the optional marker can be added or removed with a plus or minus sign. An abstract class cannot be instantiated and can declare methods that subclasses must implement; it is one of the few TypeScript features that exists at runtime as well as in types.`),
        code('typescript', 'Conditional, mapped and abstract (run with tsx; compiles under strict)', String.raw`
type ElementOf<T> = T extends (infer U)[] ? U : T
type A = ElementOf<string[]>      // string
type B = ElementOf<number>        // number, the false branch

type Getters<T> = { [K in keyof T]: () => T[K] }
type Mutable<T> = { -readonly [K in keyof T]: T[K] }
interface Cfg { readonly port: number; host: string }
const g: Getters<Cfg> = { port: () => 3000, host: () => 'localhost' }
const m: Mutable<Cfg> = { port: 1, host: 'h' }
m.port = 2                        // allowed: readonly was stripped
const a: A = 'x'
const b: B = 1
console.log(a, b, g.port(), g.host(), m.port)

abstract class Repo<T> {
  abstract find(id: number): T | undefined
  describe() { return 'repo with ' + this.constructor.name }
}
class MemRepo extends Repo<string> {
  find(id: number) {
    if (id === 1) return 'one'
    return undefined
  }
}
console.log(new MemRepo().describe(), new MemRepo().find(1))
// new Repo<string>()   -> error TS2511: Cannot create an instance of an abstract class.
`),
        code('text', 'Output', `x 1 3000 localhost 2
repo with MemRepo one`),
      ],
    },
    {
      id: 'fastapi-routing-pydantic',
      title: 'Part 3, FastAPI and Pydantic (1 of 3): routing, request parts and Pydantic v2 models',
      blocks: [
        p(`FastAPI is a thin layer over Starlette (the ASGI toolkit) and Pydantic (validation). You write a function, annotate its parameters, and FastAPI builds the request parsing, the validation, the error response and the OpenAPI docs from those annotations. Where a parameter comes from is decided by its declaration: a name that appears in the path template is a path parameter; a simple type that does not is a query parameter; a Pydantic model is the JSON body; Header, Cookie, Form and File say what they say.`),
        p(`Pydantic v2 models validate and coerce on construction. The string "5" for an int field becomes 5 in the default lax mode; "abc" raises ValidationError, which FastAPI turns into a 422 response with a list of errors, each with a loc (where), a type and a msg. Field adds constraints (min_length, gt, le), model_config sets model-wide behaviour such as stripping whitespace, and @field_validator adds custom rules. The Pydantic docs describe four validator modes: after (the default, runs once Pydantic has parsed the value), before, plain and wrap. A field validator is written as a classmethod. In v2 you call model_dump() and model_validate(), not the v1 dict() and parse_obj().`),
        code('python', 'A small app: model, validator, dependency, custom error handler, background task, stream and WebSocket (run with FastAPI 0.168, Pydantic 2.14)', String.raw`
# app.py
import asyncio, time
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import BackgroundTasks, Depends, FastAPI, Query, Request, WebSocket
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator


class Db:
    def __init__(self): self.rows: dict[int, dict] = {}


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.db = Db()          # startup
    yield
    # shutdown work goes here


app = FastAPI(lifespan=lifespan)


def get_db(request: Request) -> Db:
    return request.app.state.db

DbDep = Annotated[Db, Depends(get_db)]       # reusable, typed dependency


class RecipeIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=2, max_length=40)
    weight_kg: float = Field(gt=0, le=50)

    @field_validator("name")
    @classmethod
    def no_shouting(cls, v: str) -> str:
        if v.isupper():
            raise ValueError("do not shout")
        return v


class RecipeOut(BaseModel):
    id: int
    name: str


class NotFound(Exception):
    def __init__(self, id: int): self.id = id


@app.exception_handler(NotFound)
async def not_found_handler(request: Request, exc: NotFound):
    return JSONResponse(status_code=404, content={"detail": f"recipe {exc.id} not found"})


@app.post("/recipes", response_model=RecipeOut, status_code=201)
def create(body: RecipeIn, db: DbDep, tasks: BackgroundTasks):
    id = len(db.rows) + 1
    db.rows[id] = body.model_dump() | {"id": id}
    tasks.add_task(print, f"audit: created {id}")     # runs after the response is sent
    return db.rows[id]


@app.get("/recipes/{recipe_id}", response_model=RecipeOut)
def read(recipe_id: int, db: DbDep, verbose: bool = False):
    if recipe_id not in db.rows:
        raise NotFound(recipe_id)
    return db.rows[recipe_id]


@app.get("/recipes")
def listing(db: DbDep, limit: Annotated[int, Query(ge=1, le=100)] = 10):
    return list(db.rows.values())[:limit]


@app.get("/stream")
async def stream():
    async def gen():
        for i in range(3):
            yield f"chunk {i}\n"
            await asyncio.sleep(0.01)
    return StreamingResponse(gen(), media_type="text/plain")


@app.websocket("/ws")
async def ws(socket: WebSocket):
    await socket.accept()
    msg = await socket.receive_text()
    await socket.send_text(f"echo {msg}")
    await socket.close()


@app.get("/slow-async")
async def slow_async():
    time.sleep(0.2)      # blocks the event loop
    return {"ok": True}


@app.get("/slow-sync")
def slow_sync():
    time.sleep(0.2)      # runs in the thread pool
    return {"ok": True}
`),
        p(`Three details in that file are worth saying out loud. response_model=RecipeOut filters the output: the stored row also holds weight_kg, and the response omits it, which is how you avoid leaking internal fields. status_code=201 sets the success code. And the background task runs after the response has been sent, in the same process; it is for small follow-ups such as an audit log line, not for work you cannot afford to lose.`),
        code('python', 'test_app.py: exercise the routes (run with pytest -s)', String.raw`
from fastapi.testclient import TestClient
from app import app

def test_flow():
    with TestClient(app) as c:          # the with-block runs lifespan startup and shutdown
        r = c.post("/recipes", json={"name": "  Roast ", "weight_kg": 2})
        print(r.status_code, r.json())
        print(c.get("/recipes/1").json(), c.get("/recipes/9").status_code, c.get("/recipes/9").json())
        r = c.post("/recipes", json={"name": "X", "weight_kg": -1})
        print(r.status_code, [(e["loc"], e["type"]) for e in r.json()["detail"]])
        r = c.post("/recipes", json={"name": "LOUD", "weight_kg": 1})
        print(r.status_code, r.json()["detail"][0]["msg"])
        print(c.get("/recipes?limit=0").status_code, c.get("/stream").text.split())
        with c.websocket_connect("/ws") as w:
            w.send_text("hi"); print(w.receive_text())
`),
        code('text', 'Output', `audit: created 1
201 {'id': 1, 'name': 'Roast'}
{'id': 1, 'name': 'Roast'} 404 {'detail': 'recipe 9 not found'}
422 [(['body', 'name'], 'string_too_short'), (['body', 'weight_kg'], 'greater_than')]
422 Value error, do not shout
422 ['chunk', '0', 'chunk', '1', 'chunk', '2']
echo hi`),
        table('Status codes FastAPI sets for you', ['Situation', 'Code', 'Where it comes from'], [
          ['Body or parameters fail validation', '422', 'RequestValidationError raised by FastAPI'],
          ['You raise HTTPException(404)', '404', 'The default HTTPException handler'],
          ['Success with status_code=201 on the decorator', '201', 'The route declaration'],
          ['Unhandled exception in your code', '500', 'Starlette server error middleware'],
        ]),
      ],
    },
    {
      id: 'fastapi-deps-async',
      title: 'Part 3, FastAPI and Pydantic (2 of 3): dependency injection, async versus sync, and the thread pool',
      blocks: [
        p(`Depends declares something the endpoint needs: a database session, the current user, a settings object. FastAPI calls the dependency for each request, caches the result within that request, and passes it in. A dependency can itself depend on others, which builds a tree. A dependency that uses yield runs its setup before the endpoint and its cleanup after, which is the pattern for a database session that must be closed. Annotated[Db, Depends(get_db)] packs the type and the dependency into one alias you can reuse, so the same parameter is not re-declared on every route.`),
        p(`Dependencies also make tests small. app.dependency_overrides maps a dependency function to a replacement, so a test can swap the real database for a fake without patching anything. ChefPulse does exactly this in backend/tests/conftest.py: it overrides get_session with a test-database session and clears the overrides afterwards.`),
        code('python', 'Override a dependency in a test (run)', String.raw`
from app import app, get_db, Db
from fastapi.testclient import TestClient

def test_override():
    fake = Db(); fake.rows[7] = {"id": 7, "name": "fake"}
    app.dependency_overrides[get_db] = lambda: fake
    try:
        with TestClient(app) as c:
            print(c.get("/recipes/7").json())
    finally:
        app.dependency_overrides.clear()     # never leave an override behind
`),
        code('text', 'Output', `{'id': 7, 'name': 'fake'}`),
        p(`The question you will be asked most often is async def versus def. The FastAPI documentation says a plain def path operation is run in an external threadpool that is then awaited, so it does not block the server, while an async def path operation runs directly on the event loop and should only await things. The rule of thumb that follows: if the endpoint calls a blocking library (a synchronous database driver, requests, time.sleep, a heavy computation), declare it with def; if every slow call inside it can be awaited, declare it with async def. The docs add that when you are not sure, plain def is the safe choice, and that dependencies follow the same rule.`),
        code('python', 'Eight concurrent requests to a blocking endpoint, declared both ways (run through TestClient; indicative, not a load test)', String.raw`
import time
from concurrent.futures import ThreadPoolExecutor
from fastapi.testclient import TestClient
from app import app

def test_threadpool():
    with TestClient(app) as c:
        for path in ("/slow-async", "/slow-sync"):
            t = time.perf_counter()
            with ThreadPoolExecutor(8) as ex:
                list(ex.map(lambda _: c.get(path), range(8)))
            print(path, f"{time.perf_counter() - t:.2f}s for 8 concurrent")
`),
        code('text', 'Output', `/slow-async 1.68s for 8 concurrent
/slow-sync 0.23s for 8 concurrent`),
        callout('practice', 'Your ChefPulse answer', `ChefPulse declares create_prediction as async def and moves its blocking pieces into worker threads with asyncio.to_thread, for the recipe lookup, the persistence step and the model load at start-up (app/api/predictions.py, app/main.py). Say it that way: the endpoint needs to await the agent and the cache, so it is async, and every synchronous SQLAlchemy call is pushed to a thread, because a blocking call inside async def would freeze all concurrent requests, as the timing above shows.`),
        table('FastAPI and Express side by side', ['Concern', 'FastAPI', 'Express'], [
          ['Validation', 'Pydantic model in the signature, automatic 422', 'You call Zod or similar in a middleware or handler'],
          ['Docs', 'OpenAPI and Swagger UI generated from the code', 'Written by hand or with swagger-jsdoc (AstriX uses swagger-ui-express)'],
          ['Dependency injection', 'Depends, with overrides for tests', 'None built in; middleware sets req.user, or you pass an app factory'],
          ['Concurrency model', 'Event loop plus a thread pool for def endpoints', 'One thread event loop; blocking code blocks everything'],
          ['Error handling', 'exception_handler per exception class', 'Four-argument error middleware at the end of the chain'],
          ['Test client', 'TestClient in process', 'supertest with an app factory'],
        ]),
        p(`Two dependencies-and-headers examples show how little code a header-driven feature takes. Header(...) reads a request header, and the underscore in the Python name maps to a hyphen on the wire. An idempotency key makes a retried POST safe: the first request does the work and stores the result under the key, a repeat with the same key returns the stored result and does not repeat the work. A real version stores the key in Redis or a table with a unique constraint, with an expiry.`),
        code('python', 'Idempotency key and keyset pagination (run through TestClient)', String.raw`
from typing import Annotated
from fastapi import FastAPI, Header, Response

app = FastAPI()

SEEN: dict[str, dict] = {}
@app.post("/orders", status_code=201)
def create_order(response: Response, idempotency_key: Annotated[str, Header()]):
    if idempotency_key in SEEN:
        response.headers["idempotent-replay"] = "true"
        return SEEN[idempotency_key]
    order = {"order_id": len(SEEN) + 1}
    SEEN[idempotency_key] = order
    return order

ITEMS = [{"id": i, "due": f"2026-01-{(i % 5) + 1:02d}"} for i in range(1, 11)]
ORDERED = sorted(ITEMS, key=lambda r: (r["due"], r["id"]))

@app.get("/items")
def items(limit: int = 4, after_due: str | None = None, after_id: int | None = None):
    rows = ORDERED
    if after_due is not None and after_id is not None:
        rows = [r for r in rows if (r["due"], r["id"]) > (after_due, after_id)]
    page = rows[:limit]
    cursor = {"after_due": page[-1]["due"], "after_id": page[-1]["id"]} if len(page) == limit else None
    return {"items": [r["id"] for r in page], "next": cursor}
`),
        code('text', 'Output', `first page : {'items': [5, 10, 1, 6], 'next': {'after_due': '2026-01-02', 'after_id': 6}}
second page: {'items': [2, 7, 3, 8], 'next': {'after_due': '2026-01-04', 'after_id': 8}}
POST twice with Idempotency-Key k1: 201 {'order_id': 1} then {'order_id': 1}, header idempotent-replay: true`),
      ],
    },
    {
      id: 'fastapi-lifecycle-ops',
      title: 'Part 3, FastAPI and Pydantic (3 of 3): lifespan, auth, rate limits and running it',
      blocks: [
        p(`The lifespan context manager is the modern replacement for on_event startup and shutdown hooks. Code before yield runs once when the server starts (open a connection pool, load a model, attach Redis); code after yield runs on shutdown. Put shared resources on app.state and hand them out through a dependency. ChefPulse's lifespan creates the tables, configures tracing, attaches Redis if a URL is set, and loads the ML model in a thread so the first request does not pay for training.`),
        p(`Authentication in FastAPI is a dependency. ChefPulse has an optional API-key check in app/core/auth.py: a function that reads the X-API-Key header and compares it with the configured keys using hmac.compare_digest, which takes the same time whether the first or the last character differs, so response time does not leak the key. When no keys are configured the check is off, which is convenient for local development and is exactly the thing to flag as a production risk if asked. For user login you would use OAuth2PasswordBearer or a JWT dependency that returns the current user.`),
        code('python', 'An API-key dependency in the style of ChefPulse (not run; the real file is app/core/auth.py)', String.raw`
import hmac
from fastapi import Depends, FastAPI, Header, HTTPException

KEYS = ["k1-example", "k2-example"]     # in real code: from settings, never committed

async def require_api_key(x_api_key: str | None = Header(default=None)) -> None:
    if not x_api_key or not any(hmac.compare_digest(x_api_key, k) for k in KEYS):
        raise HTTPException(status_code=401, detail="invalid or missing API key")

app = FastAPI()

@app.get("/private", dependencies=[Depends(require_api_key)])
def private():
    return {"ok": True}
`),
        p(`Rate limiting in ChefPulse uses slowapi: a Limiter keyed by client IP, attached to app.state, with a 30 per minute decorator on the prediction route and a handler that returns 429. The limiter is in memory per process, so with several workers each has its own counter; a Redis backend fixes that. AstriX solved the same problem on the Express side with express-rate-limit and a Redis store, covered in the Redis part below.`),
        { type: 'terms', items: [
          { term: 'ASGI', meaning: 'The async Python web interface that Starlette, FastAPI and uvicorn implement; the successor to WSGI.' },
          { term: 'Dependency injection', meaning: 'Declaring what a function needs and letting the framework build and pass it in, which also makes it replaceable in tests.' },
          { term: 'Lifespan', meaning: 'A context manager whose code before yield runs at start-up and after yield at shutdown.' },
          { term: 'Thread pool', meaning: 'A fixed set of worker threads where FastAPI runs plain def endpoints so they do not block the event loop.' },
          { term: 'response_model', meaning: 'The Pydantic type the response is validated and filtered through before it is sent.' },
        ] },
        p(`Middleware wraps every request. In FastAPI you register it with the http decorator, and call_next runs the rest of the stack. The example below gives every request an id (taken from an incoming x-request-id header or generated), stores it in a ContextVar so any code running in that request can read it, writes JSON log lines that include it, and echoes it in the response header. A ContextVar is the right tool here because each request runs in its own asyncio context; a global variable would mix up concurrent requests.`),
        code('python', 'main.py, part 1: request-id middleware with JSON logs (run with FastAPI 0.168)', String.raw`
import json, logging, time, uuid
from contextvars import ContextVar
from fastapi import FastAPI, Request

request_id: ContextVar[str] = ContextVar("request_id", default="-")

class JsonFormatter(logging.Formatter):
    def format(self, record):
        return json.dumps({"level": record.levelname, "msg": record.getMessage(), "request_id": request_id.get()})

handler = logging.StreamHandler()
handler.setFormatter(JsonFormatter())
log = logging.getLogger("api")
log.addHandler(handler)
log.setLevel(logging.INFO)

app = FastAPI()

@app.middleware("http")
async def add_request_id(request: Request, call_next):
    rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:8]
    token = request_id.set(rid)
    start = time.perf_counter()
    response = await call_next(request)
    response.headers["x-request-id"] = rid
    log.info(f"{request.method} {request.url.path} {response.status_code} {(time.perf_counter() - start) * 1000:.0f}ms")
    request_id.reset(token)
    return response
`),
        code('text', 'Log lines from the test run in the next section (one per request)', `{"level": "INFO", "msg": "POST /files/ 401 4ms", "request_id": "bd51aea6"}
{"level": "INFO", "msg": "POST /files/ 200 4ms", "request_id": "8f3598d8"}
{"level": "INFO", "msg": "GET /items 200 1ms", "request_id": "3e8338e8"}`),
        p(`Order matters with middleware: the last one added is the outermost, so it sees the request first and the response last. Put request ids and logging outside, authentication and rate limiting inside them, and CORS outside anything that can return an error response, or the browser will report a CORS failure instead of the real error.`),
      ],
    },
    {
      id: 'python-odds-fastapi-structure',
      title: 'Python odds and ends and FastAPI structure: parameters, slots, tasks, monkeypatch, packaging, routers and uploads',
      blocks: [
        p(`Syntax questions often target the corners. In a signature, a slash ends the positional-only parameters, a bare star starts the keyword-only ones, and anything between can be passed either way. Positional-only is how built-ins such as len behave, and it lets a library rename a parameter without breaking callers. __slots__ replaces the per-instance dictionary with fixed storage: smaller objects, faster attribute access, and an AttributeError if you try to add an attribute that is not listed. yield from hands control to a sub-generator and returns its return value, which is how generators were composed before async.`),
        code('python', 'Positional-only, keyword-only, __slots__ and yield from (run on Python 3.12)', String.raw`
def f(a, b, /, c, *, d):
    return (a, b, c, d)
print(f(1, 2, 3, d=4), f(1, 2, c=3, d=4))
for bad in (lambda: f(a=1, b=2, c=3, d=4), lambda: f(1, 2, 3, 4)):
    try: bad()
    except TypeError as e: print("TypeError:", e)

class Plain:
    def __init__(self): self.x = 1
class Slim:
    __slots__ = ("x",)
    def __init__(self): self.x = 1
p, s = Plain(), Slim()
p.extra = 1
try: s.extra = 1
except AttributeError as e: print("AttributeError:", e)
print(hasattr(p, "__dict__"), hasattr(s, "__dict__"))

def inner():
    yield 1
    yield 2
    return "inner done"
def outer():
    result = yield from inner()
    yield result
print(list(outer()))
`),
        code('text', 'Output', `(1, 2, 3, 4) (1, 2, 3, 4)
TypeError: f() got some positional-only arguments passed as keyword arguments: 'a, b'
TypeError: f() takes 3 positional arguments but 4 were given
AttributeError: 'Slim' object has no attribute 'extra'
True False
[1, 2, 'inner done']`),
        p(`asyncio.create_task schedules a coroutine to start running right away and returns a Task; a bare await runs one coroutine at a time. asyncio.gather waits for many. A Semaphore caps how many run at once, which is how you stay under an API's rate limit or a database's connection limit. A task can be cancelled, and the cancellation arrives as CancelledError at its next await. Keep a reference to every task you create, because the event loop holds only a weak reference and a forgotten task can be garbage collected mid-flight.`),
        code('python', 'create_task, Semaphore and cancel (run)', String.raw`
import asyncio, time

async def job(i, sem):
    async with sem:
        await asyncio.sleep(0.1)
        return i

async def main():
    sem = asyncio.Semaphore(2)
    t0 = time.perf_counter()
    tasks = [asyncio.create_task(job(i, sem)) for i in range(6)]
    res = await asyncio.gather(*tasks)
    print(res, f"{time.perf_counter() - t0:.1f}s with 2 at a time")
    t = asyncio.create_task(asyncio.sleep(10))
    await asyncio.sleep(0)
    t.cancel()
    try: await t
    except asyncio.CancelledError: print("cancelled")
asyncio.run(main())
`),
        code('text', 'Output', `[0, 1, 2, 3, 4, 5] 0.3s with 2 at a time
cancelled`),
        p(`pytest's monkeypatch fixture is the lighter alternative to unittest.mock.patch for environment variables and attributes. It undoes every change when the test ends, so tests cannot leak into each other. setenv, setattr and delattr cover most needs. As with patch, set the attribute on the module where the code under test looks it up.`),
        code('python', 'monkeypatch (run with pytest 9)', String.raw`
# config_mod.py
import os, time
def url(): return os.environ["API_URL"]
def stamp(): return time.time()

# test_mp.py
import os, config_mod

def test_env(monkeypatch):
    monkeypatch.setenv("API_URL", "http://test")
    assert config_mod.url() == "http://test"

def test_attr(monkeypatch):
    monkeypatch.setattr(config_mod.time, "time", lambda: 42.0)
    assert config_mod.stamp() == 42.0

def test_env_restored():
    assert "API_URL" not in os.environ        # the first test left nothing behind
`),
        code('text', 'Output', `...                                                                      [100%]
3 passed in 0.02s`),
        p(`Packaging in practice. A project with a pyproject.toml and a src layout (src/mytool/) installs in editable mode with pip install -e . : the installed package points at your working tree, so edits take effect without reinstalling. A [project.scripts] entry creates a command. Keeping code under src/ stops tests from importing the working directory by accident, so they test the installed package. A namespace package is a directory without an __init__.py: several directories on the path can contribute to the same package name, which plugin systems use.`),
        code('bash', 'Editable install and a namespace package (run in a throwaway virtualenv)', `$ cat pyproject.toml
[project]
name = "mytool"
version = "0.1.0"
[project.scripts]
mytool = "mytool.cli:main"
[tool.setuptools.packages.find]
where = ["src"]

$ pip install -e .
$ mytool
hello from mytool
$ sed -i 's/hello from/edited hello from/' src/mytool/cli.py     # no reinstall
$ mytool
edited hello from mytool

$ PYTHONPATH=ns/acme_a:ns/acme_b python -c "import acme.plugins.a as a, acme.plugins.b as b, acme; print(a.NAME, b.NAME, acme.__file__, acme.__path__)"
a b None ['ns/acme_a/acme', 'ns/acme_b/acme']`),
        p(`FastAPI structure. An APIRouter groups related routes under a prefix, with shared tags and shared dependencies, and app.include_router mounts it. A large service has one router per resource (tasks, users, files) in its own module, and main.py only assembles them. OAuth2PasswordBearer is a dependency that reads the Authorization header and tells the OpenAPI docs to show an Authorize button; your own function then decides whether the token is valid. UploadFile streams a file to a spooled temporary file instead of loading it all in memory, and it needs the python-multipart package, as does any Form field. A request cannot have both a JSON body and a file; use Form fields next to the file.`),
        code('python', 'main.py, part 2: router with a shared auth dependency, Form plus UploadFile, then the test (run)', String.raw`
from typing import Annotated
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.security import OAuth2PasswordBearer

oauth2 = OAuth2PasswordBearer(tokenUrl="token")
def current_user(token: Annotated[str, Depends(oauth2)]) -> str:
    if token != "secret-token":
        raise HTTPException(status_code=401, detail="bad token", headers={"WWW-Authenticate": "Bearer"})
    return "ada"

files = APIRouter(prefix="/files", tags=["files"], dependencies=[Depends(current_user)])

@files.post("/")
async def upload(label: Annotated[str, Form()], file: Annotated[UploadFile, File()]):
    data = await file.read()
    return {"label": label, "name": file.filename, "bytes": len(data), "type": file.content_type}

app.include_router(files)

# run.py
from fastapi.testclient import TestClient
c = TestClient(app)
body = dict(data={"label": "menu"}, files={"file": ("menu.csv", b"a,b\n1,2\n", "text/csv")})
r = c.post("/files/", **body)
print(r.status_code, r.headers.get("www-authenticate"))
r = c.post("/files/", **body, headers={"Authorization": "Bearer secret-token"})
print(r.status_code, r.json(), r.headers["x-request-id"])
`),
        code('text', 'Output', `401 Bearer
200 {'label': 'menu', 'name': 'menu.csv', 'bytes': 8, 'type': 'text/csv'} 8f3598d8`),
        callout('practice', 'The answer to "how do you structure a FastAPI project"', `One router module per resource with its schemas, a dependencies module for the session and the current user, a settings class that reads the environment, and a main module that creates the app, registers middleware and error handlers and includes the routers. Tests override the dependencies. ChefPulse follows this: app/api holds one router file per area (predictions, recipes, sessions, feedback, agent) joined in router.py, with main.py as the assembly point.`),
      ],
    },
    {
      id: 'express-middleware',
      title: 'Part 4, Express and Node (1 of 3): middleware order, routers and error handlers',
      blocks: [
        p(`Express is a chain of functions. Each middleware receives req, res and next; it either ends the response or calls next() to pass control on. The order you register things is the order they run, and that is the answer to a large share of Express questions. Body parsing must come before the routes that read req.body. A router mounted with app.use('/tasks', router) is a mini application with its own middleware chain. A 404 handler goes after all routes, and the error handler goes last of all.`),
        p(`An error-handling middleware is recognised by its four parameters: err, req, res, next. Express checks the function's arity, so you must keep all four in the signature even when next is unused, as the AstriX error handler does with a comment explaining why. Calling next(err), or throwing synchronously, skips every remaining ordinary middleware and goes to the first error handler. The Express documentation states the same rule: if you pass anything to next() except the string 'route', Express treats the request as an error and skips the remaining non-error handlers.`),
        p(`Async handlers are where Express 4 and 5 differ. The Express 5 documentation says route handlers and middleware that return a promise call next(value) automatically when they reject or throw. Express 4 does not do that. The page I read describes only Express 5, so the Express 4 behaviour below comes from my own run: a rejected async handler never reaches the error middleware, the request hangs, and Node reports an unhandled rejection. AstriX is on Express 4.22 and therefore wraps every controller in an asyncHandler (src/middlewares/asyncHandler.middleware.ts) that catches the rejection and calls next(error).`),
        code('typescript', 'app.ts: a small Express 4 app with middleware order, a router, auth, validation, async wrapper and error handlers (run with tsx)', String.raw`
import express, { type NextFunction, type Request, type Response } from 'express'
import cookieParser from 'cookie-parser'
import jwt from 'jsonwebtoken'
import { z } from 'zod'

const SECRET = 'dev-only-secret'     // real code reads this from the environment

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res, next).catch(next) }

function requireAuth(req: Request, res: Response, next: NextFunction) {
  let token = req.cookies.session
  if (!token && req.headers.authorization) token = req.headers.authorization.replace('Bearer ', '')
  try {
    const claims = jwt.verify(token, SECRET, { algorithms: ['HS256'] }) as { sub: string }
    res.locals.userId = claims.sub
    next()
  } catch {
    next(new HttpError(401, 'unauthenticated'))
  }
}

const TaskBody = z.object({ title: z.string().trim().min(1) })

export function createApp() {
  const app = express()
  app.use((req, _res, next) => { console.log('logger', req.method, req.path); next() })
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())

  const tasks = express.Router()
  tasks.use(requireAuth)
  tasks.get('/', (_req, res) => res.json([]))
  tasks.post('/', (req, res) => {
    const parsed = TaskBody.safeParse(req.body)
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message)
    res.status(201).json(parsed.data)
  })
  app.use('/tasks', tasks)

  app.post('/login', (_req, res) => {
    const token = jwt.sign({ sub: 'u1' }, SECRET, { expiresIn: '15m' })
    res.cookie('session', token, { httpOnly: true, sameSite: 'lax' }).json({ ok: true })
  })
  app.get('/async-bad', async () => { throw new Error('lost in 4') })
  app.get('/async-ok', asyncHandler(async () => { throw new HttpError(418, 'teapot') }))

  app.use((_req, _res, next) => next(new HttpError(404, 'not found')))
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message })
      return
    }
    res.status(500).json({ error: 'internal' })
  })
  return app
}
`),
        code('typescript', 'app.test.ts: supertest against the app, no port opened (run)', String.raw`
import request from 'supertest'
import { createApp } from './app'

async function main() {
  const app = createApp()
  const agent = request.agent(app)
  console.log((await request(app).get('/tasks')).status)
  console.log((await request(app).get('/nope')).body)
  console.log((await request(app).get('/async-ok')).status)
  const login = await agent.post('/login')
  console.log(String(login.headers['set-cookie']).split(';').slice(1).join(';'))
  console.log((await agent.post('/tasks').send({ title: ' ' })).body)
  const r = await agent.post('/tasks').send({ title: ' Write spec ' })
  console.log(r.status, r.body)
  process.on('unhandledRejection', (e) => { console.log('unhandledRejection:', (e as Error).message); process.exit(0) })
  try { await request(app).get('/async-bad').timeout(500) } catch (e) { console.log('request hung:', (e as Error).message) }
}
main()
`),
        code('text', 'Output (the logger lines are omitted)', `401
{ error: 'not found' }
418
 Path=/; HttpOnly; SameSite=Lax
{ error: 'Too small: expected string to have >=1 characters' }
201 { title: 'Write spec' }
unhandledRejection: lost in 4`),
        callout('note', 'Pin the algorithm', `jwt.verify is called with algorithms: ['HS256']. Without a pinned list, a verifier that accepts whatever algorithm the token header names has historically allowed forged tokens (alg none, or an RSA public key reused as an HMAC secret). Always state the algorithm you issue.`),
        callout('warning', 'The usual trap', `Registering the error handler before the routes, or writing it with three parameters. In both cases Express never calls it for those errors and the client gets the default HTML error page. The second trap is sending a response twice: after res.json() the function must return, otherwise a later line can try to write again and you get "Cannot set headers after they are sent".`),
      ],
    },
    {
      id: 'express-auth-validation',
      title: 'Part 4, Express and Node (2 of 3): authentication, validation and the standard hardening set',
      blocks: [
        p(`Sessions versus tokens is the first auth question. A session stores state on the server and gives the client an opaque id in a cookie; the server can revoke it instantly. A JWT is a signed token that carries claims; the server verifies the signature and needs no lookup, but cannot revoke a token before it expires unless you add a store. Most real systems combine them: a short-lived access token (15 minutes) and a longer refresh token in an HttpOnly cookie. AstriX verifies the access token against a real Postgres and Redis session in authenticateAccessTokenService, which gives it JWT convenience and server-side revocation.`),
        p(`Where the token lives matters. A token in localStorage is readable by any script on the page, so one XSS bug steals it. An HttpOnly cookie is invisible to scripts but is sent automatically by the browser, which is what makes cross-site request forgery possible; SameSite=Lax or Strict, a CSRF token, or a custom header requirement are the defences. Hashing is one-way and for passwords (bcrypt, scrypt or argon2 with a salt); encryption is two-way and needs a key. A JWT is signed, not encrypted: anyone can read its payload, so never put secrets in it.`),
        table('The security vocabulary', ['Term', 'What it is', 'Defence'], [
          ['XSS', 'Attacker script runs in your page', 'Escape output, Content-Security-Policy, HttpOnly cookies, helmet'],
          ['CSRF', 'Another site makes the browser send your cookie to you', 'SameSite cookies, CSRF token, check Origin'],
          ['CORS', 'Browser rule about which origins may read your responses', 'Explicit origin list; it is not authentication'],
          ['SQL injection', 'Input becomes part of the SQL text', 'Parameterised queries, ORM query builders'],
          ['Rate limiting', 'Cap on requests per client and window', 'express-rate-limit with a shared Redis store'],
          ['SSRF', 'Your server is tricked into calling an internal URL', 'Allow-list outbound hosts'],
        ]),
        p(`The standard Express hardening set has four pieces, and AstriX uses all of them: helmet for security headers, cors with an explicit origin list and credentials true, express-rate-limit with a Redis store so counters are shared across instances and survive restarts (src/utils/rate-limiter.ts), and a body size limit on express.json. AstriX also sets trust proxy to 1 because it runs behind CloudFront and a load balancer; without it every request appears to come from the proxy's address, and the per-IP rate limiter would count the whole world as one client.`),
        code('typescript', 'The AstriX rate-limiter factory (from astrix/backend/src/utils/rate-limiter.ts, condensed)', String.raw`
import rateLimit, { type Options } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { redis } from "../redis/client";

export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export const createRateLimiter = (name: string, options: Partial<Options>) =>
  rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    standardHeaders: true,
    legacyHeaders: false,
    ...options,
    store: new RedisStore({
      sendCommand: (...args: string[]) => redis.call(...(args as [string, ...string[]])),
      prefix: "ratelimit:" + name + ":",
    }),
  });
`),
        p(`Validation belongs at the edge. Parse req.body, req.query and req.params with a Zod schema, answer 400 with the field messages when parsing fails, and pass typed data inward. AstriX's error handler turns a ZodError into a 400 with an errors array of field and message, and maps body-parser's entity.too.large to 413 instead of letting it fall into the generic 500 branch. Return the right code: 400 for a malformed request, 401 when not authenticated, 403 when authenticated but not allowed, 404 for a missing resource, 409 for a conflict, 422 for a well-formed request that fails semantic rules, 429 when rate limited.`),
        p(`Password hashing needs a slow, salted, memory-hard function. bcrypt, argon2 and scrypt are the usual choices. Node ships scrypt in the standard library, so this example needs no dependency. A random salt makes equal passwords hash differently, so a leaked table cannot be attacked with a lookup table, and timingSafeEqual compares without leaking where the first mismatch is.`),
        code('typescript', 'Salted scrypt hashing with the Node standard library (run with Node 20)', String.raw`
import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
const scryptAsync = promisify(scrypt)

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16)
  const key = (await scryptAsync(pw, salt, 32)) as Buffer
  return salt.toString('hex') + ':' + key.toString('hex')
}
export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [saltHex, keyHex] = stored.split(':')
  const key = (await scryptAsync(pw, Buffer.from(saltHex, 'hex'), 32)) as Buffer
  return timingSafeEqual(key, Buffer.from(keyHex, 'hex'))
}

const h = await hashPassword('correct horse')
console.log(h.length, h.split(':')[0].length)
console.log(await verifyPassword('correct horse', h), await verifyPassword('wrong', h))
console.log(h === (await hashPassword('correct horse')))
`),
        code('text', 'Output', `97 32
true false
false`),
        p(`CSRF defence in an API that uses cookies has a simple shape. Set the session cookie with SameSite=Lax or Strict so the browser does not attach it to cross-site POSTs, and require a custom header (or a double-submit token: the same random value in a cookie and in a header, which an attacker's page can send but cannot read). Both checks work because a cross-site page cannot set arbitrary headers or read your cookies. CORS does not replace this: it controls who can read responses, not who can send requests.`),
        code('typescript', 'A double-submit CSRF check as middleware (not run; compiles with the Express 4 types)', String.raw`
import type { NextFunction, Request, Response } from 'express'

export function csrfCheck(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  const cookieToken = req.cookies.csrf
  const headerToken = req.get('x-csrf-token')
  if (!cookieToken || cookieToken !== headerToken) {
    res.status(403).json({ error: 'csrf token mismatch' })
    return
  }
  next()
}
`),
        code('typescript', 'helmet and cors in practice: what the headers look like for an allowed and an unknown origin (run with supertest)', String.raw`
import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import request from 'supertest'

async function main() {
  const app = express()
  app.use(helmet())
  app.use(cors({ origin: ['https://app.example.com'], credentials: true }))
  app.get('/', (_req, res) => res.json({ ok: true }))
  const ok = await request(app).get('/').set('Origin', 'https://app.example.com')
  const other = await request(app).get('/').set('Origin', 'https://evil.example')
  for (const h of ['x-powered-by', 'x-content-type-options', 'strict-transport-security',
                   'access-control-allow-origin', 'access-control-allow-credentials']) {
    console.log(h.padEnd(34), ok.headers[h])
  }
  console.log('unknown origin, allow-origin header:', other.headers['access-control-allow-origin'])
}
main()
`),
        code('text', 'Output', `x-powered-by                       undefined
x-content-type-options             nosniff
strict-transport-security          max-age=31536000; includeSubDomains
access-control-allow-origin        https://app.example.com
access-control-allow-credentials   true
unknown origin, allow-origin header: undefined`),
      ],
    },
    {
      id: 'node-runtime-testing',
      title: 'Part 4, Express and Node (3 of 3): streams, the event loop in production, clustering and testing',
      blocks: [
        p(`A stream processes data in chunks instead of loading it all. Node has four kinds: readable, writable, duplex and transform. Streams support backpressure: when the consumer is slower than the producer, the write call returns false and the producer waits for the drain event. pipeline() from node:stream/promises connects streams and cleans up on error, which pipe() does not. Use streams for large files, uploads and proxied responses; reading a 2 GB file with readFile puts 2 GB in memory.`),
        code('typescript', 'A stream pipeline that gzips a file without loading it (not run; standard Node 20 API)', String.raw`
import { createReadStream, createWriteStream } from 'node:fs'
import { createGzip } from 'node:zlib'
import { pipeline } from 'node:stream/promises'

await pipeline(
  createReadStream('big.log'),
  createGzip(),
  createWriteStream('big.log.gz'),
)
`),
        p(`One Node process runs your JavaScript on one thread, so it uses one CPU core. To use more you run more processes: the cluster module forks workers that share a server port, worker_threads gives real threads for CPU-bound work with message passing, and in containers you normally run one process per container and scale the containers. A synchronous loop that runs for a second blocks every request on that process for a second. The same problem as a blocking call inside FastAPI's async def, with the same cure: move it off the event loop.`),
        p(`The Node event-loop documentation lists the phases in order: timers, pending callbacks, idle and prepare, poll, check, close callbacks. Two sentences are enough in an interview: timers run due setTimeout callbacks, poll collects I/O, check runs setImmediate; and between operations Node drains process.nextTick and then promise microtasks. Starving the loop with recursive nextTick calls prevents I/O from running.`),
        p(`Testing Express means building the app without listening. AstriX separates buildApp (src/app.ts, pure assembly) from index.ts (start-up and shutdown), and the comment in app.ts says why: tests can build a real, fully wired app without booting a server or needing Postgres and Redis at import time. supertest takes the app object, binds an ephemeral port itself, and lets you assert on status and body, as the example above does. request.agent keeps cookies between calls, so you can log in and then call a protected route.`),
        { type: 'terms', items: [
          { term: 'Middleware', meaning: 'A function with req, res and next that runs in registration order and either responds or calls next.' },
          { term: 'Backpressure', meaning: 'A slow consumer signalling the producer to pause so memory does not fill with buffered chunks.' },
          { term: 'supertest', meaning: 'A library that sends HTTP requests to an Express app object in process, so tests need no open port.' },
          { term: 'Trust proxy', meaning: 'An Express setting that reads the client address from forwarded headers set by a known proxy.' },
          { term: 'Graceful shutdown', meaning: 'Stopping new work, finishing in-flight requests and closing connections before the process exits.' },
        ] },
        code('typescript', 'cluster with graceful shutdown on SIGTERM (run with Node 20 as cluster.cjs)', String.raw`
const cluster = require('node:cluster')
const http = require('node:http')

if (cluster.isPrimary) {
  for (let i = 0; i < 2; i++) cluster.fork()
  cluster.on('exit', (w, code) => console.log('worker', w.id, 'exited with', code))
  setTimeout(() => {
    for (const id in cluster.workers) cluster.workers[id].process.kill('SIGTERM')
  }, 800)
} else {
  const server = http.createServer((req, res) => setTimeout(() => res.end('pid ' + process.pid + '\n'), 300))
  server.listen(0)
  let seen = 0
  server.on('request', () => { seen++ })
  process.on('SIGTERM', () => {
    console.log('worker', cluster.worker.id, 'draining, requests seen:', seen)
    server.close(() => {                       // fires once in-flight requests finish
      console.log('worker', cluster.worker.id, 'closed')
      process.exit(0)
    })
    setTimeout(() => process.exit(1), 5000).unref()   // hard stop if something hangs
  })
}
`),
        code('text', 'Output', `worker 1 draining, requests seen: 0
worker 2 draining, requests seen: 0
worker 2 closed
worker 1 closed
worker 1 exited with 0
worker 2 exited with 0`),
      ],
    },
    {
      id: 'sql-queries',
      title: 'Part 5, Postgres and SQL (1 of 5): joins, NULL, aggregation and the order a query runs in',
      blocks: [
        p(`A relational database stores rows in tables and answers declarative questions: you say what you want, and the planner decides how. A SELECT is written in one order and logically evaluated in another: FROM and JOIN, then WHERE, then GROUP BY, then HAVING, then the SELECT list (and window functions), then DISTINCT, ORDER BY and LIMIT. That evaluation order explains why a column alias defined in SELECT cannot be used in WHERE, and why WHERE filters rows before grouping while HAVING filters groups after.`),
        p(`Join types: INNER keeps rows that match on both sides. LEFT keeps every row from the left table and fills the right side with NULL where nothing matches. RIGHT is the mirror and is rarely needed. FULL keeps both sides. CROSS pairs every row with every row. The classic trap sits in LEFT JOIN: a condition on the right-hand table written in WHERE removes the NULL rows the join just preserved, so the query silently behaves like an INNER JOIN. Put right-table conditions in the ON clause.`),
        p(`NULL means unknown, not zero and not empty. Any comparison with NULL yields unknown, which WHERE treats as false. So salary <> 120 drops rows where salary is NULL, "= NULL" never matches (use IS NULL), and NOT IN with a NULL in the list returns no rows at all. IS DISTINCT FROM is the null-safe comparison. Aggregates ignore NULLs except count(*), which counts rows.`),
        code('sql', 'Setup for the examples in this part (run on Postgres 17.6)', `
CREATE TABLE employees (id int PRIMARY KEY, name text, dept text, salary int, manager_id int);
INSERT INTO employees VALUES
 (1,'Ada','eng',150,NULL),(2,'Bo','eng',120,1),(3,'Cy','eng',120,1),
 (4,'Di','ops',90,1),(5,'Ed','ops',95,4),(6,'Flo','sales',NULL,1);
CREATE TABLE orders (id int PRIMARY KEY, emp_id int, amount int, placed date);
INSERT INTO orders VALUES (1,2,10,'2026-01-01'),(2,2,20,'2026-01-02'),(3,5,5,'2026-01-02'),(4,NULL,7,'2026-01-03'),(6,2,3,'2026-01-06');
`),
        code('sql', 'LEFT JOIN: preserved rows, then the WHERE trap, then the ON fix (run)', `
SELECT e.name, count(o.id) AS orders
FROM employees e LEFT JOIN orders o ON o.emp_id = e.id
GROUP BY e.name ORDER BY e.name;

SELECT e.name, o.amount FROM employees e
LEFT JOIN orders o ON o.emp_id = e.id
WHERE o.amount > 5 ORDER BY 1, 2;

SELECT e.name, o.amount FROM employees e
LEFT JOIN orders o ON o.emp_id = e.id AND o.amount > 5 ORDER BY 1, 2;
`),
        code('text', 'Output (the third result is trimmed to the first rows)', ` name | orders          name | amount          name | amount
------+--------        ------+--------        ------+--------
 Ada  |      0          Bo   |     10          Ada  |
 Bo   |      3          Bo   |     20          Bo   |     10
 Cy   |      0         (2 rows)                 Bo   |     20
 Di   |      0                                  Cy   |
 Ed   |      1                                  ...  (7 rows)
 Flo  |      0`),
        code('sql', 'NULL behaviour and HAVING (run)', `
SELECT count(*) AS all_rows, count(salary) AS non_null, avg(salary)::int FROM employees;
SELECT name FROM employees WHERE salary <> 120 ORDER BY 1;               -- Ada, Di, Ed
SELECT name FROM employees WHERE salary IS DISTINCT FROM 120 ORDER BY 1;  -- adds Flo
SELECT 1 WHERE 1 NOT IN (2, NULL);                                        -- 0 rows
SELECT dept, count(*), max(salary) FROM employees GROUP BY dept HAVING count(*) > 1 ORDER BY dept;
`),
        code('text', 'Output', ` all_rows | non_null | avg        dept | count | max
----------+----------+-----       ------+-------+-----
        6 |        5 | 115        eng  |     3 | 150
                                  ops  |     2 |  95`),
        table('WHERE versus HAVING, UNION versus UNION ALL', ['Pair', 'Difference', 'Rule'], [
          ['WHERE / HAVING', 'WHERE filters rows before grouping; HAVING filters groups after aggregation', 'Use WHERE when you can; it shrinks the work early'],
          ['UNION / UNION ALL', 'UNION removes duplicates, which costs a sort or hash; UNION ALL keeps every row', 'Default to UNION ALL unless you need distinct rows'],
          ['count(*) / count(col)', 'count(*) counts rows; count(col) skips NULL', 'Use count(*) for row counts'],
          ['DELETE / TRUNCATE', 'DELETE is row by row, logged and filterable; TRUNCATE empties the table fast', 'TRUNCATE for a full clear, and it needs a lock'],
        ]),
        callout('example', 'In AstriX', `The AstriX task listing (src/services/task.service.ts) uses leftJoin from tasks to users and to projects, and a comment there says why: assignedTo is nullable. A task with no assignee must still appear, so the join has to be LEFT, and any filter on the assignee goes in ON. If you were asked why the report lost its unassigned tasks after a "small filter" change, this is the answer.`),
        code('sql', 'The N+1 problem and its two fixes (run on Postgres 17.6; users u, orders o)', `
-- N+1: one query for the list, then one per user (the queries an app would send)
SELECT id, name FROM u;
SELECT * FROM o WHERE u_id = 1;
SELECT * FROM o WHERE u_id = 2;
SELECT * FROM o WHERE u_id = 3;

-- fix 1: one join, aggregating in the database
SELECT u.name, count(o.id) AS orders, coalesce(sum(o.amt), 0) AS total
FROM u LEFT JOIN o ON o.u_id = u.id GROUP BY u.name ORDER BY u.name;

-- fix 2: one query for all the children, then group in code
SELECT * FROM o WHERE u_id = ANY(ARRAY[1,2,3]) ORDER BY id;
`),
        code('text', 'Output of the two fixes', ` name | orders | total          id | u_id | amt
------+--------+-------         ----+------+-----
 u1   |      2 |    11           1 |    1 |   5
 u2   |      1 |     7           2 |    1 |   6
 u3   |      0 |     0           3 |    2 |   7`),
      ],
    },
    {
      id: 'sql-windows-classics',
      title: 'Part 5, Postgres and SQL (2 of 5): window functions, CTEs and the whiteboard classics',
      blocks: [
        p(`A window function computes a value for each row using a set of related rows, without collapsing them the way GROUP BY does. The OVER clause defines the window: PARTITION BY splits rows into groups, ORDER BY orders within a group, and a frame such as ROWS UNBOUNDED PRECEDING limits how far back to look. Ranking functions differ only in how they treat ties: row_number gives unique numbers, rank leaves gaps after ties, and dense_rank does not. lag and lead read the previous and next row; sum over an ordered window gives a running total.`),
        code('sql', 'rank, dense_rank and row_number with a tie (run)', `
SELECT name, dept, salary,
  rank() OVER w AS rnk, dense_rank() OVER w AS dense, row_number() OVER w AS rn
FROM employees WHERE salary IS NOT NULL
WINDOW w AS (PARTITION BY dept ORDER BY salary DESC) ORDER BY dept, rn;
`),
        code('text', 'Output', ` name | dept | salary | rnk | dense | rn
------+------+--------+-----+-------+----
 Ada  | eng  |    150 |   1 |     1 |  1
 Bo   | eng  |    120 |   2 |     2 |  2
 Cy   | eng  |    120 |   2 |     2 |  3
 Ed   | ops  |     95 |   1 |     1 |  1
 Di   | ops  |     90 |   2 |     2 |  2`),
        p(`Bo and Cy tie at 120, so rank gives both 2, dense_rank gives both 2, and row_number breaks the tie arbitrarily with 2 and 3. A tie after them would show the difference: rank would jump to 4, dense_rank would continue at 3. When an interviewer says "second highest", ask whether ties count as one, then pick dense_rank for "second distinct value" and row_number for "second row".`),
        p(`A CTE (WITH) names a subquery so a query reads top to bottom. WITH RECURSIVE runs an anchor query and then repeatedly joins the previous result to itself until nothing new appears, which is how you walk an org chart or a category tree. Upsert is INSERT with ON CONFLICT: either do nothing or update the existing row, referring to the incoming values as EXCLUDED. It needs a unique constraint or index to detect the conflict, and it is atomic, which a select-then-insert is not.`),
        code('sql', 'The whiteboard classics (run)', `
-- second highest distinct salary, three ways: all return 120
SELECT max(salary) FROM employees WHERE salary < (SELECT max(salary) FROM employees);
SELECT DISTINCT salary FROM employees WHERE salary IS NOT NULL ORDER BY salary DESC OFFSET 1 LIMIT 1;
SELECT salary FROM (SELECT salary, dense_rank() OVER (ORDER BY salary DESC) r
                    FROM employees WHERE salary IS NOT NULL) t WHERE r = 2 GROUP BY salary;

-- top 1 per group (Postgres-specific DISTINCT ON): Ada eng 150, Ed ops 95
SELECT DISTINCT ON (dept) dept, name, salary
FROM employees WHERE salary IS NOT NULL ORDER BY dept, salary DESC;

-- running total
SELECT id, placed, amount,
  sum(amount) OVER (ORDER BY placed, id ROWS UNBOUNDED PRECEDING) AS running
FROM orders ORDER BY placed, id;

-- gap in a sequence: the id after a missing one
SELECT id + 1 AS gap_starts_at FROM orders o
WHERE NOT EXISTS (SELECT 1 FROM orders n WHERE n.id = o.id + 1)
  AND id < (SELECT max(id) FROM orders);
`),
        code('text', 'Output of the last two queries', ` id |   placed   | amount | running      gap_starts_at
----+------------+--------+---------     ---------------
  1 | 2026-01-01 |     10 |      10                  5
  2 | 2026-01-02 |     20 |      30
  3 | 2026-01-02 |      5 |      35
  4 | 2026-01-03 |      7 |      42
  6 | 2026-01-06 |      3 |      45`),
        code('sql', 'Duplicates, the org chart and an upsert (run)', `
CREATE TABLE users (id serial PRIMARY KEY, email text);
INSERT INTO users(email) VALUES ('a@x.io'),('b@x.io'),('a@x.io'),('a@x.io');
SELECT email, count(*) FROM users GROUP BY email HAVING count(*) > 1;      -- a@x.io, 3
DELETE FROM users u USING users d
WHERE u.email = d.email AND u.id > d.id RETURNING u.id;                     -- removes ids 3 and 4

WITH RECURSIVE chain AS (
  SELECT id, name, manager_id, 0 AS depth FROM employees WHERE manager_id IS NULL
  UNION ALL
  SELECT e.id, e.name, e.manager_id, c.depth + 1
  FROM employees e JOIN chain c ON e.manager_id = c.id
) SELECT name, depth FROM chain ORDER BY depth, name;
-- Ada 0 | Bo 1, Cy 1, Di 1, Flo 1 | Ed 2

CREATE TABLE counters (k text PRIMARY KEY, n int NOT NULL DEFAULT 0);
INSERT INTO counters VALUES ('hits', 1)
ON CONFLICT (k) DO UPDATE SET n = counters.n + EXCLUDED.n;
INSERT INTO counters VALUES ('hits', 1)
ON CONFLICT (k) DO UPDATE SET n = counters.n + EXCLUDED.n RETURNING *;     -- hits | 2
`),
        p(`Two small tools finish the set. An aggregate FILTER clause applies a condition to one aggregate only, so a single pass over the data can produce several conditional counts without CASE expressions. And the window-function trap: window functions are evaluated after WHERE, so you cannot filter on their result in the same query level. WHERE rn = 1 fails with "column does not exist"; wrap the query in a subquery or CTE and filter outside.`),
        code('sql', 'FILTER, the WHERE rn = 1 mistake and its fix (run on Postgres 17.6)', `
CREATE TABLE emp (id int PRIMARY KEY, dept text, salary int, active boolean);
INSERT INTO emp VALUES (1,'eng',150,true),(2,'eng',120,false),(3,'eng',120,true),(4,'ops',90,true),(5,'ops',95,false);

SELECT dept, count(*) AS total, count(*) FILTER (WHERE active) AS active,
       avg(salary) FILTER (WHERE active)::int AS avg_active
FROM emp GROUP BY dept ORDER BY dept;

SELECT id, row_number() OVER (PARTITION BY dept ORDER BY salary DESC) AS rn FROM emp WHERE rn = 1;

SELECT dept, id, salary FROM (
  SELECT *, row_number() OVER (PARTITION BY dept ORDER BY salary DESC, id) AS rn FROM emp
) t WHERE rn = 1 ORDER BY dept;
`),
        code('text', 'Output', ` dept | total | active | avg_active        ERROR:  column "rn" does not exist
------+-------+--------+------------       (the second query)
 eng  |     3 |      2 |        135
 ops  |     2 |      1 |         90        dept | id | salary
                                           ------+----+--------
                                            eng  |  1 |    150
                                            ops  |  5 |     95`),
        callout('practice', 'The index answer', `Equality columns first, then the range or sort column, and verify with EXPLAIN ANALYZE rather than guessing. Name the query each index serves, say what it costs on writes, and mention a partial index when the interesting rows are rare.`),
      ],
    },
    {
      id: 'pg-indexes',
      title: 'Part 5, Postgres and SQL (3 of 5): indexes, EXPLAIN and pagination',
      blocks: [
        p(`An index is a separate sorted structure that lets Postgres find rows without scanning the whole table. The default is a B-tree, which supports equality, ranges and ordering. Other types exist for other jobs: GIN for arrays, JSONB and full-text search, GiST for geometric and range data, BRIN for huge append-only tables ordered by time. Indexes are not free: each one slows writes, uses disk and must be maintained, so you add one for a query you can name.`),
        p(`A composite index covers several columns in a defined order. Postgres can use it most efficiently when the query filters the leading columns by equality, then at most one range column. The rule of thumb is equality columns first, then the range or sort column. A partial index has a WHERE clause and indexes only matching rows, which makes it tiny when the interesting rows are rare. A covering index adds INCLUDE columns so a query can be answered from the index alone. A function applied to the column (lower(title)) defeats a plain index on that column; build the index on the expression instead.`),
        p(`EXPLAIN shows the plan; EXPLAIN ANALYZE runs the query and shows actual timings and row counts. Read it from the innermost line out. Seq Scan reads the whole table, Index Scan walks the index and then the table, Bitmap Heap Scan collects matching positions and then reads table pages in order, and Index Only Scan answers from the index. The first thing to check is whether the estimated row counts match the actual ones; if they differ widely, run ANALYZE to refresh statistics.`),
        code('sql', 'A 200,000-row table, with and without an index (run on Postgres 17.6; about 2 percent of rows are open)', `
CREATE TABLE tasks (id serial PRIMARY KEY, workspace_id int NOT NULL, status text NOT NULL, due date, title text);
INSERT INTO tasks (workspace_id, status, due, title)
SELECT (random()*100)::int, CASE WHEN random() < 0.02 THEN 'open' ELSE 'done' END,
       date '2026-01-01' + (random()*365)::int, 'task ' || g
FROM generate_series(1, 200000) g;
ANALYZE tasks;

EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF) SELECT id FROM tasks WHERE workspace_id = 7 AND status = 'open';
CREATE INDEX tasks_ws_idx ON tasks (workspace_id, status);
ANALYZE tasks;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF) SELECT id FROM tasks WHERE workspace_id = 7 AND status = 'open';
`),
        code('text', 'Plans (trimmed)', `-- before
Gather (actual rows=31 loops=1)
  ->  Parallel Seq Scan on tasks (actual rows=16 loops=2)
        Filter: ((workspace_id = 7) AND (status = 'open'::text))
        Rows Removed by Filter: 99984
Execution Time: 148.028 ms

-- after
Bitmap Heap Scan on tasks (actual rows=31 loops=1)
  Recheck Cond: ((workspace_id = 7) AND (status = 'open'::text))
  ->  Bitmap Index Scan on tasks_ws_idx (actual rows=31 loops=1)
Execution Time: 0.271 ms`),
        code('sql', 'Partial index, expression index and sizes (run)', `
DROP INDEX tasks_ws_idx;
CREATE INDEX tasks_open_idx ON tasks (workspace_id, due) WHERE status = 'open';
CREATE INDEX tasks_title_idx ON tasks (title);
ANALYZE tasks;

EXPLAIN (COSTS OFF) SELECT id FROM tasks WHERE title = 'task 5';          -- Index Scan
EXPLAIN (COSTS OFF) SELECT id FROM tasks WHERE lower(title) = 'task 5';   -- Parallel Seq Scan
SELECT pg_size_pretty(pg_relation_size('tasks')) tbl,
       pg_size_pretty(pg_relation_size('tasks_open_idx')) partial_idx,
       pg_size_pretty(pg_relation_size('tasks_title_idx')) full_idx;
`),
        code('text', 'Output', `  tbl  | partial_idx | full_idx
-------+-------------+----------
 11 MB | 104 kB      | 6184 kB`),
        p(`The partial index is 104 kB against 6 MB for a full index on a column of the same table, because it holds only the open rows. With the earlier composite index (workspace_id, status) still in place, a query on status alone still used it, but by scanning the index rather than seeking into it; Postgres is more flexible here than the textbook "leftmost prefix" rule, though a query on the leading column is still the one the index is built for. Say that: leading columns first, and verify with EXPLAIN.`),
        p(`Pagination. OFFSET n LIMIT m reads and discards n rows, so deep pages get slower and a row inserted during paging shifts the result. Keyset (cursor) pagination remembers the last seen sort key and asks for rows after it: WHERE (due, id) > (last_due, last_id) ORDER BY due, id LIMIT 20. With an index on (due, id) every page costs the same. The id in the pair breaks ties so no row is skipped. The N+1 problem is the other classic: one query for a list and then one query per item. Fix it with a join, or one query with WHERE id = ANY(...).`),
        callout('example', 'In AstriX', `The AstriX schema (backend/src/db/schema.ts) defines composite indexes such as tasks_workspace_status_idx and tasks_workspace_created_at_idx, because almost every query filters by workspace first, and a unique index on the task code. That matches the rule above: the column every query filters by comes first. In the interview, name one query that uses each index; an index you cannot justify is a write cost with no benefit.`),
      ],
    },
    {
      id: 'pg-transactions',
      title: 'Part 5, Postgres and SQL (4 of 5): transactions, isolation levels, locking and SKIP LOCKED',
      blocks: [
        p(`A transaction groups statements so they succeed or fail together. ACID: Atomicity (all or nothing), Consistency (constraints hold before and after), Isolation (concurrent transactions do not see each other's half-done work) and Durability (committed data survives a crash). Postgres implements isolation with MVCC: each transaction sees a snapshot, writers create new row versions instead of overwriting, so readers do not block writers. The price is dead row versions, which VACUUM reclaims; a table with heavy updates and no vacuuming bloats.`),
        p(`The Postgres documentation lists four isolation levels and what each allows. Read Committed is the default: each statement sees data committed before that statement began, so two reads inside one transaction can differ. Repeatable Read takes one snapshot for the whole transaction, and in Postgres also prevents phantoms. Serializable guarantees the outcome of some serial order and aborts a transaction with SQLSTATE 40001 when it cannot. Read Uncommitted exists in name only: Postgres treats it as Read Committed, so there are no dirty reads.`),
        table('Anomalies by level in PostgreSQL (from the transaction-isolation page of the Postgres 17 documentation)', ['Level', 'Dirty read', 'Non-repeatable read', 'Phantom read', 'Serialization anomaly'], [
          ['Read Uncommitted (acts as Read Committed)', 'No', 'Possible', 'Possible', 'Possible'],
          ['Read Committed (default)', 'No', 'Possible', 'Possible', 'Possible'],
          ['Repeatable Read', 'No', 'No', 'No', 'Possible'],
          ['Serializable', 'No', 'No', 'No', 'No'],
        ]),
        code('sql', 'Non-repeatable read: Read Committed versus Repeatable Read (run; session B updates acct.bal between A\'s two reads)', `-- session A                                     session B (once, during A's sleep)
BEGIN ISOLATION LEVEL READ COMMITTED;            UPDATE acct SET bal = bal + 10 WHERE id = 1;
SELECT bal FROM acct WHERE id = 1;   -- 100
-- ... B commits ...
SELECT bal FROM acct WHERE id = 1;   -- 110  (changed inside one transaction)
COMMIT;

BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT bal FROM acct WHERE id = 1;   -- 110
-- ... B commits another +10 ...
SELECT bal FROM acct WHERE id = 1;   -- 110  (same snapshot)
COMMIT;`),
        p(`Write skew is the anomaly Repeatable Read still allows. Two on-call engineers each check that someone else is on duty, then both go off duty; each wrote a different row, so there is no row conflict, yet the invariant breaks. Serializable detects the pattern and aborts one transaction with a retryable error. Read Committed gave 100 then 110 and Repeatable Read gave 110 twice in the previous run, which is the first difference to state.`),
        code('text', 'Write skew with two sessions that each read count=2 then update their own row (run)', `level: REPEATABLE READ
  s1: 2
  s2: 2
on duty now: 0

level: SERIALIZABLE
  s1: 2
  s2: 2
  s2: ERROR:  could not serialize access due to read/write dependencies among transactions
  s2: HINT:  The transaction might succeed if retried.
on duty now: 1`),
        p(`Row locks: SELECT ... FOR UPDATE locks the selected rows until the transaction ends, and a second session that wants the same row waits. NOWAIT makes it fail immediately instead of waiting. SKIP LOCKED skips rows another transaction holds. The Postgres SELECT page says skipping locked rows gives an inconsistent view and is not for general purpose work, but is fine for queue-like tables with several consumers. That is the standard way to build a job queue in Postgres: each worker claims a batch, and no two claim the same row.`),
        code('sql', 'A work queue claim query', `
BEGIN;
SELECT id FROM jobs
WHERE status = 'queued'
ORDER BY id
LIMIT 2
FOR UPDATE SKIP LOCKED;
-- do the work, UPDATE jobs SET status = 'done' WHERE id IN (...)
COMMIT;
`),
        code('text', 'Two workers running that query at once, worker 1 holding its transaction open (run)', `w1 got|1
w1 got|2
w2 got|3
w2 got|4

-- the same with plain FOR UPDATE: the second session waited 1.5 seconds
-- with FOR UPDATE NOWAIT:
ERROR:  could not obtain lock on row in relation "jobs"`),
        p(`Deadlocks happen when two transactions each hold a lock the other needs. Postgres detects the cycle after a delay (the deadlock timeout, one second by default) and aborts one of them. The standard prevention is to take locks in a consistent order: always update the lower account id first. Keep transactions short, never hold one open across a network call, and never wait on a user.`),
        code('text', 'Deadlock between two sessions updating rows 1 and 2 in opposite order (run)', `t1: ERROR:  deadlock detected
t1: DETAIL:  Process 45791 waits for ShareLock on transaction 1078; blocked by process 45797.
t1: Process 45797 waits for ShareLock on transaction 1077; blocked by process 45791.
t1: HINT:  See server log for query details.`),
        callout('example', 'In AstriX', `AstriX wraps multi-step writes such as signing up a user and creating their first workspace in db.transaction(async (tx) => ...), in src/services/auth.service.ts and workspace.service.ts. The point of the transaction is atomicity: a user must never exist without a workspace. If asked about isolation, say the default Read Committed is enough there because the steps are inserts, and you would reach for locking or Serializable only for read-then-write invariants like the on-call example.`),
        p(`The lost update is the most common concurrency bug in application code. Two requests read a quantity, compute a new value in the application, and write it back; the second write overwrites the first. Three fixes work: make the change in one atomic statement (SET qty = qty - 3), lock the row first with SELECT FOR UPDATE, or add a version column and retry on a mismatch (optimistic locking). The atomic statement is the simplest and should be your first answer.`),
        code('bash', 'Lost update, then two fixes (run with two psql sessions; stock starts at 10, one sale of 3 and one of 4)', `-- read in the app, subtract in the app, write back (both sessions read 10)
s1 read: 10
s2 read: 10
final qty (should be 3): 7              -- one sale was lost

-- atomic statements: UPDATE stock SET qty = qty - 3 / qty - 4
final qty: 3

-- SELECT ... FOR UPDATE in both sessions: the second waits, then reads the new value
s1: 10
s2: 7
final qty: 3`),
        p(`SAVEPOINT marks a point inside a transaction that you can roll back to without abandoning the whole transaction. In Postgres an error aborts the transaction until you roll back, so a savepoint is how you attempt something that may fail, such as an insert that can hit a unique constraint, and continue. ORMs use savepoints for nested transaction blocks.`),
        code('sql', 'SAVEPOINT (run)', `
CREATE TABLE t (k int PRIMARY KEY);
BEGIN;
INSERT INTO t VALUES (1);
SAVEPOINT sp;
INSERT INTO t VALUES (1);          -- ERROR: duplicate key value violates unique constraint "t_pkey"
ROLLBACK TO sp;                    -- undo only the failed part
INSERT INTO t VALUES (2);
COMMIT;
SELECT k FROM t ORDER BY k;        -- 1 and 2
`),
        callout('practice', 'Why both Postgres and Redis', `Postgres holds data that must be correct and queryable; Redis holds data that is cheap to rebuild and expensive to fetch, such as a cached prediction or a rate-limit counter. Redis is never the only copy of something you cannot regenerate.`),
      ],
    },
    {
      id: 'pg-design-ops',
      title: 'Part 5, Postgres and SQL (5 of 5): schema design, migrations, pooling, and Postgres versus Redis',
      blocks: [
        p(`Normalisation keeps each fact in one place: no repeated groups in a cell (first form), every column depends on the whole key (second), and on nothing but the key (third). A customer's address lives in customers, not on every order. Denormalise only for a measured read cost.`),
        p(`Constraints put correctness in the database where every client is bound by it: PRIMARY KEY, UNIQUE, NOT NULL, CHECK and FOREIGN KEY with an ON DELETE rule. A UNIQUE constraint is also what makes ON CONFLICT work. AstriX's history has a real lesson here: a port from another database initially lost its unique constraints, and the migration that restored them was the fix. A database that does not enforce uniqueness will eventually contain duplicates, whatever the application code promises.`),
        p(`Migrations are versioned, ordered scripts that change the schema, kept in git and applied by a tool (Drizzle kit in AstriX, Alembic in ChefPulse). Treat them as forward-only in production. Safe changes are additive: add a nullable column, backfill, then add the constraint. Renaming or dropping something in use needs the expand and contract pattern: add the new thing, write to both, move readers, then remove the old thing in a later release. Never edit a migration that has already been applied elsewhere.`),
        code('sql', 'An additive migration done in safe steps (run in a scratch Postgres 17 database, never against production)', `
-- 1. expand: nullable, so existing rows and old code keep working
ALTER TABLE tasks ADD COLUMN priority text;
-- 2. backfill in batches in real systems; one statement is fine for small tables
UPDATE tasks SET priority = 'low' WHERE priority IS NULL;
-- 3. contract: enforce it once every writer sets the column
ALTER TABLE tasks ALTER COLUMN priority SET NOT NULL;
ALTER TABLE tasks ADD CONSTRAINT tasks_priority_chk CHECK (priority IN ('low', 'high'));
`),
        p(`Connection pooling. A Postgres connection is a server process with real memory, so a few hundred are the practical ceiling, and opening one costs time. An application keeps a pool of open connections and lends one per query or transaction. Size the pool small (a handful per application instance) and remember pool size times instance count must stay under the server's max_connections. Never hold a connection while waiting on something slow. ChefPulse's v3 work surfaced and fixed a connection-pool deadlock, and the prediction route now loads the recipe in a worker thread and releases the connection before the long agent call.`),
        p(`JSONB stores JSON in a binary form with indexes (GIN) and operators such as ->, ->> and @>. It is good for sparse, schema-less attributes and for storing an LLM output next to the row it explains (ChefPulse stores parsed_output as JSON on the prediction). Use columns for anything you filter, join or constrain on. The honest rule: relational for the data you query by structure, JSONB for the payload you mostly read back whole.`),
        table('Postgres versus Redis', ['Question', 'Postgres', 'Redis'], [
          ['Data lives', 'On disk, with a write-ahead log; durable by default', 'In memory; persistence is optional and weaker'],
          ['Query power', 'Joins, aggregates, constraints, transactions', 'Key lookups and data-structure commands'],
          ['Good at', 'Source of truth, relational data, reports', 'Caches, counters, rate limits, queues, sessions, locks'],
          ['Latency', 'Milliseconds', 'Sub-millisecond'],
          ['Failure cost', 'Data loss is a bug', 'A cache can be rebuilt; treat other data with care'],
          ['In your projects', 'AstriX source of truth through Drizzle; ChefPulse through SQLAlchemy', 'AstriX rate limits and sessions; ChefPulse second-level cache'],
        ]),
        { type: 'terms', items: [
          { term: 'MVCC', meaning: 'Multiversion concurrency control: writers create new row versions, readers see a snapshot, so reads do not block writes.' },
          { term: 'Write skew', meaning: 'Two transactions read overlapping data and write different rows so that together they break an invariant.' },
          { term: 'Keyset pagination', meaning: 'Paging by remembering the last sort key instead of an offset, so every page costs the same.' },
          { term: 'Partial index', meaning: 'An index with a WHERE clause that covers only the rows that match it.' },
          { term: 'Upsert', meaning: 'INSERT ... ON CONFLICT: insert, or update the existing row on a key conflict, atomically.' },
          { term: 'Expand and contract', meaning: 'A migration pattern: add the new schema, move traffic, then remove the old one in a later release.' },
        ] },
        code('sql', 'JSONB with a GIN index, and foreign key, CHECK and UNIQUE constraints doing their job (run on Postgres 17.6)', `
CREATE TABLE ev (id serial PRIMARY KEY, payload jsonb NOT NULL);
INSERT INTO ev(payload)
SELECT jsonb_build_object('user', g % 50, 'kind', CASE WHEN g % 100 = 0 THEN 'error' ELSE 'ok' END)
FROM generate_series(1, 50000) g;
CREATE INDEX ev_payload_gin ON ev USING gin (payload jsonb_path_ops);
ANALYZE ev;
SELECT payload->>'kind' AS kind, count(*) FROM ev WHERE payload @> '{"kind":"error"}' GROUP BY 1;
EXPLAIN (COSTS OFF) SELECT id FROM ev WHERE payload @> '{"kind":"error"}';

CREATE TABLE ws (id int PRIMARY KEY, name text NOT NULL UNIQUE);
CREATE TABLE task (id int PRIMARY KEY,
  ws_id int NOT NULL REFERENCES ws(id) ON DELETE CASCADE,
  prio text NOT NULL CHECK (prio IN ('low','high')));
INSERT INTO ws VALUES (1,'a');
INSERT INTO task VALUES (1,1,'low');
INSERT INTO task VALUES (2,9,'low');
INSERT INTO task VALUES (3,1,'urgent');
INSERT INTO ws VALUES (2,'a');
DELETE FROM ws WHERE id = 1;
SELECT count(*) AS tasks_left FROM task;
`),
        code('text', 'Output', ` kind  | count                 Bitmap Heap Scan on ev
-------+-------                  Recheck Cond: (payload @> '{"kind": "error"}'::jsonb)
 error |   500                    ->  Bitmap Index Scan on ev_payload_gin

ERROR:  insert or update on table "task" violates foreign key constraint "task_ws_id_fkey"
ERROR:  new row for relation "task" violates check constraint "task_prio_check"
ERROR:  duplicate key value violates unique constraint "ws_name_key"
 tasks_left
------------
          0                     -- ON DELETE CASCADE removed the task with its workspace`),
        table('Postgres versus a document store (MongoDB) and a key-value store (DynamoDB)', ['Concern', 'Postgres', 'MongoDB', 'DynamoDB'], [
          ['Model', 'Tables, rows, foreign keys, joins', 'JSON-like documents, nested data', 'Items found by partition key and sort key'],
          ['Queries', 'Ad hoc SQL, any column can be indexed later', 'Flexible queries on fields, indexes needed', 'Fast by key; other access patterns need secondary indexes designed up front'],
          ['Consistency', 'ACID transactions across tables', 'Transactions available, usually scoped to a document', 'Single-item atomic; limited multi-item transactions'],
          ['Scaling', 'Scale up, then replicas and partitioning', 'Built-in sharding', 'Managed horizontal scale'],
          ['Choose when', 'Relational data, reporting, integrity matters', 'Data is naturally nested and the shape varies', 'Known access patterns at very large scale'],
        ]),
      ],
    },
    {
      id: 'redis-caching-limits',
      title: 'Part 6, Redis and the basics around it (1 of 3): data structures, expiry, caching and rate limits',
      blocks: [
        p(`Redis is an in-memory data-structure server. Each key holds a value of one type, and commands operate on that type atomically: strings (also counters, via INCR), hashes (field and value maps, good for objects), lists (queues and stacks), sets (membership, uniqueness), sorted sets (a score per member, good for leaderboards and sliding windows), and streams (an append-only log). A single thread executes commands one at a time, so each command is atomic and a read-modify-write such as INCR cannot be interleaved.`),
        p(`Expiry is what makes it a cache. EXPIRE or the EX option on SET attaches a time to live; the key disappears when it runs out. The Redis documentation notes that a plain SET discards any previous TTL, so re-setting a key without EX makes it permanent. When memory fills, the eviction policy decides what happens: the default policy on my local server was noeviction, which makes writes fail, and caches usually switch to an allkeys-lru style policy. Check the setting on the server you use before you rely on it.`),
        code('bash', 'Redis 7.2.8 on a private port (run with redis-cli)', `$ redis-cli SET session:u1 tok EX 30
OK
$ redis-cli TTL session:u1
30
$ redis-cli SET lock:job1 w1 NX EX 10
OK
$ redis-cli SET lock:job1 w2 NX EX 10      # NX: only if absent, so the second caller loses
(nil)
$ redis-cli INCR hits:u1
1
$ redis-cli INCR hits:u1
2
$ redis-cli HSET user:1 name Ada plan pro
$ redis-cli HGETALL user:1
name Ada plan pro
$ redis-cli ZADD board 10 ann 30 bob 20 cy
$ redis-cli ZREVRANGE board 0 1 WITHSCORES
bob 30 cy 20
$ redis-cli CONFIG GET maxmemory-policy
maxmemory-policy noeviction`),
        p(`SET with NX and EX is the building block of a simple lock: only one client can create the key, and the expiry frees the lock if its holder dies. The Redis page for SET calls that pattern discouraged in favour of Redlock for stronger guarantees, and recommends a random token as the value plus an unlock script that deletes the key only when the token matches, so a slow client cannot delete a lock that another client has since acquired. For a single Redis used as an optimisation, the simple form is acceptable; for correctness across failures it is not.`),
        p(`Cache-aside is the most common caching pattern. On a read, check the cache; on a miss, load from the database, store the result with a TTL, and return it. On a write, update the database and delete or update the cached copy. The hard parts are invalidation (a stale entry is served until the TTL ends or you delete it), the stampede (many requests miss at the same moment and all hit the database; fix with a lock or request coalescing), and key design (include everything that changes the answer, such as the weight bucket in ChefPulse).`),
        code('python', 'Cache-aside, a sliding-window limiter and a token bucket against a real Redis (run with redis-py)', String.raw`
import json, time, redis

r = redis.Redis(port=6390, decode_responses=True)
r.flushdb()

def get_program(recipe_id: int, load_db) -> dict:
    key = f"program:{recipe_id}"
    if (hit := r.get(key)) is not None:
        return json.loads(hit)
    value = load_db(recipe_id)
    r.set(key, json.dumps(value), ex=600)
    return value

calls = []
def slow_db(i): calls.append(i); return {"id": i, "temp": 180}
get_program(1, slow_db); get_program(1, slow_db)
print("db calls:", len(calls), "ttl:", r.ttl("program:1"))

def allow_sliding(user: str, limit: int, window_s: int) -> bool:
    key, now = f"rl:{user}", time.time()
    pipe = r.pipeline()
    pipe.zremrangebyscore(key, 0, now - window_s)    # drop entries older than the window
    pipe.zcard(key)
    _, count = pipe.execute()
    if count >= limit:
        return False                                  # rejected requests are not recorded
    r.zadd(key, {f"{now}": now})
    r.expire(key, window_s)
    return True
print([allow_sliding("u1", 3, 10) for _ in range(5)])

TOKEN_BUCKET = """
local key, rate, cap, now = KEYS[1], tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local s = redis.call('HMGET', key, 'tokens', 'ts')
local tokens, ts = tonumber(s[1]) or cap, tonumber(s[2]) or now
tokens = math.min(cap, tokens + (now - ts) * rate)
local ok = 0
if tokens >= 1 then tokens = tokens - 1; ok = 1 end
redis.call('HSET', key, 'tokens', tokens, 'ts', now)
redis.call('EXPIRE', key, 60)
return ok
"""
bucket = r.register_script(TOKEN_BUCKET)
print([bucket(keys=["tb:u1"], args=[1, 3, time.time()]) for _ in range(5)])
`),
        code('text', 'Output', `db calls: 1 ttl: 600
[True, True, True, False, False]
[1, 1, 1, 0, 0]`),
        table('Rate-limit algorithms', ['Algorithm', 'How it works', 'Strength', 'Weakness'], [
          ['Fixed window', 'INCR a counter per window key, EXPIRE it', 'Simplest, one key, O(1)', 'Burst of 2x the limit across a window boundary'],
          ['Sliding window log', 'Sorted set of request times, trim the old ones', 'Exact', 'Memory per request; the check and the add are two steps, so two racing requests can both pass unless a script makes them atomic'],
          ['Token bucket', 'Tokens refill at a rate up to a capacity; each request takes one', 'Allows controlled bursts', 'Needs atomic update, so a Lua script'],
        ]),
        p(`Why the Lua script: the bucket needs read, compute and write as one step. Two clients doing it with separate commands could both read the same token count and both succeed. A script runs atomically on the server. The 429 response should carry a Retry-After header so clients back off. express-rate-limit with RedisStore, used by AstriX, implements a counter per client key in Redis, so all instances share one limit and a restart does not reset it.`),
        callout('example', 'In your two projects', `ChefPulse has two cache layers: an in-memory TTL cache (512 items, 600 seconds, from the cache agent) and an optional Redis second layer attached in lifespan with 0.25 second socket timeouts, so a slow Redis cannot stall a request. Its single-flight table makes identical concurrent requests share one computation, which is the stampede cure. AstriX uses Redis for the shared rate-limit counters and a health check that pings it.`),
        p(`Persistence has two mechanisms. RDB writes point-in-time snapshots of the dataset to a file at intervals (a rule such as save 60 1000 means after 60 seconds if at least 1000 keys changed). It is compact and restarts quickly, but you can lose everything since the last snapshot. AOF (append-only file) logs every write command and replays it at start-up. The Redis persistence page lists three fsync policies: always (very slow, very safe), everysec (the default; you can lose about one second of writes) and no (left to the operating system). It also says that using both is the way to get safety comparable to Postgres, that RDB alone is fine if you can lose a few minutes, and that disabling persistence is a normal choice for a pure cache. The page says that as of Redis 7 the AOF is split into multiple files tracked by a manifest.`),
        code('bash', 'Reading the settings of a fresh local Redis 7.2 (run; the save rule is blank here because the server was started with --save "")', `$ redis-cli CONFIG GET appendonly
appendonly no
$ redis-cli CONFIG GET appendfsync
appendfsync everysec
$ redis-server --appendonly yes --appendfsync everysec     # turn AOF on at start-up`),
        callout('warning', 'The usual trap', `Treating Redis as a durable database because "it saves to disk". With the default snapshot rules or everysec AOF, a crash loses recent writes. Keep Redis for data you can rebuild, or enable AOF and accept the cost, and never make it the only copy of an order, a payment or a user.`),
      ],
    },
    {
      id: 'rest-http-auth',
      title: 'Part 6, Redis and the basics around it (2 of 3): REST, HTTP, status codes and API design that lasts',
      blocks: [
        p(`REST models resources as nouns with standard verbs. GET reads and must not change state. POST creates or triggers an action. PUT replaces a resource, PATCH changes part of it, DELETE removes it. Safe methods do not change state (GET, HEAD); idempotent methods give the same end state when repeated (GET, PUT, DELETE, and in intent not POST). Idempotency matters for retries: a client that timed out cannot tell whether a POST arrived. The usual fix is an Idempotency-Key header: the server stores the key with the response and returns the stored response for a repeat.`),
        table('Status codes to know cold (meanings as stated by MDN)', ['Code', 'Meaning', 'When you return it'], [
          ['200 OK', 'The request succeeded', 'Reads and updates that return a body'],
          ['201 Created', 'Succeeded and a new resource was created', 'After POST that creates; add a Location header'],
          ['204 No Content', 'Nothing to send, headers are useful', 'DELETE and updates with no body'],
          ['301 / 302', 'Moved permanently / temporarily', 'Redirects; 304 means the cached copy is still valid'],
          ['400 Bad Request', 'Malformed request, a perceived client error', 'Syntax, failed validation in an Express API'],
          ['401 Unauthorized', 'The client must authenticate', 'Missing or invalid credentials'],
          ['403 Forbidden', 'The server knows who you are and refuses', 'Authenticated but not allowed'],
          ['404 Not Found', 'No such resource', 'Also used to hide that a resource exists'],
          ['409 Conflict', 'Conflicts with the current state', 'Duplicate email, version mismatch'],
          ['422 Unprocessable Content', 'Well-formed but semantically invalid', 'FastAPI validation failures'],
          ['429 Too Many Requests', 'Rate limited', 'With Retry-After'],
          ['500 / 502 / 503', 'Server error / bad gateway / not ready', '503 from /health when a dependency is down'],
        ]),
        p(`Pagination: offset pages are simple and drift; cursor pages are stable and cost the same on every page, as the keyset query showed earlier. Return the next cursor in the body and, where clients need it, a link. Versioning: put the version in the path (/api/v1) or a header; add fields freely, since clients must ignore unknown fields, but never rename or remove one inside a version. Renaming "title" to "name" breaks every old client that reads "title". Errors: one consistent shape, such as a message, a machine-readable code and a list of field errors, as AstriX returns for validation failures.`),
        code('json', 'A consistent error body (the shape AstriX returns for a ZodError, from errorHandles.middleware.ts)', `{
  "message": "Validation failed",
  "errors": [
    { "field": "title", "message": "Too small: expected string to have >=1 characters" }
  ],
  "errorCode": "VALIDATION_ERROR"
}`),
        p(`HTTP basics worth a sentence each. HTTP is stateless: each request carries what the server needs, which is why cookies and tokens exist. Caching headers (Cache-Control, ETag with If-None-Match, which gives 304) let clients and CDNs skip work. HTTPS is HTTP over TLS and protects the content and the headers in transit. CORS is enforced by the browser, not the server: the server only states which origins it allows, and curl ignores it. Cookies carry flags: HttpOnly hides them from scripts, Secure sends only over HTTPS, SameSite limits cross-site sending.`),
        p(`OAuth2 is a framework for delegated access: a user lets an application act on their behalf without giving it their password. In the authorization code flow the application redirects the user to the provider, the user signs in and consents, the provider redirects back with a one-time code, and the application's server exchanges the code (with its client secret) for an access token and often a refresh token. The state parameter, which the application sets and checks on return, defends against CSRF on the callback. OAuth2 is about authorisation; OpenID Connect adds an ID token on top for authentication, which is what Sign in with Google uses. AstriX sets a google_oauth_state cookie for exactly that check (src/routes/auth.route.ts).`),
        p(`API versioning is easiest to see in code: mount the same router under two prefixes, keep the old behaviour stable, and put breaking changes in the new one. Deprecate with a Sunset or Deprecation header and a date, announce it, and remove the old version only after traffic has gone.`),
        code('python', 'Path versioning with routers (run with FastAPI 0.168)', String.raw`
from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient

app = FastAPI()
v1, v2 = APIRouter(prefix="/v1"), APIRouter(prefix="/v2")

@v1.get("/tasks/{task_id}")
def task_v1(task_id: int):
    return {"id": task_id, "title": "Write spec"}

@v2.get("/tasks/{task_id}")
def task_v2(task_id: int):
    return {"id": task_id, "name": "Write spec"}        # breaking rename lives in v2 only

app.include_router(v1); app.include_router(v2)
c = TestClient(app)
print(c.get("/v1/tasks/1").json(), c.get("/v2/tasks/1").json())
`),
        code('text', 'Output', `{'id': 1, 'title': 'Write spec'} {'id': 1, 'name': 'Write spec'}`),
      ],
    },
    {
      id: 'observability-docker',
      title: 'Part 6, Redis and the basics around it (3 of 3): logging, metrics, tracing and Docker',
      blocks: [
        p(`Observability answers "what is the system doing and why" from the outside, with three signals. Logs are discrete events: use structured JSON logs with a request id so you can find every line for one request. Metrics are numbers over time, cheap to store and good for alerts: for a service, track rate, errors and duration per route (the RED method). Traces follow one request across components, showing where the time went. A single service needs good logs and three metrics first; traces earn their keep when a request crosses several services.`),
        p(`Docker packages the app and its dependencies into an image. A Dockerfile is a recipe of layers; Docker caches a layer until something above it changes, so copy requirements.txt and install before you copy the source, otherwise every code edit reinstalls every dependency. A container is a running image: an isolated process, not a virtual machine, sharing the host kernel. Run as a non-root user, keep secrets out of the image and pass them as environment variables at run time, and publish only the port you need. docker compose describes several containers (app, Postgres, Redis) and their network in one file.`),
        code('dockerfile', 'A FastAPI image (run: built with Docker 29, started, answered a POST, and the process ran as uid 10001; the image was about 240 MB)', `FROM python:3.12-slim
WORKDIR /srv
ENV PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py .
USER 10001
EXPOSE 8000
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]`),
        code('bash', 'Build, run, call it, check the user (run)', `$ docker build -q -t guide-scratch:1 .
$ docker run -d --rm --name guide-scratch -p 18000:8000 guide-scratch:1
$ curl -s -XPOST localhost:18000/recipes -H 'content-type: application/json' -d '{"name":"Roast","weight_kg":2}'
{"id":1,"name":"Roast"}
$ docker exec guide-scratch id -u
10001`),
        { type: 'terms', items: [
          { term: 'Idempotent', meaning: 'An operation that leaves the same end state however many times it is repeated, which makes retries safe.' },
          { term: 'Cache-aside', meaning: 'Read from the cache, on a miss load from the database and store with a TTL; writes invalidate the entry.' },
          { term: 'Cardinality', meaning: 'The number of distinct label values on a metric; unbounded labels create too many time series.' },
          { term: 'RED method', meaning: 'Rate, errors and duration per route: the three first metrics for a request-driven service.' },
          { term: 'Image layer', meaning: 'One cached step of a Docker build; a changed layer invalidates every layer after it.' },
        ] },
        p(`Two engineering basics round out the interview. Git: merge combines two branches with a merge commit that keeps both histories; rebase replays your commits on top of the target branch, giving a straight line but rewriting those commits. Rebase a private branch before you open a pull request, merge when others already build on the branch, and never rebase shared history. The graphs below come from a throwaway repository: the same feature branch after a merge, then after a rebase.`),
        code('bash', 'merge versus rebase in a scratch repository (run)', `$ git merge main                     # on feature
*   2ca3cda Merge main
|\\
| * 90dba6d main-work
* | 9c3fcaa feat
|/
* 9b2779f base

$ git reset --hard HEAD~1 && git rebase main
* 2fe53d0 feat                       # new hash: the commit was rewritten
* 90dba6d main-work
* 9b2779f base`),
        table('The testing pyramid', ['Level', 'Scope', 'Speed and count', 'Your examples'], [
          ['Unit', 'One function or class, dependencies faked', 'Milliseconds; many', 'pytest on a validator, Vitest on a service function'],
          ['Integration', 'Several parts with a real database or app object', 'Tens of milliseconds to seconds; some', 'FastAPI TestClient with overridden dependencies, supertest on buildApp'],
          ['End to end', 'A real browser or deployed stack', 'Seconds; few', 'A browser test of the login and task flow'],
        ]),
      ],
    },
  ],
  sources: [
    {
      title: 'Python glossary: global interpreter lock',
      url: 'https://docs.python.org/3.12/glossary.html#term-global-interpreter-lock',
      note: 'The GIL definition, including that it is always released during I/O and that some extensions release it for heavy computation.',
    },
    {
      title: 'TypeScript Handbook: Narrowing',
      url: 'https://www.typescriptlang.org/docs/handbook/2/narrowing.html',
      note: 'typeof, truthiness, equality, in, instanceof, discriminated unions and exhaustiveness checking with never.',
    },
    {
      title: 'Node.js: The Node.js Event Loop',
      url: 'https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick',
      note: 'Event loop phase order, nextTick, setImmediate versus setTimeout, and the libuv 1.45 timer change in Node 20.',
    },
    {
      title: 'FastAPI: Concurrency and async / await',
      url: 'https://fastapi.tiangolo.com/async/',
      note: 'Plain def path operations run in an external thread pool; async def runs on the event loop; use def when unsure.',
    },
    {
      title: 'Pydantic: Validators',
      url: 'https://pydantic.dev/docs/validation/latest/concepts/validators/',
      note: 'field_validator and model_validator, with the before, after, plain and wrap modes.',
    },
    {
      title: 'Express: Error handling (Express 5 documentation)',
      url: 'https://expressjs.com/en/guide/error-handling.html',
      note: 'Express 5 forwards rejected promises from handlers to next; the page covers Express 5 only, so Express 4 behaviour was tested directly.',
    },
    {
      title: 'PostgreSQL 17: Transaction Isolation',
      url: 'https://www.postgresql.org/docs/17/transaction-iso.html',
      note: 'The four isolation levels, what each allows in PostgreSQL, the default, and the 40001 serialization failure.',
    },
    {
      title: 'PostgreSQL 17: SELECT, the locking clause',
      url: 'https://www.postgresql.org/docs/17/sql-select.html',
      note: 'FOR UPDATE with NOWAIT and SKIP LOCKED, including the note that skipping locked rows gives an inconsistent view.',
    },
    {
      title: 'Redis: SET command',
      url: 'https://redis.io/docs/latest/commands/set/',
      note: 'NX and EX options, that SET discards a previous TTL, and the simple lock pattern with its token and unlock script.',
    },
    {
      title: 'Redis: persistence',
      url: 'https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/',
      note: 'RDB snapshots, the append-only file, the three fsync policies, and the guidance on combining them.',
    },
    {
      title: 'MDN: HTTP response status codes',
      url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status',
      note: 'The one-line meanings used in the status-code table.',
    },
  ],
}
