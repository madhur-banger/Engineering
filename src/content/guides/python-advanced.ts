import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "python-advanced",
  "intro": "This guide explains how Python actually behaves underneath the syntax, and shows each idea working on a real interpreter. You will learn what an object, a name and a bytecode instruction are, how generators, decorators and context managers are built from plain functions and frames, how attribute lookup, descriptors, slots, metaclasses and the method resolution order decide which code runs, how type hints relate to runtime, how CPython frees memory and how programs leak it anyway, what the GIL does and does not protect, how asyncio schedules tasks and why one blocking call stalls everything, and how to find a slow function with a profiler instead of a guess. Every concept section ends in a script you can run and its real output, four labs make you profile, inspect, race, deadlock and cancel on purpose, and a troubleshooting section walks four incidents from symptom to fix. Everything runs in a throwaway virtual environment on a laptop with Python 3.12 or newer. It does not cover the C API, packaging for PyPI, web frameworks, or numerical libraries; the sources point to where to go next.",
  "readingMinutes": 80,
  "sections": [
    {
      "id": "object-model",
      "title": "The mental model: objects, names and bytecode",
      "blocks": [
        {
          "type": "p",
          "text": "Python is a language, and CPython is the program that runs it. Almost everything you will read about performance, memory and threads is a statement about CPython, the reference implementation you get from python.org, Homebrew or a Docker image. Other implementations (PyPy, GraalPy) behave differently in exactly the places this guide cares about, so when a claim is implementation-specific it says so."
        },
        {
          "type": "p",
          "text": "The first idea to hold is that a Python program manipulates objects, and a variable is only a name bound to an object. Every object has an identity (its address in CPython), a type, and a value. Assignment never copies an object; it makes a name point at it. That is why `b = a` followed by `b.append(4)` changes what `a` sees, and why `b = b + [4]` does not: the second statement builds a new list and rebinds `b`, leaving `a` pointing at the old one. Functions, classes, modules and even types are objects too, which is the reason decorators, descriptors and metaclasses are possible at all. They are ordinary Python code operating on ordinary objects."
        },
        {
          "type": "p",
          "text": "The second idea is that CPython does not interpret your source text directly. It compiles each function to **bytecode**, a list of small instructions for a stack machine, and a loop in C executes them one at a time. The `dis` module prints that bytecode. Reading it for a three-line function is the quickest way to settle arguments about what is atomic, what allocates, and where a thread switch could happen, and later sections use it for exactly that."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Object",
              "meaning": "A value in memory with an identity, a type and (usually) a reference count. Integers, strings, functions, classes and modules are all objects."
            },
            {
              "term": "Name binding",
              "meaning": "The link between an identifier and an object. Assignment, def, class and import all create bindings; none of them copy the object."
            },
            {
              "term": "Reference count",
              "meaning": "A counter stored inside every object, recording how many references point at it. CPython frees the object the moment it reaches zero."
            },
            {
              "term": "Bytecode",
              "meaning": "The compiled form of a function: a sequence of instructions for CPython's stack machine, viewable with the dis module. Cached in .pyc files."
            },
            {
              "term": "Frame",
              "meaning": "The run-time record of one function call: its local variables, its value stack and the position in the bytecode. Generators keep their frame alive between calls."
            },
            {
              "term": "GIL",
              "meaning": "The global interpreter lock in the default CPython build: only one thread executes bytecode at a time. Covered in the concurrency section."
            }
          ]
        },
        {
          "type": "p",
          "text": "Here is the smallest experiment that shows all three ideas. `type(type)` is `type`, so the chain of what-is-this-an-instance-of ends in a loop; `dis` shows the four instructions behind `x + 1`; and `sys.getrefcount` reports the counter that decides when an object dies. The reported number is always one higher than the references you can see, because passing the object as an argument creates a temporary reference, so the script stores the result in a variable before printing."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as model.py. dis shows the stack-machine instructions; getrefcount shows the counter. The count drops from 3 to 2 after b is rebound, because the list that a points to lost one reference.",
          "source": "import dis\nimport sys\n\ndef add_one(x):\n    return x + 1\n\nprint(type(add_one), type(type(add_one)))\ndis.dis(add_one)\n\na = [1, 2, 3]\nb = a\nrc = sys.getrefcount(a)\nprint(\"same object:\", a is b, \"refcount:\", rc)\nb = b + [4]\nrc = sys.getrefcount(a)\nprint(\"a:\", a, \"b:\", b, \"refcount after rebinding b:\", rc)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. The exact instruction names and offsets change between versions (3.12 prints RESUME and BINARY_OP; 3.10 printed BINARY_ADD); the shape does not. Getrefcount reports 3 for a, b and the call itself.",
          "source": "<class 'function'> <class 'type'>\n  4           0 RESUME                   0\n\n  5           2 LOAD_FAST                0 (x)\n              4 LOAD_CONST               1 (1)\n              6 BINARY_OP                0 (+)\n             10 RETURN_VALUE\nsame object: True refcount: 3\na: [1, 2, 3] b: [1, 2, 3, 4] refcount after rebinding b: 2"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: what the docs promise and what they do not",
          "text": "The dis documentation states that bytecode is a CPython implementation detail with no guarantee that it will not be added, removed or changed between versions, so use it to understand and to settle a question, never as an API. The language reference says the same about reference counting: CPython collects most objects as soon as they become unreachable, but other implementations act differently, and you should not depend on immediate finalization, so always close files explicitly with `with`. Code that leans on refcount timing works on CPython and leaks file handles elsewhere."
        }
      ]
    },
    {
      "id": "generators",
      "title": "Iterators and generators: lazy, single-pass pipelines",
      "blocks": [
        {
          "type": "p",
          "text": "A `for` loop calls `iter()` on its target to get an iterator, then calls `next()` on that iterator until it raises `StopIteration`. Any object with `__iter__` and `__next__` follows this protocol, and lists, files, dicts and ranges all do. A **generator function** is the cheap way to write one: if the body contains `yield`, calling the function does not run the body. It returns a generator object that holds a frame, and each `next()` resumes the frame until the next `yield`, which suspends it again with its local variables intact."
        },
        {
          "type": "p",
          "text": "That suspension is the whole trick. A generator is a function whose frame outlives the call. Because the frame stays alive, a generator can hold an open file, a loop counter or a partially built result between values, and because nothing runs until someone asks, a chain of generators forms a pull-based pipeline: the consumer asks the last stage for a value, which asks the stage before it, back to the file reader. Each line travels through every stage before the next line is read, so memory use is one line, not the whole file."
        },
        {
          "type": "p",
          "text": "Three features go beyond simple iteration. `send(value)` resumes the generator and makes the paused `yield` expression evaluate to that value, which turns generators into coroutines, and asyncio's `await` is built on the same mechanism. `yield from sub` delegates to another generator and forwards `send` and `throw` to it, which is how recursive structures like trees are flattened without a loop per level. And a `return value` inside a generator becomes the `value` attribute of the `StopIteration` that ends it. The costs are real: a generator is single-pass, so a second loop over an exhausted generator silently sees nothing; it has no `len()` and no indexing; and an exception raised inside it surfaces when the consumer iterates, not where you built the pipeline."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as gen.py. Watch the frame line number move as the generator pauses, see the generator object stay tiny while the list is megabytes, and see the second sum return 0 because the generator is spent.",
          "source": "import sys\n\ndef counter():\n    print(\"start\")\n    x = yield 1\n    print(\"got\", x)\n    yield 2\n\ng = counter()\nprint(\"created:\", g.gi_frame.f_lineno, \"suspended\" if g.gi_frame else \"\")\nprint(next(g))\nprint(\"paused at line\", g.gi_frame.f_lineno)\nprint(g.send(\"hi\"))\ntry:\n    next(g)\nexcept StopIteration:\n    print(\"exhausted, frame is\", g.gi_frame)\n\nsquares_list = [i * i for i in range(1_000_000)]\nsquares_gen = (i * i for i in range(1_000_000))\nprint(\"list:\", sys.getsizeof(squares_list), \"bytes; generator:\", sys.getsizeof(squares_gen), \"bytes\")\nprint(sum(squares_gen), sum(squares_gen))\n\ndef flatten(items):\n    for item in items:\n        if isinstance(item, list):\n            yield from flatten(item)\n        else:\n            yield item\n\nprint(list(flatten([1, [2, [3, 4]], 5])))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. Creating the generator printed nothing from its body; 'start' appears only on the first next(). The sizes come from sys.getsizeof and measure the container, not the integers inside the list.",
          "source": "created: 3 suspended\nstart\n1\npaused at line 5\ngot hi\n2\nexhausted, frame is None\nlist: 8448728 bytes; generator: 200 bytes\n333332833333500000 0\n[1, 2, 3, 4, 5]"
        },
        {
          "type": "p",
          "text": "Now the claim that matters in production: a pipeline keeps memory flat. The script below writes a 25 MB log of 500,000 lines, counts errors per service twice, once by reading everything into lists and once through chained generators, and uses `tracemalloc` to record the peak memory allocated by Python in each case. It finishes with the single-pass bug that bites teams in code review: a generator used twice."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as pipeline.py. The eager version holds the whole file as a list of strings; the lazy version holds one line at a time. The last three lines show a generator consumed by sum() leaving nothing for set().",
          "source": "import os\nimport random\nimport tempfile\nimport tracemalloc\n\nrandom.seed(1)\n\npath = os.path.join(tempfile.mkdtemp(), \"app.log\")\nservices = [\"auth\", \"billing\", \"search\", \"cart\"]\nwith open(path, \"w\") as f:\n    for i in range(500_000):\n        level = \"ERROR\" if i % 7 == 0 else \"INFO\"\n        f.write(f\"2026-01-01T00:00:00 {level} {random.choice(services)} request {i} done\\n\")\nprint(\"file MB:\", round(os.path.getsize(path) / 1e6, 1))\n\ndef read_lines(path):\n    with open(path) as f:\n        for line in f:\n            yield line.rstrip()\n\ndef errors(lines):\n    return (line for line in lines if \" ERROR \" in line)\n\ndef count_by_service(lines):\n    counts = {}\n    for line in lines:\n        service = line.split()[2]\n        counts[service] = counts.get(service, 0) + 1\n    return counts\n\ndef eager(path):\n    lines = open(path).read().splitlines()\n    errs = [line for line in lines if \" ERROR \" in line]\n    return count_by_service(errs)\n\nfor name, fn in [(\"eager\", lambda: eager(path)),\n                 (\"lazy\", lambda: count_by_service(errors(read_lines(path))))]:\n    tracemalloc.start()\n    result = fn()\n    _, peak = tracemalloc.get_traced_memory()\n    tracemalloc.stop()\n    print(f\"{name:6} peak {peak / 1024:10,.0f} KiB  {sorted(result.items())}\")\n\nids = read_lines(path)\ntotal = sum(1 for _ in ids)\nunique = set(ids)\nprint(\"second pass sees:\", total, len(unique))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2 (the log is seeded, so the counts repeat). The eager peak is about 72 MiB for a 25.6 MB file; the lazy peak is 23 KiB. The final line is the bug: 500000 items counted, then an empty set.",
          "source": "file MB: 25.6\neager  peak     73,572 KiB  [('auth', 17834), ('billing', 18043), ('cart', 17997), ('search', 17555)]\nlazy   peak         23 KiB  [('auth', 17834), ('billing', 18043), ('cart', 17997), ('search', 17555)]\nsecond pass sees: 500000 0"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: sizing a 20 GB log job",
          "text": "Say the nightly job reads a 20 GB log. The measurement above shows an eager read costs roughly 3 times the file size in Python memory (73,572 KiB peak for a 25.6 MB file, which is 2.9x, because each line becomes a separate str object with its own header). So 20 GB of log needs on the order of 58 GB of RAM if read eagerly (20 GB x 2.9). The generator pipeline needs a few kilobytes plus the output dictionary. The trade-off is that you give up a second pass; if the job needs two passes, either re-open the file (cheap, the page cache holds it) or write the intermediate result to disk. Always confirm with tracemalloc or peak RSS rather than trusting the arithmetic."
        }
      ]
    },
    {
      "id": "decorators-context",
      "title": "Decorators, closures and context managers",
      "blocks": [
        {
          "type": "p",
          "text": "A **closure** is a function that remembers variables from the scope where it was defined. When an inner function refers to a name from an enclosing function, CPython stores that variable in a cell that both functions share, and the cell survives after the outer function returns. A **decorator** is a closure factory with a convention: `@deco` above `def f` means `f = deco(f)`, executed once, when the `def` statement runs. The name `f` now points at whatever `deco` returned, usually a wrapper closure that calls the original. This is why decoration happens at import time, why importing a module can print things, and why stacked decorators apply bottom-up."
        },
        {
          "type": "p",
          "text": "A decorator with arguments, such as `@retry(times=3)`, is one more layer: `retry(times=3)` runs first and must return the real decorator. That gives three nested functions, which looks heavy but is only the same rule applied twice. Two mistakes cause most decorator bugs. The wrapper must `return` what the wrapped function returns, otherwise every decorated function starts returning `None` while still looking fine in a quick test. And the wrapper should use `functools.wraps(fn)`, which copies `__name__`, `__doc__` and annotations onto the wrapper and sets `__wrapped__`; without it, logs, pytest output, `help()` and any framework that reads signatures (FastAPI does) see a function called `wrapper` with a signature of `*args, **kwargs`."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as deco.py. First the cost of leaving out wraps; then the order in which stacked factories and decorators run; then a retry decorator that succeeds on its third call; then a class decorator that registers and returns the class.",
          "source": "import functools\nimport inspect\n\ndef log_calls(fn):\n    def wrapper(*args, **kwargs):\n        return fn(*args, **kwargs)\n    return wrapper\n\ndef log_calls_wraps(fn):\n    @functools.wraps(fn)\n    def wrapper(*args, **kwargs):\n        return fn(*args, **kwargs)\n    return wrapper\n\n@log_calls\ndef a(x: int) -> int:\n    \"Double x.\"\n    return x * 2\n\n@log_calls_wraps\ndef b(x: int) -> int:\n    \"Double x.\"\n    return x * 2\n\nprint(a.__name__, a.__doc__, inspect.signature(a))\nprint(b.__name__, b.__doc__, inspect.signature(b), b.__wrapped__.__name__)\n\ndef tag(name):\n    print(\"factory\", name)\n    def deco(fn):\n        print(\"decorating\", fn.__name__, \"with\", name)\n        return fn\n    return deco\n\nprint(\"--- defining f\")\n@tag(\"a\")\n@tag(\"b\")\ndef f():\n    pass\n\ndef retry(times=3, exceptions=(ConnectionError,)):\n    def decorator(fn):\n        @functools.wraps(fn)\n        def wrapper(*args, **kwargs):\n            for attempt in range(1, times + 1):\n                try:\n                    return fn(*args, **kwargs)\n                except exceptions as exc:\n                    print(f\"attempt {attempt} failed: {exc!r}\")\n                    if attempt == times:\n                        raise\n        return wrapper\n    return decorator\n\ncalls = {\"n\": 0}\n\n@retry(times=3)\ndef flaky():\n    calls[\"n\"] += 1\n    if calls[\"n\"] < 3:\n        raise ConnectionError(\"reset\")\n    return \"ok after %d calls\" % calls[\"n\"]\n\nprint(flaky())\n\nREGISTRY = {}\ndef register(cls):\n    REGISTRY[cls.__name__] = cls\n    return cls\n\n@register\nclass EmailHandler:\n    pass\n\nprint(list(REGISTRY))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. Line 1 is the damage without wraps: the name is wrapper, the docstring is gone and the signature is lost. The factories run top-down (a, then b) but the decorators apply bottom-up (b, then a).",
          "source": "wrapper None (*args, **kwargs)\nb Double x. (x: int) -> int b\n--- defining f\nfactory a\nfactory b\ndecorating f with b\ndecorating f with a\nattempt 1 failed: ConnectionError('reset')\nattempt 2 failed: ConnectionError('reset')\nok after 3 calls\n['EmailHandler']"
        },
        {
          "type": "p",
          "text": "A **context manager** packages setup and teardown behind `with`. The statement calls `__enter__`, binds its return value after `as`, runs the body, and then always calls `__exit__(exc_type, exc, tb)`, passing three `None` values if the body succeeded. If `__exit__` returns a truthy value the exception is suppressed; otherwise it propagates after cleanup. `contextlib.contextmanager` writes one as a generator: code before `yield` is setup, code after is teardown, and an exception in the body is thrown into the generator at the `yield`. That last detail is the common bug. Cleanup placed after a bare `yield` is skipped when the body fails, so it has to sit in a `finally`. `ExitStack` handles a dynamic number of contexts, and `suppress` replaces a try/except/pass for one expected exception."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as ctx.py. The broken lock helper leaves the lock held after an exception; the fixed one releases it. Then a class-based manager that suppresses KeyError by returning True, and an ExitStack closing a list of files.",
          "source": "import threading\nfrom contextlib import contextmanager, ExitStack, suppress\n\n@contextmanager\ndef broken(lock):\n    lock.acquire()\n    yield\n    lock.release()\n\n@contextmanager\ndef fixed(lock):\n    lock.acquire()\n    try:\n        yield\n    finally:\n        lock.release()\n\nfor cm in (broken, fixed):\n    lock = threading.Lock()\n    with suppress(ValueError):\n        with cm(lock):\n            raise ValueError(\"boom\")\n    print(cm.__name__, \"lock still held:\", lock.locked())\n\nclass Section:\n    def __enter__(self):\n        print(\"enter\")\n        return self\n    def __exit__(self, exc_type, exc, tb):\n        print(\"exit saw\", exc_type.__name__ if exc_type else None)\n        return exc_type is KeyError\n\nwith Section():\n    raise KeyError(\"swallowed\")\nprint(\"continued after KeyError\")\n\nwith ExitStack() as stack:\n    files = [stack.enter_context(open(p, \"w\")) for p in (\"a.tmp\", \"b.tmp\")]\n    print([f.closed for f in files])\nprint([f.closed for f in files])"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. 'broken' leaves the lock held, which is how one failed request deadlocks every later one. __exit__ saw KeyError and its True return made the with statement swallow it.",
          "source": "broken lock still held: True\nfixed lock still held: False\nenter\nexit saw KeyError\ncontinued after KeyError\n[False, False]\n[True, True]"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: retries and idempotency",
          "text": "AWS's Builders' Library article on timeouts, retries and backoff with jitter recommends waiting between tries, adding jitter so clients do not retry in lockstep, limiting attempts, and retrying at a single point in the stack, and it warns that APIs with side effects are not safe to retry unless they provide idempotency. A hand-written retry decorator should therefore randomise and cap its sleep and name only transient exceptions. Stripe's API documents idempotency keys for the same reason: a client that retries a POST after a connection error sends the same key, and the server returns the saved result instead of performing the operation twice."
        }
      ]
    },
    {
      "id": "attribute-lookup",
      "title": "Attribute lookup, descriptors and __slots__",
      "blocks": [
        {
          "type": "p",
          "text": "When you write `obj.x`, Python calls `type(obj).__getattribute__(obj, 'x')`, and the default implementation follows a fixed order that the Python descriptor HowTo spells out: data descriptors on the class have the highest priority, then the instance's own `__dict__`, then non-data descriptors and plain class attributes, and finally `__getattr__` if the class defines one. Learn that order and a surprising amount of Python stops being magic."
        },
        {
          "type": "p",
          "text": "A **descriptor** is any object whose class defines `__get__`, and optionally `__set__` or `__delete__`. If it defines `__set__` or `__delete__` it is a **data descriptor** and beats the instance dictionary; if it defines only `__get__` it is a **non-data descriptor** and the instance dictionary beats it. `property` is a data descriptor written in C. Plain functions are non-data descriptors: a function's `__get__` returns a bound method that remembers the instance, which is exactly where `self` comes from. It also explains two facts that look unrelated. You can shadow a method by assigning to an instance attribute of the same name, because functions are non-data descriptors, and you cannot shadow a property that way, because it is a data descriptor."
        },
        {
          "type": "p",
          "text": "Write your own descriptor when the same validation or conversion logic applies to many attributes. `__set_name__` is called when the class body finishes, so a descriptor can learn which attribute name it was assigned to without you typing the name twice. For one attribute, use a property; a descriptor class for a single field is ceremony. ORMs, dataclass fields and Django model fields all use this machinery, so reading a descriptor is a skill you will use even if you rarely write one."
        },
        {
          "type": "p",
          "text": "`__getattr__` and `__getattribute__` are easy to confuse. `__getattr__` is the fallback called only when normal lookup fails, so it is safe for proxies and lazy attributes. `__getattribute__` intercepts every access, including `self.__dict__` inside it, so a careless implementation recurses until `RecursionError`. When you must override it, delegate with `object.__getattribute__(self, name)`."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as lookup.py. Positive is a data descriptor shared by two attributes. The instance dict cannot shadow it, but an instance attribute does shadow a method. A.__getattr__ is skipped for x and used for y until y is assigned.",
          "source": "class Positive:\n    def __set_name__(self, owner, name):\n        self.private = \"_\" + name\n\n    def __get__(self, obj, objtype=None):\n        if obj is None:\n            return self\n        return getattr(obj, self.private)\n\n    def __set__(self, obj, value):\n        if value <= 0:\n            raise ValueError(self.private[1:] + \" must be positive\")\n        setattr(obj, self.private, value)\n\nclass Order:\n    qty = Positive()\n    price = Positive()\n\n    def __init__(self, qty, price):\n        self.qty = qty\n        self.price = price\n\no = Order(2, 10)\nprint(o.qty, o.__dict__)\ntry:\n    o.price = -1\nexcept ValueError as e:\n    print(\"ValueError:\", e)\n\no.__dict__[\"qty\"] = 999\nprint(\"instance dict cannot shadow a data descriptor:\", o.qty)\n\nclass Plain:\n    def method(self):\n        return \"m\"\n\np = Plain()\nprint(type(Plain.__dict__[\"method\"]).__name__, type(p.method).__name__, Plain.method.__get__(p, Plain)())\np.method = lambda: \"shadowed\"\nprint(\"instance attr shadows function:\", p.method())\n\nclass A:\n    x = 1\n    def __getattr__(self, name):\n        return \"fallback:\" + name\n\na = A()\nprint(a.x, a.y)\na.y = 5\nprint(a.y)\n\nclass Traced:\n    def __init__(self):\n        self.value = 1\n    def __getattribute__(self, name):\n        print(\"get\", name)\n        return object.__getattribute__(self, name)\n\nprint(Traced().value)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. The instance dict holds _qty and _price (the private names chosen by __set_name__); writing qty into the dict directly changes nothing visible because the data descriptor wins. The last two lines show __getattribute__ tracing a single access.",
          "source": "2 {'_qty': 2, '_price': 10}\nValueError: price must be positive\ninstance dict cannot shadow a data descriptor: 2\nfunction method m\ninstance attr shadows function: shadowed\n1 fallback:y\n5\nget value\n1"
        },
        {
          "type": "p",
          "text": "**`__slots__`** attacks a different cost. A normal instance stores its attributes in a per-instance dictionary, which is flexible and expensive. Declaring `__slots__ = ('x', 'y')` replaces that dictionary with fixed slots: instances get smaller, assigning an attribute that is not listed raises `AttributeError`, and there is no `__dict__` or `__weakref__` unless you list them. A subclass that does not declare its own `__slots__` gets a `__dict__` again and loses the saving. Slots are worth it when you create millions of small objects; they are a poor default for ordinary classes because they block dynamic attributes and make multiple inheritance awkward."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as slots.py. getsizeof on an instance and its __dict__, the subclass trap, the AttributeError for an undeclared attribute, and tracemalloc totals for a million instances of each class.",
          "source": "import sys\nimport tracemalloc\nfrom dataclasses import dataclass\n\nclass Plain:\n    def __init__(self, x, y):\n        self.x, self.y = x, y\n\nclass Slotted:\n    __slots__ = (\"x\", \"y\")\n    def __init__(self, x, y):\n        self.x, self.y = x, y\n\nclass SubOfSlotted(Slotted):\n    pass\n\nfor cls in (Plain, Slotted):\n    o = cls(1, 2)\n    dict_size = sys.getsizeof(o.__dict__) if hasattr(o, \"__dict__\") else 0\n    print(cls.__name__, \"object\", sys.getsizeof(o), \"dict\", dict_size)\n\nprint(\"subclass has __dict__:\", hasattr(SubOfSlotted(1, 2), \"__dict__\"))\ntry:\n    Slotted(1, 2).z = 3\nexcept AttributeError as e:\n    print(\"AttributeError:\", e)\n\ntracemalloc.start()\nbaseline = list(range(1_000_000))\nbase_mb, _ = tracemalloc.get_traced_memory()\ntracemalloc.stop()\nprint(f\"baseline, a list of 1M ints: {base_mb / 1e6:6.1f} MB\")\n\nfor cls in (Plain, Slotted):\n    tracemalloc.start()\n    objs = [cls(i, i) for i in range(1_000_000)]\n    current, _ = tracemalloc.get_traced_memory()\n    tracemalloc.stop()\n    print(f\"{cls.__name__:8} 1M objects: {current / 1e6:6.1f} MB\")\n    del objs"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2 (sizes differ across versions and platforms). A million Slotted instances take 88.4 MB against 120.4 MB for Plain. Both totals include 40.0 MB for the integers and the list holding the objects (the baseline line), which the worked example subtracts.",
          "source": "Plain object 48 dict 296\nSlotted object 48 dict 0\nsubclass has __dict__: True\nAttributeError: 'Slotted' object has no attribute 'z'\nbaseline, a list of 1M ints:   40.0 MB\nPlain    1M objects:  120.4 MB\nSlotted  1M objects:   88.4 MB"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: what slots saved",
          "text": "Plain used 120.4 MB for 1,000,000 objects and Slotted used 88.4 MB, a difference of 32.0 MB, or 32 bytes per object, 26.6 percent of the total (32.0 / 120.4). But the totals include the integers and the list that holds the objects, which the baseline line measures at 40.0 MB (a list of one million ints). Subtract that from both and the object structures are 80.4 MB against 48.4 MB, so slots removed 32.0 / 80.4, about 40 percent of the per-object cost. The honest summary is that slots cut per-object overhead by roughly a third to a half for tiny objects, and almost nothing for objects that mostly hold large values. Do not read the 'dict 296' figure as the per-instance cost: getsizeof on __dict__ measures only that dictionary, and the tracemalloc totals are the reliable number. Measure on your own classes before adding slots."
        }
      ]
    },
    {
      "id": "classes-mro-data-model",
      "title": "Classes under the hood: metaclasses, MRO and the data model",
      "blocks": [
        {
          "type": "p",
          "text": "A `class` statement is a function call in disguise. Python runs the class body to collect a namespace, then calls the **metaclass** (by default `type`) with the class name, the bases and that namespace, and binds the result to the name. `type('Dynamic', (Base,), {'y': 2})` does exactly what the statement form does. A custom metaclass overrides that step, which is how enums, ORMs and abstract base classes hook class creation. The Python data model reference documents `__init_subclass__`, which covers the most common reason people think they need a metaclass: it runs on the parent whenever a subclass is defined, so registries and validation need no metaclass. Reach for a metaclass only when you must change the class namespace before the class exists or control `isinstance` behaviour, and expect to explain it to every future reader."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as meta.py. The metaclass prints when each class is built, including one created by calling type() directly. Plugin shows the same registry pattern with __init_subclass__ and a class keyword argument, with no metaclass.",
          "source": "class Meta(type):\n    def __new__(mcls, name, bases, ns):\n        print(\"Meta.__new__\", name, [b.__name__ for b in bases], sorted(k for k in ns if not k.startswith(\"__\")))\n        return super().__new__(mcls, name, bases, ns)\n\n    def __init__(cls, name, bases, ns):\n        print(\"Meta.__init__\", name)\n        super().__init__(name, bases, ns)\n\nclass Base(metaclass=Meta):\n    pass\n\nclass Child(Base):\n    x = 1\n\n# the same thing without the class statement\nDynamic = type(\"Dynamic\", (Base,), {\"y\": 2})\nprint(type(Child), type(Dynamic), Dynamic.y)\n\nclass Plugin:\n    registry = {}\n    def __init_subclass__(cls, key=None, **kw):\n        super().__init_subclass__(**kw)\n        Plugin.registry[key or cls.__name__.lower()] = cls\n\nclass Csv(Plugin, key=\"csv\"):\n    pass\n\nclass Json(Plugin):\n    pass\n\nprint(Plugin.registry)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. Every class statement and the type() call route through Meta.__new__ and Meta.__init__. The registry gets csv and json without any metaclass.",
          "source": "Meta.__new__ Base [] []\nMeta.__init__ Base\nMeta.__new__ Child ['Base'] ['x']\nMeta.__init__ Child\nMeta.__new__ Dynamic ['Base'] ['y']\nMeta.__init__ Dynamic\n<class '__main__.Meta'> <class '__main__.Meta'> 2\n{'csv': <class '__main__.Csv'>, 'json': <class '__main__.Json'>}"
        },
        {
          "type": "p",
          "text": "With several bases, Python must decide which parent's method to use. It computes a **method resolution order** (MRO) per class using C3 linearisation: a class always precedes its bases, and the left-to-right order in which bases are listed is preserved. The result is in `Cls.__mro__`, and it raises `TypeError` when no consistent order exists. `super()` does not mean 'my parent'. It means 'the next class after this one in the MRO of the instance', which in a diamond is a sibling. For `D(B, C)` where both inherit from `A`, the MRO is D, B, C, A, object, so `B`'s `super().hi()` reaches `C` before `A`. That is what makes cooperative multiple inheritance work: if every class calls `super()` and forwards the arguments it does not consume, each method runs exactly once."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as mro.py. The diamond runs D, B, C, A in that order. Audit calls super().__init__() without forwarding kwargs, so Base never sees name. The last block makes an inconsistent hierarchy on purpose.",
          "source": "class A:\n    def hi(self):\n        print(\"A\")\n\nclass B(A):\n    def hi(self):\n        print(\"B\")\n        super().hi()\n\nclass C(A):\n    def hi(self):\n        print(\"C\")\n        super().hi()\n\nclass D(B, C):\n    def hi(self):\n        print(\"D\")\n        super().hi()\n\nD().hi()\nprint([k.__name__ for k in D.__mro__])\n\nclass Base:\n    def __init__(self, **kwargs):\n        self.name = kwargs.get(\"name\")\n\nclass Audit:\n    def __init__(self, **kwargs):\n        super().__init__()          # drops kwargs\n        self.events = []\n\nclass Service(Audit, Base):\n    def __init__(self, **kwargs):\n        super().__init__(**kwargs)\n\nprint(\"name:\", Service(name=\"billing\").name)\n\ntry:\n    class X: pass\n    class Y(X): pass\n    class Z(X, Y): pass\nexcept TypeError as e:\n    print(\"TypeError:\", e)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. Every class ran once, in MRO order. name is None because Audit swallowed the keyword; the fix is super().__init__(**kwargs). The TypeError text is how Python reports a contradictory hierarchy.",
          "source": "D\nB\nC\nA\n['D', 'B', 'C', 'A', 'object']\nname: None\nTypeError: Cannot create a consistent method resolution\norder (MRO) for bases X, Y"
        },
        {
          "type": "p",
          "text": "The rest of the data model is a set of protocols that dictionaries, sets, sorting and logging rely on. The most important is the contract between `__eq__` and `__hash__`: if `a == b` then `hash(a) == hash(b)`. A set finds a bucket by hash and confirms with equality, so objects that are equal but hash differently produce duplicates and missed lookups. A hash must also stay stable while the object sits in a container, so hashing on mutable fields strands it in the wrong bucket after a change. If a class defines `__eq__` and not `__hash__`, Python sets `__hash__` to `None` and the instances become unhashable, which the reference documents as intended protection. Dataclasses apply the same rule: `eq=True` without `frozen=True` leaves `__hash__` as None, and `frozen=True` generates one. Return `NotImplemented` from `__eq__` for foreign types so Python can try the other side, give a class full ordering with `functools.total_ordering` (fill in the rest from `__eq__` and one comparison, at some speed cost) or, for several fields, `@dataclass(order=True)`, and give every class a `__repr__` meant for developers, since `str()` falls back to it and containers always use `repr()` of their elements."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as datamodel.py. Defining only __eq__ removes the hash; mutating a hashed field loses the object inside a set; frozen dataclasses hash and plain ones do not; print uses __str__ but a list shows __repr__; order=True gives sorting.",
          "source": "from dataclasses import dataclass, field\n\nclass P:\n    def __init__(self, x):\n        self.x = x\n    def __eq__(self, other):\n        return self.x == other.x\n\nprint(\"P.__hash__ is\", P.__hash__)\ntry:\n    {P(1), P(1)}\nexcept TypeError as e:\n    print(\"TypeError:\", e)\n\nclass Bad:\n    def __init__(self, x):\n        self.x = x\n    def __eq__(self, other):\n        return self.x == other.x\n    def __hash__(self):\n        return hash(self.x)\n\nitem = Bad(1)\ns = {item}\nitem.x = 2\nprint(\"mutated key still in set:\", item in s, \"| set contents:\", [i.x for i in s])\n\n@dataclass\nclass Mutable:\n    a: int\n@dataclass(frozen=True)\nclass Frozen:\n    a: int\nprint(Mutable.__hash__, hash(Frozen(1)) == hash(Frozen(1)))\n\nclass T:\n    def __repr__(self):\n        return \"T(1)\"\n    def __str__(self):\n        return \"one\"\nt = T()\nprint(t, [t], f\"{t}\", repr(t))\n\n@dataclass(order=True)\nclass Version:\n    major: int\n    minor: int\nprint(Version(1, 2) < Version(1, 10), sorted([Version(2, 0), Version(1, 9)]))\n\nclass Money:\n    def __init__(self, amount, cur):\n        self._key = (amount, cur)\n    def __eq__(self, other):\n        if not isinstance(other, Money):\n            return NotImplemented\n        return self._key == other._key\n    def __hash__(self):\n        return hash(self._key)\nprint(Money(1, \"EUR\") == Money(1, \"EUR\"), Money(1, \"EUR\") == 1, len({Money(1, \"EUR\"), Money(1, \"EUR\")}))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. 'mutated key still in set: False' while the set visibly contains the object is the stranded-bucket bug. Money(1, 'EUR') == 1 is False because NotImplemented lets Python fall back to identity comparison.",
          "source": "P.__hash__ is None\nTypeError: unhashable type: 'P'\nmutated key still in set: False | set contents: [2]\nNone True\none [T(1)] one T(1)\nTrue [Version(major=1, minor=9), Version(major=2, minor=0)]\nTrue False 1"
        }
      ]
    },
    {
      "id": "typing",
      "title": "Type hints, static checking and validation at the boundary",
      "blocks": [
        {
          "type": "p",
          "text": "Type hints are metadata. CPython stores annotations and otherwise ignores them, so `def first(xs: list[int])` happily accepts a list of strings. A **static checker** such as mypy or pyright reads the source without running it, follows the annotations through your code and reports contradictions before they ship. Editors use the same information for completion, and libraries such as FastAPI and Pydantic read annotations at run time to build validation. So there are two separate consumers of the same syntax, and you have to decide for each piece of data which one is responsible for it."
        },
        {
          "type": "p",
          "text": "The vocabulary you need is small. `X | None` is how you write an optional value, and the checker then forces you to narrow it before use; `dict.get` returns exactly such a type, which is why 'this call can return None' is the most common finding in a first strict run. `Protocol` is structural typing: anything with a `close()` method matches a `Closeable` protocol without inheriting from it, which keeps dependency boundaries and test doubles light. `TypedDict` describes the shape of a dict that came from JSON, `Literal` restricts a value to specific constants, and `@overload` lets one function declare different return types for different argument types while having a single implementation. In CI, run the checker in strict mode on new code, ratchet old modules with per-module settings, and treat `Any` and `type: ignore` as debt that someone should be able to count."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as typed.py. It runs fine under Python and is wrong in four places. The first run shows what the interpreter notices; the second command shows what the checker notices.",
          "source": "from dataclasses import dataclass\nfrom typing import Literal, Protocol, TypedDict\n\nclass Closeable(Protocol):\n    def close(self) -> None: ...\n\nclass Event(TypedDict):\n    kind: Literal[\"created\", \"deleted\"]\n    id: int\n\n@dataclass\nclass User:\n    email: str\n\nUSERS: dict[int, User] = {}\n\ndef first(xs: list[int]) -> int:\n    return xs[0]\n\ndef domain(uid: int) -> str:\n    user = USERS.get(uid)\n    return user.email.split(\"@\")[1]\n\ndef shutdown(resources: list[Closeable]) -> None:\n    for r in resources:\n        r.close()\n\nclass NoClose:\n    pass\n\nev: Event = {\"kind\": \"renamed\", \"id\": 1}\nprint(first([\"a\"]))\nshutdown([NoClose()])"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output of python typed.py. Python prints 'a' for first(['a']) without complaint, ignores the invalid TypedDict, and only fails at the last line when close() is missing, at run time, in production.",
          "source": "a\nTraceback (most recent call last):\n  File \"typed.py\", line 33, in <module>\n    shutdown([NoClose()])\n  File \"typed.py\", line 26, in shutdown\n    r.close()\nAttributeError: 'NoClose' object has no attribute 'close'"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output of mypy --strict typed.py (mypy 2.5.0). The checker finds all four problems without running the program: the None from dict.get, the bad Literal, the wrong list item type and the object that does not satisfy the Protocol.",
          "source": "typed.py:22: error: Item \"None\" of \"User | None\" has no attribute \"email\"  [union-attr]\ntyped.py:31: error: Incompatible types (expression has type \"Literal['renamed']\", TypedDict item \"kind\" has type \"Literal['created', 'deleted']\")  [typeddict-item]\ntyped.py:32: error: List item 0 has incompatible type \"str\"; expected \"int\"  [list-item]\ntyped.py:33: error: List item 0 has incompatible type \"NoClose\"; expected \"Closeable\"  [list-item]\nFound 4 errors in 1 file (checked 1 source file)"
        },
        {
          "type": "p",
          "text": "Because hints are not enforced, data that crosses a trust boundary still needs real validation. The standard split is: Pydantic where untrusted data enters (request bodies, config files, queue messages), plain dataclasses inside. A **dataclass** is standard library, generates `__init__`, `__repr__` and `__eq__`, supports `frozen`, `slots` and `field(default_factory=...)`, and does not validate anything. `attrs` is the older, richer cousin with validators and converters. **Pydantic** validates and, in its default lax mode, coerces: the string '42' becomes the int 42, bad input raises a `ValidationError` with the field location, and `StrictInt` turns coercion off. Convert once at the edge and the core logic can trust its types."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as boundary.py (needs pip install pydantic). A dataclass accepts nonsense because its annotations are hints; Pydantic coerces a numeric string, rejects 'forty' with a location and error type, and refuses coercion for a StrictInt. Dataclasses reject a mutable default.",
          "source": "from dataclasses import dataclass\nfrom pydantic import BaseModel, StrictInt, ValidationError\n\n@dataclass(frozen=True, slots=True)\nclass Point:\n    x: float\n    y: float\n\nprint(Point(\"not\", \"numbers\"))\n\nclass Signup(BaseModel):\n    email: str\n    age: int\n\nprint(repr(Signup.model_validate({\"email\": \"a@b.co\", \"age\": \"42\"}).age))\ntry:\n    Signup.model_validate({\"email\": \"a@b.co\", \"age\": \"forty\"})\nexcept ValidationError as e:\n    print(e.errors()[0][\"loc\"], e.errors()[0][\"type\"])\n\nclass Strict(BaseModel):\n    age: StrictInt\ntry:\n    Strict.model_validate({\"age\": \"42\"})\nexcept ValidationError as e:\n    print(\"strict:\", e.errors()[0][\"type\"])\n\ntry:\n    @dataclass\n    class Basket:\n        tags: list[str] = []\nexcept ValueError as e:\n    print(\"ValueError:\", e)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output with pydantic 2.14.4 on Python 3.12.2. The Point holds strings in float fields without complaint; the Pydantic model returned the int 42 from the string; the strict model rejected it.",
          "source": "Point(x='not', y='numbers')\n42\n('age',) int_parsing\nstrict: int_type\nValueError: mutable default <class 'list'> for field tags is not allowed: use default_factory"
        }
      ]
    },
    {
      "id": "memory",
      "title": "Memory: reference counting, the cycle collector and leaks",
      "blocks": [
        {
          "type": "p",
          "text": "CPython frees memory mostly by reference counting. Every object counts the references to it, and the moment the count reaches zero the object is freed, immediately and deterministically, which is why a file object opened in a function is usually closed when the function returns. Reference counting cannot free a cycle: two objects that point at each other each keep the other's count at one even when nothing else can reach them. For that there is a second mechanism, a generational cycle collector in the `gc` module. New objects start in generation 0; when the allocations minus deallocations exceed a threshold the collector examines the young generation, and objects that survive move to older generations that are scanned less often. The `gc` documentation describes this and notes that thresholds and generation handling have changed between releases (3.14 changed the collector, and 3.14.5 restored threshold2 to its 3.13 behaviour), so treat tuning advice as version-specific."
        },
        {
          "type": "p",
          "text": "A Python process 'leaks' when something still references objects you no longer need, so neither mechanism may free them. The usual suspects are a module-level list or dict that only grows, an unbounded cache, `lru_cache` on a method (the cache key includes `self`, so every instance stays alive), a callback or listener that is never unsubscribed, a closure that captures a large object, and an exception stored somewhere with its traceback, since frames keep their locals alive. `weakref` is the tool for caches and observer lists: a weak reference does not increase the count, and `WeakValueDictionary` entries vanish when their value dies. To find a leak, take two `tracemalloc` snapshots and diff them: `compare_to(before, 'lineno')` lists the source lines whose allocations are still alive and growing. The documentation notes that storing more than one frame per allocation costs extra memory and CPU, and that tracing should start early or via `PYTHONTRACEMALLOC`."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as cycles.py. With the collector off, two objects that reference each other survive del; gc.collect() frees them; a WeakValueDictionary entry disappears as soon as its only strong reference is deleted.",
          "source": "import gc\nimport weakref\n\nclass N:\n    pass\n\ngc.disable()\na, b = N(), N()\na.other, b.other = b, a\nr = weakref.ref(a)\ndel a, b\nprint(\"freed by refcount alone:\", r() is None)\nprint(\"gc.collect() found:\", gc.collect(), \"objects\")\nprint(\"freed after collect:\", r() is None)\n\nprint(\"gc thresholds:\", gc.get_threshold())\n\ncache = weakref.WeakValueDictionary()\nobj = N()\ncache[\"k\"] = obj\nprint(\"cached:\", \"k\" in cache)\ndel obj\nprint(\"after del:\", \"k\" in cache)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. The first line is False because refcounting alone cannot free the cycle. The number gc.collect() reports varies by version and includes the objects' instance dictionaries. (700, 10, 10) is the threshold tuple on this version.",
          "source": "freed by refcount alone: False\ngc.collect() found: 9 objects\nfreed after collect: True\ngc thresholds: (700, 10, 10)\ncached: True\nafter del: False"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as lrutrap.py. The same summary method cached two ways. lru_cache stores self in its cache key and keeps the object alive; cached_property stores the result on the instance, so it dies with it.",
          "source": "import functools\nimport gc\nimport weakref\n\nclass Report:\n    def __init__(self, data):\n        self.data = data\n\n    @functools.lru_cache(maxsize=None)\n    def summary(self):\n        return sum(self.data)\n\nr = Report([1, 2, 3])\nref = weakref.ref(r)\nr.summary()\ndel r\ngc.collect()\nprint(\"lru_cache on method, object freed:\", ref() is None)\n\nclass Report2:\n    def __init__(self, data):\n        self.data = data\n\n    @functools.cached_property\n    def summary(self):\n        return sum(self.data)\n\nr = Report2([1, 2, 3])\nref = weakref.ref(r)\nr.summary\ndel r\ngc.collect()\nprint(\"cached_property, object freed:\", ref() is None)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. With lru_cache(maxsize=None) the Report is never freed. This is the commonest accidental leak in service code.",
          "source": "lru_cache on method, object freed: False\ncached_property, object freed: True"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as leak.py. A cache keyed by (user_id, request_id) never hits and never evicts. Two tracemalloc snapshots taken 50,000 requests apart point at the lines that allocate the growth.",
          "source": "import tracemalloc\n\n_cache = {}\n\ndef load_profile(user_id):\n    return {\"id\": user_id, \"bio\": \"x\" * 200}\n\ndef get_profile(user_id, request_id):\n    key = (user_id, request_id)\n    if key not in _cache:\n        _cache[key] = load_profile(user_id)\n    return _cache[key]\n\ndef handle(n):\n    for request_id in range(n):\n        get_profile(request_id % 50, request_id)\n\ntracemalloc.start(10)\nhandle(1_000)\nbefore = tracemalloc.take_snapshot()\nhandle(50_000)\nafter = tracemalloc.take_snapshot()\nfor stat in after.compare_to(before, \"lineno\")[:3]:\n    print(stat)\nprint(\"cache entries:\", len(_cache))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. Line 11, the cache write, shows 2.5 MiB for one object (the dict that backs the cache); lines 6 and 9 show the per-request garbage kept alive by it. 50,000 entries for 50 distinct users is the bug.",
          "source": "leak.py:6: size=8983 KiB (+8805 KiB), count=99985 (+98000), average=92 B\nleak.py:9: size=2734 KiB (+2680 KiB), count=49984 (+49000), average=56 B\nleak.py:11: size=2560 KiB (+2524 KiB), count=1 (+0), average=2560 KiB\ncache entries: 50000"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: projecting the OOM",
          "text": "The diff shows +8,805 KiB, +2,680 KiB and +2,524 KiB on the three lines, 14,009 KiB in total, for the 49,000 requests between the snapshots (the first run of 1,000 warmed the cache). That is 14,009 x 1,024 / 49,000 = about 293 bytes retained per request. At 100 requests per second the process grows by 293 x 100 = 29,300 bytes per second, which is 29,300 x 86,400 = about 2.5 GB per day. A container limit of 2 GiB (2,147,483,648 bytes) is reached after 2,147,483,648 / 29,300 = about 73,300 seconds, roughly 20 hours, which matches a pod that restarts on a schedule nobody can explain. The fix is a correct key and a bound: key by user_id and use lru_cache(maxsize=10_000), which caps this cache at 10,000 entries. Real services allocate more per request, so run the diff on your own workload instead of reusing this ratio."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as fib.py. A cache removes repeated work but not recursion depth: the first descent still goes n levels deep. Warming the cache bottom-up in steps avoids the RecursionError.",
          "source": "import sys\nfrom functools import lru_cache\n\n@lru_cache(maxsize=None)\ndef fib(n):\n    return n if n < 2 else fib(n - 1) + fib(n - 2)\n\nprint(\"recursion limit:\", sys.getrecursionlimit())\nprint(\"fib(300) ends in\", fib(300) % 1000)\ntry:\n    fib(5000)\nexcept RecursionError as e:\n    print(\"RecursionError:\", e)\nfor n in range(0, 5001, 200):\n    fib(n)\nprint(\"warmed bottom-up, then fib(5000) has\", len(str(fib(5000))), \"digits\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. The limit is 1000 frames and each cached call consumes more than one level, so fib(5000) fails cold and works after warming. Raising the limit instead risks crashing the interpreter.",
          "source": "recursion limit: 1000\nfib(300) ends in 600\nRecursionError: maximum recursion depth exceeded\nwarmed bottom-up, then fib(5000) has 1045 digits"
        }
      ]
    },
    {
      "id": "gil-concurrency",
      "title": "The GIL, threads and processes",
      "blocks": [
        {
          "type": "p",
          "text": "In the default CPython build, the **global interpreter lock** lets only one thread execute Python bytecode at a time. It exists because CPython's memory management (reference counts, allocator state) is not thread-safe, and one coarse lock is a cheap way to protect all of it. Understand three consequences and you can reason about most concurrency questions. First, CPU-bound pure-Python code gets no speed-up from threads: four threads on four cores take turns. Second, the lock is released while a thread waits on blocking I/O, `time.sleep`, and in many C extensions that do heavy work without touching Python objects (hashing large buffers, compression, NumPy kernels), so threads do overlap for those. Third, the GIL protects the interpreter, not your logic. A thread switch can happen between bytecodes, so a read-modify-write on shared data can lose updates unless you hold a lock."
        },
        {
          "type": "p",
          "text": "The interpreter asks the running thread to give up the GIL after a switch interval (`sys.getswitchinterval()`, 5 ms by default), and the thread complies at specific points in the bytecode loop, such as calls and backward jumps. That detail explains why a naive `counter += 1` race is hard to reproduce on modern CPython: the whole statement compiles to LOAD_GLOBAL, LOAD_CONST, BINARY_OP and STORE_GLOBAL with no call in between, so a switch rarely lands inside it. Do not conclude it is safe; the language does not promise it, and the moment anything in the middle is a function call the window opens wide. The script below proves both points by putting `time.sleep(0)` between the read and the write."
        },
        {
          "type": "p",
          "text": "Processes sidestep the GIL because each process has its own interpreter. The price is start-up time and serialisation: arguments and results are pickled to cross the boundary, so the target must be a module-level function, not a lambda, and on macOS and Windows the default start method is `spawn`, which re-imports your module and therefore requires the `if __name__ == '__main__'` guard. A forked worker pool on Linux shares memory copy-on-write, but CPython's reference counts are written whenever an object is touched, so pages are copied anyway and 'shared' read-only data is not shared for long. Choose by workload: asyncio or threads for I/O fan-out, processes for CPU-bound Python, and a native library when the work is numeric."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as gil.py. The same total work done sequentially, with four threads and with four processes: pure-Python primes (holds the GIL), SHA-256 over 1 MB buffers (hashlib releases the GIL for large inputs) and sleep (blocking wait).",
          "source": "import hashlib\nimport sys\nimport time\nfrom concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor\n\ndef count_primes(n):\n    total = 0\n    for k in range(2, n):\n        if all(k % d for d in range(2, int(k ** 0.5) + 1)):\n            total += 1\n    return total\n\ndef sha_loop(_):\n    data = b\"x\" * 1_000_000\n    for _ in range(200):\n        hashlib.sha256(data).digest()\n\ndef sleepy(_):\n    time.sleep(0.5)\n\ndef timed(label, fn):\n    t = time.perf_counter()\n    fn()\n    print(f\"{label:34} {time.perf_counter() - t:5.2f}s\")\n\ndef run(pool_cls, fn, args):\n    with pool_cls(max_workers=4) as pool:\n        list(pool.map(fn, args))\n\nif __name__ == \"__main__\":\n    print(\"cores:\", __import__(\"os\").cpu_count(), \"switch interval:\", sys.getswitchinterval())\n    N = [150_000] * 4\n    timed(\"primes x4 sequential\", lambda: [count_primes(n) for n in N])\n    timed(\"primes x4 threads\", lambda: run(ThreadPoolExecutor, count_primes, N))\n    timed(\"primes x4 processes\", lambda: run(ProcessPoolExecutor, count_primes, N))\n    timed(\"sha256 x4 sequential\", lambda: [sha_loop(0) for _ in range(4)])\n    timed(\"sha256 x4 threads\", lambda: run(ThreadPoolExecutor, sha_loop, range(4)))\n    timed(\"sleep 0.5 x4 sequential\", lambda: [sleepy(0) for _ in range(4)])\n    timed(\"sleep 0.5 x4 threads\", lambda: run(ThreadPoolExecutor, sleepy, range(4)))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2 on an 8-core laptop; timings are machine-dependent. Threads give no speed-up for primes (1.35 s against 1.39 s sequential) but 4.3x for hashing and 4.0x for sleeping. Processes took 0.50 s for the primes, a 2.8x speed-up, not 4x, because of start-up and pickling.",
          "source": "cores: 8 switch interval: 0.005\nprimes x4 sequential                1.39s\nprimes x4 threads                   1.35s\nprimes x4 processes                 0.50s\nsha256 x4 sequential                0.56s\nsha256 x4 threads                   0.13s\nsleep 0.5 x4 sequential             2.02s\nsleep 0.5 x4 threads                0.51s"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as race.py. Four threads each deposit 20,000 times. The unsafe version reads, calls time.sleep(0) and writes; the safe version holds a lock across the whole read-modify-write.",
          "source": "import sys\nimport threading\nimport time\n\nbalance = 0\n\ndef deposit_unsafe(n):\n    global balance\n    for _ in range(n):\n        current = balance\n        time.sleep(0)            # any call is a point where the GIL can change hands\n        balance = current + 1\n\ndef deposit_safe(n, lock):\n    global balance\n    for _ in range(n):\n        with lock:\n            current = balance\n            time.sleep(0)\n            balance = current + 1\n\ndef run(target, *args):\n    global balance\n    balance = 0\n    threads = [threading.Thread(target=target, args=(20_000, *args)) for _ in range(4)]\n    for t in threads:\n        t.start()\n    for t in threads:\n        t.join()\n    return balance\n\nprint(\"python\", sys.version.split()[0])\nprint(\"unsafe, expected 80000:\", run(deposit_unsafe))\nprint(\"unsafe, expected 80000:\", run(deposit_unsafe))\nprint(\"safe,   expected 80000:\", run(deposit_safe, threading.Lock()))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. Roughly three quarters of the updates are lost, and the number differs on every run. The locked version is exact. Timing-dependent results like these are the reason races survive code review.",
          "source": "python 3.12.2\nunsafe, expected 80000: 20000\nunsafe, expected 80000: 20017\nsafe,   expected 80000: 80000"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: choosing a pool for 500 downloads and hashes",
          "text": "Take 500 URLs, 200 ms each, then hash each 5 MB result with pure Python. Sequential download time is 500 x 0.2 = 100 s. With 32 threads it is at least 500 / 32 x 0.2 = 3.1 s, rounded up to 16 waves of 0.2 s, 3.2 s, if the server and network keep up; asyncio with a semaphore of 32 gives the same arithmetic with less memory per connection. Hashing is different: if the hash runs in Python and takes 20 ms per item, 500 x 0.02 = 10 s sequentially and threads change nothing, while 8 processes bring it near 10 / 8 = 1.25 s plus start-up and the cost of pickling 5 MB per item (500 x 5 MB = 2.5 GB through pipes, which may dominate). If you use hashlib on whole buffers, the GIL is released and threads work again. So the design is decided by where the time goes, which a profiler tells you, not by the number of cores."
        },
        {
          "type": "p",
          "text": "The free-threaded build changes the picture, carefully. The Python documentation says that starting with 3.13 CPython supports a build with the GIL disabled; PEP 779 made that build officially supported, but still optional, from Python 3.14. You detect it with `sysconfig.get_config_var('Py_GIL_DISABLED')`, and the documentation notes the GIL can be re-enabled at run time with `PYTHON_GIL` or `-X gil`, and may be turned back on when an extension module that is not marked free-threading safe is imported. Before designing around it, check your Python version, your build and every C-extension dependency. Code that relied on the GIL for accidental atomicity needs real locks either way."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: what to check before relying on free threading",
          "text": "The free-threading HowTo in the Python documentation says the build can be detected with sysconfig, that the GIL can be switched back on with PYTHON_GIL or -X gil, and that importing an extension module not marked as free-threading safe may re-enable it with a warning. PEP 779 keeps the build optional while calling it officially supported from 3.14. So the checks before deploying it are your interpreter version, your build flavour and every C extension you import; a service on Python 3.12 cannot assume any of it."
        }
      ]
    },
    {
      "id": "asyncio",
      "title": "asyncio: tasks, cancellation and blocking calls",
      "blocks": [
        {
          "type": "p",
          "text": "asyncio runs many coroutines on one thread with an **event loop**: a scheduler that keeps a queue of ready callbacks, runs each until it awaits something that is not ready, and then moves on. A **coroutine** is what calling an `async def` function returns; its body does not run until something awaits it or schedules it. Awaiting a bare coroutine just runs it inline, with no concurrency. A **task** wraps a coroutine and schedules it on the loop, which is what `create_task` and `TaskGroup.create_task` do, and several tasks make progress concurrently because each yields at its awaits. Concurrency here is cooperative: the loop can only switch when your code awaits, so a single blocking call such as `requests.get` or `time.sleep` stops every other task until it returns."
        },
        {
          "type": "p",
          "text": "Prefer `asyncio.TaskGroup` (added in Python 3.11) to `gather` for fan-out. The documentation says that when any task in the group fails with something other than `CancelledError`, the remaining tasks are cancelled, and once all have finished the failures are raised together as an `ExceptionGroup` that you handle with `except*`. With `gather`, the first exception propagates to the caller while the other awaitables keep running in the background, which is easy to misread as 'it stopped'. Wrap the group in `asyncio.timeout(...)` (also 3.11) for a deadline, cap concurrency with a semaphore, and run blocking code with `asyncio.to_thread` (3.9) or a process pool."
        },
        {
          "type": "p",
          "text": "Cancellation is delivered as a `CancelledError` raised at an await point. Clean up in `finally` and re-raise; swallowing the error breaks timeouts and task groups, which rely on it. Call `asyncio.run` once, at the synchronous entry point; inside a running loop (a FastAPI route, a Jupyter cell) it raises 'cannot be called from a running event loop', and the answer is to `await` instead. Two quieter traps: forgetting `await` creates a coroutine object that never runs, and Python only warns when the object is garbage collected ('coroutine ... was never awaited'). And the event loop keeps only weak references to tasks, so the documentation warns that a fire-and-forget task you do not hold a reference to may be garbage collected before it finishes; keep tasks in a set, or use a TaskGroup."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as aio.py. A ticker task measures the worst gap between its own wake-ups while five 'fetches' run: async sleep, blocking time.sleep, and time.sleep moved to threads with asyncio.to_thread.",
          "source": "import asyncio\nimport time\n\nasync def fetch(n):\n    await asyncio.sleep(0.5)\n    return n\n\nasync def blocking_fetch(n):\n    time.sleep(0.5)          # blocks the whole loop thread\n    return n\n\nasync def ticker(stop):\n    worst = 0.0\n    last = time.perf_counter()\n    while not stop.is_set():\n        await asyncio.sleep(0.01)\n        now = time.perf_counter()\n        worst = max(worst, now - last)\n        last = now\n    return worst\n\nasync def measure(label, coro_fn):\n    stop = asyncio.Event()\n    tick = asyncio.create_task(ticker(stop))\n    t = time.perf_counter()\n    await asyncio.gather(*(coro_fn(i) for i in range(5)))\n    elapsed = time.perf_counter() - t\n    stop.set()\n    print(f\"{label:28} total {elapsed:4.2f}s  worst loop stall {await tick:4.2f}s\")\n\nasync def main():\n    await measure(\"await asyncio.sleep x5\", fetch)\n    await measure(\"time.sleep x5 (blocking)\", blocking_fetch)\n    async def threaded(n):\n        return await asyncio.to_thread(time.sleep, 0.5)\n    await measure(\"to_thread(time.sleep) x5\", threaded)\n\nasyncio.run(main())"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2; timings are machine-dependent. The blocking version took 2.52 s (five 0.5 s calls in series) and the loop did not run anything else for the whole 2.52 s. The other two finished in about 0.5 s with the loop responsive.",
          "source": "await asyncio.sleep x5       total 0.50s  worst loop stall 0.01s\ntime.sleep x5 (blocking)     total 2.52s  worst loop stall 2.52s\nto_thread(time.sleep) x5     total 0.51s  worst loop stall 0.02s"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as tg.py. The same failing task and a slow sibling under gather, then under TaskGroup, then under asyncio.timeout. Each worker prints when it finishes or is cancelled.",
          "source": "import asyncio\n\nasync def worker(name, delay, fail=False):\n    try:\n        await asyncio.sleep(delay)\n        if fail:\n            raise ValueError(f\"{name} failed\")\n        print(name, \"finished\")\n        return name\n    except asyncio.CancelledError:\n        print(name, \"cancelled\")\n        raise\n\nasync def main():\n    print(\"--- gather\")\n    try:\n        await asyncio.gather(worker(\"a\", 0.1, fail=True), worker(\"b\", 0.3))\n    except ValueError as e:\n        print(\"gather raised:\", e)\n    await asyncio.sleep(0.5)\n\n    print(\"--- TaskGroup\")\n    try:\n        async with asyncio.TaskGroup() as tg:\n            tg.create_task(worker(\"a\", 0.1, fail=True))\n            tg.create_task(worker(\"b\", 0.3))\n    except* ValueError as eg:\n        print(\"TaskGroup raised:\", [str(e) for e in eg.exceptions])\n\n    print(\"--- timeout\")\n    try:\n        async with asyncio.timeout(0.2):\n            await worker(\"slow\", 1)\n    except TimeoutError:\n        print(\"TimeoutError after 0.2s\")\n\nasyncio.run(main())"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. Under gather, 'a' failed and the caller moved on, but b still finished in the background. Under TaskGroup, b was cancelled and the error arrived as an ExceptionGroup. The timeout cancelled the slow worker and raised TimeoutError.",
          "source": "--- gather\ngather raised: a failed\nb finished\n--- TaskGroup\nb cancelled\nTaskGroup raised: ['a failed']\n--- timeout\nslow cancelled\nTimeoutError after 0.2s"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as noawait.py. The handler calls an async function without await and returns ok.",
          "source": "import asyncio\n\nasync def save_audit(event):\n    print(\"saved\", event)\n\nasync def handle(event):\n    save_audit(event)\n    return \"ok\"\n\nprint(asyncio.run(handle(\"e1\")))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from Python 3.12.2. The program returns ok and the audit write never happens. The only evidence is a RuntimeWarning on stderr, which is why many teams turn it into an error in tests.",
          "source": "ok\nnoawait.py:7: RuntimeWarning: coroutine 'save_audit' was never awaited\n  save_audit(event)\nRuntimeWarning: Enable tracemalloc to get the object allocation traceback"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output of PYTHONTRACEMALLOC=10 python -X dev noawait.py, trimmed. Development mode and tracemalloc add the stack where the coroutine was created, which names the line that forgot the await.",
          "source": "noawait.py:7: RuntimeWarning: coroutine 'save_audit' was never awaited\nCoroutine created at (most recent call last)\n  File \"noawait.py\", line 10, in <module>\n    print(asyncio.run(handle(\"e1\")))\n  File \"noawait.py\", line 7, in handle\n    save_audit(event)\n  save_audit(event)\nObject allocated at (most recent call last):\n  File \"noawait.py\", lineno 10\n    print(asyncio.run(handle(\"e1\")))\n  File \"noawait.py\", lineno 7\n    save_audit(event)\nok"
        }
      ]
    },
    {
      "id": "profiling",
      "title": "Finding slow code: cProfile, py-spy and timeit",
      "blocks": [
        {
          "type": "p",
          "text": "Performance work starts with measurement, in this order. Reproduce the slowness with realistic data and write down a baseline. Decide whether the time is CPU, waiting on I/O, or memory. Then pick the tool that matches. `cProfile` is a deterministic profiler built into the standard library: it counts every function call and records time, so the output is exact about call counts and sorted by cumulative time points at the call that owns the cost. Its overhead is real, which makes it a development tool. `py-spy` is a sampling profiler that reads another process's memory from outside, so you attach by pid with no code change or restart: `py-spy dump` prints the current stack of every thread, `py-spy top` is a live view, and `py-spy record` writes a flame graph. Its README notes that macOS always needs root, and that containers and Kubernetes usually need the `SYS_PTRACE` capability to attach across container boundaries. `timeit` settles a micro-decision between two snippets, and `tracemalloc` covers memory."
        },
        {
          "type": "p",
          "text": "Most Python wins are algorithmic, and three patterns cover the majority. A list used for membership tests inside a loop turns linear work quadratic; a set or dict makes each test constant time on average. Repeated lookups inside a loop, such as scanning a list of customers for each order or querying a database per row, become one pass that builds a dict. And pure recomputation, such as a config read or a rate lookup, disappears behind `functools.lru_cache`. Cheaper wins (local-variable binding, `__slots__`, avoiding copies) come last. The rule that makes this a method rather than folklore: change one thing, re-run the same measurement, and keep the change only if the profile moved."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as busy.py. A pure-Python CPU loop standing in for a pod pinned at 100 percent.",
          "source": "import time\n\ndef parse(n):\n    return sum(int(str(i)) for i in range(n))\n\ndef handler():\n    while True:\n        parse(200_000)\n\nhandler()"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Save as spy.sh. Runs inside a python:3.12-slim container: starts busy.py in the background, dumps its stack, records 3 seconds of samples as raw stack counts, prints the three hottest stacks and stops it.",
          "source": "set -e\npip install -q py-spy 2>&1 | grep -v notice || true\npython /work/busy.py &\nPID=$!\nsleep 1\npy-spy dump --pid $PID\npy-spy record -d 3 -f raw -o /tmp/p.txt --pid $PID > /dev/null\nsort -t' ' -k2 -n /tmp/p.txt | tail -3\nkill $PID"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output of docker run --rm --cap-add SYS_PTRACE -v $PWD:/work python:3.12-slim sh /work/spy.sh. The dump says the thread is active and holding the GIL inside the generator expression on line 4; the sampled counts agree: 262 of about 299 samples were in that expression.",
          "source": "Process 11: python /work/busy.py\nPython v3.12.16 (/usr/local/bin/python3.12)\nThread 11 (active+gil)\n    parse.<locals>.<genexpr> (busy.py:4)\n    parse (busy.py:4)\n    handler (busy.py:8)\n    <module> (busy.py:10)\n<module> (busy.py:10);handler (busy.py:8);parse (busy.py:4) 36\n<module> (busy.py:10);handler (busy.py:8);parse (busy.py:4);parse.<locals>.<genexpr> (busy.py:4) 262\nparse.<locals>.<genexpr> (busy.py:4) 1"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output of the two timeit commands in Lab 1 (best of 5, machine-dependent): membership in a 1,000-item list takes 8.69 microseconds, in a set 35.6 nanoseconds, about 244 times faster; the list cost grows with its length, the set cost does not.",
          "source": "50000 loops, best of 5: 8.69 usec per loop\n10000000 loops, best of 5: 35.6 nsec per loop"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: attach to a live process",
          "text": "The py-spy README documents the container behaviour: Docker restricts the system call py-spy uses and the documented override is --cap-add SYS_PTRACE, and Kubernetes drops the capability by default, so the securityContext must add SYS_PTRACE. Decide before the incident whether your production pods can be profiled and which image carries py-spy. In the Docker run above the target process lived inside the same container, which is why attaching worked here; across containers, expect the permission error described in the README."
        }
      ]
    },
    {
      "id": "packaging-testing",
      "title": "Packaging, reproducible environments and pytest",
      "blocks": [
        {
          "type": "p",
          "text": "A Python service is reproducible when every developer and CI job installs the same versions. Three files do that. `pyproject.toml` holds the project metadata, the dependency ranges the code is compatible with, and the configuration of tools such as ruff, pytest and mypy. A **lockfile** pins the exact resolved versions, including transitive dependencies and hashes, and is what CI installs from. And a per-project **virtual environment** keeps one project's dependencies away from another's. With uv, `uv lock` writes `uv.lock`, `uv sync --locked` installs from it and fails if the lockfile no longer matches `pyproject.toml`, so a changed dependency range cannot slip through CI unnoticed. Run tools through the environment (`python -m pip`, `uv run`) so you know which interpreter you are using; a `pip` that belongs to a different Python than `python` is a classic source of 'it works on my machine'."
        },
        {
          "type": "code",
          "lang": "toml",
          "caption": "pyproject.toml for a small service. Ranges express compatibility; the lock pins the result. Dev tools sit in their own group so production images stay small.",
          "source": "[project]\nname = \"orders-svc\"\nversion = \"0.1.0\"\nrequires-python = \">=3.12\"\ndependencies = [\"httpx>=0.27\"]\n\n[dependency-groups]\ndev = [\"pytest\", \"ruff\"]"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Create the lock, install exactly from it, then loosen a range in pyproject.toml (change httpx>=0.27 to httpx>=0.28) and run the locked sync again.",
          "source": "uv lock\nuv sync --locked\nsed -i.bak 's/httpx>=0.27/httpx>=0.28/' pyproject.toml\nuv sync --locked"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output of the last command (uv 0.12.13). The lock was written for the old range, so the locked sync refuses to continue. In CI that is a failed build, which is the point.",
          "source": "error: The lockfile at `uv.lock` needs to be updated, but `--locked` was provided.\n\nhint: To update the lockfile, run `uv lock`."
        },
        {
          "type": "p",
          "text": "pytest keeps tests independent through **fixtures**. A fixture is a function that builds a resource; by default it is created fresh for each test (function scope), and wider scopes (module, session) share one instance, which is correct only for read-only or expensive resources. `parametrize` turns one test into several cases with separate ids, and `monkeypatch` changes environment variables or attributes and undoes the change at teardown. Do not do real work at import time: a module that opens a database connection when imported breaks test collection, linters and `--help`; create connections inside functions or at application start-up."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as tests/test_fixtures.py. A function-scoped fixture gives each test its own list, parametrize creates three cases, and monkeypatch sets an environment variable that is gone in the next test.",
          "source": "import pytest\n\n@pytest.fixture\ndef items():\n    return []\n\ndef test_a(items):\n    items.append(1)\n    assert items == [1]\n\ndef test_b(items):\n    assert items == []\n\n@pytest.mark.parametrize(\"n, expected\", [(1, 1), (2, 4), (3, 9)])\ndef test_square(n, expected):\n    assert n * n == expected\n\ndef test_env(monkeypatch):\n    import os\n    monkeypatch.setenv(\"API_URL\", \"http://test\")\n    assert os.environ[\"API_URL\"] == \"http://test\"\n\ndef test_env_is_gone():\n    import os\n    assert \"API_URL\" not in os.environ"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output of pytest -v -p no:randomly tests/test_fixtures.py. Each test saw an empty list, and API_URL did not leak into test_env_is_gone.",
          "source": "tests/test_fixtures.py::test_a PASSED                                    [ 14%]\ntests/test_fixtures.py::test_b PASSED                                    [ 28%]\ntests/test_fixtures.py::test_square[1-1] PASSED                          [ 42%]\ntests/test_fixtures.py::test_square[2-4] PASSED                          [ 57%]\ntests/test_fixtures.py::test_square[3-9] PASSED                          [ 71%]\ntests/test_fixtures.py::test_env PASSED                                  [ 85%]\ntests/test_fixtures.py::test_env_is_gone PASSED                          [100%]\n============================== 7 passed in 0.01s ==============================="
        }
      ]
    },
    {
      "id": "lab-1-profile-and-fix",
      "title": "Lab 1: Profile a slow report and fix it with evidence",
      "blocks": [
        {
          "type": "p",
          "text": "The goal is to take a report generator that processes 20,000 orders in a few seconds, find out where the time goes with cProfile instead of guessing, apply three fixes one at a time, and watch the profile and the wall-clock time change after each one. You will see three classic hotspots: a linear scan inside a loop, a recomputed pure lookup and a list used for membership tests. You will also attach py-spy to a running process in a container."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 1 details",
          "text": "Time: 25 to 35 minutes. Prerequisites: Python 3.12 or newer, and Docker for the optional py-spy step. All commands run in a throwaway directory; nothing outside it is touched. Timings in the pasted output are machine-dependent, so compare ratios, not seconds."
        },
        {
          "type": "list",
          "items": [
            "Create the working directory and virtual environment with the setup commands below, and keep the shell open for every lab.",
            "Save report_v1.py exactly as shown. It is the slow baseline: the data is generated with a fixed seed so results repeat.",
            "Run it and write down the total time and the printed totals, which must not change after any fix.",
            "Profile it with cProfile and sort by cumulative time. Identify which functions own the time and why.",
            "Copy it to report.py and apply fix 1, then run it. Apply fix 2, run it. Apply fix 3, run it. Record the time after each step.",
            "Profile report.py again and confirm the three hotspots are gone from the top of the list.",
            "Run the two timeit commands to see why the set beats the list, then do the Break it on purpose step."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Setup used by every lab. Python 3.12 or newer; the exact patch version does not matter.",
          "source": "mkdir pya-labs && cd pya-labs\npython3 -m venv .venv\n. .venv/bin/activate\npip install pydantic pytest mypy pytest-randomly ruff py-spy"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as report_v1.py. find_customer scans a list, vat_rate pays a fixed cost on every call (time.sleep stands in for a config or database read), and unique_customers tests membership in a list.",
          "source": "import random\nimport time\n\nrandom.seed(7)\nCUSTOMERS = [{\"id\": i, \"country\": random.choice([\"DE\", \"FR\", \"US\", \"IN\"])} for i in range(3000)]\nORDERS = [{\"order\": i, \"customer\": random.randrange(3000), \"amount\": random.randint(5, 500)}\n          for i in range(20000)]\nVAT = {\"DE\": 0.19, \"FR\": 0.20, \"US\": 0.0, \"IN\": 0.18}\n\ndef find_customer(customer_id):\n    for c in CUSTOMERS:\n        if c[\"id\"] == customer_id:\n            return c\n\ndef vat_rate(country):\n    time.sleep(0.00002)   # stands in for a config or database read\n    return VAT[country]\n\ndef unique_customers(orders):\n    seen = []\n    for o in orders:\n        if o[\"customer\"] not in seen:\n            seen.append(o[\"customer\"])\n    return seen\n\ndef build_report(orders):\n    totals = {}\n    for o in orders:\n        c = find_customer(o[\"customer\"])\n        gross = o[\"amount\"] * (1 + vat_rate(c[\"country\"]))\n        totals[c[\"country\"]] = totals.get(c[\"country\"], 0) + gross\n    return totals, len(unique_customers(orders))\n\nif __name__ == \"__main__\":\n    t = time.perf_counter()\n    totals, n = build_report(ORDERS)\n    print({k: round(v) for k, v in sorted(totals.items())}, n, f\"{time.perf_counter() - t:.2f}s\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Baseline output. The dictionary of totals is the reference answer; the time is the number to beat (machine-dependent).",
          "source": "{'DE': 1525985, 'FR': 1564542, 'IN': 1387573, 'US': 1261620} 2997 1.74s"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Profile the baseline and print the seven most expensive entries by cumulative time.",
          "source": "python -m cProfile -o out.prof report_v1.py > /dev/null\npython -c \"import pstats; pstats.Stats('out.prof').sort_stats('cumulative').print_stats(7)\" "
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation (real output, trimmed). find_customer has 0.890 s of its own time (tottime) over 20,000 calls, vat_rate costs 0.565 s inside time.sleep, and unique_customers takes 0.293 s in one call. Together they account for nearly all of build_report's 1.77 s. The time is not in the arithmetic.",
          "source": "   ncalls  tottime  percall  cumtime  percall filename:lineno(function)\n      3/1    0.000    0.000    1.847    1.847 {built-in method builtins.exec}\n        1    0.010    0.010    1.847    1.847 report_v1.py:1(<module>)\n        1    0.016    0.016    1.772    1.772 report_v1.py:26(build_report)\n    20000    0.890    0.000    0.890    0.000 report_v1.py:10(find_customer)\n    20000    0.005    0.000    0.570    0.000 report_v1.py:15(vat_rate)\n    20000    0.565    0.000    0.565    0.000 {built-in method time.sleep}\n        1    0.293    0.293    0.294    0.294 report_v1.py:19(unique_customers)"
        },
        {
          "type": "p",
          "text": "Now fix them one at a time. Each fix removes a different cost, and the order follows the profile: biggest first. Fix 1 builds a dictionary once so each lookup is constant time. Fix 2 caches the pure rate lookup, so the 20,000 calls collapse to four distinct countries. Fix 3 replaces the list-based membership test with `dict.fromkeys`, which dedupes while preserving order. Apply them to a copy so the baseline stays comparable."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The three edits as a unified diff against report_v1.py. Apply them by hand to report.py (cp report_v1.py report.py first).",
          "source": "+import functools\n import random\n import time\n@@\n+CUSTOMER_BY_ID = {c[\"id\"]: c for c in CUSTOMERS}\n+\n def find_customer(customer_id):\n-    for c in CUSTOMERS:\n-        if c[\"id\"] == customer_id:\n-            return c\n+    return CUSTOMER_BY_ID[customer_id]\n\n+@functools.lru_cache(maxsize=None)\n def vat_rate(country):\n@@\n def unique_customers(orders):\n-    seen = []\n-    for o in orders:\n-        if o[\"customer\"] not in seen:\n-            seen.append(o[\"customer\"])\n-    return seen\n+    return list(dict.fromkeys(o[\"customer\"] for o in orders))"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The finished report.py after all three edits. The numbers it prints must match the baseline.",
          "source": "import functools\nimport random\nimport time\n\nrandom.seed(7)\nCUSTOMERS = [{\"id\": i, \"country\": random.choice([\"DE\", \"FR\", \"US\", \"IN\"])} for i in range(3000)]\nORDERS = [{\"order\": i, \"customer\": random.randrange(3000), \"amount\": random.randint(5, 500)}\n          for i in range(20000)]\nVAT = {\"DE\": 0.19, \"FR\": 0.20, \"US\": 0.0, \"IN\": 0.18}\n\nCUSTOMER_BY_ID = {c[\"id\"]: c for c in CUSTOMERS}\n\ndef find_customer(customer_id):\n    return CUSTOMER_BY_ID[customer_id]\n\n@functools.lru_cache(maxsize=None)\ndef vat_rate(country):\n    time.sleep(0.00002)   # stands in for a config or database read\n    return VAT[country]\n\ndef unique_customers(orders):\n    return list(dict.fromkeys(o[\"customer\"] for o in orders))\n\ndef build_report(orders):\n    totals = {}\n    for o in orders:\n        c = find_customer(o[\"customer\"])\n        gross = o[\"amount\"] * (1 + vat_rate(c[\"country\"]))\n        totals[c[\"country\"]] = totals.get(c[\"country\"], 0) + gross\n    return totals, len(unique_customers(orders))\n\nif __name__ == \"__main__\":\n    t = time.perf_counter()\n    totals, n = build_report(ORDERS)\n    print({k: round(v) for k, v in sorted(totals.items())}, n, f\"{time.perf_counter() - t:.2f}s\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output after all three fixes: identical totals, same 2,997 unique customers, and the whole report in 0.01 s. Running the file after each edit gave about 0.95 s after fix 1 and 0.33 s after fix 2 (machine-dependent).",
          "source": "{'DE': 1525985, 'FR': 1564542, 'IN': 1387573, 'US': 1261620} 2997 0.01s"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Profile the fixed version, sorted by time spent inside each function, and compare list against set membership.",
          "source": "python -m cProfile -o out2.prof report.py > /dev/null\npython -c \"import pstats; pstats.Stats('out2.prof').sort_stats('tottime').print_stats(4)\"\npython -m timeit -s \"xs = list(range(1000)); s = set(xs)\" \"999 in xs\"\npython -m timeit -s \"xs = list(range(1000)); s = set(xs)\" \"999 in s\" "
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation. The top entries are now the random-number generator that builds the fake data, and build_report takes 0.018 s in total. The report no longer appears as a hotspot, which is the signal to stop optimising.",
          "source": "   ncalls  tottime  percall  cumtime  percall filename:lineno(function)\n    40000    0.020    0.000    0.052    0.000 .../python3.12/random.py:291(randrange)\n    43000    0.018    0.000    0.028    0.000 .../python3.12/random.py:242(_randbelow_with_getrandbits)\n        1    0.010    0.010    0.018    0.018 report.py:24(build_report)\n        1    0.010    0.010    0.093    0.093 report.py:1(<module>)"
        },
        {
          "type": "p",
          "text": "**Break it on purpose.** Caching is not free of rules. Try to cache the whole report function with `lru_cache`, which seems like an easy win for repeated calls with the same orders. The symptom is an immediate TypeError, because lru_cache builds a dictionary key from the arguments and a list cannot be hashed. The cause is the same hash contract from the data-model section: mutable containers are unhashable on purpose. The fix is to cache at the level of pure functions with hashable arguments, such as vat_rate(country), or to pass an immutable tuple."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as break_cache.py in the same directory (it imports the slow baseline).",
          "source": "import functools\n\nfrom report_v1 import ORDERS, build_report\n\ncached_report = functools.lru_cache(maxsize=None)(build_report)\nprint(cached_report(ORDERS))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected failure (trimmed to the last lines): unhashable type: 'list'.",
          "source": "    print(cached_report(ORDERS))\nTypeError: unhashable type: 'list'"
        },
        {
          "type": "p",
          "text": "Optional: attach a sampling profiler to a process you cannot restart. The py-spy section above gives busy.py, spy.sh and the Docker command; run them and compare which line the dump names against the sampled counts. Expect the stack to end in the generator expression on line 4 and most samples to land there."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup. Keep pya-labs for the next labs, or remove it at the end of Lab 4.",
          "source": "rm -f out.prof out2.prof\ndeactivate 2>/dev/null; echo done"
        }
      ]
    },
    {
      "id": "lab-2-bytecode-refcounts-leaks",
      "title": "Lab 2: Inspect bytecode and reference counts, then find a leak",
      "blocks": [
        {
          "type": "p",
          "text": "The goal is to read the bytecode for `counter += 1`, see why small integers report a gigantic reference count, free a set of cycles by hand, and then find and fix a leak where a registry holds bound methods. You will use `dis`, `sys.getrefcount`, `gc` and `weakref` together, which is the toolkit for the whole memory section."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 2 details",
          "text": "Time: 20 to 30 minutes. Prerequisites: the virtual environment from Lab 1, no Docker needed. Everything runs in memory in one process."
        },
        {
          "type": "list",
          "items": [
            "Save inspect_lab.py and run it. Read the bytecode listing and note that the global increment is three separate steps: load, add, store.",
            "Look at the refcount of the integer 1 and of a fresh list, and at the string identity lines. Decide which results depend on the interpreter and which on the language.",
            "Read the Node lines: the collector is off, 1,000 cycles leave 2,000 live objects, and gc.collect() frees them.",
            "Read the last line: 500 Widgets are alive after the loop that created them has finished. Work out who holds them.",
            "Save inspect_fix.py, which asks the garbage collector who refers to a Widget, then rebuilds the registry with weakref.WeakMethod. Run it and compare the counts.",
            "Do the Debug this step below to see what happens when you hold the strong reference again."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as inspect_lab.py. The first half inspects bytecode, refcounts and identity; the second half builds cycles with the collector disabled and then a subscription registry that holds bound methods.",
          "source": "import collections\nimport dis\nimport gc\nimport sys\n\ncounter = 0\n\ndef inc():\n    global counter\n    counter += 1\n\ndis.dis(inc)\n\nprint(\"refcount of 1:\", sys.getrefcount(1), \"| of a fresh list:\", sys.getrefcount([]))\nx = \"hello world\"\ny = \"hello \" + \"world\"\nz = \"\".join([\"hello\", \" \", \"world\"])\nprint(\"constant folded, same object:\", x is y, \"| built at runtime:\", x is z, x == z)\n\nclass Node:\n    def __init__(self):\n        self.peer = None\n\ndef make_cycles(n):\n    for _ in range(n):\n        a, b = Node(), Node()\n        a.peer, b.peer = b, a\n\ndef live(cls_name):\n    return sum(1 for o in gc.get_objects() if type(o).__name__ == cls_name)\n\ngc.disable()\nprint(\"Node before:\", live(\"Node\"))\nmake_cycles(1000)\nprint(\"Node after 1000 cycles, gc off:\", live(\"Node\"))\nprint(\"gc.collect() returned\", gc.collect() > 0, \"| Node after collect:\", live(\"Node\"))\ngc.enable()\n\nclass Registry:\n    handlers = []\n\ndef subscribe(obj):\n    Registry.handlers.append(obj.on_event)\n\nclass Widget:\n    def __init__(self):\n        self.blob = bytearray(1000)\n    def on_event(self):\n        pass\n\nfor _ in range(500):\n    subscribe(Widget())\ngc.collect()\ncounts = collections.Counter(type(o).__name__ for o in gc.get_objects())\nprint(\"Widget alive after the loop ends:\", counts[\"Widget\"], \"(bound methods in the registry keep them alive)\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation (real output, Python 3.12.2). Refcount 4294967295 for the integer 1 means it is an immortal object in 3.12 (the count saturates and is never decremented), so do not use refcounts of small ints for anything. The cycles stay alive until gc.collect(). All 500 Widgets survive because each registry entry is a bound method, and a bound method holds a strong reference to its instance.",
          "source": "  8           0 RESUME                   0\n\n 10           2 LOAD_GLOBAL              0 (counter)\n             12 LOAD_CONST               1 (1)\n             14 BINARY_OP               13 (+=)\n             18 STORE_GLOBAL             0 (counter)\n             20 RETURN_CONST             0 (None)\nrefcount of 1: 4294967295 | of a fresh list: 1\nconstant folded, same object: True | built at runtime: False True\nNode before: 0\nNode after 1000 cycles, gc off: 2000\ngc.collect() returned True | Node after collect: 0\nWidget alive after the loop ends: 500 (bound methods in the registry keep them alive)"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as inspect_fix.py. It first uses gc.get_referrers to prove who holds a Widget, then switches the registry to WeakMethod entries.",
          "source": "import collections\nimport gc\nimport weakref\n\nclass Registry:\n    handlers = []\n\nclass Widget:\n    def __init__(self):\n        self.blob = bytearray(1000)\n\n    def on_event(self):\n        pass\n\ndef subscribe(obj):\n    Registry.handlers.append(obj.on_event)\n\nfor _ in range(500):\n    subscribe(Widget())\ngc.collect()\n\nwidget = next(o for o in gc.get_objects() if isinstance(o, Widget))\nfor ref in gc.get_referrers(widget):\n    if type(ref).__name__ == \"method\":\n        held = any(r is Registry.handlers for r in gc.get_referrers(ref))\n        print(\"a Widget is referenced by a bound method; that method is in Registry.handlers:\", held)\n        break\ndel widget, ref, held\n\nRegistry.handlers.clear()\ndef subscribe_weak(obj):\n    Registry.handlers.append(weakref.WeakMethod(obj.on_event))\n\nfor _ in range(500):\n    subscribe_weak(Widget())\ngc.collect()\ncounts = collections.Counter(type(o).__name__ for o in gc.get_objects())\nalive = sum(1 for h in Registry.handlers if h() is not None)\nprint(\"Widgets alive:\", counts[\"Widget\"], \"| live handlers:\", alive, \"of\", len(Registry.handlers))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation. The first line names the holder: the bound method sits in Registry.handlers. After switching to WeakMethod, no Widget survives its loop iteration and every weak handler is dead, which is the behaviour an event system wants for subscribers that have gone away.",
          "source": "a Widget is referenced by a bound method; that method is in Registry.handlers: True\nWidgets alive: 0 | live handlers: 0 of 500"
        },
        {
          "type": "p",
          "text": "**Debug this.** Change `subscribe_weak` back to `Registry.handlers.append(obj.on_event)` and rerun the second half. The symptom is Widgets alive: 500 again. The path from symptom to cause is the one you just used: take any live instance, call `gc.get_referrers` on it, and follow the chain until you reach a container you own. The fix is either a weak reference, as here, or an explicit unsubscribe in a `close()` that the owner is required to call; weak references are better when you cannot control the lifetimes. In a service, the same investigation starts with two tracemalloc snapshots (as in the memory section) and ends at `gc.get_referrers`."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup. Nothing was written to disk.",
          "source": "rm -f inspect_lab.py inspect_fix.py"
        }
      ]
    },
    {
      "id": "lab-3-gil-races-deadlocks",
      "title": "Lab 3: Measure the GIL, lose updates and break a deadlock",
      "blocks": [
        {
          "type": "p",
          "text": "The goal is to measure on your own machine when threads help and when they do not, to watch a read-modify-write race lose most of its updates, and then to hang two threads on purpose and read their stacks from a signal handler instead of restarting the process. You will see the same four numbers as the concurrency section, from your own CPU."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 3 details",
          "text": "Time: 20 to 30 minutes. Prerequisites: the virtual environment from Lab 1, a machine with at least 2 cores, and a POSIX system for the signal step (macOS or Linux; faulthandler.register is not available on Windows according to its documentation). The deadlock script ends by itself because its threads are daemons."
        },
        {
          "type": "list",
          "items": [
            "Save gil.py and race.py from the concurrency section and run both. Record the three primes timings and decide which workloads gained from threads.",
            "Change the primes input in gil.py to 60_000 per task and rerun. Note how the process pool's advantage shrinks as the tasks get shorter, because start-up and pickling are fixed costs.",
            "Run race.py three times. The unsafe line must differ on every run; the safe line must always read 80000.",
            "Save deadlock.py. Run it and read the three stacks that faulthandler prints: two threads stopped at the lock lines, one main thread at the signal.",
            "Save deadlock_fixed.py, which takes both locks with a timeout, and run it. Observe the failure turn into an error message instead of a hang.",
            "Do the Debug this step: reorder the acquisitions so both threads take lock_a first, and confirm that the deadlock disappears."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as deadlock.py. Two threads take the same two locks in opposite orders. faulthandler.register installs a handler so SIGUSR1 prints every thread's Python stack, and the script sends the signal to itself after one second.",
          "source": "import faulthandler\nimport os\nimport signal\nimport threading\nimport time\n\nfaulthandler.register(signal.SIGUSR1, all_threads=True)\n\nlock_a = threading.Lock()\nlock_b = threading.Lock()\n\ndef transfer_ab():\n    with lock_a:\n        time.sleep(0.2)\n        with lock_b:\n            pass\n\ndef transfer_ba():\n    with lock_b:\n        time.sleep(0.2)\n        with lock_a:\n            pass\n\nfor fn in (transfer_ab, transfer_ba):\n    threading.Thread(target=fn, name=fn.__name__, daemon=True).start()\n\ntime.sleep(1)\nprint(\"pid\", os.getpid(), \"- worker threads are stuck; sending SIGUSR1 to myself\", flush=True)\nos.kill(os.getpid(), signal.SIGUSR1)\ntime.sleep(0.2)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation (real output, Python 3.12.2; the pid and addresses differ). One worker is stopped at line 21 (transfer_ba waiting for lock_a) and the other at line 15 (transfer_ab waiting for lock_b). Neither can proceed: a circular wait. In a real incident you would send the signal from another terminal with kill -USR1 and the pid.",
          "source": "pid 11499 - worker threads are stuck; sending SIGUSR1 to myself\nThread 0x000000016da6b000 (most recent call first):\n  File \"deadlock.py\", line 21 in transfer_ba\n  File \".../python3.12/threading.py\", line 1010 in run\n  File \".../python3.12/threading.py\", line 1073 in _bootstrap_inner\n  File \".../python3.12/threading.py\", line 1030 in _bootstrap\n\nThread 0x000000016ca5f000 (most recent call first):\n  File \"deadlock.py\", line 15 in transfer_ab\n  File \".../python3.12/threading.py\", line 1010 in run\n  File \".../python3.12/threading.py\", line 1073 in _bootstrap_inner\n  File \".../python3.12/threading.py\", line 1030 in _bootstrap\n\nCurrent thread 0x00000002016c60c0 (most recent call first):\n  File \"deadlock.py\", line 29 in <module>"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as deadlock_fixed.py. Both threads acquire with a 1 second timeout and report which lock they could not take.",
          "source": "import threading\nimport time\n\nlock_a = threading.Lock()\nlock_b = threading.Lock()\n\ndef transfer(first, second, name):\n    if not first.acquire(timeout=1):\n        raise TimeoutError(name + \" could not take its first lock\")\n    try:\n        time.sleep(0.2)\n        if not second.acquire(timeout=1):\n            raise TimeoutError(name + \" timed out waiting for its second lock\")\n        second.release()\n    finally:\n        first.release()\n\ndef guarded(*args):\n    try:\n        transfer(*args)\n    except TimeoutError as e:\n        print(\"ERROR:\", e)\n\nts = [threading.Thread(target=guarded, args=(lock_a, lock_b, \"ab\")),\n      threading.Thread(target=guarded, args=(lock_b, lock_a, \"ba\"))]\nfor t in ts: t.start()\nfor t in ts: t.join()\nprint(\"both threads finished; the opposite lock order is still a bug, it just fails loudly now\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation. Both threads give up with a clear message instead of hanging. A timeout does not fix the ordering bug; it turns a silent hang into an error with evidence, which is the useful property in production.",
          "source": "ERROR: ab timed out waiting for its second lock\nERROR: ba timed out waiting for its second lock\nboth threads finished; the opposite lock order is still a bug, it just fails loudly now"
        },
        {
          "type": "p",
          "text": "**Debug this.** The two functions in deadlock.py differ only in the order of the `with` statements. Edit `transfer_ba` so it also takes `lock_a` first and `lock_b` second. The symptom to look for is that the worker stacks no longer appear in the faulthandler dump: both threads finish inside the one second sleep, and the dump shows only the current (main) thread. The cause of the original hang is a circular wait, one of the four conditions for deadlock, and a single global lock order removes it. If you have more than two locks, write the order down next to their definitions and test it with a concurrent loop and a timeout."
        },
        {
          "type": "p",
          "text": "Optional, not run: if you have a free-threaded interpreter (check with `sysconfig.get_config_var('Py_GIL_DISABLED')`, which is 1 for such a build), run gil.py with it and with `PYTHON_GIL=1` to force the lock back on. You should see something like the primes-under-threads time dropping towards the process-pool time when the GIL is off. Treat any numbers you get as specific to that build and to the C extensions you import."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup. The deadlock threads are daemons, so nothing is left running.",
          "source": "rm -f gil.py race.py deadlock.py deadlock_fixed.py\nps aux | grep -c \"[d]eadlock.py\" "
        }
      ]
    },
    {
      "id": "lab-4-asyncio-failure-modes",
      "title": "Lab 4: Block the loop, cancel the siblings and lose a deadline",
      "blocks": [
        {
          "type": "p",
          "text": "The goal is to produce the four classic asyncio failures yourself and read the symptom of each: a blocking call that freezes every task, a gather whose siblings keep running after a failure, a coroutine nobody awaited, and a cancellation that is swallowed so a deadline is silently ignored. Each takes a few lines, and each has a one-line fix."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 4 details",
          "text": "Time: 15 to 25 minutes. Prerequisites: the virtual environment from Lab 1 and Python 3.11 or newer for TaskGroup and asyncio.timeout. No network is used; time.sleep and asyncio.sleep stand in for I/O."
        },
        {
          "type": "list",
          "items": [
            "Save aio.py, tg.py and noawait.py from the asyncio section and run them one by one. Match each output to its failure mode.",
            "Run noawait.py again with PYTHONTRACEMALLOC=10 python -X dev and find the line that created the coroutine.",
            "Save swallow.py. A worker catches CancelledError and carries on, inside an asyncio.timeout of 0.2 seconds. Run it and write down what you expected against what happened.",
            "Do the Break it on purpose step by adding the missing raise and compare.",
            "Make the blocking fetch in aio.py use asyncio.to_thread and confirm the worst stall falls back to about 10 ms."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as swallow.py. The except block catches CancelledError, prints, and falls through instead of re-raising.",
          "source": "import asyncio\n\nasync def worker():\n    try:\n        await asyncio.sleep(5)\n    except asyncio.CancelledError:\n        print(\"worker: cancelled, but carrying on\")\n    await asyncio.sleep(1)\n    print(\"worker: finished anyway\")\n\nasync def main():\n    try:\n        async with asyncio.timeout(0.2):\n            await worker()\n    except TimeoutError:\n        print(\"main: TimeoutError\")\n    print(\"main: done\")\n\nasyncio.run(main())"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected observation (real output, Python 3.12.2). The 0.2 second deadline was ignored: the worker ran for over a second, finished 'anyway', and no TimeoutError reached main. The cancellation was consumed, so the timeout context never saw it end the task.",
          "source": "worker: cancelled, but carrying on\nworker: finished anyway\nmain: done"
        },
        {
          "type": "p",
          "text": "**Break it on purpose, in reverse.** Add `raise` as the last line of the `except asyncio.CancelledError` block in swallow.py and rerun it. You should see the worker print its cancellation line, then 'main: TimeoutError', then 'main: done', after about 0.2 seconds. The rule behind it is the one in the asyncio documentation for task groups and timeouts: cancellation is how the framework stops work, so a coroutine may clean up but must let the CancelledError propagate. The same mistake inside a TaskGroup child stops the group from cancelling that child, which leaves the whole group waiting."
        },
        {
          "type": "p",
          "text": "The fixed-up versions of the other failures are one line each: `await` the call that was dropped (and make `RuntimeWarning` an error in pytest with `filterwarnings = ['error::RuntimeWarning']`); use TaskGroup instead of gather when a failed sibling should stop the others; and move blocking calls to `asyncio.to_thread` or a process pool. Keep a reference to every background task you create, because the loop holds only weak references to tasks."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup. Remove the lab directory when you finish, or keep it to reuse the scripts.",
          "source": "cd .. && rm -r pya-labs"
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting: four incidents from symptom to fix",
      "blocks": [
        {
          "type": "p",
          "text": "These four incidents account for a large share of Python production pages: data silently not written, memory that climbs for days, a worker that stops while health checks pass, and tests that fail only sometimes. Each follows the same shape: what you see, the first three commands, what the output tells you, the root cause, the fix and the prevention. Every command and output here appeared earlier in the guide."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Incident 1: audit rows are missing and nothing crashed",
          "text": "Symptom: support reports missing audit records, the service logs show no exception, and stderr has one RuntimeWarning. First three commands: (1) grep the logs for 'was never awaited' and read the file and line in the warning; (2) rerun the failing path with PYTHONTRACEMALLOC=10 python -X dev to get 'Coroutine created at' with the stack; (3) open that line and check whether the called function is async def. What the output tells you: the warning names the coroutine (save_audit) and the dev-mode trace names the line that created and dropped it, so the body never ran. Root cause: an async function was called without await, which builds a coroutine object and throws it away. Fix: add await (or hold a reference to a created task). Prevention: a test that reads the audit row back after calling the handler, filterwarnings 'error::RuntimeWarning' in pytest, and a metric of audit writes against requests so a gap pages someone."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Incident 2: memory climbs until the pod is OOM-killed",
          "text": "Symptom: container memory rises with traffic and resets only on restart. First three commands: (1) kubectl top pod or your metrics to confirm a slope that follows request volume; (2) start tracemalloc with 10 frames on a staging replica under replayed traffic and take two snapshots minutes apart; (3) print after.compare_to(before, 'lineno')[:10]. What the output tells you: the top entries are the source lines whose allocations are still alive and growing, such as the cache write in leak.py with +2,524 KiB and the per-request dictionaries above it. Root cause: a module-level dict keyed by (user_id, request_id), so every request adds an entry that is never read or evicted. Fix: key by user_id and bound it with lru_cache(maxsize=10_000), or use a TTL cache or an external store. If the diff is flat but memory still grows, suspect a C extension or allocator fragmentation instead. Prevention: every cache has a bound and an owner, alert on a sustained slope over hours, and a soak test that checks cache sizes."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Incident 3: workers stop, CPU is 0 percent, health checks pass",
          "text": "Symptom: jobs stop being processed, the process is alive and the HTTP health endpoint answers. First three commands: (1) top or ps to confirm 0 percent CPU; (2) py-spy dump --pid N (or kill -USR1 N if faulthandler is registered) to print every thread's stack; (3) read which lines the worker threads are stopped at. What the output tells you: two threads idle at lock acquisition lines in functions that take the same two locks in opposite orders, as in the deadlock.py output. Root cause: a circular wait from inconsistent lock ordering. Fix: take locks in one global order, or use one lock or a queue with a single consumer. Prevention: acquire with a timeout and log which lock timed out, register faulthandler on a signal at start-up, make the liveness probe check time since the last completed job rather than only that HTTP responds, and run a concurrent stress test with a timeout in CI."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Incident 4: CI is red on and off for the same commit",
          "text": "Symptom: a test fails in the full run and passes alone, and nobody can reproduce it locally. First three commands: (1) pytest (the pytest-randomly plugin prints 'Using --randomly-seed=N' in the header); (2) rerun with the seed from the failing job, pytest --randomly-seed=3; (3) bisect by running the failing test with the first half of the tests that ran before it. What the output tells you: with seed 3 the failure repeats every time, and seeds 1, 2 and 4 pass, so the failure depends on order. Root cause: make_cart(items=[]) shares one list across all calls, so test_add_item leaves ['a'] behind for test_new_cart_is_empty. Fix: items=None and create the list inside. Prevention: randomise test order in CI, enable ruff's B006 rule, which flagged the line as 'Do not use mutable data structures for parameter defaults', and use function-scoped fixtures."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "cart.py as it was when the failure appeared, with tests/test_cart.py running test_add_item and test_new_cart_is_empty (see the next output).",
          "source": "def make_cart(items=[]):\n    return items"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output with the mutable default in place. The first run uses seed 3 and fails; seeds 3, 5 and 6 fail and seeds 1, 2 and 4 pass, because the failure needs test_add_item to run first. The last two lines are the ruff B006 finding.",
          "source": "Using --randomly-seed=3\nFAILED tests/test_cart.py::test_new_cart_is_empty - AssertionError: assert ['...\n========================= 1 failed, 8 passed in 0.03s ==========================\nseed 1: 9 passed in 0.01s\nseed 2: 9 passed in 0.01s\nseed 3: 1 failed, 8 passed in 0.02s\nseed 4: 9 passed in 0.01s\nseed 5: 1 failed, 8 passed in 0.02s\nseed 6: 1 failed, 8 passed in 0.02s\ncart.py:1:21: B006 Do not use mutable data structures for parameter defaults\nFound 1 error."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output after the fix (cart.py with items=None). Every seed passes.",
          "source": "seed 1: 9 passed in 0.01s\nseed 2: 9 passed in 0.01s\nseed 3: 9 passed in 0.01s\nseed 4: 9 passed in 0.01s\nseed 5: 9 passed in 0.01s\nseed 6: 9 passed in 0.01s"
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Descriptor Guide (Python HowTo)",
      "url": "https://docs.python.org/3/howto/descriptor.html",
      "note": "Opened to confirm the lookup order, data versus non-data descriptors, functions as non-data descriptors, __set_name__ and property."
    },
    {
      "title": "asyncio: Coroutines and Tasks",
      "url": "https://docs.python.org/3/library/asyncio-task.html",
      "note": "Opened for TaskGroup and asyncio.timeout (3.11), to_thread (3.9), sibling cancellation, ExceptionGroup and the warning about weak references to tasks."
    },
    {
      "title": "tracemalloc: Trace memory allocations",
      "url": "https://docs.python.org/3/library/tracemalloc.html",
      "note": "Opened for start(nframe), compare_to, PYTHONTRACEMALLOC and the note about the overhead of storing more frames."
    },
    {
      "title": "gc: Garbage Collector interface",
      "url": "https://docs.python.org/3/library/gc.html",
      "note": "Opened for generations, thresholds, gc.collect and the 3.14 and 3.14.5 changes to the collector."
    },
    {
      "title": "Python support for free threading",
      "url": "https://docs.python.org/3/howto/free-threading-python.html",
      "note": "Opened for the 3.13 free-threaded build, the Py_GIL_DISABLED check and PYTHON_GIL and -X gil."
    },
    {
      "title": "PEP 779: Criteria for supported status for free-threaded Python",
      "url": "https://peps.python.org/pep-0779/",
      "note": "Opened to confirm phase II targets Python 3.14 for official, still optional, support."
    },
    {
      "title": "py-spy README",
      "url": "https://github.com/benfred/py-spy",
      "note": "Opened for dump, top and record, the macOS root requirement and the SYS_PTRACE guidance for Docker and Kubernetes."
    },
    {
      "title": "faulthandler: Dump the Python traceback",
      "url": "https://docs.python.org/3/library/faulthandler.html",
      "note": "Opened for register (all_threads default, not available on Windows) and dump_traceback_later."
    },
    {
      "title": "dis: Disassembler for Python bytecode",
      "url": "https://docs.python.org/3/library/dis.html",
      "note": "Opened for the statement that bytecode is a CPython implementation detail that may change between versions."
    },
    {
      "title": "Python data model (language reference)",
      "url": "https://docs.python.org/3/reference/datamodel.html",
      "note": "Opened for the __hash__ and __eq__ rules and the note on CPython reference counting and not depending on immediate finalization. Only the first half of the page was read."
    },
    {
      "title": "Timeouts, retries and backoff with jitter (AWS Builders' Library)",
      "url": "https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter",
      "note": "Opened for backoff, jitter, limiting retries, retrying at one point in the stack and idempotency of side-effecting APIs."
    },
    {
      "title": "Stripe API: Idempotent requests",
      "url": "https://docs.stripe.com/api/idempotent_requests",
      "note": "Opened for how idempotency keys let a client retry a request without performing the operation twice."
    },
    {
      "title": "Outputs in this guide",
      "note": "Scripts were run end to end in a throwaway virtual environment on Python 3.12.2 (macOS, 8 cores) with pydantic 2.14.4, pytest 9.2.0, pytest-randomly 5.1.0, mypy 2.5.0, ruff 0.17.8, uv 0.12.13; py-spy ran in a python:3.12-slim container under Docker 29.0.1. Timings depend on the machine."
    }
  ]
}
