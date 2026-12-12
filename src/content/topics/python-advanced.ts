import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'python-advanced',
  number: 30,
  title: 'Python advanced & internals',
  tier: 'Tier 7 · Language & framework fundamentals',
  emoji: '🧪',
  blurb: 'Generators, decorators, GIL, asyncio, typing, memory, and profiling.',
  chains: [
    // ───────────────────────── 1. Generators ─────────────────────────
    {
      id: 'pya-generators',
      title: 'Generators, send, yield from and lazy pipelines',
      level: 'core',
      setup:
        "You're interviewing for a backend role at a company that processes large log and event files. The interviewer wants to know whether you really understand lazy evaluation.",
      steps: [
        {
          id: 'pya-generators-1',
          kind: 'open',
          interviewer:
            'A nightly job has to count errors per service in a 20 GB log file, and the first version reads everything into a list and gets OOM-killed. Explain how generators fix that, and what you give up.',
          modelAnswer:
            "A generator function returns an iterator whose body runs only when somebody asks for the next value. Each `yield` suspends the frame, keeping its locals, and `next()` resumes it. So I chain small generators into a pipeline: one reads lines, one filters, one parses. Each line flows through the whole chain before the next line is read, which means memory stays at roughly one line instead of 20 GB.\n\nThe trade-offs are real. A generator is single-pass: once exhausted it stays exhausted, so two passes means re-creating it or materialising a list. You can't take `len()` or index into it, and exceptions surface late, at consumption time rather than where you built the pipeline. Also, a generator holding an open file keeps it open until it is exhausted or closed, so I'd wrap the file in `with` inside the generator and make sure callers close it or consume it fully.\n\nI'd use generator expressions for simple filters and `yield from` to delegate to a sub-generator. For measurement I would check peak RSS before and after, or `tracemalloc`, rather than assume the saving.",
          keyPoints: [
            'Generators suspend and resume a frame; values are produced on demand',
            'Pipeline memory is about one item, not the whole file',
            'Single-pass: exhausted generators cannot be reused, no len or indexing',
            'Open resources inside generators need with and a clean close',
            'Verifies the saving with peak memory measurement',
          ],
          code: {
            lang: 'python',
            caption: 'A lazy pipeline: nothing is read until the final function iterates.',
            source:
              'def read_lines(path):\n    with open(path) as f:\n        for line in f:\n            yield line.strip()\n\ndef errors(lines):\n    return (line for line in lines if "ERROR" in line)\n\ndef count_by_service(lines):\n    counts = {}\n    for line in lines:\n        service = line.split()[2]\n        counts[service] = counts.get(service, 0) + 1\n    return counts\n\nprint(count_by_service(errors(read_lines("app.log"))))',
          },
        },
        {
          id: 'pya-generators-2',
          kind: 'mcq',
          bridge: "That's the lazy part. Now let me check you know what happens inside the generator when you drive it by hand.",
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              'def counter():\n    print("start")\n    x = yield 1\n    print("got", x)\n    yield 2\n\ng = counter()\nprint(next(g))\nprint(g.send("hi"))',
          },
          options: [
            {
              text: 'start, 1, got hi, 2 (each on its own line)',
              why: 'Correct. Creating g runs nothing. The first next() runs up to the first yield, printing start and then 1. send("hi") resumes with the yield expression evaluating to "hi", prints got hi, then runs to the next yield and returns 2.',
            },
            {
              text: '1, start, got hi, 2',
              why: 'The body prints start before it reaches the first yield, so start comes out before the value 1 is printed by the caller.',
            },
            {
              text: 'start, 1, got None, 2',
              why: 'That would be the result of calling next(g) a second time, which sends None. Here send("hi") makes the yield expression evaluate to "hi".',
            },
            {
              text: 'TypeError: can\'t send non-None value to a just-started generator',
              why: 'That error only happens if you send a non-None value before the generator has started. Here next(g) already advanced it to the first yield.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'pya-generators-3',
          kind: 'code-fill',
          bridge: 'Good. Now a tree of nested lists: how would you flatten it lazily without writing an inner loop for every level?',
          interviewer: 'Fill in the blanks to flatten arbitrarily nested lists lazily.',
          lang: 'python',
          template:
            'def flatten(items):\n    for item in items:\n        if isinstance(item, list):\n            ___ flatten(item)\n        else:\n            ___ item',
          blanks: [['yield from'], ['yield']],
          explanation:
            '`yield from sub` delegates to the sub-generator: its values pass straight through to the caller, and send() and throw() are forwarded to it as well. Without it you would need `for x in flatten(item): yield x`, and a plain `yield flatten(item)` would yield the generator object itself.',
        },
        {
          id: 'pya-generators-4',
          kind: 'code-bug',
          bridge: 'Last one on this topic. A teammate reports that the second step of this function silently returns nothing.',
          interviewer: 'Which line is the bug?',
          code: {
            lang: 'python',
            source:
              'def read_ids(path):\n    with open(path) as f:\n        for line in f:\n            yield line.strip()\n\nids = read_ids("ids.txt")\ntotal = sum(1 for _ in ids)\nunique = set(ids)\nprint(total, len(unique))',
          },
          bugLines: [8],
          explanation:
            'The generator was already exhausted by the sum on line 7, so set(ids) sees no items and unique is always empty. Generators are single-pass. Materialise once with a list if you need two passes, or count while you collect.',
          fixedSource:
            'ids = list(read_ids("ids.txt"))\ntotal = len(ids)\nunique = set(ids)\nprint(total, len(unique))',
        },
      ],
      takeaway:
        'Generators give constant-memory, pull-based pipelines. Remember they are single-pass, resume with send, and delegate with yield from.',
    },
    // ───────────────────────── 2. Decorators ─────────────────────────
    {
      id: 'pya-decorators',
      title: 'Decorators, functools.wraps, stacking and class decorators',
      level: 'core',
      setup:
        'The interviewer is reviewing a retry decorator you wrote and wants to see how well you understand what a decorator really is.',
      steps: [
        {
          id: 'pya-decorators-1',
          kind: 'open',
          interviewer:
            'Walk me through what the at-sign syntax actually does, and then write a decorator that retries a function a configurable number of times. Why do you need functools.wraps?',
          modelAnswer:
            "`@deco` above `def f` is just `f = deco(f)` evaluated once at definition time. A decorator is a callable that takes a function and returns a replacement, usually a closure that calls the original. A decorator with arguments is one more level: `retry(times=3)` is called first and must return the real decorator, so you get three nested functions.\n\nI always apply `functools.wraps(fn)` to the wrapper. Without it the wrapper's `__name__`, `__doc__` and annotations replace the original's, which breaks logging, introspection, pytest names and tools like FastAPI that read signatures. `wraps` copies those attributes and also sets `__wrapped__`, which `inspect.signature` follows.\n\nThe common mistakes are forgetting to `return` the wrapped call's result, swallowing exceptions too broadly, and catching only what you intend to retry. For retries I'd catch specific exceptions, add backoff with jitter, and never retry non-idempotent operations blindly. Class decorators work the same way: they receive the class and return a class, and they are handy for registration or adding methods.",
          keyPoints: [
            'Decorator syntax is f = deco(f) run once at definition',
            'Decorators with arguments need a factory returning the decorator',
            'functools.wraps preserves name, doc and sets __wrapped__',
            'Wrapper must return the result and pass through *args and **kwargs',
            'Retry only specific exceptions and idempotent work',
          ],
          code: {
            lang: 'python',
            source:
              'import functools\nimport time\n\ndef retry(times=3, delay=0.1, exceptions=(ConnectionError,)):\n    def decorator(fn):\n        @functools.wraps(fn)\n        def wrapper(*args, **kwargs):\n            for attempt in range(1, times + 1):\n                try:\n                    return fn(*args, **kwargs)\n                except exceptions:\n                    if attempt == times:\n                        raise\n                    time.sleep(delay * attempt)\n        return wrapper\n    return decorator\n\n@retry(times=5)\ndef fetch_profile(user_id):\n    ...',
          },
        },
        {
          id: 'pya-decorators-2',
          kind: 'mcq',
          bridge: 'Good. Now stacking: people get the order wrong all the time.',
          interviewer: 'What does this print when the module is imported?',
          code: {
            lang: 'python',
            source:
              'def tag(name):\n    def deco(fn):\n        print("decorating", fn.__name__, "with", name)\n        return fn\n    return deco\n\n@tag("a")\n@tag("b")\ndef f():\n    pass',
          },
          options: [
            {
              text: 'decorating f with a, then decorating f with b',
              why: 'This reads the stack top-down. The decorators are applied bottom-up, so b wraps f first.',
            },
            {
              text: 'decorating f with b, then decorating f with a',
              why: 'Correct. This is f = tag("a")(tag("b")(f)). The factories are called top-down, but the decorators are applied innermost first, so b prints before a. Since each returns fn unchanged, the name stays f.',
            },
            {
              text: 'Nothing, because f is never called',
              why: 'Decoration happens at definition time, when the def statement executes, not when f is called. The prints run on import.',
            },
            {
              text: 'decorating wrapper with a, then decorating f with b',
              why: 'Nothing here creates a wrapper function. Both decorators return the original fn, so both see the name f.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'pya-decorators-3',
          kind: 'code-bug',
          bridge: 'Right. Now a logging decorator someone merged last week. Callers now get None back from everything it wraps.',
          interviewer: 'Which line has the bug?',
          code: {
            lang: 'python',
            source:
              'import functools\n\ndef log_calls(fn):\n    @functools.wraps(fn)\n    def wrapper(*args, **kwargs):\n        print("calling", fn.__name__)\n        fn(*args, **kwargs)\n    return wrapper',
          },
          bugLines: [7],
          explanation:
            'The wrapper calls fn but throws away its return value, so every decorated function now returns None. It must be `return fn(*args, **kwargs)`. This is the most common decorator bug because the code still runs and only the callers notice.',
          fixedSource:
            'def log_calls(fn):\n    @functools.wraps(fn)\n    def wrapper(*args, **kwargs):\n        print("calling", fn.__name__)\n        return fn(*args, **kwargs)\n    return wrapper',
        },
        {
          id: 'pya-decorators-4',
          kind: 'code-fill',
          bridge: 'Fine. Finally, decorators are not only for functions. How would you use one to register handler classes?',
          interviewer: 'Complete this class decorator so the class is registered and still usable under its own name.',
          lang: 'python',
          template:
            'REGISTRY = {}\n\ndef register(cls):\n    REGISTRY[cls.__name__] = cls\n    return ___\n\n@___\nclass EmailHandler:\n    pass\n\nprint(list(REGISTRY))',
          blanks: [['cls'], ['register']],
          explanation:
            'A class decorator receives the class and must return something to bind to the name. Returning cls keeps the class intact, and if you forgot the return, EmailHandler would become None. This prints ["EmailHandler"].',
        },
      ],
      takeaway:
        'A decorator is just a callable run at definition time. Use wraps, return the result, and remember the bottom decorator applies first.',
    },
    // ───────────────────────── 3. Context managers ─────────────────────────
    {
      id: 'pya-ctxmgr',
      title: 'Context managers and contextlib',
      level: 'warmup',
      setup:
        'A screening-round question on resource handling, but the interviewer will push on exception behaviour.',
      steps: [
        {
          id: 'pya-ctxmgr-1',
          kind: 'open',
          interviewer:
            'Explain what the with statement does under the hood, and when you would write your own context manager rather than use try/finally.',
          modelAnswer:
            "`with` calls `__enter__` on the object, binds its return value after `as`, runs the body, and then always calls `__exit__` with the exception type, value and traceback, or three Nones if there was no error. If `__exit__` returns a truthy value the exception is suppressed; otherwise it propagates after cleanup.\n\nI write my own when the same setup and teardown pairs appear in several places: acquiring a lock, opening a transaction, changing a temp directory, timing a block, or patching state in tests. It moves the cleanup next to the setup and makes it impossible to forget.\n\nFor simple cases I use `contextlib.contextmanager`: a generator that yields once, with setup before the yield and cleanup after it. The key detail is wrapping the yield in `try/finally`, because an exception in the body is thrown into the generator at the yield point, and without `finally` the cleanup is skipped. `contextlib.suppress` for expected exceptions and `ExitStack` for a dynamic number of contexts round out the toolbox. For async resources the equivalents are `async with`, `__aenter__` and `asynccontextmanager`.",
          keyPoints: [
            '__enter__ result is bound by as; __exit__ always runs',
            'Truthy return from __exit__ suppresses the exception',
            'contextmanager generators need try/finally around the yield',
            'suppress and ExitStack cover common cases',
            'async with and asynccontextmanager for async resources',
          ],
          code: {
            lang: 'python',
            source:
              'import time\nfrom contextlib import contextmanager\n\n@contextmanager\ndef timed(label):\n    start = time.perf_counter()\n    try:\n        yield\n    finally:\n        print(label, time.perf_counter() - start)\n\nwith timed("load"):\n    load_data()',
          },
        },
        {
          id: 'pya-ctxmgr-2',
          kind: 'mcq',
          bridge: 'OK. Now predict the behaviour when the body fails.',
          interviewer: 'What happens when this runs?',
          code: {
            lang: 'python',
            source:
              'from contextlib import contextmanager\n\n@contextmanager\ndef section(name):\n    print("enter", name)\n    try:\n        yield name\n    finally:\n        print("exit", name)\n\nwith section("a") as s:\n    print("body", s)\n    raise ValueError("boom")',
          },
          options: [
            {
              text: 'Prints enter a, body a, exit a, then the ValueError propagates',
              why: 'Correct. The body error is thrown into the generator at the yield, the finally block prints exit a, and since the generator does not catch it, the ValueError propagates to the caller.',
            },
            {
              text: 'Prints enter a, body a, then the ValueError propagates without exit a',
              why: 'That is what would happen without the try/finally. Here finally guarantees cleanup runs first.',
            },
            {
              text: 'Prints enter a, body a, exit a, and the ValueError is suppressed',
              why: 'A contextmanager generator only suppresses the exception if it catches it and finishes normally. A finally block alone lets the exception continue.',
            },
            {
              text: 'Prints body a only, because the with statement catches the error',
              why: 'with does not catch exceptions on its own, and enter a prints before the body anyway.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'pya-ctxmgr-3',
          kind: 'code-bug',
          bridge: "You've got it. Here's the version a colleague wrote for a lock helper. It deadlocks after the first failed request.",
          interviewer: 'Which line is the bug?',
          code: {
            lang: 'python',
            source:
              'from contextlib import contextmanager\n\n@contextmanager\ndef locked(lock):\n    lock.acquire()\n    yield\n    lock.release()',
          },
          bugLines: [7],
          explanation:
            'The release is not in a finally block. If the with body raises, the exception is thrown in at the yield and line 7 never runs, so the lock stays held forever. Wrap the yield in try and put release in finally.',
          fixedSource:
            '@contextmanager\ndef locked(lock):\n    lock.acquire()\n    try:\n        yield\n    finally:\n        lock.release()',
        },
        {
          id: 'pya-ctxmgr-4',
          kind: 'code-fill',
          bridge: 'Good. Last: you have a list of paths of unknown length and want all files closed on any exit.',
          interviewer: 'Fill in the blank to enter a dynamic number of contexts safely.',
          lang: 'python',
          template:
            'from contextlib import ExitStack\n\nwith ExitStack() as stack:\n    files = [stack.___(open(p)) for p in paths]\n    process(files)',
          blanks: [['enter_context']],
          explanation:
            'ExitStack.enter_context enters the context manager and registers its exit, so all files are closed in reverse order when the with block ends, even if opening a later file fails or process raises.',
        },
      ],
      takeaway:
        'Context managers guarantee cleanup. In contextmanager generators always put the yield inside try/finally.',
    },
    // ───────────────────────── 4. Attribute lookup ─────────────────────────
    {
      id: 'pya-attr-lookup',
      title: 'Descriptors, __slots__, __getattr__ and metaclasses',
      level: 'deep',
      setup:
        "A senior-level round. The interviewer wants to know whether you can explain how attribute access really works, not just use property.",
      steps: [
        {
          id: 'pya-attr-lookup-1',
          kind: 'open',
          interviewer:
            'When I write obj.x, what does Python actually do? And how is a descriptor related to property and to ordinary methods?',
          modelAnswer:
            "`obj.x` goes through `type(obj).__getattribute__`. Roughly: first look x up on the class and its MRO. If it is a data descriptor, meaning it defines `__set__` or `__delete__`, its `__get__` wins. Otherwise check the instance `__dict__`. Otherwise use a non-data descriptor or plain class attribute. If all of that raises AttributeError, Python calls `__getattr__` as a fallback, if defined.\n\nA descriptor is any object with `__get__`, and optionally `__set__`. `property` is a data descriptor implemented in C. Plain functions are non-data descriptors: their `__get__` returns a bound method, which is why `self` appears. That is also why an instance attribute can shadow a method but cannot shadow a property.\n\nI'd write my own descriptor when validation or conversion logic is shared across many attributes, like the positive-number check below, using `__set_name__` to learn the attribute name. For a single attribute, a property is simpler. ORMs and dataclass fields use this machinery. The cost is indirection, so I'd keep descriptors small and well tested.",
          keyPoints: [
            'Lookup order: data descriptor, instance dict, non-data descriptor or class attribute, then __getattr__',
            'property is a data descriptor; functions are non-data descriptors producing bound methods',
            '__set_name__ gives the descriptor its attribute name',
            'Use descriptors for logic reused across attributes, property for one',
            'Mentions the indirection cost',
          ],
          code: {
            lang: 'python',
            source:
              'class Positive:\n    def __set_name__(self, owner, name):\n        self.private = "_" + name\n\n    def __get__(self, obj, objtype=None):\n        if obj is None:\n            return self\n        return getattr(obj, self.private)\n\n    def __set__(self, obj, value):\n        if value <= 0:\n            raise ValueError(self.private[1:] + " must be positive")\n        setattr(obj, self.private, value)\n\nclass Order:\n    qty = Positive()\n    price = Positive()\n\n    def __init__(self, qty, price):\n        self.qty = qty\n        self.price = price',
          },
        },
        {
          id: 'pya-attr-lookup-2',
          kind: 'mcq',
          bridge: 'Good. Now the two similarly named hooks that everyone mixes up.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              'class A:\n    x = 1\n\n    def __getattr__(self, name):\n        return "fallback:" + name\n\na = A()\nprint(a.x, a.y)\na.y = 5\nprint(a.y)',
          },
          options: [
            {
              text: '1 fallback:y, then 5',
              why: 'Correct. __getattr__ is only called when normal lookup fails. x is found on the class, y is missing so the fallback runs. After a.y = 5 it lives in the instance dict, so lookup succeeds and the fallback is skipped.',
            },
            {
              text: 'fallback:x fallback:y, then 5',
              why: '__getattr__ is not called for attributes that normal lookup finds. x exists on the class. You are thinking of __getattribute__, which intercepts everything.',
            },
            {
              text: '1 fallback:y, then fallback:y',
              why: 'Setting a.y stores 5 in the instance dict, and __getattr__ is only a last resort, so the second read returns 5.',
            },
            {
              text: 'AttributeError on a.y, since y was never defined',
              why: 'The AttributeError from the failed lookup is exactly what triggers __getattr__, which here returns a string instead.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'pya-attr-lookup-3',
          kind: 'code-bug',
          bridge: 'Right. And __getattribute__ is the one that bites. This tracing class blows up on the first access.',
          interviewer: 'Which line causes the problem?',
          code: {
            lang: 'python',
            source:
              'class Traced:\n    def __init__(self):\n        self.value = 1\n\n    def __getattribute__(self, name):\n        print("get", name)\n        return self.__dict__[name]\n\nprint(Traced().value)',
          },
          bugLines: [7],
          explanation:
            'Inside __getattribute__, self.__dict__ is itself an attribute access that calls __getattribute__ again, recursing until RecursionError. Delegate to the base implementation with object.__getattribute__(self, name) instead.',
          fixedSource:
            '    def __getattribute__(self, name):\n        print("get", name)\n        return object.__getattribute__(self, name)',
        },
        {
          id: 'pya-attr-lookup-4',
          kind: 'mcq',
          bridge: 'Good. Now memory: you have a few million small objects.',
          interviewer: 'What does adding __slots__ = ("x", "y") to a small class really do?',
          options: [
            {
              text: 'Stores the listed attributes in fixed per-instance slots instead of a per-instance __dict__, saving memory, and assigning an undeclared attribute raises AttributeError',
              why: 'Correct. Slots remove the per-instance dict, which is where most of the overhead is for small objects. The trade-off is no dynamic attributes and, by default, no weak references unless you add __weakref__.',
            },
            {
              text: 'Makes attributes read-only after __init__',
              why: 'Slots restrict which names exist, not whether they can be reassigned. You need a frozen dataclass or a property for immutability.',
            },
            {
              text: 'Only speeds up attribute access by a large factor and does not change memory',
              why: 'The main benefit is memory. Attribute access can be slightly faster but not by a large factor, so this reverses the priorities.',
            },
            {
              text: 'Applies to all subclasses automatically, so subclasses also cannot have extra attributes',
              why: 'A subclass that does not declare its own __slots__ gets a normal __dict__ again, undoing the saving.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'pya-attr-lookup-5',
          kind: 'oneword',
          bridge: 'Finally, the conceptual one. Metaclasses scare people.',
          interviewer: 'What is the default metaclass of every ordinary class, the thing that creates class objects?',
          accepted: ['type', 'the type'],
          explanation:
            'A class statement ends up calling the metaclass, which is type by default, with the name, bases and namespace. A custom metaclass hooks that step. In practice __init_subclass__ and class decorators cover most needs, and metaclasses are reserved for framework internals such as ORMs and enums.',
        },
      ],
      takeaway:
        'Attribute lookup is a defined sequence involving descriptors. __getattr__ is a fallback, __getattribute__ intercepts everything, and slots trade flexibility for memory.',
    },
    // ───────────────────────── 5. MRO and super ─────────────────────────
    {
      id: 'pya-mro-super',
      title: 'MRO, super() and cooperative inheritance',
      level: 'core',
      setup:
        'The interviewer has a diamond-shaped class hierarchy on the whiteboard and wants to hear how Python resolves it.',
      steps: [
        {
          id: 'pya-mro-super-1',
          kind: 'open',
          interviewer:
            'In a diamond hierarchy, which parent method runs, and what does super() really mean? A lot of people say it calls the parent class.',
          modelAnswer:
            "That description is only right for single inheritance. `super()` actually means the next class after the current one in the instance's method resolution order. The MRO is computed per class using C3 linearisation, which keeps each class before its parents and preserves the order bases are listed. You can inspect it with `Cls.__mro__`.\n\nIn a diamond, D(B, C) with both inheriting from A, the MRO is D, B, C, A, object. B's `super().hi()` therefore calls C, not A. That is what makes cooperative multiple inheritance work: every class in the chain calls `super()`, so each method runs exactly once.\n\nThe practical rules I follow: if a class in a cooperative hierarchy overrides `__init__`, it takes `**kwargs`, passes them on with `super().__init__(**kwargs)`, and never calls `Base.__init__(self)` explicitly, which can run a base twice or skip a sibling. Mixins should be small, have no state of their own where possible, and be listed before the main base. If the hierarchy gets hard to reason about, I prefer composition over inheritance.",
          keyPoints: [
            'super() means next in the MRO of the instance, not the parent',
            'MRO uses C3 linearisation, visible in __mro__',
            'Diamond: B calling super() reaches C before A',
            'Cooperative __init__ with **kwargs and super everywhere',
            'Prefers composition when the hierarchy is hard to reason about',
          ],
        },
        {
          id: 'pya-mro-super-2',
          kind: 'mcq',
          bridge: 'Good. Show me you can execute it in your head.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              'class A:\n    def hi(self):\n        print("A")\n\nclass B(A):\n    def hi(self):\n        print("B")\n        super().hi()\n\nclass C(A):\n    def hi(self):\n        print("C")\n        super().hi()\n\nclass D(B, C):\n    def hi(self):\n        print("D")\n        super().hi()\n\nD().hi()\nprint([k.__name__ for k in D.__mro__])',
          },
          options: [
            {
              text: 'D B A, then [D, B, A, object]',
              why: 'This treats super() as the declared parent. B\'s super() is C in the context of a D instance, so C runs before A.',
            },
            {
              text: 'D B C A, then [\'D\', \'B\', \'C\', \'A\', \'object\']',
              why: 'Correct. The MRO of D is D, B, C, A, object. Each super().hi() moves one step along it, so each class runs exactly once.',
            },
            {
              text: 'D B A C, then [\'D\', \'B\', \'A\', \'C\', \'object\']',
              why: 'Depth-first search would give this order, which is the old classic-class behaviour. C3 puts A after both B and C because both inherit from it.',
            },
            {
              text: 'TypeError: Cannot create a consistent method resolution order',
              why: 'That error occurs when base orders contradict each other. B before C with a common parent A is perfectly consistent.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'pya-mro-super-3',
          kind: 'code-bug',
          bridge: 'Good. Now a mixin that looks right but loses data.',
          interviewer: 'Service(name="billing").name is None. Which line is at fault?',
          code: {
            lang: 'python',
            source:
              'class Base:\n    def __init__(self, **kwargs):\n        self.name = kwargs.get("name")\n\nclass Audit:\n    def __init__(self, **kwargs):\n        super().__init__()\n        self.events = []\n\nclass Service(Audit, Base):\n    def __init__(self, **kwargs):\n        super().__init__(**kwargs)',
          },
          bugLines: [7],
          explanation:
            'The MRO is Service, Audit, Base, object. Audit calls super().__init__() without forwarding kwargs, so Base never sees name. In cooperative hierarchies every class must forward the arguments it does not consume: super().__init__(**kwargs).',
          fixedSource:
            'class Audit:\n    def __init__(self, **kwargs):\n        super().__init__(**kwargs)\n        self.events = []',
        },
        {
          id: 'pya-mro-super-4',
          kind: 'oneword',
          bridge: 'Last, a vocabulary check.',
          interviewer: 'What is the name of the algorithm Python uses to linearise multiple inheritance into the MRO?',
          accepted: ['C3', 'C3 linearization', 'C3 linearisation', 'C3 algorithm'],
          explanation:
            'C3 linearisation guarantees that a class precedes its bases and that the order in which bases are listed is respected, or it raises a TypeError if no consistent order exists.',
        },
      ],
      takeaway:
        'super() follows the instance MRO, not the parent. Make every __init__ cooperative and forward kwargs.',
    },
    // ───────────────────────── 6. Data model ─────────────────────────
    {
      id: 'pya-datamodel',
      title: 'Data model: hash/eq contract, ordering, repr vs str',
      level: 'core',
      setup:
        'The interviewer is probing how well you know the dunder protocols that dicts, sets, sorting and logging rely on.',
      steps: [
        {
          id: 'pya-datamodel-1',
          kind: 'open',
          interviewer:
            'State the contract between __eq__ and __hash__, and tell me what goes wrong when you break it. What happens if you define __eq__ and nothing else?',
          modelAnswer:
            "The contract is: if `a == b` then `hash(a) == hash(b)`. The reverse need not hold, since collisions are fine. Sets and dicts find a bucket by hash and then confirm with `==`, so if equal objects hash differently, lookups miss objects that are logically present, and duplicates appear in a set.\n\nA second rule is that a hash must stay stable for the object's lifetime in a container. If you hash on mutable fields and then mutate them, the object is stranded in the wrong bucket, and `in` returns False for something you can see in the set.\n\nIf you define `__eq__` in a class without defining `__hash__`, Python sets `__hash__` to None, making instances unhashable. That is deliberate, protecting you from the contract violation. So either define a hash from the same immutable fields used by equality, or keep the class unhashable. Dataclasses follow the same logic: `eq=True` without `frozen=True` makes them unhashable, while `frozen=True` generates a hash. In practice I make value objects immutable, compute the hash with `hash((self.a, self.b))`, and return `NotImplemented` from `__eq__` for unrelated types.",
          keyPoints: [
            'Equal objects must have equal hashes',
            'Mutable hash fields break containers',
            'Defining __eq__ alone sets __hash__ to None',
            'Hash from the same immutable fields as eq, e.g. hash of a tuple',
            'Return NotImplemented for other types',
          ],
          code: {
            lang: 'python',
            source:
              'class Money:\n    def __init__(self, amount, currency):\n        self._key = (amount, currency)\n\n    def __eq__(self, other):\n        if not isinstance(other, Money):\n            return NotImplemented\n        return self._key == other._key\n\n    def __hash__(self):\n        return hash(self._key)',
          },
        },
        {
          id: 'pya-datamodel-2',
          kind: 'mcq',
          bridge: 'Right. Let me see that in action.',
          interviewer: 'What happens when this runs?',
          code: {
            lang: 'python',
            source:
              'class P:\n    def __init__(self, x):\n        self.x = x\n\n    def __eq__(self, other):\n        return self.x == other.x\n\ns = {P(1), P(1)}\nprint(len(s))',
          },
          options: [
            {
              text: 'Prints 1, since the two P objects are equal',
              why: 'Set membership needs a hash first. Equality alone is not enough, and here there is no usable hash at all.',
            },
            {
              text: 'Prints 2, since they are different objects',
              why: 'That would be the result with the default identity-based hash, but defining __eq__ removed the default hash.',
            },
            {
              text: 'Raises TypeError: unhashable type: \'P\'',
              why: 'Correct. Defining __eq__ without __hash__ sets __hash__ to None, so building the set fails before any comparison happens.',
            },
            {
              text: 'Raises AttributeError because P has no __hash__',
              why: 'The attribute exists, with the value None. The error comes from hash() treating None as not callable and reporting TypeError: unhashable type.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'pya-datamodel-3',
          kind: 'code-fill',
          bridge: 'Good. Now sorting: you want all six comparisons without writing six methods.',
          interviewer: 'Fill in the blanks to give Version full ordering with the least code.',
          lang: 'python',
          template:
            'from functools import total_ordering\n\n@___\nclass Version:\n    def __init__(self, n):\n        self.n = n\n\n    def __eq__(self, other):\n        return self.n == other.n\n\n    def ___(self, other):\n        return self.n < other.n',
          blanks: [['total_ordering', 'functools.total_ordering'], ['__lt__']],
          explanation:
            'total_ordering fills in the missing comparison methods from __eq__ and one of __lt__, __le__, __gt__ or __ge__. It costs a little speed, so for hot paths or many fields use a dataclass with order=True or provide a sort key instead.',
        },
        {
          id: 'pya-datamodel-4',
          kind: 'mcq',
          bridge: 'Last one: logging output is where repr and str matter.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              'class T:\n    def __repr__(self):\n        return "T(1)"\n\n    def __str__(self):\n        return "one"\n\nt = T()\nprint(t, [t], f"{t}")',
          },
          options: [
            {
              text: 'T(1) [T(1)] T(1)',
              why: 'print and f-strings call str(), which uses __str__ when it is defined. Only the list contents use repr.',
            },
            {
              text: 'one [one] one',
              why: 'A list formats its elements with repr, not str, so the element prints as T(1).',
            },
            {
              text: 'one [T(1)] one',
              why: 'Correct. print(t) and the f-string call __str__. Containers use repr() of their elements, which is why logging a list shows the unambiguous form.',
            },
            {
              text: 'T(1) [one] one',
              why: 'This swaps the two behaviours. Direct printing uses __str__, while elements inside containers use __repr__.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'Hash and eq must agree and be stable. Define __repr__ for developers first, because str falls back to it.',
    },
    // ───────────────────────── 7. Typing ─────────────────────────
    {
      id: 'pya-typing',
      title: 'Typing, static vs runtime, dataclasses vs attrs vs pydantic',
      level: 'core',
      setup:
        'You are asked to settle a team argument about how much typing a Python service needs and where validation belongs.',
      steps: [
        {
          id: 'pya-typing-1',
          kind: 'open',
          interviewer:
            'Type hints are not enforced at runtime, so what are they for? Explain Optional and union, Protocol, TypedDict, Literal and overloads, and how you would run a checker in CI.',
          modelAnswer:
            "Hints are metadata for tools and readers. CPython ignores them when running, so mypy or pyright reads the source and reports inconsistencies before the code ships. They also power editors, FastAPI and Pydantic, which read annotations at runtime.\n\n`X | None` is the modern Optional: the checker forces me to narrow before using it. `Protocol` gives structural typing, so anything with a `close()` method qualifies without inheriting, which suits dependency boundaries and tests. `TypedDict` describes dict shapes from JSON, `Literal` restricts to specific values, and `@overload` lets a function declare different return types for different argument types, with one real implementation.\n\nBecause none of this is checked at runtime, data that crosses a trust boundary still needs real validation, with Pydantic for example. In CI I'd run the checker in strict mode on new code and ratchet older code with per-module settings, treat `Any` and `type: ignore` as debt, and fail the build on errors. The trade-off is annotation effort, repaid in refactoring safety.",
          keyPoints: [
            'Hints are not enforced at runtime; checkers read them statically',
            'X | None forces narrowing; Protocol is structural typing',
            'TypedDict, Literal and overload described correctly',
            'External input still needs runtime validation',
            'CI: strict checker, gradual adoption, limit Any and ignores',
          ],
          code: {
            lang: 'python',
            source:
              'from typing import Literal, Protocol, TypedDict, overload\n\nclass Closeable(Protocol):\n    def close(self) -> None: ...\n\nclass Event(TypedDict):\n    kind: Literal["created", "deleted"]\n    id: int\n\ndef shutdown(resources: list[Closeable]) -> None:\n    for r in resources:\n        r.close()\n\n@overload\ndef load(raw: bytes) -> bytes: ...\n@overload\ndef load(raw: str) -> str: ...\ndef load(raw):\n    return raw',
          },
        },
        {
          id: 'pya-typing-2',
          kind: 'mcq',
          bridge: 'Good. Make sure you can tell static from runtime.',
          interviewer: 'What happens when this runs?',
          code: {
            lang: 'python',
            source:
              'def first(xs: list[int]) -> int:\n    return xs[0]\n\nprint(first(["a"]))',
          },
          options: [
            {
              text: 'TypeError at the call because "a" is not an int',
              why: 'Python does not check annotations at call time. Nothing in the interpreter compares the argument with list[int].',
            },
            {
              text: 'Prints a at runtime; mypy or pyright would flag the call before it ships',
              why: 'Correct. The function just indexes the list. The mismatch is only reported by a static checker, which is why checkers belong in CI.',
            },
            {
              text: 'Prints 0, because the return annotation coerces the value',
              why: 'Annotations never convert values. Coercion happens only in libraries like Pydantic that explicitly validate.',
            },
            {
              text: 'SyntaxError because list[int] is not valid in a signature',
              why: 'Built-in generics like list[int] have been valid since Python 3.9, and annotation syntax is not evaluated for correctness.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'pya-typing-3',
          kind: 'code-bug',
          bridge: 'Right. Here the checker would complain, and in production it crashes.',
          interviewer: 'Which line is the bug?',
          code: {
            lang: 'python',
            source:
              'from dataclasses import dataclass\n\n@dataclass\nclass User:\n    email: str\n\nUSERS: dict[int, User] = {}\n\ndef domain(uid: int) -> str:\n    user = USERS.get(uid)\n    return user.email.split("@")[1]',
          },
          bugLines: [11],
          explanation:
            'dict.get returns User | None, but the code uses user.email without narrowing. For an unknown uid this raises AttributeError: NoneType has no attribute email, and a type checker reports the same thing statically. Handle the None case, for example by raising a specific error.',
          fixedSource:
            'def domain(uid: int) -> str:\n    user = USERS.get(uid)\n    if user is None:\n        raise KeyError(uid)\n    return user.email.split("@")[1]',
        },
        {
          id: 'pya-typing-4',
          kind: 'open',
          bridge: 'You mentioned Pydantic earlier. A teammate asks why not use dataclasses everywhere.',
          interviewer: 'Compare dataclasses, attrs and Pydantic. Which would you pick for an internal value object and which for an API request body?',
          modelAnswer:
            "A dataclass is standard library, generates `__init__`, `__repr__` and `__eq__`, supports `frozen`, `slots` and `field(default_factory=...)`, and does no validation: the annotations are only hints. It's my default for internal value objects and results, where the data is already trusted.\n\n`attrs` is the older and richer cousin: validators and converters, slots by default in the modern API, more control over eq and hash. I reach for it when I need those features without a validation framework, or in a library that cannot depend on Pydantic.\n\nPydantic validates and coerces at runtime. In lax mode `\"42\"` becomes the int 42, bad input raises a `ValidationError` with a field-by-field location, and it generates JSON schema, so FastAPI uses it for request and response models. The cost is overhead and the surprise of coercion, so I use strict fields where it matters.\n\nMy rule: Pydantic at the boundary where untrusted data enters, dataclasses inside. Converting at the edge once means the core logic can trust its types, and I keep one validation layer instead of scattering checks.",
          keyPoints: [
            'Dataclass: stdlib, no validation, good for trusted internal data',
            'attrs: validators and converters without a web-framework dependency',
            'Pydantic: runtime validation and coercion, JSON schema, used by FastAPI',
            'Pydantic at the boundary, plain types inside',
            'Notes coercion surprises and strict mode',
          ],
          code: {
            lang: 'python',
            source:
              'from dataclasses import dataclass\nfrom pydantic import BaseModel\n\n@dataclass(frozen=True, slots=True)\nclass Point:\n    x: float\n    y: float\n\nclass SignupRequest(BaseModel):\n    email: str\n    age: int\n\nreq = SignupRequest.model_validate({"email": "a@b.co", "age": "42"})\nprint(req.age)',
          },
        },
        {
          id: 'pya-typing-5',
          kind: 'code-fill',
          bridge: 'Good. Let me check the dataclass options you will use daily.',
          interviewer: 'Fill in the blanks to make Basket immutable and give each instance its own list.',
          lang: 'python',
          template:
            'from dataclasses import dataclass, field\n\n@dataclass(___=True, slots=True)\nclass Basket:\n    owner: str\n    items: tuple[str, ...] = ()\n    tags: list[str] = field(___=list)',
          blanks: [['frozen'], ['default_factory']],
          explanation:
            'frozen=True blocks attribute assignment after creation and, together with eq, generates __hash__. A plain mutable default like tags: list = [] is rejected by dataclasses with ValueError, and default_factory builds a fresh list per instance. Note that frozen only protects the attribute binding, not the contents of the list.',
        },
      ],
      takeaway:
        'Type hints are checked by tools, not by the interpreter. Validate at the boundary with Pydantic and keep plain dataclasses inside.',
    },
    // ───────────────────────── 8. Memory ─────────────────────────
    {
      id: 'pya-memory',
      title: 'Memory model: refcounting, cycle GC, weakref and leaks',
      level: 'deep',
      setup:
        'A long-running worker slowly grows. The interviewer starts from how CPython reclaims memory.',
      steps: [
        {
          id: 'pya-memory-1',
          kind: 'open',
          interviewer:
            'How does CPython free memory? When can a Python program leak memory even though it has garbage collection?',
          modelAnswer:
            "CPython frees mostly by reference counting: each object counts references, and when it hits zero the object is freed immediately and deterministically. Refcounting cannot free cycles, such as two objects pointing at each other, so there is also a generational cycle collector in the `gc` module that finds unreachable cycles and frees them.\n\nA Python program leaks when something still references objects you no longer need, so neither mechanism may free them. The usual suspects are module-level lists or dicts that only grow, unbounded caches, `lru_cache` on methods which keeps `self` alive, closures and callbacks that capture big objects, listeners that never unsubscribe, and exceptions with tracebacks stored somewhere, since frames hold their locals.\n\n`weakref` is the tool for caches and observer lists: it refers to an object without increasing its count, and the entry disappears when the object dies. Interning is a related detail: small ints and some strings are shared, so `is` on them can look true by accident, which is why I only use `is` for None and singletons.\n\nTo find a leak I'd compare `tracemalloc` snapshots, then count live objects by type with `gc.get_objects()` or `objgraph`.",
          keyPoints: [
            'Refcounting frees immediately; a cycle collector handles cycles',
            'Leaks are lingering references: global containers, caches, closures, listeners',
            'lru_cache on a method keeps self alive',
            'weakref avoids keeping objects alive',
            'Diagnose with tracemalloc snapshots and object counts',
          ],
        },
        {
          id: 'pya-memory-2',
          kind: 'mcq',
          bridge: 'OK. A quick one on how the count behaves.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              'import sys\n\na = []\nb = a\nprint(sys.getrefcount(a))',
          },
          options: [
            {
              text: '1',
              why: 'Only one name would give 1, but both a and b refer to the list, and the call itself adds another.',
            },
            {
              text: '2',
              why: 'The two names a and b give 2, but passing the object as an argument creates a temporary reference too.',
            },
            {
              text: '3',
              why: 'Correct. Two names plus the temporary reference created by passing it to getrefcount. The docs note the returned count is generally one higher than you expect for this reason.',
            },
            {
              text: '0',
              why: 'A count of zero means the object has been freed. It is alive here, so the count is positive.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'pya-memory-3',
          kind: 'mcq',
          bridge: 'Good. Now cycles, with the collector switched off so the result is deterministic.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              'import gc\nimport weakref\n\ngc.disable()\n\nclass N:\n    pass\n\na = N()\nb = N()\na.other = b\nb.other = a\nr = weakref.ref(a)\ndel a, b\nprint(r() is None)\ngc.collect()\nprint(r() is None)',
          },
          options: [
            {
              text: 'True, then True',
              why: 'That is what you would get without the cycle. Here each object keeps the other alive after the names are deleted.',
            },
            {
              text: 'False, then True',
              why: 'Correct. After del, the two objects still reference each other, so refcounting cannot free them and the weakref is still alive. gc.collect() finds the unreachable cycle and frees it, clearing the weakref.',
            },
            {
              text: 'False, then False',
              why: 'The cycle collector can free objects that are only reachable through each other, so gc.collect() does reclaim them.',
            },
            {
              text: 'True, then False',
              why: 'A freed object cannot come back, and the first print is False because the cycle prevents immediate freeing.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'pya-memory-4',
          kind: 'code-bug',
          bridge: 'Good. Here is a leak pattern I have seen in real services.',
          interviewer: 'Report objects never get freed even after the request ends. Which line is the bug?',
          code: {
            lang: 'python',
            source:
              'import functools\n\nclass Report:\n    def __init__(self, data):\n        self.data = data\n\n    @functools.lru_cache(maxsize=None)\n    def summary(self):\n        return sum(self.data)',
          },
          bugLines: [7],
          explanation:
            'lru_cache on a method stores self as part of the cache key, so the cache holds a strong reference to every Report ever summarised, and with maxsize=None it is never evicted. Cache at a function level keyed by value, use a bounded maxsize, or store the result on the instance, for example with functools.cached_property.',
          fixedSource:
            'class Report:\n    def __init__(self, data):\n        self.data = data\n\n    @functools.cached_property\n    def summary(self):\n        return sum(self.data)',
        },
        {
          id: 'pya-memory-5',
          kind: 'oneword',
          bridge: 'One last term to finish the thought.',
          interviewer: 'Which standard-library module lets you reference an object without keeping it alive?',
          accepted: ['weakref', 'weak reference', 'weakref module', 'weak references'],
          explanation:
            'weakref.ref, WeakValueDictionary and WeakSet hold references that do not increase the refcount, so cached entries or observers disappear automatically when the target is freed.',
        },
      ],
      takeaway:
        'Python leaks are almost always lingering references. Bound your caches, and use weakref when you must refer without owning.',
    },
    // ───────────────────────── 9. GIL and concurrency ─────────────────────────
    {
      id: 'pya-gil',
      title: 'The GIL, threads, processes and asyncio',
      level: 'core',
      setup:
        'The interviewer asks the classic question, but expects you to go beyond "Python is single-threaded".',
      steps: [
        {
          id: 'pya-gil-1',
          kind: 'open',
          interviewer:
            'What does the GIL do and not do? Given a service that downloads 500 URLs and then hashes the results, how would you choose between threads, processes and asyncio?',
          modelAnswer:
            "In the default CPython build, the global interpreter lock lets only one thread execute Python bytecode at a time. It protects interpreter internals such as reference counts. It does not make my own code thread-safe: `counter += 1` is several bytecodes, so threads can interleave in the middle and I still need locks. And the GIL is released during blocking I/O and in many C extensions such as hashing big buffers, so threads do run in parallel for those.\n\nFor the download phase, the work is I/O-bound. Asyncio scales to thousands of connections with the least overhead if the libraries are async; threads via `ThreadPoolExecutor` are the simple choice with blocking libraries. For pure-Python CPU work like hashing in a loop, threads give no speed-up because of the GIL, so I use `ProcessPoolExecutor`, which uses separate interpreters, at the cost of pickling arguments and results and process start-up.\n\nSo: I/O fan-out with asyncio or threads, CPU fan-out with processes, and a measured check of speed-up rather than guessing. Free-threaded builds exist in recent versions but are optional and many C extensions lag behind, so check your version and dependencies before designing around them.",
          keyPoints: [
            'GIL allows one thread running bytecode; it is released during blocking I/O',
            'GIL does not make compound operations atomic; locks are still needed',
            'I/O-bound: asyncio or threads; CPU-bound pure Python: processes',
            'Processes cost pickling and start-up',
            'Measures the speed-up; free-threaded builds not the default',
          ],
          code: {
            lang: 'python',
            source:
              'from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor\n\ndef download_all(urls):\n    with ThreadPoolExecutor(max_workers=32) as pool:\n        return list(pool.map(download, urls))\n\ndef hash_all(blobs):\n    with ProcessPoolExecutor() as pool:\n        return list(pool.map(sha256_hex, blobs, chunksize=16))',
          },
        },
        {
          id: 'pya-gil-2',
          kind: 'mcq',
          bridge: 'Right. Consider this benchmark someone ran.',
          interviewer:
            'A pure-Python function computing prime numbers is run in 4 threads on a 4-core machine with the default CPython build. What speed-up do you expect versus running it 4 times sequentially?',
          options: [
            {
              text: 'Close to 4x, since there are 4 cores',
              why: 'Cores are not the limit here. Only one thread can run Python bytecode at a time under the GIL.',
            },
            {
              text: 'Roughly none, and possibly slower because of thread switching',
              why: 'Correct. CPU-bound pure Python holds the GIL, so threads take turns. Switching adds some overhead, which is why you use multiprocessing for this case.',
            },
            {
              text: 'Close to 2x, since the GIL splits the time between two interpreters',
              why: 'There is a single GIL per interpreter and no such splitting. Parallelism needs separate processes.',
            },
            {
              text: 'Close to 4x, because the interpreter switches to a new core on every I/O call',
              why: 'The workload has no I/O, and switching between threads is not how parallel speed-up happens in this model.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'pya-gil-3',
          kind: 'mcq',
          bridge: 'Good. Now the process pool: a colleague gets a confusing error with this.',
          interviewer: 'Why does this fail?',
          code: {
            lang: 'python',
            source:
              'from concurrent.futures import ProcessPoolExecutor\n\nif __name__ == "__main__":\n    with ProcessPoolExecutor() as pool:\n        print(list(pool.map(lambda x: x + 1, [1, 2])))',
          },
          options: [
            {
              text: 'Functions are sent to worker processes by pickling, which stores a reference by qualified name, and a lambda has no importable name',
              why: 'Correct. The callable and its arguments must be picklable. Module-level named functions work, while lambdas and nested functions fail with a pickling error.',
            },
            {
              text: 'The GIL prevents lambdas from running in another process',
              why: 'Each process has its own interpreter and its own GIL. The failure is about serialisation, not locking.',
            },
            {
              text: 'map cannot be used with ProcessPoolExecutor, only submit',
              why: 'map is supported. It fails only because of what is being passed to it.',
            },
            {
              text: 'The list [1, 2] is too small to distribute across processes',
              why: 'Small inputs are fine, merely not worth the process overhead.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'pya-gil-4',
          kind: 'code-bug',
          bridge: 'Fine. And the GIL does not save you from races. This counter can end up below 400000, though on recent CPython the window is narrow, so it may take many runs to see.',
          interviewer: 'Which line is the bug?',
          code: {
            lang: 'python',
            source:
              'import threading\n\ncounter = 0\n\ndef work():\n    global counter\n    for _ in range(100_000):\n        counter += 1\n\nthreads = [threading.Thread(target=work) for _ in range(4)]\nfor t in threads:\n    t.start()\nfor t in threads:\n    t.join()\nprint(counter)',
          },
          bugLines: [8],
          explanation:
            'counter += 1 compiles to separate load, add and store steps, and a thread switch can happen between them, so updates are lost. The GIL does not make compound operations atomic. Guard it with a threading.Lock, or avoid shared state by having each worker return its own count and summing at the end.',
          fixedSource:
            'lock = threading.Lock()\n\ndef work():\n    global counter\n    for _ in range(100_000):\n        with lock:\n            counter += 1',
        },
        {
          id: 'pya-gil-5',
          kind: 'oneword',
          bridge: 'Last, a short one to check the mechanism.',
          interviewer: 'What does a thread do with the GIL while it waits on a blocking socket read?',
          accepted: ['release', 'releases', 'released', 'releases it', 'drops it', 'release it'],
          explanation:
            'Blocking I/O calls release the GIL so other threads can run Python code while waiting. That is why threads are effective for I/O-bound work even though they cannot speed up CPU-bound Python code.',
        },
      ],
      takeaway:
        'The GIL serialises bytecode, not I/O waits. Use asyncio or threads for I/O, processes for CPU, and locks for shared state.',
    },
    // ───────────────────────── 10. asyncio ─────────────────────────
    {
      id: 'pya-asyncio',
      title: 'asyncio in depth: tasks, TaskGroup, cancellation and blocking calls',
      level: 'deep',
      setup:
        'A senior-level round on async services. The interviewer cares about failure handling more than syntax.',
      steps: [
        {
          id: 'pya-asyncio-1',
          kind: 'open',
          interviewer:
            'Explain how the event loop runs coroutines, the difference between a coroutine and a task, and how you would fan out 20 requests with timeouts and sensible failure behaviour.',
          modelAnswer:
            "The event loop is a single-threaded scheduler. A coroutine only runs when something awaits it, and it yields control back to the loop at each `await` on something not ready. A task wraps a coroutine and schedules it to run concurrently, which is what `create_task` does. Awaiting a bare coroutine just runs it inline, with no concurrency.\n\nFor fan-out I prefer `asyncio.TaskGroup` over `gather` on modern Python. It gives structured concurrency: if one child fails, the siblings are cancelled and the errors surface as an `ExceptionGroup`, so nothing is left running in the background. With `gather` the default is that the first exception propagates but the other awaitables keep running, which is easy to misread. I wrap the group in `asyncio.timeout(...)`, and I limit concurrency with a semaphore so I don't open 20 sockets at once to a fragile service.\n\nCancellation is delivered as `CancelledError` at an await point; code must clean up in `finally` and re-raise it, never swallow it. And anything blocking, like `requests` or heavy CPU, stalls every task, so it goes to `asyncio.to_thread` or a process pool.",
          keyPoints: [
            'Loop is a single-thread scheduler; coroutines yield at await',
            'create_task schedules concurrency; awaiting a coroutine alone does not',
            'TaskGroup cancels siblings and raises ExceptionGroup; gather leaves others running',
            'Timeouts, and a semaphore to cap concurrency',
            'CancelledError must be re-raised; blocking work goes to to_thread',
          ],
          code: {
            lang: 'python',
            source:
              'import asyncio\n\nasync def fetch_all(urls):\n    sem = asyncio.Semaphore(5)\n\n    async def one(url):\n        async with sem:\n            return await fetch(url)\n\n    async with asyncio.timeout(5):\n        async with asyncio.TaskGroup() as tg:\n            tasks = [tg.create_task(one(u)) for u in urls]\n    return [t.result() for t in tasks]',
          },
        },
        {
          id: 'pya-asyncio-2',
          kind: 'mcq',
          bridge: 'Good. Now cancellation, which people get wrong most often.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              'import asyncio\n\nasync def slow():\n    try:\n        await asyncio.sleep(10)\n    except asyncio.CancelledError:\n        print("cancelled")\n        raise\n\nasync def main():\n    task = asyncio.create_task(slow())\n    await asyncio.sleep(0)\n    task.cancel()\n    try:\n        await task\n    except asyncio.CancelledError:\n        print("main saw cancel")\n\nasyncio.run(main())',
          },
          options: [
            {
              text: 'main saw cancel only, because cancel() is silent inside the task',
              why: 'The task receives CancelledError at its await, so its except block runs and prints before the error propagates.',
            },
            {
              text: 'cancelled, then main saw cancel',
              why: 'Correct. sleep(0) lets the task start and reach its sleep. cancel() raises CancelledError inside it, it prints and re-raises, and awaiting the cancelled task raises CancelledError in main.',
            },
            {
              text: 'Nothing for 10 seconds, then cancelled',
              why: 'cancel() interrupts the await immediately by throwing the exception in. It does not wait for the sleep to finish.',
            },
            {
              text: 'cancelled only, since the exception is consumed by the task',
              why: 'The task re-raises with a bare raise, so the cancellation propagates to whoever awaits it, and main prints its own line.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'pya-asyncio-3',
          kind: 'code-bug',
          bridge: 'Good. Now a bug that never throws. The service handles 5 requests per second and latency spikes for everyone.',
          interviewer: 'Which line is the bug?',
          code: {
            lang: 'python',
            source:
              'import asyncio\nimport requests\n\nasync def fetch(url):\n    resp = requests.get(url, timeout=5)\n    return resp.status_code\n\nasync def main(urls):\n    return await asyncio.gather(*(fetch(u) for u in urls))',
          },
          bugLines: [5],
          explanation:
            'requests.get is a blocking call. Running it inside a coroutine blocks the entire event loop thread, so the gathered "concurrent" fetches run one after another and every other task stalls. Use an async client such as httpx.AsyncClient, or offload with await asyncio.to_thread(requests.get, url, timeout=5).',
          fixedSource:
            'async def fetch(url):\n    resp = await asyncio.to_thread(requests.get, url, timeout=5)\n    return resp.status_code',
        },
        {
          id: 'pya-asyncio-4',
          kind: 'code-fill',
          bridge: 'Right. Say you must keep a CPU-heavy parser. How do you keep the loop responsive?',
          interviewer: 'Fill in the blank to run the blocking parser in a worker thread.',
          lang: 'python',
          template:
            'async def handler(path):\n    data = await asyncio.___(parse_big_file, path)\n    return len(data)',
          blanks: [['to_thread']],
          explanation:
            'asyncio.to_thread runs the function in the default thread pool and returns an awaitable, keeping the loop free. loop.run_in_executor is the older form. For CPU-bound pure Python the GIL still limits threads, so use a ProcessPoolExecutor via run_in_executor in that case.',
        },
        {
          id: 'pya-asyncio-5',
          kind: 'oneword',
          bridge: 'Finally, a term to confirm.',
          interviewer: 'Which asyncio construct, added in Python 3.11, gives structured concurrency by cancelling sibling tasks when one fails?',
          accepted: ['TaskGroup', 'asyncio.TaskGroup', 'task group'],
          explanation:
            'asyncio.TaskGroup waits for all child tasks on exit, cancels the rest if one fails, and raises an ExceptionGroup, which you handle with except*.',
        },
      ],
      takeaway:
        'Prefer TaskGroup and timeouts, never swallow CancelledError, and keep anything blocking off the event loop.',
    },
    // ───────────────────────── 11. Performance ─────────────────────────
    {
      id: 'pya-perf',
      title: 'Performance: profiling tools, caching and quadratic traps',
      level: 'core',
      setup:
        'An endpoint got slower after a release. The interviewer wants your method for finding and fixing the cause.',
      steps: [
        {
          id: 'pya-perf-1',
          kind: 'open',
          interviewer:
            'A Python endpoint is slow. Walk me through how you would find out why, which tools you reach for, and what the usual fixes are.',
          modelAnswer:
            "I start by measuring, not guessing. First reproduce with realistic data and get a baseline. Then I ask whether the time is CPU, I/O wait or memory. For CPU, `cProfile` gives deterministic per-function call counts and cumulative time; I sort by cumulative time and look for the one call that owns most of it. The overhead is noticeable, so for production I use `py-spy`, a sampling profiler that attaches to a running process by PID, with `py-spy top` or `py-spy record` for a flame graph, and no code change or restart.\n\nFor micro-decisions between two implementations I use `timeit`, and for memory `tracemalloc`. Most wins are algorithmic: membership tests in a list inside a loop, string concatenation in loops, repeated database calls inside a loop, and recomputation that `functools.lru_cache` or a precomputed dict removes. Then come cheaper wins: local variable binding, `__slots__` for millions of objects, generators to avoid copies.\n\nI'd only reach for C extensions, NumPy or multiprocessing after that. And I re-measure after each change, because a fix that doesn't move the profile isn't a fix.",
          keyPoints: [
            'Measure first: baseline, then CPU vs I/O vs memory',
            'cProfile for deterministic profiles; py-spy for live processes without restart',
            'timeit for micro-benchmarks, tracemalloc for memory',
            'Algorithmic fixes first: sets for membership, caching, avoiding loops of queries',
            'Re-measure after each change',
          ],
          code: {
            lang: 'bash',
            caption: 'The four commands I reach for.',
            source:
              'python -m cProfile -o out.prof app.py\npython -c "import pstats; pstats.Stats(\'out.prof\').sort_stats(\'cumulative\').print_stats(15)"\npy-spy top --pid 4121\npy-spy record -o profile.svg --pid 4121\npython -m timeit -s "xs = list(range(1000))" "999 in xs"',
          },
        },
        {
          id: 'pya-perf-2',
          kind: 'mcq',
          bridge: 'Good. Now a production scenario.',
          interviewer:
            'A pod is pinned at 100% CPU in production. You cannot restart it and cannot redeploy with profiling code. Which tool do you use first?',
          options: [
            {
              text: 'cProfile, wrapping the entry point and redeploying',
              why: 'cProfile needs to be started inside the process, so you would have to change or restart it, and its overhead is higher.',
            },
            {
              text: 'tracemalloc, to find the biggest allocations',
              why: 'tracemalloc tracks memory allocations. It does not show where CPU time is spent, and it must also be enabled at start-up or in code.',
            },
            {
              text: 'timeit on the suspect function',
              why: 'timeit benchmarks an isolated snippet you already suspect, so it cannot find the culprit in a live process.',
            },
            {
              text: 'py-spy top or py-spy dump against the running PID',
              why: 'Correct. py-spy is a sampling profiler that reads the process memory from outside, so it needs no code change or restart, and it shows which functions are on the stack right now. In a container or Kubernetes pod it needs ptrace permission, typically the SYS_PTRACE capability, so check that before the incident, not during it.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'pya-perf-3',
          kind: 'code-bug',
          bridge: 'Right. The profile shows this function owning 90% of the time on a 200k-row input.',
          interviewer: 'Which line makes it quadratic?',
          code: {
            lang: 'python',
            source:
              'def dedupe(items):\n    seen = []\n    result = []\n    for item in items:\n        if item not in seen:\n            seen.append(item)\n            result.append(item)\n    return result',
          },
          bugLines: [5],
          explanation:
            'item not in seen scans the list linearly on every iteration, so the loop is O(n squared). Use a set for membership, which is O(1) on average. Items must be hashable; for a quick order-preserving dedupe, list(dict.fromkeys(items)) also works.',
          fixedSource:
            'def dedupe(items):\n    seen = set()\n    result = []\n    for item in items:\n        if item not in seen:\n            seen.add(item)\n            result.append(item)\n    return result',
        },
        {
          id: 'pya-perf-4',
          kind: 'mcq',
          bridge: 'Good. Caching is the other obvious lever, but it has limits.',
          interviewer: 'What happens when this runs with the default recursion limit?',
          code: {
            lang: 'python',
            source:
              'from functools import lru_cache\n\n@lru_cache(maxsize=None)\ndef fib(n):\n    return n if n < 2 else fib(n - 1) + fib(n - 2)\n\nprint(fib(2000))',
          },
          options: [
            {
              text: 'Prints the number quickly, because lru_cache makes recursion linear',
              why: 'The cache removes repeated work, but the first call still has to recurse 2000 levels deep to reach the base case.',
            },
            {
              text: 'Raises RecursionError, because the cold cache still recurses about 2000 frames deep against a default limit of 1000',
              why: 'Correct. Caching changes the number of calls, not the depth of the first descent. Warm the cache bottom-up in a loop, iterate, or raise the limit only with care, since deep recursion can crash the interpreter.',
            },
            {
              text: 'Raises MemoryError because the cache grows without bound',
              why: 'The cache would hold roughly 2000 small entries, which is tiny. The failure is stack depth, not memory.',
            },
            {
              text: 'Runs forever, since fib is exponential',
              why: 'Without the cache fib is exponential, but with it each n is computed once. The program stops earlier with an error.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Profile before optimising. Use py-spy in production, fix the algorithm first, and remember a cache cannot fix recursion depth.',
    },
    // ───────────────────────── 12. Packaging and pytest ─────────────────────────
    {
      id: 'pya-packaging',
      title: 'Packaging, tooling and pytest',
      level: 'warmup',
      setup:
        'You are onboarding onto a Python service, and the interviewer asks how you would make builds and tests reproducible.',
      steps: [
        {
          id: 'pya-packaging-1',
          kind: 'open',
          interviewer:
            'How do you set up a Python service so that every developer and CI get the same dependencies, and what role do pyproject.toml, a lockfile, a linter and a virtualenv play?',
          modelAnswer:
            "`pyproject.toml` is the single place for project metadata, dependency ranges, and tool configuration such as ruff, pytest and mypy. Ranges there express what the code is compatible with. A lockfile pins the exact resolved versions, including transitive ones, with hashes where supported, and that is what makes installs reproducible. With `uv` I'd run `uv lock` to create it, commit it, and use `uv sync --locked` in CI so the build fails if the lock is out of date. With plain pip the equivalent is a compiled requirements file.\n\nEvery project gets its own virtualenv so dependencies don't collide, and I run tools as `python -m pip` or `uv run`, so the interpreter used is the one I mean. A common source of confusion is `pip` belonging to a different Python than `python`.\n\nFor code quality, `ruff` handles lint and formatting quickly, with rules like bugbear to catch mutable defaults, and a type checker runs next to it. All of them run in CI and in a pre-commit hook. I also keep dev dependencies in a separate group so production images stay small. The trade-off of strict pins is slower upgrades, so I schedule automated dependency updates.",
          keyPoints: [
            'pyproject.toml holds metadata, ranges and tool config',
            'Lockfile pins exact versions; CI installs from it and fails if stale',
            'Per-project virtualenv; use python -m pip or uv run',
            'ruff and a type checker in CI and pre-commit',
            'Separate dev dependencies; plan regular upgrades',
          ],
          code: {
            lang: 'text',
            caption: 'pyproject.toml',
            source:
              '[project]\nname = "orders-svc"\nversion = "0.1.0"\nrequires-python = ">=3.12"\ndependencies = ["fastapi", "httpx"]\n\n[dependency-groups]\ndev = ["pytest", "ruff", "mypy"]\n\n[tool.ruff]\nline-length = 100\n\n[tool.ruff.lint]\nselect = ["E", "F", "B", "I"]',
          },
        },
        {
          id: 'pya-packaging-2',
          kind: 'mcq',
          bridge: 'Good. Moving to tests: fixtures are scoped, and that matters.',
          interviewer: 'Both tests are in the same file. What is the result?',
          code: {
            lang: 'python',
            source:
              'import pytest\n\n@pytest.fixture\ndef items():\n    return []\n\ndef test_a(items):\n    items.append(1)\n    assert items == [1]\n\ndef test_b(items):\n    assert items == []',
          },
          options: [
            {
              text: 'Both pass, because the default fixture scope is function and each test gets a fresh list',
              why: 'Correct. A fixture is re-created for every test unless you set a wider scope. With scope="module" the same list would be shared and test_b would fail after test_a.',
            },
            {
              text: 'test_b fails, because the list is shared across the file',
              why: 'That only happens with scope="module" or "session". The default is function scope.',
            },
            {
              text: 'Both fail, because fixtures cannot return a mutable object',
              why: 'Fixtures can return anything. Mutability only becomes a problem when the scope is wider than a single test.',
            },
            {
              text: 'test_a fails, because the fixture is called once before the first test only',
              why: 'Setup runs before each test by default, and test_a sees a fresh empty list and passes.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'pya-packaging-3',
          kind: 'code-fill',
          bridge: 'Good. Now parametrising and patching without touching the real environment.',
          interviewer: 'Fill in the blanks to run one test over three inputs and set an environment variable only for a test.',
          lang: 'python',
          template:
            '@pytest.mark.___("n, expected", [(1, 1), (2, 4), (3, 9)])\ndef test_square(n, expected):\n    assert n * n == expected\n\ndef test_env(monkeypatch):\n    monkeypatch.___("API_URL", "http://test")',
          blanks: [['parametrize'], ['setenv']],
          explanation:
            'parametrize generates one test case per tuple with its own id, so failures are reported individually. monkeypatch.setenv changes the environment for that test only and is undone automatically at teardown, which keeps tests independent.',
        },
        {
          id: 'pya-packaging-4',
          kind: 'code-bug',
          bridge: 'Fine. Here is a module that breaks the test collection and even running --help on the CLI.',
          interviewer: 'Which line is the problem?',
          code: {
            lang: 'python',
            source:
              'import os\nimport psycopg\n\nconn = psycopg.connect(os.environ["DATABASE_URL"])\n\ndef get_user(uid):\n    with conn.cursor() as cur:\n        cur.execute("SELECT * FROM users WHERE id = %s", (uid,))\n        return cur.fetchone()',
          },
          bugLines: [4],
          explanation:
            'The connection is opened at import time, so merely importing the module needs a database and an environment variable. Test collection, linters and CLI help all fail, and import order now matters. Create the connection lazily inside a function or at application start-up, and pass it in.',
          fixedSource:
            'def get_conn():\n    return psycopg.connect(os.environ["DATABASE_URL"])\n\ndef get_user(uid):\n    with get_conn() as conn, conn.cursor() as cur:\n        cur.execute("SELECT * FROM users WHERE id = %s", (uid,))\n        return cur.fetchone()',
        },
      ],
      takeaway:
        'Pin with a lockfile, run tools through the project environment, keep test state function-scoped, and never do real work at import time.',
    },
    // ───────────────────────── D1. Never awaited ─────────────────────────
    {
      id: 'pya-debug-never-awaited',
      title: 'Debug: coroutine was never awaited',
      level: 'core',
      setup:
        'A support ticket says audit records are missing, yet nothing in the service logs looks like a crash. You are handed the only odd line in stderr.',
      steps: [
        {
          id: 'pya-debug-never-awaited-1',
          kind: 'mcq',
          interviewer:
            'Audit rows are missing in the database for some requests, but no exception was logged. Here is the only suspicious line. What does it tell you and what is your first move?',
          code: {
            lang: 'text',
            source:
              'handlers.py:42: RuntimeWarning: coroutine \'save_audit\' was never awaited\n  audit.save_audit(event)\nRuntimeWarning: Enable tracemalloc to get the object allocation traceback',
          },
          options: [
            {
              text: 'The database is down; check connectivity',
              why: 'A database failure would raise an exception from the driver. This warning is about how a function was called, not about the network.',
            },
            {
              text: 'save_audit is an async function that was called without await, so a coroutine object was created and discarded without running; open line 42 and add await',
              why: 'Correct. Calling an async def only creates a coroutine object. Its body runs only when awaited or scheduled as a task, so the save never executed and Python warns when the object is garbage collected.',
            },
            {
              text: 'The event loop has crashed; restart the service',
              why: 'The loop is running fine, and other requests were served. The affected line simply never ran.',
            },
            {
              text: 'Ignore it; RuntimeWarnings are harmless',
              why: 'Here the warning is the only trace of lost data, so ignoring it hides a real bug.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'pya-debug-never-awaited-2',
          kind: 'code-bug',
          bridge: 'Right. Here is the handler around line 42.',
          interviewer: 'Which line is the root cause?',
          code: {
            lang: 'python',
            source:
              'async def handle(event):\n    await db.save(event)\n    audit.save_audit(event)\n    return "ok"',
          },
          bugLines: [3],
          explanation:
            'audit.save_audit(event) is an async function called without await, so it returns a coroutine that is dropped immediately. The fix is await audit.save_audit(event), or asyncio.create_task if it should run in the background, in which case keep a reference to the task so it is not garbage collected mid-flight.',
          fixedSource:
            'async def handle(event):\n    await db.save(event)\n    await audit.save_audit(event)\n    return "ok"',
        },
        {
          id: 'pya-debug-never-awaited-3',
          kind: 'mcq',
          bridge: 'Good. A different teammate hits another asyncio error in a notebook and a FastAPI route.',
          interviewer: 'They see the traceback below after calling a helper from async code. What is the fix?',
          code: {
            lang: 'text',
            source:
              'RuntimeError: asyncio.run() cannot be called from a running event loop',
          },
          options: [
            {
              text: 'Wrap the call in a try/except and retry',
              why: 'The error is deterministic. A retry hits the same condition every time.',
            },
            {
              text: 'Call asyncio.run on a second thread each time, in all cases',
              why: 'This can work as an escape hatch for sync libraries but it is a workaround. It hides a design problem and adds a loop per call.',
            },
            {
              text: 'await the coroutine directly, since you are already inside the loop; asyncio.run is only for the synchronous entry point',
              why: 'Correct. asyncio.run starts a new loop and is meant to be called once at the top of a program. Inside an async function or Jupyter cell the loop already exists, so you await, or schedule with create_task.',
            },
            {
              text: 'Use time.sleep before calling asyncio.run',
              why: 'Waiting does not end the running loop. The running loop is the problem, not timing.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'pya-debug-never-awaited-4',
          kind: 'open',
          bridge: 'Good. Both bugs fail quietly or only at runtime. What do you put in place so they are caught earlier?',
          interviewer: 'How would you prevent these two errors from reaching production again?',
          modelAnswer:
            "First, a regression test that exercises the handler and asserts the side effect actually happened: after calling the handler, read back the audit row. A test like that fails the moment someone drops the `await`, which a mock of the coroutine would not.\n\nSecond, turn warnings into failures where it is cheap. In pytest I'd turn `RuntimeWarning` into an error in `filterwarnings`, plus `PytestUnraisableExceptionWarning`, because the warning fires in the coroutine's finalizer and pytest reports it as an unraisable exception, so the first filter alone may not fail the test. In development, running with `python -X dev` or `PYTHONASYNCIODEBUG=1` turns on asyncio debug mode, which logs slow callbacks and records where coroutines were created, and `PYTHONTRACEMALLOC=25` gives the allocation traceback the warning asks for.\n\nThird, static tools: a type checker such as pyright reports an unused coroutine result, and ruff has async-aware rules, including one for `create_task` results that are not stored. Those run in CI and in the pre-commit hook.\n\nFor background work I'd keep tasks in a set and log failures, because a fire-and-forget task also swallows exceptions. I'd add a metric for audit writes versus requests so a gap pages someone instead of waiting for a support ticket.",
          keyPoints: [
            'Test asserts the side effect, not just that code ran',
            'Escalate RuntimeWarning to an error in pytest config',
            'Debug mode and PYTHONTRACEMALLOC for creation tracebacks',
            'Static checks: pyright unused coroutine, ruff async rules',
            'Keep references to background tasks; add a metric to detect the gap',
          ],
          code: {
            lang: 'text',
            caption: 'pyproject.toml',
            source:
              '[tool.pytest.ini_options]\nasyncio_mode = "auto"\nfilterwarnings = [\n    "error::RuntimeWarning",\n    "error::pytest.PytestUnraisableExceptionWarning",\n]',
          },
        },
      ],
      takeaway:
        'An un-awaited coroutine does nothing. Read the warning, add the await, and make warnings fail your tests.',
    },
    // ───────────────────────── D2. Memory leak ─────────────────────────
    {
      id: 'pya-debug-leak',
      title: 'Debug: memory leak diagnosed with tracemalloc',
      level: 'deep',
      setup:
        'Your API container is OOM-killed about every two days. Memory climbs steadily between restarts.',
      steps: [
        {
          id: 'pya-debug-leak-1',
          kind: 'open',
          interviewer:
            'This is the memory graph from your monitoring. How do you decide whether this is a Python-level leak, and what is your plan to find it?',
          modelAnswer:
            "A steady climb that tracks request volume and resets only on restart points to retained objects rather than a one-off spike. First I'd rule out the cheap explanations: a larger working set that simply hasn't plateaued, one worker versus many, and fragmentation or native memory from a C library, which show up as RSS growth with no Python object growth.\n\nTo check Python-level growth I'd enable `tracemalloc` in a staging replica under replayed traffic, or behind a debug flag in production, with a deep enough frame count, say 25. I take a snapshot after warm-up and another after some thousands of requests, and diff them with `compare_to(old, 'lineno')`. The top entries show which source lines allocated memory that is still alive. If it points to a cache or list, I look at who holds it. `gc.get_objects()` counts by type or `objgraph.show_growth()` help when the allocation site is a library.\n\nIf the object counts are flat but RSS grows, I'd suspect native memory or allocator fragmentation instead and look at the C extension or consider restarting workers periodically as a mitigation. Either way I'd confirm the fix with the same snapshot diff.",
          keyPoints: [
            'Rules out warm-up, fragmentation and native memory first',
            'tracemalloc with several frames, snapshots at two points in time',
            'compare_to shows lines whose allocations are still live',
            'Finds the holder with gc or objgraph',
            'Verifies the fix with the same measurement',
          ],
          code: {
            lang: 'text',
            caption: 'Illustrative metrics: container RSS per hour after a restart.',
            source:
              'hour   RSS\n  0    310 MB\n  6    520 MB\n 12    790 MB\n 24   1.4 GB\n 40   2.0 GB  -> OOMKilled',
          },
        },
        {
          id: 'pya-debug-leak-2',
          kind: 'code-fill',
          bridge: 'Good. Let me see the exact API you would use for the diff.',
          interviewer: 'Fill in the blank to print the ten lines whose live allocations grew the most.',
          lang: 'python',
          template:
            'import tracemalloc\n\ntracemalloc.start(25)\nbefore = tracemalloc.take_snapshot()\nrun_workload()\nafter = tracemalloc.take_snapshot()\nfor stat in after.___(before, "lineno")[:10]:\n    print(stat)',
          blanks: [['compare_to']],
          explanation:
            'Snapshot.compare_to returns StatisticDiff objects sorted by the size difference, grouped by key type such as lineno or traceback. Starting tracemalloc adds noticeable overhead, which is why you do this in staging or with sampling rather than leaving it on everywhere.',
        },
        {
          id: 'pya-debug-leak-3',
          kind: 'code-bug',
          bridge: 'The top diff entry points here. Memory grows by a few KB per request.',
          interviewer: 'Which line is the root cause?',
          code: {
            lang: 'python',
            source:
              '_cache = {}\n\ndef get_profile(user_id, request_id):\n    key = (user_id, request_id)\n    if key not in _cache:\n        _cache[key] = load_profile(user_id)\n    return _cache[key]',
          },
          bugLines: [4],
          explanation:
            'The key includes the request id, so every request creates a new entry that is never read again, and the module-level dict has no eviction. The cache never hits and only grows. Key it by user_id, bound its size or add a TTL, for example functools.lru_cache(maxsize=...) or a TTL cache library.',
          fixedSource:
            'from functools import lru_cache\n\n@lru_cache(maxsize=10_000)\ndef get_profile(user_id):\n    return load_profile(user_id)',
        },
        {
          id: 'pya-debug-leak-4',
          kind: 'open',
          bridge: 'Exactly. Fix is easy once found. How do you stop this class of bug from coming back?',
          interviewer: 'What would you add so the next leak is caught before an OOM kill?',
          modelAnswer:
            "I'd work on detection, tests and design. For design, the rule is that every in-process cache has a bound and an owner: `lru_cache(maxsize=...)`, a TTL cache, or an external store like Redis when entries need to be shared across workers. Module-level mutable containers get a review question: what removes things from this?\n\nFor detection, I'd export memory metrics, RSS and the number of tracked objects from `gc`, and alert on sustained growth over hours rather than on the absolute value, so we hear about it days before the OOM. Setting memory limits and requests in the orchestrator makes the failure fast and visible, and a worker recycling setting such as a max-requests-per-worker is a mitigation, not a cure.\n\nFor testing, a soak test in CI or staging that replays a few thousand requests and asserts that the `tracemalloc` snapshot diff stays below a threshold, or that the size of known caches stays bounded. I'd also add a unit test for the cache itself: call it with 100k distinct keys and assert the size never exceeds the cap. And I'd write the postmortem with the snapshot output so the method is documented for next time.",
          keyPoints: [
            'Every cache has a bound and an owner',
            'Metrics and alerts on sustained growth, not absolute value',
            'Memory limits make failure visible; worker recycling is only a mitigation',
            'Soak test with tracemalloc diff or cache-size assertions',
            'Documents the method in the postmortem',
          ],
        },
      ],
      takeaway:
        'Diff tracemalloc snapshots to find who allocates what stays alive, then bound the cache. Alert on the trend, not the cliff.',
    },
    // ───────────────────────── D3. Deadlock ─────────────────────────
    {
      id: 'pya-debug-deadlock',
      title: 'Debug: deadlock with threads and locks',
      level: 'deep',
      setup:
        'A worker process stops processing jobs. CPU is at 0%, the process is alive, and health checks on the HTTP thread still pass.',
      steps: [
        {
          id: 'pya-debug-deadlock-1',
          kind: 'mcq',
          interviewer:
            'You attach py-spy to the stuck process and get the dump below. What does this tell you?',
          code: {
            lang: 'text',
            caption: 'Illustrative py-spy dump output.',
            source:
              '$ py-spy dump --pid 4121\nThread 4125 (idle): "worker-1"\n    transfer_ab (bank.py:8)   # waiting to acquire lock_b\nThread 4126 (idle): "worker-2"\n    transfer_ba (bank.py:13)  # waiting to acquire lock_a',
          },
          options: [
            {
              text: 'A classic lock-ordering deadlock: each thread holds one lock and waits for the one the other holds',
              why: 'Correct. Both threads are idle at an acquire, at 0% CPU, in functions that take the same two locks. Neither can proceed, which is a circular wait.',
            },
            {
              text: 'A GIL problem; the interpreter needs a restart',
              why: 'The GIL is released while waiting on locks, and it cannot produce a permanent wait between two threads like this.',
            },
            {
              text: 'An infinite loop burning CPU in one thread',
              why: 'A busy loop would show as high CPU and a running thread, not two idle threads blocked at acquire.',
            },
            {
              text: 'A memory leak that exhausted the heap',
              why: 'Memory exhaustion produces MemoryError or an OOM kill, not threads waiting on locks.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'pya-debug-deadlock-2',
          kind: 'mcq',
          bridge: 'Right. Suppose you had no py-spy on that image.',
          interviewer: 'What is the best way to see all thread stacks of a hung Python process without restarting it, if you prepared in advance?',
          options: [
            {
              text: 'Register faulthandler on a signal at start-up, for example faulthandler.register(signal.SIGUSR1), and send the signal',
              why: 'Correct. faulthandler dumps the Python stack of every thread to stderr even when the process is hung. It works only if it was enabled before the hang, which is why it belongs in the app start-up.',
            },
            {
              text: 'Run cProfile on the process afterwards',
              why: 'cProfile measures function timings from inside a process that must be running code. It cannot show where blocked threads are waiting.',
            },
            {
              text: 'Turn on tracemalloc',
              why: 'tracemalloc tracks memory allocations. It says nothing about which locks threads are waiting on.',
            },
            {
              text: 'Run strace and read the Python frames from the output',
              why: 'strace shows the blocking futex system calls, which confirms threads are waiting, but not the Python call stacks or which lock.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'pya-debug-deadlock-3',
          kind: 'code-bug',
          bridge: 'Good. Here is the code the dump points at.',
          interviewer: 'Which line is the root cause?',
          code: {
            lang: 'python',
            source:
              'import threading\n\nlock_a = threading.Lock()\nlock_b = threading.Lock()\n\ndef transfer_ab():\n    with lock_a:\n        with lock_b:\n            move()\n\ndef transfer_ba():\n    with lock_b:\n        with lock_a:\n            move()',
          },
          bugLines: [12],
          explanation:
            'transfer_ab takes lock_a then lock_b, while transfer_ba takes them in the opposite order. If each thread gets its first lock, both wait forever. The fix is a global lock ordering, so every code path acquires lock_a before lock_b, or collapsing to a single lock.',
          fixedSource:
            'def transfer_ba():\n    with lock_a:\n        with lock_b:\n            move()',
        },
        {
          id: 'pya-debug-deadlock-4',
          kind: 'open',
          bridge: 'Good. Fixing the order is a patch. How do you make the system resilient and the bug visible?',
          interviewer: 'How would you prevent and detect deadlocks like this?',
          modelAnswer:
            "Prevention first. I'd define a single lock hierarchy, documented next to the locks, and always acquire in that order. Better still, reduce the number of locks: one lock for the shared structure, or avoid shared state entirely by using a `queue.Queue` with a single consumer thread or by switching to message passing. I'd keep critical sections short and never call unknown code, like callbacks or I/O, while holding a lock. Note that `RLock` helps with the same thread re-entering a lock, but does nothing for two threads in opposite orders.\n\nFor resilience, I'd use `lock.acquire(timeout=...)` on paths where waiting forever is unacceptable, log which lock timed out and which thread holds it, and fail the job instead of hanging the process. That turns a silent hang into an error with evidence.\n\nFor detection, I'd register `faulthandler` on a signal at start-up, so I can dump stacks without restarting, and make the liveness probe check job progress, such as the time of the last completed job, rather than just that the HTTP thread answers. The existing health check passed during the hang, which is exactly the gap.\n\nFinally, a stress test that runs both code paths concurrently in a loop, with a timeout, would have caught this in CI.",
          keyPoints: [
            'Global lock ordering or fewer locks; prefer queues and message passing',
            'Short critical sections, no callbacks or I/O while holding a lock',
            'acquire with timeout and logging turns hangs into errors',
            'faulthandler on a signal; liveness check on job progress',
            'Concurrent stress test with a timeout',
          ],
        },
      ],
      takeaway:
        'Idle threads blocked on acquire at 0% CPU mean a circular wait. Enforce one lock order, use timeouts, and make liveness depend on progress.',
    },
    // ───────────────────────── D4. Flaky pytest ─────────────────────────
    {
      id: 'pya-debug-flaky',
      title: 'Debug: flaky pytest from shared state',
      level: 'core',
      setup:
        'CI is red on and off. The same commit passes on one run and fails on the next, and nobody can reproduce it locally.',
      steps: [
        {
          id: 'pya-debug-flaky-1',
          kind: 'mcq',
          interviewer:
            'Look at this CI output. A test fails in the full run but passes when run alone. What does that suggest?',
          code: {
            lang: 'text',
            source:
              '$ pytest -q\nFAILED tests/test_carts.py::test_new_cart_is_empty - assert [\'a\'] == []\n\n$ pytest tests/test_carts.py::test_new_cart_is_empty\n1 passed',
          },
          options: [
            {
              text: 'A real network timeout; add retries',
              why: 'The failure is a wrong value, not a timeout, and nothing here involves the network.',
            },
            {
              text: 'Order dependence: another test leaves state behind that this one inherits',
              why: 'Correct. The assertion shows leftover data from somewhere, and the test passes in isolation. That pattern means shared mutable state, such as module globals, class attributes, a cache, a database, or a mutable default.',
            },
            {
              text: 'A bug in pytest itself; upgrade it',
              why: 'Test isolation failures are almost always in the test code or application state, not in the runner.',
            },
            {
              text: 'The test is too slow and needs a larger timeout',
              why: 'A larger timeout does not change an assertion mismatch.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'pya-debug-flaky-2',
          kind: 'mcq',
          bridge: 'Good. How do you narrow down which test pollutes the state?',
          interviewer: 'What is the most useful next step?',
          options: [
            {
              text: 'Add pytest-rerunfailures so the test passes on the second try',
              why: 'Reruns hide the symptom and make flakiness permanent. Order-dependent failures often keep failing the same way when rerun in the same session.',
            },
            {
              text: 'Delete the failing test',
              why: 'The test is correctly detecting that state leaks, and deleting it hides the real defect.',
            },
            {
              text: 'Reproduce with the same ordering, for example the random seed printed by pytest-randomly, then bisect by running the failing test together with halves of the tests that ran before it',
              why: 'Correct. Reproducing the order turns a flaky failure into a deterministic one, and bisecting the preceding tests finds the polluter quickly. Running with -x and the failing test last also helps.',
            },
            {
              text: 'Add time.sleep to the start of each test',
              why: 'The cause is shared state, not timing, so sleeping does nothing and slows the suite.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'pya-debug-flaky-3',
          kind: 'code-bug',
          bridge: 'That finds the polluter. Here are the code and the tests involved.',
          interviewer: 'Which line is the root cause?',
          code: {
            lang: 'python',
            source:
              'def make_cart(items=[]):\n    return items\n\ndef test_add_item():\n    cart = make_cart()\n    cart.append("a")\n    assert cart == ["a"]\n\ndef test_new_cart_is_empty():\n    assert make_cart() == []',
          },
          bugLines: [1],
          explanation:
            'The default list is created once at function definition and shared by every call that omits the argument. test_add_item mutates it, so test_new_cart_is_empty sees ["a"] only when it runs afterwards, which is why the failure depends on order. Use items=None and create a new list inside.',
          fixedSource:
            'def make_cart(items=None):\n    return [] if items is None else items',
        },
        {
          id: 'pya-debug-flaky-4',
          kind: 'open',
          bridge: 'Right. The patch is one line. What stops this from recurring in the suite?',
          interviewer: 'What tests, tooling and conventions would you add to prevent order-dependent tests?',
          modelAnswer:
            "I'd make test order a feature of CI rather than an accident. Installing `pytest-randomly` shuffles order on every run and prints the seed, so a failure is reproducible with the same seed. Flakiness then shows up on the pull request that introduced it instead of weeks later.\n\nAt the code level, I'd enable ruff's bugbear rule for mutable default arguments, which would have flagged this line on commit. For state, I prefer function-scoped fixtures that build fresh objects, `monkeypatch` for environment variables and attributes since it undoes itself, and `tmp_path` for files. When a database is involved, each test runs in a transaction that is rolled back, or uses a fresh schema. Where a global genuinely must be reset, an autouse fixture does it explicitly.\n\nI'd also review wider-scoped fixtures with suspicion: module or session scope is fine for expensive read-only resources, but anything mutable shared across tests needs to be reset.\n\nFinally, I'd write a regression test for the exact bug, calling `make_cart` twice and asserting the lists are distinct, and I'd track flaky tests as defects with owners rather than quarantining them forever.",
          keyPoints: [
            'pytest-randomly shuffles order and prints a reproducible seed',
            'Ruff bugbear rule catches mutable defaults',
            'Function-scoped fixtures, monkeypatch, tmp_path, rolled-back transactions',
            'Wide-scoped fixtures only for read-only resources',
            'Regression test for the exact bug; flaky tests are tracked defects',
          ],
          code: {
            lang: 'python',
            source:
              'def test_make_cart_does_not_share_default():\n    first = make_cart()\n    first.append("a")\n    assert make_cart() == []',
          },
        },
      ],
      takeaway:
        'If a test passes alone and fails in the suite, look for shared state. Reproduce the order, bisect, and randomise order in CI.',
    },
  ],
}
