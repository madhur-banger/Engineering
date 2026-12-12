import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'python-fundamentals',
  number: 29,
  title: 'Python fundamentals',
  tier: 'Tier 7 · Language & framework fundamentals',
  emoji: '🐍',
  blurb: 'Types, scope, functions, OOP, errors, and the debugging every beginner hits.',
  chains: [
    // ───────────────────────── 1. Mutability and copying ─────────────────────────
    {
      id: 'py-mutability',
      title: 'Mutable vs immutable types and copying',
      level: 'warmup',
      setup: 'A screening round for a backend role. The interviewer opens with the basics of how Python values behave when you pass them around.',
      steps: [
        {
          id: 'py-mutability-1',
          kind: 'open',
          interviewer:
            "Explain the difference between mutable and immutable types in Python. Which of list, tuple, set, dict and str are which, and why does it matter when you write a function?",
          modelAnswer:
            "A mutable object can change in place after it is created, and an immutable one can't. `list`, `set` and `dict` are mutable. `tuple`, `str`, `int`, `float`, `bool` and `frozenset` are immutable. Methods like `str.upper()` never touch the original, they return a new string.\n\nIt matters because variables are names bound to objects, not boxes holding values. If I pass a list into a function and the function appends to it, the caller sees the change, because both names point at the same object. With a string or a tuple that can't happen. Reassigning a name inside the function only rebinds the local name.\n\nThe second reason is hashing. Dict keys and set members must be hashable, and in practice that means immutable, so a `list` can't be a key but a `tuple` of numbers or strings can.\n\nMy rule: functions shouldn't mutate their arguments unless the name says so, like `sort()` versus `sorted()`. Otherwise I return a new value.",
          keyPoints: [
            'Names bind to objects; aliasing means mutation is visible to every holder',
            'list/set/dict mutable; tuple/str/int/frozenset immutable',
            'String methods return new strings',
            'Hashability is why dict keys and set members are effectively immutable',
            'Avoid mutating arguments unless the API says so',
          ],
          code: {
            lang: 'python',
            caption: 'Aliasing versus rebinding.',
            source:
              'a = [1, 2]\nb = a\nb.append(3)\nprint(a)  # [1, 2, 3]: same object\n\ns = "abc"\nt = s.upper()\nprint(s, t)  # abc ABC: str never changes in place\n\ndef rebind(items):\n    items = [0]  # rebinds the local name only\n\nrebind(a)\nprint(a)  # still [1, 2, 3]',
          },
        },
        {
          id: 'py-mutability-2',
          kind: 'mcq',
          bridge: "Good. Now a classic that trips people who think they understand it.",
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source: 't = ([1, 2], 3)\ntry:\n    t[0] += [9]\nexcept TypeError:\n    pass\nprint(t)',
          },
          options: [
            { text: '([1, 2], 3)', why: 'This assumes the failed assignment rolls back the whole statement. It does not: the list was already extended in place before the tuple assignment failed.' },
            { text: '([1, 2, 9], 3)', why: 'Correct. `t[0] += [9]` calls list.__iadd__, which mutates the list in place, and then tries to assign the result back into the tuple slot, which raises TypeError. The mutation has already happened.' },
            { text: 'The TypeError escapes and nothing is printed', why: 'The `except TypeError` clause catches it, so execution continues to the print.' },
            { text: '([1, 2], 3, 9)', why: 'Tuples cannot grow, and += on a list element never adds an element to the tuple itself.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'py-mutability-3',
          kind: 'code-bug',
          bridge: 'Right, mutation through a shared reference. Here is how that shows up in real config code.',
          interviewer: 'Each caller of make_config should get its own settings, yet the defaults keep growing. Click the buggy line.',
          code: {
            lang: 'python',
            source:
              'defaults = {"retries": 3, "hosts": ["a", "b"]}\n\ndef make_config():\n    cfg = defaults.copy()\n    cfg["hosts"].append("c")\n    return cfg',
          },
          bugLines: [4],
          explanation:
            "`dict.copy()` is a shallow copy: the new dict is a new container, but its values are the same objects. `cfg[\"hosts\"]` is the very list stored in `defaults`, so every call appends to the shared list. Use `copy.deepcopy(defaults)` or build the nested list fresh.",
          fixedSource:
            'import copy\n\ndefaults = {"retries": 3, "hosts": ["a", "b"]}\n\ndef make_config():\n    cfg = copy.deepcopy(defaults)\n    cfg["hosts"].append("c")\n    return cfg',
        },
        {
          id: 'py-mutability-4',
          kind: 'code-fill',
          bridge: 'Exactly. So how do you get a fully independent copy of nested data?',
          interviewer: 'Fill in the blanks so the original stays untouched.',
          lang: 'python',
          template:
            'import ___\n\norig = [[1, 2], [3]]\nclone = copy.___(orig)\nclone[0].append(99)\nprint(orig)  # [[1, 2], [3]]',
          blanks: [['copy'], ['deepcopy']],
          explanation:
            "`copy.deepcopy` recursively copies nested containers, so appending to `clone[0]` no longer affects `orig`. `copy.copy`, `list(orig)` and `orig[:]` are shallow: the inner lists would still be shared. Deep copies cost time and memory and can choke on objects like open files, so use them deliberately.",
        },
      ],
      takeaway:
        'Names refer to objects. Mutation is visible through every alias, and copies are shallow unless you ask for deepcopy.',
    },

    // ───────────────────────── 2. Equality, truthiness, numbers, f-strings ─────────────────────────
    {
      id: 'py-equality-numbers',
      title: 'is vs ==, truthiness, number gotchas and f-strings',
      level: 'warmup',
      setup: 'Still in the screening round. The interviewer moves to comparisons and the small surprises in numbers and formatting.',
      steps: [
        {
          id: 'py-equality-numbers-1',
          kind: 'open',
          interviewer: "What's the difference between `is` and `==`, and when is it actually correct to use `is`?",
          modelAnswer:
            "`==` asks whether two objects have equal value, by calling `__eq__`. `is` asks whether they are the very same object in memory, which is identity. Two separate lists with the same contents are `==` but not `is`.\n\nThe correct uses of `is` are the singletons: `x is None`, `x is True`, and sentinel objects I create myself. I write `is None` rather than `== None` because a class can override `__eq__` and make `== None` lie, and `is` can't be overridden.\n\nThe trap is using `is` for values. CPython happens to cache small integers and some strings, so `a is b` may be True for equal small numbers, but that is an implementation detail that varies between objects and versions. Code that relies on it works in testing and breaks later. Python even emits a `SyntaxWarning` for `x is 5` or `x is \"abc\"`.\n\nSo: `is` for None and sentinels, `==` for everything else.",
          keyPoints: [
            '== compares values via __eq__; is compares identity',
            'Use is for None and sentinels',
            '== None can be fooled by custom __eq__',
            'Small-int and string caching is an implementation detail',
            'Never use is to compare numbers or strings',
          ],
          code: {
            lang: 'python',
            source:
              'a = [1, 2]\nb = [1, 2]\nprint(a == b)  # True\nprint(a is b)  # False\nprint(a is a)  # True\n\n_MISSING = object()\n\ndef get(d, key, default=_MISSING):\n    if key in d:\n        return d[key]\n    if default is _MISSING:\n        raise KeyError(key)\n    return default',
            caption: 'A sentinel is a case where identity is exactly what you want.',
          },
        },
        {
          id: 'py-equality-numbers-2',
          kind: 'mcq',
          bridge: 'Good. Now truthiness, which people mix up with equality all the time.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source: 'values = [0, "", "0", [], [0], None, 0.0]\nprint(sum(1 for v in values if v))',
          },
          options: [
            { text: '0', why: 'This would mean every value is falsy. "0" is a non-empty string and [0] is a non-empty list, and both are truthy.' },
            { text: '1', why: 'This treats either "0" or [0] as falsy by looking at what is inside. Python only checks emptiness or zero of the container itself.' },
            { text: '2', why: 'Correct. Only "0" (a non-empty string) and [0] (a non-empty list) are truthy. 0, "", [], None and 0.0 are all falsy.' },
            { text: '4', why: 'This counts 0, "", [] and None as truthy, the opposite of the rules: zero, empty containers and None are falsy.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'py-equality-numbers-3',
          kind: 'mcq',
          bridge: 'Right. Now the numeric edge cases that show up in review comments.',
          interviewer: 'What are the three lines of output?',
          code: {
            lang: 'python',
            source: 'print(0.1 + 0.2 == 0.3)\nprint(round(2.5), round(3.5))\nprint(7 // 2, -7 // 2, 7 % -3)',
          },
          options: [
            { text: 'True\n2 4\n3 -4 -2', why: 'Binary floating point cannot represent 0.1 or 0.2 exactly, so 0.1 + 0.2 is slightly above 0.3 and the comparison is False.' },
            { text: 'False\n3 4\n3 -3 1', why: 'round uses banker\'s rounding (ties go to the even neighbour), so round(2.5) is 2. Also // floors toward negative infinity, so -7 // 2 is -4, and the sign of % follows the divisor.' },
            { text: 'False\n2 4\n3 -4 -2', why: 'Correct. Floats are inexact, round() sends ties to even (2 and 4), // floors (-3.5 becomes -4), and 7 % -3 is -2 because the result takes the divisor\'s sign.' },
            { text: 'False\n2 4\n3 -3 1', why: 'Floor division rounds toward negative infinity, not toward zero, so -7 // 2 is -4. Then 7 % -3 is -2, not 1, because Python keeps a == (a // b) * b + a % b.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'py-equality-numbers-4',
          kind: 'oneword',
          bridge: "Good. So how would you compare two floats safely in a test or a business rule?",
          interviewer: 'Which math module function compares floats within a tolerance? Give the function name.',
          accepted: ['isclose', 'math.isclose'],
          explanation:
            "`math.isclose(a, b, rel_tol=1e-09, abs_tol=0.0)` compares within a relative tolerance. For money, avoid floats altogether and use `decimal.Decimal` or integer cents.",
        },
        {
          id: 'py-equality-numbers-5',
          kind: 'code-fill',
          bridge: 'Last one on formatting. We print a receipt line in a log.',
          interviewer: 'Complete the f-string format spec so the price shows a thousands separator and two decimals.',
          lang: 'python',
          template:
            'price = 1234.5\nname = "tea"\nprint(f"{name:>6}|{price:___}")\n# output:    tea|1,234.50',
          blanks: [[',.2f']],
          explanation:
            "In a format spec, `,` adds the thousands separator, `.2f` means fixed-point with two decimals, and `>6` right-aligns in width 6. Put together, `,.2f` renders 1,234.50. For debugging, `f\"{x=}\"` prints the expression and its value.",
        },
      ],
      takeaway:
        'Use is only for None and sentinels, know the falsy values, never trust float equality, and learn the f-string format mini-language.',
    },

    // ───────────────────────── 3. Debug: UnboundLocalError and scope ─────────────────────────
    {
      id: 'py-debug-scope',
      title: 'Debug: UnboundLocalError and the LEGB rule',
      level: 'core',
      setup: 'A teammate pings you: a metrics helper that "obviously works" crashes the first time it runs. They paste the traceback.',
      steps: [
        {
          id: 'py-debug-scope-1',
          kind: 'mcq',
          interviewer: "Here's the traceback. What does it tell you, and what is your first move?",
          code: {
            lang: 'text',
            source:
              'Traceback (most recent call last):\n  File "metrics.py", line 9, in <module>\n    record()\n  File "metrics.py", line 5, in record\n    count += 1\nUnboundLocalError: cannot access local variable \'count\' where it is not associated with a value',
          },
          options: [
            { text: 'count was never defined anywhere, so define it at module level', why: 'An undefined name would be a NameError. The word "local" is the clue: Python decided count is local to record().' },
            { text: 'The assignment `count += 1` makes count local to the whole function, so the read happens before any local value exists', why: 'Correct. Python decides scope at compile time: any assignment in a function body makes the name local throughout it. The += reads the local before it is bound.' },
            { text: 'record() was called before the module finished importing', why: 'That is the circular import story. The traceback shows a plain call at module level line 9, not a partially initialised module.' },
            { text: 'Python cannot modify integers, so use a float', why: 'Ints are immutable but += simply rebinds the name. The type has nothing to do with this error.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'py-debug-scope-2',
          kind: 'open',
          bridge: 'Right. Walk me through how Python resolves names, and how you would confirm the diagnosis without guessing.',
          interviewer: 'Explain LEGB, and show me the two ways to make the function work. How would you check that a name is treated as local?',
          modelAnswer:
            "LEGB is the lookup order for a name: Local, Enclosing function, Global (module), then Built-in. The key detail is that the local-versus-global decision is made when the function is compiled, based on whether the body assigns to the name anywhere. `count += 1` is an assignment, so `count` is local for the entire function, and reading it first raises `UnboundLocalError`.\n\nTo confirm, I would reproduce it in a minimal file and check `record.__code__.co_varnames`, which lists the local names. If `count` is in there, that is the answer.\n\nThere are two fixes. `global count` tells Python to bind the module-level name, and `nonlocal count` does the same for a variable in an enclosing function. But I treat both as a smell, because hidden mutable state makes code harder to test. I would rather pass the value in and return the new value, or hold the state on an object.\n\nReading a global without assigning to it needs no declaration at all.",
          keyPoints: [
            'LEGB order: local, enclosing, global, built-in',
            'Scope is decided at compile time by assignment anywhere in the body',
            'co_varnames or a minimal repro confirms the diagnosis',
            'global binds module names; nonlocal binds enclosing function names',
            'Prefer parameters, return values, or objects over global state',
          ],
          code: {
            lang: 'python',
            source:
              'count = 0\n\ndef record():\n    global count\n    count += 1\n\nrecord()\nprint(count)  # 1\nprint(record.__code__.co_varnames)  # () : count is not local\n\ndef broken():\n    count += 1\n\nprint(broken.__code__.co_varnames)  # (\'count\',)',
          },
        },
        {
          id: 'py-debug-scope-3',
          kind: 'code-bug',
          bridge: 'Good. Same bug, but inside a closure, which is where it hides in real code.',
          interviewer: 'This counter factory crashes on the first call. Click the buggy line.',
          code: {
            lang: 'python',
            source:
              'def make_counter():\n    count = 0\n    def increment():\n        count += 1\n        return count\n    return increment',
          },
          bugLines: [4],
          explanation:
            "`count += 1` is an assignment inside `increment`, so `count` is local there and unbound at the read. The variable lives in the enclosing `make_counter` scope, so the fix is `nonlocal count` at the top of `increment`. `global` would be wrong because count is not a module-level name.",
          fixedSource:
            'def make_counter():\n    count = 0\n    def increment():\n        nonlocal count\n        count += 1\n        return count\n    return increment',
        },
        {
          id: 'py-debug-scope-4',
          kind: 'open',
          bridge: 'Fixed. Last question: how do you stop this class of bug coming back?',
          interviewer: 'What would you add to the codebase so this does not regress, and what would you tell the teammate?',
          modelAnswer:
            "First, a regression test that calls the counter twice and asserts it returns 1 then 2. It fails with the exact `UnboundLocalError` before the fix and pins the behaviour after. A closure like this is also a good unit-test target because the state is otherwise invisible.\n\nSecond, I would tell the teammate the rule rather than just the patch: assigning to a name anywhere in a function makes it local everywhere in that function. Reading is free, writing needs `global` or `nonlocal`.\n\nThird, I would question the design. If state has to survive calls, a small class with an attribute, or `itertools.count`, is easier to read and test than a closure with `nonlocal`. Linters help too: pylint reports use-before-assignment cases, and I run a linter in CI so these show up on the pull request instead of at runtime. I would keep that as a guard, not rely on it alone, since the test is what actually proves the behaviour.",
          keyPoints: [
            'Regression test calling twice and checking 1 then 2',
            'Teach the rule: assignment makes a name local for the whole function',
            'Prefer a class or itertools.count over nonlocal state',
            'Linter in CI as an early warning, test as the proof',
          ],
          code: {
            lang: 'python',
            source:
              'from itertools import count as _count\n\ndef test_counter_increments():\n    inc = make_counter()\n    assert inc() == 1\n    assert inc() == 2\n\ndef make_counter_v2():\n    ticks = _count(1)\n    return lambda: next(ticks)',
          },
        },
      ],
      takeaway:
        'Python decides local scope at compile time from assignments. Reading is free; writing needs global or nonlocal, and better design avoids both.',
    },

    // ───────────────────────── 4. Debug: mutable default argument ─────────────────────────
    {
      id: 'py-debug-mutable-default',
      title: 'Debug: tags leaking between calls (mutable default)',
      level: 'core',
      setup: 'A bug report says tags from one request show up on the next request. There is no shared global anywhere in the handler.',
      steps: [
        {
          id: 'py-debug-mutable-default-1',
          kind: 'mcq',
          interviewer: "You find this helper in the handler. What does this print, and does it explain the report?",
          code: {
            lang: 'python',
            source:
              'def add_tag(tag, tags=[]):\n    tags.append(tag)\n    return tags\n\nprint(add_tag("a"))\nprint(add_tag("b"))\nprint(add_tag("c", []))',
          },
          options: [
            { text: "['a']\n['b']\n['c']", why: 'This is what most people expect, a fresh list per call. It would be true if the default were created on each call, but it is not.' },
            { text: "['a']\n['a', 'b']\n['c']", why: "Correct. The default list is created once when the def statement runs, so the first two calls share it. The third call passes its own list, so it is independent." },
            { text: "['a']\n['a', 'b']\n['a', 'b', 'c']", why: 'The third call passes an explicit new list, which bypasses the shared default, so it contains only c.' },
            { text: 'A TypeError, because default arguments cannot be lists', why: 'Python allows any object as a default, including lists. That is exactly why the trap exists.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'py-debug-mutable-default-2',
          kind: 'mcq',
          bridge: 'Yes, that matches the report. How would you prove it on the live code before touching anything?',
          interviewer: 'After calling add_tag("a") and add_tag("b") in a REPL, which check gives direct evidence of the shared default?',
          options: [
            { text: 'add_tag.__defaults__ shows the default tuple, which contains the list holding "a" and "b"', why: 'Correct. Defaults are evaluated once at definition time and stored on the function in __defaults__. Seeing the mutated list there is direct proof.' },
            { text: 'add_tag.__closure__, which lists captured variables', why: '__closure__ holds captured enclosing variables. add_tag is a top-level function with no closure, so it is None.' },
            { text: 'Restart the server and see whether the bug disappears', why: 'It would disappear because the default is rebuilt at import, but that is a coincidence, not a diagnosis, and it proves nothing about the cause.' },
            { text: 'Wrap the handler in a lock', why: 'A lock addresses races between threads. The leak happens in a single thread across sequential calls.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'py-debug-mutable-default-3',
          kind: 'code-fill',
          bridge: 'Good. Now the standard fix.',
          interviewer: 'Fill in the blanks so every call without tags gets its own list.',
          lang: 'python',
          template:
            'def add_tag(tag, tags=___):\n    if tags is ___:\n        tags = []\n    tags.append(tag)\n    return tags',
          blanks: [['None'], ['None']],
          explanation:
            "Use `None` as the sentinel default and create the list inside the body, where it runs on every call. Use `is None` rather than `if not tags`, because an empty list passed by the caller is falsy and you would silently replace the caller's own list.",
        },
        {
          id: 'py-debug-mutable-default-4',
          kind: 'open',
          bridge: "Fixed. Now make sure nobody reintroduces it.",
          interviewer: 'What regression test and tooling would you add, and does anything in the language protect you?',
          modelAnswer:
            "The root cause is that default values are evaluated once, when `def` executes, not on each call. Any mutable default (list, dict, set) is therefore shared across calls.\n\nFor the test, I would call the function twice with no second argument and assert the second result doesn't contain the first call's tag. That fails on the old code and passes on the new one. I would also assert the caller's own list is not replaced when they pass an empty one, which catches the `if not tags` variant.\n\nFor tooling, `ruff` has the flake8-bugbear rule B006 that flags mutable argument defaults, and I would enable it in CI so it is caught in review, not production.\n\nThe language helps in one place: `dataclasses` raises a `ValueError` at class creation if you give a field a list default, and makes you write `field(default_factory=list)`. Plain functions get no such protection. The one legitimate use of this behaviour is a deliberate cache, and I would write that explicitly with `functools.cache` instead.",
          keyPoints: [
            'Defaults are evaluated once at def time',
            'Test: two calls, second must not see the first',
            'Lint rule B006 in CI',
            'dataclass needs default_factory and rejects list defaults',
            'Use None sentinel with is None, not falsiness',
          ],
          code: {
            lang: 'python',
            source:
              'from dataclasses import dataclass, field\n\ndef test_tags_do_not_leak():\n    assert add_tag("a") == ["a"]\n    assert add_tag("b") == ["b"]\n\n@dataclass\nclass Post:\n    title: str\n    tags: list[str] = field(default_factory=list)',
          },
        },
      ],
      takeaway:
        'Default values are built once at definition time. Use None plus a body-level default, and let a linter and a two-call test guard it.',
    },

    // ───────────────────────── 5. Functions and arguments ─────────────────────────
    {
      id: 'py-functions',
      title: 'Function arguments, first-class functions and lambda',
      level: 'core',
      setup: 'The interviewer is reviewing a small client library you wrote and has questions about its function signatures.',
      steps: [
        {
          id: 'py-functions-1',
          kind: 'open',
          interviewer:
            "Explain `*args`, `**kwargs`, keyword-only and positional-only parameters. When would you design a public function signature with them?",
          modelAnswer:
            "`*args` collects extra positional arguments into a tuple and `**kwargs` collects extra keyword arguments into a dict. They are useful for wrappers that forward everything, like decorators, but in a public API I prefer explicit parameters so the signature documents itself.\n\nA bare `*` in the parameter list makes everything after it keyword-only. I use that for options and booleans, so callers write `connect(host, timeout=5)` and not `connect(host, 5)`, which nobody can read later and which can't break if I reorder options. A `/` makes everything before it positional-only, which lets me rename a parameter without breaking callers, and is why built-ins like `len(obj)` have no keyword form.\n\nMy rule: required inputs positional, tuning knobs keyword-only, and `**options` only when I really forward to another call. Call sites with unpacking, like `f(*items, **config)`, are the mirror image and worth knowing for reading code.",
          keyPoints: [
            '*args is a tuple, **kwargs is a dict',
            'Bare * makes the following parameters keyword-only',
            '/ makes the preceding parameters positional-only',
            'Keyword-only for options keeps call sites readable and safe to evolve',
            'Prefer explicit parameters over **kwargs in public APIs',
          ],
          code: {
            lang: 'python',
            source:
              'def connect(host, port=5432, /, *, timeout=5.0, **options):\n    return host, port, timeout, options\n\nprint(connect("db", 5433, timeout=2, ssl=True))\n# (\'db\', 5433, 2, {\'ssl\': True})\n\nparts = ["db", 5433]\nconfig = {"timeout": 2}\nprint(connect(*parts, **config))',
          },
        },
        {
          id: 'py-functions-2',
          kind: 'mcq',
          bridge: 'OK. Let me check you can read a busy signature.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              'def f(a, b=2, *args, c=4, **kw):\n    return a, b, args, c, kw\n\nprint(f(1, 3, 5, 6, c=7, d=8))',
          },
          options: [
            { text: "(1, 3, (5, 6), 7, {'d': 8})", why: 'Correct. a=1, b=3, the leftover positionals 5 and 6 go into args, c is passed by keyword, and the unknown keyword d lands in kw.' },
            { text: "(1, 2, (3, 5, 6), 7, {'d': 8})", why: 'The second positional argument fills b before anything reaches *args, so b is 3, not left at its default.' },
            { text: "(1, 3, (5, 6), 4, {'c': 7, 'd': 8})", why: 'c is a declared keyword-only parameter, so c=7 binds to it. Only unknown keywords go to **kw.' },
            { text: 'TypeError: too many positional arguments', why: '*args exists precisely to absorb extra positional arguments, so no error is raised.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'py-functions-3',
          kind: 'code-bug',
          bridge: 'Right. Here is a call that fails in a code review.',
          interviewer: 'This script crashes at the call site. Click the offending line.',
          code: {
            lang: 'python',
            source:
              'def connect(host, *, timeout=5):\n    return (host, timeout)\n\nconn = connect("db.local", 10)',
          },
          bugLines: [4],
          explanation:
            "Everything after the bare `*` is keyword-only, so the second positional argument is rejected with `TypeError: connect() takes 1 positional argument but 2 were given`. The fix is `connect(\"db.local\", timeout=10)`. The error message counts positional arguments, which is the clue to read first.",
          fixedSource: 'def connect(host, *, timeout=5):\n    return (host, timeout)\n\nconn = connect("db.local", timeout=10)',
        },
        {
          id: 'py-functions-4',
          kind: 'open',
          bridge: 'Good. Functions are objects here, so tell me how you use that.',
          interviewer: 'What does "functions are first-class" mean in Python, and when is a lambda the right tool versus a def?',
          modelAnswer:
            "First-class means a function is a normal object. I can assign it to a name, store it in a list or dict, pass it as an argument, and return it from another function. That enables dispatch tables, callbacks, and decorators.\n\nA `lambda` is an anonymous function limited to a single expression, with no statements and no annotations. It is good for short throwaway callables like a sort key: `sorted(users, key=lambda u: u.age)`. When the logic needs a name, a docstring, a second line or a useful traceback, I write a `def`, because tracebacks show `<lambda>` which is painful to debug.\n\nI also avoid assigning a lambda to a variable, since `def` does the same job better. And I remember that lambdas capture variables by reference, which causes the late-binding trap in loops.\n\nFor simple cases, `operator.itemgetter` and `functools.partial` are clearer than a lambda.",
          keyPoints: [
            'Functions can be assigned, stored, passed and returned',
            'Use cases: dispatch dicts, callbacks, sort keys, decorators',
            'Lambda is one expression only, no statements',
            'Prefer def when it needs a name, docs or good tracebacks',
            'Lambdas capture variables, not values',
          ],
          code: {
            lang: 'python',
            source:
              'import operator\n\nhandlers = {\n    "add": operator.add,\n    "neg": lambda a, _=None: -a,\n}\n\ndef run(op, *operands):\n    return handlers[op](*operands)\n\nprint(run("add", 2, 3))  # 5\nprint(run("neg", 4))  # -4',
          },
        },
        {
          id: 'py-functions-5',
          kind: 'code-fill',
          bridge: 'Nice. One more tool in that family.',
          interviewer: 'Fill in the blank to pre-bind base=16 so the new function parses hex strings.',
          lang: 'python',
          template:
            'from functools import partial\n\nparse_hex = ___(int, base=16)\nprint(parse_hex("ff"))  # 255',
          blanks: [['partial']],
          explanation:
            "`functools.partial(int, base=16)` returns a new callable with `base=16` already supplied, so `parse_hex(\"ff\")` is `int(\"ff\", base=16)`, which is 255. It is a readable alternative to a lambda when you only need to fix some arguments.",
        },
      ],
      takeaway:
        'Use keyword-only for options, positional-only to freeze names, and treat functions as ordinary values; reach for def before lambda.',
    },

    // ───────────────────────── 6. Debug: late binding ─────────────────────────
    {
      id: 'py-debug-late-binding',
      title: 'Debug: every callback does the same thing (late binding)',
      level: 'deep',
      setup: 'You register one handler per item in a loop, but when they fire, they all act on the last item.',
      steps: [
        {
          id: 'py-debug-late-binding-1',
          kind: 'mcq',
          interviewer: 'Here is a minimal reproduction of the symptom. What does it print?',
          code: {
            lang: 'python',
            source:
              'callbacks = []\nfor i in range(3):\n    callbacks.append(lambda: i)\nprint([cb() for cb in callbacks])',
          },
          options: [
            { text: '[0, 1, 2]', why: 'This assumes each lambda captured the value of i at creation. Closures capture the variable, not its value at that moment.' },
            { text: '[2, 2, 2]', why: 'Correct. All three lambdas share the single variable i from the enclosing scope. By the time they are called the loop has finished and i is 2.' },
            { text: '[3, 3, 3]', why: 'range(3) stops at 2, and the loop variable keeps the last value it was assigned, which is 2, not 3.' },
            { text: 'NameError, because i is gone after the loop', why: 'A for loop does not create its own scope in Python, so i is still alive after the loop ends.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'py-debug-late-binding-2',
          kind: 'open',
          bridge: 'Yes. Explain the mechanism and how you would see it in a debugger instead of guessing.',
          interviewer: 'Why does this happen, how do you observe it, and what are the fixes you would choose between?',
          modelAnswer:
            "A closure keeps a reference to the variable, not a snapshot of its value. The name `i` lives in one scope and every lambda looks it up when it is called, which is after the loop. That is late binding.\n\nTo observe it I would inspect the function's cell: `callbacks[0].__closure__[0].cell_contents` shows the current value, and all three lambdas share the same cell. In a debugger, evaluating `i` at the call time shows 2.\n\nThere are three fixes. First, bind at definition time with a default argument, `lambda i=i: i`, which evaluates `i` when the lambda is created. Second, `functools.partial`, which stores the value explicitly. Third, a factory function that takes the value as a parameter, creating a new scope per iteration.\n\nI prefer partial or a small named factory because the default-argument trick can be overridden by a caller passing an argument. In a comprehension the same trap applies.",
          keyPoints: [
            'Closures capture variables, not values',
            'The loop variable is shared and ends at its last value',
            'Inspect __closure__ cell_contents to see the shared cell',
            'Fixes: default argument, functools.partial, factory function',
            'Same trap applies to comprehensions and nested defs',
          ],
          code: {
            lang: 'python',
            source:
              'from functools import partial\n\ndef show(i):\n    return i\n\nok = [partial(show, i) for i in range(3)]\nprint([f() for f in ok])  # [0, 1, 2]\n\ndef make(i):\n    return lambda: i\n\nok2 = [make(i) for i in range(3)]\nprint([f() for f in ok2])  # [0, 1, 2]',
          },
        },
        {
          id: 'py-debug-late-binding-3',
          kind: 'code-bug',
          bridge: 'Good. Here is the real-world shape of it.',
          interviewer: 'Each handler should log its own name, but they all log the last one. Click the buggy line.',
          code: {
            lang: 'python',
            source:
              'def make_handlers(names):\n    handlers = {}\n    for name in names:\n        handlers[name] = lambda: print(f"handling {name}")\n    return handlers',
          },
          bugLines: [4],
          explanation:
            "The lambda reads `name` when it runs, after the loop has moved on, so every handler prints the final name. Bind it at definition time with `lambda name=name: print(f\"handling {name}\")`, or use a factory or `functools.partial`.",
          fixedSource:
            'def make_handlers(names):\n    handlers = {}\n    for name in names:\n        handlers[name] = lambda name=name: print(f"handling {name}")\n    return handlers',
        },
        {
          id: 'py-debug-late-binding-4',
          kind: 'open',
          bridge: 'Fixed. How do you keep it from coming back?',
          interviewer: 'What test and tooling would catch this next time, and how would you explain it to a teammate?',
          modelAnswer:
            "The test must call the handlers after building all of them, since that is the moment the bug appears. I would build handlers for `['a', 'b']`, capture output with `capsys`, call both, and assert each printed its own name. Testing inside the loop would pass and miss the bug.\n\nFor tooling, ruff implements flake8-bugbear rule B023, which flags a function defined in a loop that uses the loop variable. I would turn it on in CI so it shows up in review.\n\nTo the teammate I would say: a closure remembers the variable, not its value. If you need the value now, pass it in now, with a parameter, `partial`, or a default argument.\n\nI would also check that I'm not hiding the problem with `copy.copy`, which does nothing here since integers and strings are immutable and the issue is the shared name, not the object.",
          keyPoints: [
            'Test calls handlers after the loop finishes',
            'B023 lint rule in CI',
            'Rule of thumb: bind values at definition time',
            'Understand it is about names, not object copies',
          ],
          code: {
            lang: 'python',
            source:
              'def test_each_handler_uses_its_own_name(capsys):\n    handlers = make_handlers(["a", "b"])\n    handlers["a"]()\n    handlers["b"]()\n    out = capsys.readouterr().out.splitlines()\n    assert out == ["handling a", "handling b"]',
          },
        },
      ],
      takeaway:
        'Closures look names up at call time. Bind loop values with a parameter, partial or a factory, and let B023 and a post-loop test guard it.',
    },

    // ───────────────────────── 7. Iteration ─────────────────────────
    {
      id: 'py-iteration',
      title: 'Comprehensions, generators, the iteration protocol and sorting',
      level: 'core',
      setup: 'The interviewer hands you a data-cleaning task and watches how you iterate.',
      steps: [
        {
          id: 'py-iteration-1',
          kind: 'open',
          interviewer: 'Explain iterables, iterators and generators simply, and when you would use a generator expression instead of a list comprehension.',
          modelAnswer:
            "An iterable is anything I can loop over, meaning it has `__iter__`. Calling `iter()` on it gives an iterator, which has `__next__` and remembers its position. When it runs out it raises `StopIteration`, and a `for` loop handles that for me.\n\nA generator is the easy way to write an iterator: a function with `yield`, or a generator expression like `(x * x for x in data)`. It produces values lazily, one at a time, and it can only be consumed once.\n\nA list comprehension builds the entire list in memory right away. I use it when I need to index, take the length, or loop more than once. I use a generator expression when I only loop once, for example `sum(x * x for x in data)` or feeding a file's lines into a pipeline, because memory stays flat for huge inputs.\n\nThe common bug is trying to reuse an exhausted generator, which silently yields nothing. If I need it twice I either build a list or call the function again.",
          keyPoints: [
            'Iterable has __iter__; iterator has __next__ and raises StopIteration',
            'Generators produce values lazily and are single-use',
            'List comprehension builds everything in memory',
            'Use generator expressions for one-pass or very large data',
            'Reusing an exhausted generator yields nothing',
          ],
          code: {
            lang: 'python',
            source:
              'nums = [1, 2, 3]\nit = iter(nums)\nprint(next(it), next(it), next(it))  # 1 2 3\n\nsquares = [n * n for n in nums]\nlazy = (n * n for n in nums)\nprint(sum(lazy))  # 14\n\nby_name = {u["name"]: u for u in [{"name": "al"}, {"name": "bo"}]}\nunique = {n % 2 for n in nums}',
          },
        },
        {
          id: 'py-iteration-2',
          kind: 'mcq',
          bridge: 'Good. Let me check the one-shot behaviour you mentioned.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              'gen = (n * n for n in range(4))\nprint(list(gen))\nprint(list(gen))\nprint(sum(x for x in [1, 2, 3] if x % 2))',
          },
          options: [
            { text: '[0, 1, 4, 9]\n[0, 1, 4, 9]\n4', why: 'This treats the generator as re-iterable. Once exhausted it stays empty.' },
            { text: '[0, 1, 4, 9]\n[]\n4', why: 'Correct. The first list() drains the generator, the second finds nothing, and the final sum adds the odd numbers 1 and 3.' },
            { text: '[0, 1, 4, 9]\n[]\n6', why: 'The condition x % 2 keeps only odd numbers, so 2 is excluded and the sum is 1 + 3 = 4.' },
            { text: '[0, 1, 4, 9]\nStopIteration\n4', why: 'list() consumes an exhausted iterator quietly. StopIteration is only raised by a direct next() call.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'py-iteration-3',
          kind: 'oneword',
          bridge: 'Right. And what actually signals the end of iteration?',
          interviewer: 'Which exception does an iterator raise from `__next__` when it has no more items?',
          accepted: ['StopIteration', 'stop iteration'],
          explanation:
            'An iterator raises `StopIteration` when it is exhausted, and `for` loops and `list()` catch it for you. Calling `next(it)` yourself exposes it, and `next(it, default)` returns a default instead.',
        },
        {
          id: 'py-iteration-4',
          kind: 'code-fill',
          bridge: 'Good. Now sort a list of records the way a product manager would ask.',
          interviewer: 'Sort users by age descending, then by name ascending. Fill in the keyword.',
          lang: 'python',
          template:
            'users = [{"name": "bo", "age": 31}, {"name": "al", "age": 25}, {"name": "cy", "age": 31}]\nordered = sorted(users, ___=lambda u: (-u["age"], u["name"]))\nprint([u["name"] for u in ordered])  # [\'bo\', \'cy\', \'al\']',
          blanks: [['key']],
          explanation:
            "`sorted(iterable, key=func)` sorts by the value `func` returns for each item. Returning a tuple sorts by the first element, then the second, and negating the number gives descending order for that part. Sorting is stable, and `reverse=True` flips the whole order, not one field.",
        },
        {
          id: 'py-iteration-5',
          kind: 'mcq',
          bridge: 'Last check, the pairing helpers.',
          interviewer: 'What are the two lines printed?',
          code: {
            lang: 'python',
            source:
              'a = [1, 2, 3]\nb = ["x", "y"]\nprint(list(zip(a, b)))\nprint(list(enumerate(b, start=1)))',
          },
          options: [
            { text: "[(1, 'x'), (2, 'y'), (3, None)]\n[(1, 'x'), (2, 'y')]", why: 'zip stops at the shortest input. Padding with None needs itertools.zip_longest.' },
            { text: "[(1, 'x'), (2, 'y')]\n[(1, 'x'), (2, 'y')]", why: 'Correct. zip truncates to two pairs, and enumerate with start=1 pairs 1 with x and 2 with y.' },
            { text: "[(1, 'x'), (2, 'y')]\n[(0, 'x'), (1, 'y')]", why: 'start=1 shifts the counter, so the indices are 1 and 2, not 0 and 1.' },
            { text: "ValueError: zip() argument 2 is shorter than argument 1\n[(1, 'x'), (2, 'y')]", why: 'That error only appears with zip(..., strict=True) in Python 3.10+. The default silently truncates.' },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Lazy generators are single-use, zip truncates silently, and sorted(key=...) with tuple keys handles multi-field ordering.',
    },

    // ───────────────────────── 8. Exceptions ─────────────────────────
    {
      id: 'py-exceptions',
      title: 'try/except/else/finally, custom exceptions and chaining',
      level: 'core',
      setup: 'The interviewer is reviewing a config loader you wrote and focuses on error handling.',
      steps: [
        {
          id: 'py-exceptions-1',
          kind: 'open',
          interviewer: 'Walk me through try, except, else and finally. And what is EAFP versus LBYL?',
          modelAnswer:
            "`try` holds the code that might fail. `except` handles specific exception types. `else` runs only if the try block raised nothing, and `finally` runs no matter what, which makes it the place for cleanup. I keep the `try` body tiny, only the line that can fail, and put the success path in `else`, so I don't accidentally catch errors from unrelated code.\n\nEAFP means easier to ask forgiveness than permission: just do the operation and catch the exception. LBYL, look before you leap, checks conditions first. Python style favours EAFP, for example `try: d[key] except KeyError`, because it avoids races (a file can vanish between `exists()` and `open()`) and often reads cleaner. LBYL still wins when the check is cheap and failure is common, or when the exception would be too broad.\n\nFor my own errors I define a small class that subclasses `Exception`, and when I translate a low-level error I use `raise NewError(...) from exc` so the original cause stays in the traceback.",
          keyPoints: [
            'else runs on success, finally always runs',
            'Keep the try body minimal and catch specific types',
            'EAFP avoids race conditions like check-then-open',
            'Custom exceptions subclass Exception',
            'raise ... from exc preserves the cause',
          ],
          code: {
            lang: 'python',
            source:
              'class ConfigError(Exception):\n    """Raised when configuration cannot be loaded."""\n\ndef load_port(raw: str) -> int:\n    try:\n        port = int(raw)\n    except ValueError as exc:\n        raise ConfigError(f"bad port: {raw!r}") from exc\n    else:\n        return port',
          },
        },
        {
          id: 'py-exceptions-2',
          kind: 'mcq',
          bridge: 'Good. Now the ordering rule for finally.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              'def f():\n    try:\n        return "try"\n    finally:\n        print("finally")\n\nprint(f())',
          },
          options: [
            { text: 'try', why: 'finally still runs before the function actually returns, so "finally" is printed too.' },
            { text: 'finally\ntry', why: 'Correct. The return value is computed, then finally runs and prints, then the function returns and the outer print shows "try".' },
            { text: 'try\nfinally', why: 'The outer print only runs once f() has returned, and finally runs before that return completes, so finally comes first.' },
            { text: 'finally', why: 'The return value is not discarded; the outer print(f()) still prints "try".' },
          ],
          answerIndex: 1,
        },
        {
          id: 'py-exceptions-3',
          kind: 'code-bug',
          bridge: 'Good. Now a handler that I often see in code review.',
          interviewer: 'This helper hides a whole category of problems. Click the buggy line.',
          code: {
            lang: 'python',
            source:
              'def fetch_user(repo, user_id):\n    try:\n        return repo.get(user_id)\n    except:\n        return None',
          },
          bugLines: [4],
          explanation:
            "A bare `except:` also catches `KeyboardInterrupt`, `SystemExit` and every programming error such as a typo raising `AttributeError`, and then returns None as if the user did not exist. Catch the specific expected exception, for example `except KeyError:`, and let the rest propagate or log them.",
          fixedSource:
            'def fetch_user(repo, user_id):\n    try:\n        return repo.get(user_id)\n    except KeyError:\n        return None',
        },
        {
          id: 'py-exceptions-4',
          kind: 'code-fill',
          bridge: 'Right. Finally, translating errors without losing the cause.',
          interviewer: 'Fill in the blanks to catch the OS error and re-raise a domain error with the cause chained.',
          lang: 'python',
          template:
            'class ConfigError(Exception):\n    pass\n\ndef load(path):\n    try:\n        return parse(path)\n    except OSError ___ exc:\n        raise ConfigError(f"cannot load {path}") ___ exc',
          blanks: [['as'], ['from']],
          explanation:
            "`except OSError as exc` binds the exception, and `raise ConfigError(...) from exc` sets `__cause__`, so the traceback prints both errors joined by \"The above exception was the direct cause of the following exception\". Use `from None` to deliberately hide the original.",
        },
      ],
      takeaway:
        'Catch narrow exceptions, keep try bodies small, use else and finally deliberately, and chain with from to keep the cause.',
    },

    // ───────────────────────── 9. Debug: traceback, KeyError, None ─────────────────────────
    {
      id: 'py-debug-traceback',
      title: 'Debug: reading a traceback, KeyError and AttributeError on None',
      level: 'warmup',
      setup: 'It is your first week on call and an alert fires with a traceback in the log channel.',
      steps: [
        {
          id: 'py-debug-traceback-1',
          kind: 'mcq',
          interviewer: 'The log shows this. How do you read it, and which value is None?',
          code: {
            lang: 'text',
            source:
              'Traceback (most recent call last):\n  File "/srv/app/handlers.py", line 31, in handle\n    email = user.profile.email.lower()\nAttributeError: \'NoneType\' object has no attribute \'email\'',
          },
          options: [
            { text: 'user is None', why: 'If user were None the message would say it has no attribute \'profile\'. The missing attribute named is \'email\'.' },
            { text: 'user.profile is None', why: 'Correct. Python evaluates left to right: user.profile worked and returned None, then .email failed on it. The attribute named in the message is the one being looked up on the None object.' },
            { text: 'user.profile.email is None', why: 'That would produce a message about the attribute lower missing from NoneType, since lower() would be looked up on a None email.' },
            { text: 'The email key is missing from a dict', why: 'A missing dict key raises KeyError, not AttributeError. This is attribute access on an object.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'py-debug-traceback-2',
          kind: 'open',
          bridge: 'Right. A different alert comes in: KeyError: \'plan\'. What is your method?',
          interviewer: 'The handler does `plan = payload["plan"]` and a KeyError: \'plan\' appears for some requests. How do you narrow it down and decide on a fix?',
          modelAnswer:
            "I read the traceback bottom-up. The last line gives the exception type and the missing key. The frame above it is the exact line, and the frames above that tell me who called it. The bug is rarely in the line that raised, it is usually in the data the caller passed.\n\nTo narrow it down I would log the payload's keys, or reproduce with a minimal dict, or drop a `breakpoint()` on that line and print `payload`. Then I find out whether `plan` is genuinely optional, sent under another name, or the client is sending broken data.\n\nThe fix depends on that answer. If it's optional, `payload.get(\"plan\", \"free\")` supplies a default. If it's required, I want a clear error at the boundary: validate the input and return a 400 with a message, not let a raw `KeyError` become a 500. For counting or grouping I would use `defaultdict`. What I avoid is swallowing the error with a blanket `except` that hides bad input.",
          keyPoints: [
            'Read bottom-up: type, raising line, then callers',
            'The root cause is often the caller data, not the raising line',
            'Reproduce minimally or use breakpoint() and inspect the payload',
            'dict.get with a default only if the key is truly optional',
            'Validate at the boundary and report a clear error',
          ],
          code: {
            lang: 'python',
            source:
              'def get_plan(payload: dict) -> str:\n    if "plan" not in payload:\n        raise ValueError(f"payload missing plan, got keys {sorted(payload)}")\n    return payload["plan"]\n\nprint(get_plan({"plan": "pro"}))  # pro',
          },
        },
        {
          id: 'py-debug-traceback-3',
          kind: 'code-bug',
          bridge: 'Good. Now find the real root cause of the first alert.',
          interviewer: 'The None attribute error comes from here. Click the line that is the actual bug trigger.',
          code: {
            lang: 'python',
            source:
              'def find_user(users, name):\n    for u in users:\n        if u.name == name:\n            return u\n\nuser = find_user(all_users, "zed")\nprint(user.email)',
          },
          bugLines: [7],
          explanation:
            "`find_user` returns None implicitly when nothing matches, and the caller uses the result without checking. The traceback points at the attribute access, but the root cause is the unhandled \"not found\" path. Either check `if user is None`, or make the function raise `LookupError` so a missing user cannot be mistaken for a user.",
          fixedSource:
            'def find_user(users, name):\n    for u in users:\n        if u.name == name:\n            return u\n    raise LookupError(f"no user named {name!r}")\n\nuser = find_user(all_users, "zed")\nprint(user.email)',
        },
        {
          id: 'py-debug-traceback-4',
          kind: 'open',
          bridge: 'Agreed. How do you make sure the next one is caught before production?',
          interviewer: 'What tests, types and logging would you add so this failure is caught early or is faster to diagnose?',
          modelAnswer:
            "I'd write a test for the not-found path: call `find_user` with a name that does not exist and assert it raises `LookupError`, or returns None and the caller handles it. The happy path alone would never have found this.\n\nFor types, I'd annotate the return as `User | None` and run mypy or pyright in CI. The checker then rejects `user.email` on a possibly-None value until I narrow it with an `is None` check, which turns a runtime `AttributeError` into a lint error.\n\nFor diagnosis, I'd log with context where the lookup happens, including the name and the number of users searched, and use `logger.exception` in the top-level handler so the full traceback is stored. A traceback tells me where, but the ids tell me why.\n\nFinally, I'd consider whether returning None is the right API at all. A function that can fail to find something should either raise or return an explicit optional that callers must handle.",
          keyPoints: [
            'Test the not-found and missing-key paths',
            'Annotate Optional returns and run a type checker in CI',
            'Log identifying context and use logger.exception',
            'Decide deliberately between raising and returning None',
          ],
          code: {
            lang: 'python',
            source:
              'def find_user(users: list[User], name: str) -> User | None:\n    return next((u for u in users if u.name == name), None)\n\nuser = find_user(all_users, "zed")\nif user is None:\n    raise LookupError("no user named zed")\nprint(user.email)',
          },
        },
      ],
      takeaway:
        'Read tracebacks bottom-up, find which object is None or which key is missing, then fix the producer of that data and test the empty path.',
    },

    // ───────────────────────── 10. Classes ─────────────────────────
    {
      id: 'py-classes',
      title: 'Classes: attributes, classmethod vs staticmethod, inheritance and MRO',
      level: 'core',
      setup: 'The interviewer moves to object-oriented Python and asks you to reason about how attribute lookup really works.',
      steps: [
        {
          id: 'py-classes-1',
          kind: 'open',
          interviewer: 'Explain `self`, `__init__`, class attributes versus instance attributes, and the difference between `@classmethod` and `@staticmethod`.',
          modelAnswer:
            "`self` is just the first parameter of an instance method. Python passes the instance in automatically when I call `obj.method()`. `__init__` is the initialiser: it runs right after the object is created and sets up instance attributes. Those live in the instance's own `__dict__`, one set per object.\n\nA class attribute is defined in the class body and shared by all instances. Attribute lookup checks the instance first and then the class, so a class attribute works as a default, but assigning through an instance creates a new instance attribute that shadows it instead of changing the shared one.\n\nA `@classmethod` receives the class as `cls`, which makes it the right tool for alternative constructors like `User.from_dict(data)`, and it works correctly with subclasses. A `@staticmethod` receives nothing extra. It is a plain function namespaced inside the class, and honestly I often just use a module-level function instead.\n\nThe gotcha to remember is a mutable class attribute such as a list, because every instance mutates the same object.",
          keyPoints: [
            'self is the instance passed automatically',
            '__init__ sets per-instance state',
            'Lookup order: instance then class; assignment creates an instance attribute',
            'classmethod gets cls, good for alternative constructors',
            'staticmethod gets nothing; often better as a module function',
          ],
          code: {
            lang: 'python',
            source:
              'class User:\n    role = "member"\n\n    def __init__(self, name: str):\n        self.name = name\n\n    @classmethod\n    def from_dict(cls, data: dict) -> "User":\n        return cls(data["name"])\n\n    @staticmethod\n    def is_valid_name(name: str) -> bool:\n        return 0 < len(name) <= 50\n\nu = User.from_dict({"name": "al"})\nprint(u.role, User.is_valid_name(u.name))  # member True',
          },
        },
        {
          id: 'py-classes-2',
          kind: 'mcq',
          bridge: 'Good. Now put the gotcha into practice.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              'class A:\n    tags = []\n    n = 0\n\na, b = A(), A()\na.tags.append("x")\na.n += 1\nprint(b.tags, b.n, A.n)',
          },
          options: [
            { text: "[] 0 0", why: 'a.tags.append mutates the list found on the class, which every instance shares, so b.tags is not empty.' },
            { text: "['x'] 0 0", why: 'Correct. The list is shared through the class, so b sees "x". But a.n += 1 reads the class value and then assigns a new instance attribute n on a, leaving b.n and A.n at 0.' },
            { text: "['x'] 1 1", why: '+= on an int rebinds a.n, and assignment through an instance never changes the class attribute.' },
            { text: "['x'] 1 0", why: 'b.n is looked up on b, which has no instance n, so it finds the class value 0. Only a received the new instance attribute.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'py-classes-3',
          kind: 'code-fill',
          bridge: 'Right. Now write an alternative constructor.',
          interviewer: 'Fill in the decorator and the first parameter.',
          lang: 'python',
          template:
            'class User:\n    def __init__(self, name):\n        self.name = name\n\n    @___\n    def from_dict(___, data):\n        return cls(data["name"])',
          blanks: [['classmethod'], ['cls']],
          explanation:
            "`@classmethod` passes the class as the first argument, conventionally named `cls`. Using `cls(...)` instead of hard-coding `User(...)` means a subclass calling `Admin.from_dict(...)` builds an Admin.",
        },
        {
          id: 'py-classes-4',
          kind: 'mcq',
          bridge: 'Good. Finally, inheritance with a diamond.',
          interviewer: 'What are the two lines of output?',
          code: {
            lang: 'python',
            source:
              'class A:\n    def hi(self): return "A"\n\nclass B(A):\n    def hi(self): return "B" + super().hi()\n\nclass C(A):\n    def hi(self): return "C" + super().hi()\n\nclass D(B, C):\n    pass\n\nprint(D().hi())\nprint([k.__name__ for k in D.__mro__])',
          },
          options: [
            { text: "BA\n['D', 'B', 'A', 'object']", why: 'This ignores C. In a diamond, super() follows the MRO of the instance class, so B delegates to C, not directly to A.' },
            { text: "BCA\n['D', 'B', 'C', 'A', 'object']", why: 'Correct. C3 linearisation gives D, B, C, A, object, and each super() call hands off to the next class in that order, so the result is B, C, then A.' },
            { text: "BAC\n['D', 'B', 'A', 'C', 'object']", why: 'The MRO keeps a class before its bases and respects the order of the base list, so A must come after both B and C.' },
            { text: "CBA\n['D', 'C', 'B', 'A', 'object']", why: 'D lists B before C in its bases, and the MRO preserves that left-to-right order.' },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Lookup goes instance then class then bases in MRO order. Shared mutable class attributes bite, and super() follows the MRO, not just the parent.',
    },

    // ───────────────────────── 11. Dunder, property, dataclasses ─────────────────────────
    {
      id: 'py-dunder-dataclass',
      title: 'Dunder methods, @property and dataclasses',
      level: 'deep',
      setup: 'You are writing a small value type for money and the interviewer wants to see how Python objects hook into the language.',
      steps: [
        {
          id: 'py-dunder-dataclass-1',
          kind: 'open',
          interviewer: 'What are dunder methods? Which ones would you define on a Money value class, and what goes wrong if you define `__eq__` but not `__hash__`?',
          modelAnswer:
            "Dunder, or special, methods are the hooks the interpreter calls for syntax and built-ins: `__init__` for construction, `__repr__` and `__str__` for display, `__eq__` for `==`, `__len__` for `len()`, `__iter__` for loops, `__enter__` and `__exit__` for `with`.\n\nFor `Money` I'd define `__repr__` for an unambiguous debug string that ideally looks like the constructor call, and `__eq__`, returning `NotImplemented` for foreign types so Python can try the other side. Then `__hash__` consistent with it, using the same fields.\n\nThe gotcha: if a class defines `__eq__` and not `__hash__`, Python sets `__hash__` to None, so instances become unhashable. Putting them in a set or using them as dict keys raises `TypeError: unhashable type`. That is deliberate, because equal objects must hash equally, and Python won't guess.\n\nIf the object is mutable, I'd leave it unhashable. For a value type, I'd rather use a frozen dataclass and get all of this generated.",
          keyPoints: [
            'Dunders are interpreter hooks for syntax and built-ins',
            '__repr__ for developers, __str__ for end users',
            '__eq__ returning NotImplemented for foreign types',
            'Defining __eq__ alone sets __hash__ to None',
            'Frozen dataclass generates a consistent eq and hash',
          ],
          code: {
            lang: 'python',
            source:
              'class Money:\n    def __init__(self, cents: int, currency: str = "USD"):\n        self.cents = cents\n        self.currency = currency\n\n    def __repr__(self):\n        return f"Money({self.cents}, {self.currency!r})"\n\n    def __eq__(self, other):\n        if not isinstance(other, Money):\n            return NotImplemented\n        return (self.cents, self.currency) == (other.cents, other.currency)\n\n    def __hash__(self):\n        return hash((self.cents, self.currency))',
          },
        },
        {
          id: 'py-dunder-dataclass-2',
          kind: 'code-bug',
          bridge: 'Good. Now properties, which are a common place for a subtle crash.',
          interviewer: 'Reading `acct.balance` blows the stack. Click the buggy line.',
          code: {
            lang: 'python',
            source:
              'class Account:\n    def __init__(self, balance):\n        self._balance = balance\n\n    @property\n    def balance(self):\n        return self.balance',
          },
          bugLines: [7],
          explanation:
            "The property named `balance` returns `self.balance`, which is the property itself, so each access calls the getter again and ends in `RecursionError`. The backing value is stored as `_balance`, so the getter should return `self._balance`.",
          fixedSource:
            'class Account:\n    def __init__(self, balance):\n        self._balance = balance\n\n    @property\n    def balance(self):\n        return self._balance',
        },
        {
          id: 'py-dunder-dataclass-3',
          kind: 'mcq',
          bridge: 'Right. Dataclasses remove most of that boilerplate. Check your mental model.',
          interviewer: 'What does this print?',
          code: {
            lang: 'python',
            source:
              'from dataclasses import dataclass, field\n\n@dataclass(frozen=True)\nclass Point:\n    x: int\n    y: int = 0\n    tags: list[str] = field(default_factory=list)\n\np = Point(1)\nprint(p)\ntry:\n    p.x = 5\nexcept Exception as e:\n    print(type(e).__name__)',
          },
          options: [
            { text: 'Point(x=1, y=0, tags=[])\nFrozenInstanceError', why: 'Correct. The generated repr shows every field, and frozen=True makes assignment raise dataclasses.FrozenInstanceError.' },
            { text: '<Point object at 0x...>\nAttributeError', why: 'A dataclass generates __repr__ for you, so you get the readable form. The error is a dataclass-specific subclass named FrozenInstanceError.' },
            { text: 'Point(x=1, y=0, tags=[])\nTypeError', why: 'The error type is FrozenInstanceError, which subclasses AttributeError, not TypeError.' },
            { text: 'Point(x=1)\nFrozenInstanceError', why: 'The generated repr includes all fields with init=True, including defaults, so y and tags are shown.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'py-dunder-dataclass-4',
          kind: 'code-fill',
          bridge: 'Good. Last, validation and normalisation after the generated init.',
          interviewer: 'Fill in the blanks to normalise the owner and give each cart its own list.',
          lang: 'python',
          template:
            'from dataclasses import dataclass, field\n\n@dataclass\nclass Cart:\n    owner: str\n    items: list[str] = field(default_factory=___)\n\n    def ___(self):\n        self.owner = self.owner.strip()',
          blanks: [['list'], ['__post_init__']],
          explanation:
            "`default_factory=list` calls `list()` for each new instance, avoiding the shared-default trap. `__post_init__` is called by the generated `__init__` after fields are set, which is the place for validation and derived fields.",
        },
      ],
      takeaway:
        'Dunders plug into the language, __eq__ without __hash__ makes objects unhashable, and dataclasses generate the boilerplate safely.',
    },

    // ───────────────────────── 12. Debug: ModuleNotFoundError / venv ─────────────────────────
    {
      id: 'py-debug-venv',
      title: 'Debug: ModuleNotFoundError, the wrong venv, and running modules',
      level: 'core',
      setup: 'A new hire says "I installed it and Python still cannot find it." You sit down at their laptop.',
      steps: [
        {
          id: 'py-debug-venv-1',
          kind: 'mcq',
          interviewer: 'This is their terminal. What is the most likely cause?',
          code: {
            lang: 'text',
            source:
              '$ pip install requests\nSuccessfully installed requests\n$ python app.py\nTraceback (most recent call last):\n  File "app.py", line 1, in <module>\n    import requests\nModuleNotFoundError: No module named \'requests\'',
          },
          options: [
            { text: 'requests is broken and must be reinstalled from source', why: 'The install reported success. The problem is where it went, not whether it is intact.' },
            { text: 'pip installed into a different interpreter or environment than the one running `python`', why: 'Correct. `pip` and `python` on PATH can belong to different installs, for example a system pip and a venv python. The package exists, just not for this interpreter.' },
            { text: 'The project needs an __init__.py so Python can find requests', why: '__init__.py concerns your own packages. Installed third-party packages are found through site-packages on sys.path.' },
            { text: 'Circular import between app.py and requests', why: 'A circular import gives ImportError about a partially initialised module, not "No module named".' },
          ],
          answerIndex: 1,
        },
        {
          id: 'py-debug-venv-2',
          kind: 'open',
          bridge: 'Yes. Show me how you prove it, and the setup you would hand them instead.',
          interviewer: 'Which exact commands do you run to diagnose this, and what is the correct virtualenv workflow?',
          modelAnswer:
            "I start by asking which interpreter is running and where it looks. `which -a python pip` shows every match on PATH, and `python -c \"import sys; print(sys.executable); print(sys.path)\"` prints the interpreter that is actually running my script and its search path. `python -m pip --version` shows which environment that pip belongs to. If pip points at one location and python at another, that is the cause.\n\nThe habit that avoids it is to always call pip through the interpreter: `python -m pip install ...`. That guarantees the package goes where that python will look.\n\nThe workflow I hand over is one virtualenv per project: `python3 -m venv .venv`, activate it with `source .venv/bin/activate`, then `python -m pip install -r requirements.txt`. I make sure the editor and the test runner select that same interpreter, since IDEs frequently pick a different one.\n\nOn a system Python managed by the OS or Homebrew, a bare `pip install` may refuse with `externally-managed-environment` (PEP 668), which is another reason to always use a venv; `uv venv` and `uv pip install` do the same job faster. I'd also confirm the package name matches: the import name and the install name differ in places, like `import yaml` coming from `pip install pyyaml`.",
          keyPoints: [
            'which -a python pip to see all candidates',
            'sys.executable and sys.path show what is actually used',
            'python -m pip guarantees the same interpreter',
            'One venv per project, activate it, install from requirements',
            'IDE interpreter selection and import names can differ from install names',
          ],
          code: {
            lang: 'bash',
            source:
              'which -a python pip\npython -c "import sys; print(sys.executable)"\npython -m pip --version\n\npython3 -m venv .venv\nsource .venv/bin/activate\npython -m pip install -r requirements.txt',
          },
        },
        {
          id: 'py-debug-venv-3',
          kind: 'code-fill',
          bridge: 'Good. Let them practice the fixed workflow.',
          interviewer: 'Fill in the two blanks.',
          lang: 'bash',
          template:
            'python3 -m venv .venv\nsource .venv/bin/activate\npython ___ pip install -r requirements.txt\npython -c "import sys; print(sys.___)"',
          blanks: [['-m'], ['executable']],
          explanation:
            "`python -m pip` runs pip as a module of the active interpreter, so it installs into that interpreter's environment. `sys.executable` prints the path of the interpreter running the code, which should sit inside `.venv` after activation.",
        },
        {
          id: 'py-debug-venv-4',
          kind: 'open',
          bridge: 'Works now. They also hit a second import error in the same project when running a file inside the package.',
          interviewer: 'Explain `if __name__ == "__main__"`, how packages are laid out, and why running a file inside a package directly can fail with a relative-import error. How do you prevent these?',
          modelAnswer:
            "Every module has a `__name__`. When it runs as a script, it is `\"__main__\"`. When it is imported, it is the module's dotted name. The guard `if __name__ == \"__main__\":` lets a file be both importable without side effects and runnable as a command.\n\nA package is a directory of modules, usually with an `__init__.py`. Inside it I use imports like `from .utils import slugify`. Those relative imports only work when the file is loaded as part of the package. If I run `python pkg/cli.py`, Python executes it as a top-level script with no parent package and I get `ImportError: attempted relative import with no known parent package`. Running `python -m pkg.cli` from the project root loads it properly.\n\nTo prevent these: put the code in a package with a pyproject, install it in the venv with `python -m pip install -e .` so imports resolve the same way everywhere, expose a console entry point, and in CI run the same install and a smoke import.",
          keyPoints: [
            '__name__ is "__main__" only when run directly',
            'Guard makes a module importable without side effects',
            'Relative imports need the file to run as part of a package',
            'python -m pkg.module from the project root loads it correctly',
            'Editable install and entry points make imports consistent',
          ],
          code: {
            lang: 'python',
            source:
              '# pkg/cli.py\nfrom .utils import slugify\n\ndef main() -> int:\n    print(slugify("Hello World"))\n    return 0\n\nif __name__ == "__main__":\n    raise SystemExit(main())',
          },
        },
      ],
      takeaway:
        'Install with python -m pip into one venv per project, verify with sys.executable, and run package code with python -m.',
    },

    // ───────────────────────── 13. Debug: circular import and shadowing ─────────────────────────
    {
      id: 'py-debug-imports',
      title: 'Debug: circular imports and shadowing a stdlib module',
      level: 'deep',
      setup: 'Two different import crashes land in the same week, both with confusing messages about "partially initialized" modules.',
      steps: [
        {
          id: 'py-debug-imports-1',
          kind: 'mcq',
          interviewer: 'You get this traceback. What is happening?',
          code: {
            lang: 'text',
            source:
              'Traceback (most recent call last):\n  File "main.py", line 1, in <module>\n    from billing import charge\n  File "billing.py", line 1, in <module>\n    from customers import Customer\n  File "customers.py", line 1, in <module>\n    from billing import charge\nImportError: cannot import name \'charge\' from partially initialized module \'billing\' (most likely due to a circular import)',
          },
          options: [
            { text: 'billing.py has a syntax error that stops it from defining charge', why: 'A syntax error would be reported as SyntaxError on the file. Here billing.py was simply still in the middle of importing.' },
            { text: 'billing imports customers, which imports billing again before billing has defined charge', why: 'Correct. billing starts loading, hits its first import, customers starts loading and asks billing for charge, but billing is only partially executed and has not reached its def yet.' },
            { text: 'charge is private and cannot be imported from another module', why: 'Python has no enforced private names. Leading underscores are a convention and import fine.' },
            { text: 'main.py should import customers first', why: 'Reordering in main.py only moves the problem. The cycle between billing and customers remains.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'py-debug-imports-2',
          kind: 'code-bug',
          bridge: 'Right, read the chain of files from the top. Now a different crash.',
          interviewer: 'A learner saves this file and runs it, then gets an AttributeError saying the module "random" is partially initialized. Click the line where the real problem starts.',
          code: {
            lang: 'python',
            source:
              '# random.py\nimport random\n\nprint(random.randint(1, 6))',
          },
          bugLines: [2],
          explanation:
            "The file itself is named random.py, and the script's directory comes first on sys.path, so `import random` loads this file, not the standard library. The module is partially initialised while it is still running, hence the AttributeError (newer Python versions add a hint about renaming the file). Rename the script, and delete any stale __pycache__ copy. Names like `json.py`, `email.py`, `test.py` and `types.py` cause the same problem.",
          fixedSource:
            '# dice.py\nimport random\n\nprint(random.randint(1, 6))',
        },
        {
          id: 'py-debug-imports-3',
          kind: 'code-fill',
          bridge: 'Good. Back to the cycle: sometimes the import is only needed for type hints.',
          interviewer: 'Fill in the blanks so the import only happens for type checkers and never at runtime.',
          lang: 'python',
          template:
            'from __future__ import annotations\nfrom typing import ___\n\nif ___:\n    from customers import Customer\n\ndef charge(customer: Customer) -> None:\n    ...',
          blanks: [['TYPE_CHECKING'], ['TYPE_CHECKING']],
          explanation:
            "`typing.TYPE_CHECKING` is False at runtime and True for static type checkers. With `from __future__ import annotations`, annotations are not evaluated at runtime, so `Customer` need not exist then. This removes the runtime cycle without changing behaviour.",
        },
        {
          id: 'py-debug-imports-4',
          kind: 'open',
          bridge: 'That handles type hints. What about a genuine runtime dependency, and how do you keep both bugs out?',
          interviewer: 'What are your options for breaking a real circular import, and what would you add to the project to prevent both of these failures?',
          modelAnswer:
            "First I read the traceback from the top to find the cycle: billing to customers to billing. Then I choose a fix, in order of preference.\n\nBest is to restructure: move the shared piece into a third module that both import, so the dependency points one way. That usually reveals a layering mistake. Second, import the module instead of the name, `import billing`, and use `billing.charge` at call time, when the module is fully loaded. Third, a local import inside the function that needs it, which is acceptable and common but hides the dependency. For hints only, `TYPE_CHECKING`.\n\nTo prevent them: a CI smoke test that simply does `python -c \"import mypkg\"` and imports every submodule, so cycles fail on the pull request. Enforce layering with a tool like `import-linter` if the codebase is large. For shadowing, I believe ruff has a rule, A005, that flags modules named after the standard library, and I'd keep scripts in clearly named files. Python's `-X importtime` is also handy to see the order of imports.",
          keyPoints: [
            'Read the traceback top-down to find the cycle',
            'Restructure with a shared third module as the best fix',
            'Import the module instead of the name, or import locally',
            'TYPE_CHECKING for type-hint-only imports',
            'CI import smoke test and a lint rule for stdlib shadowing',
          ],
          code: {
            lang: 'bash',
            source:
              'python -c "import mypkg"\npython -X importtime -c "import mypkg" 2> imports.log\npython -c "import random; print(random.__file__)"',
          },
        },
      ],
      takeaway:
        'Circular imports are a layering problem and shadowed stdlib names are a naming problem. A CI import smoke test and sensible file names stop both.',
    },

    // ───────────────────────── 14. Files, context managers, pathlib, encoding ─────────────────────────
    {
      id: 'py-files',
      title: 'File I/O, context managers, pathlib and encodings',
      level: 'core',
      setup: 'An import script for customer CSV files keeps leaking handles and crashing on some files. The interviewer walks through it with you.',
      steps: [
        {
          id: 'py-files-1',
          kind: 'open',
          interviewer: 'Why do we write `with open(...) as f`, and how does a context manager work? Could you write your own?',
          modelAnswer:
            "A `with` block guarantees cleanup. The object after `with` provides `__enter__`, whose return value is bound by `as`, and `__exit__`, which Python calls when the block ends, whether it finished normally or raised. For a file, `__exit__` closes it, so I never leak the handle even if the code inside throws. It is the same guarantee as `try/finally` with less noise.\n\nTo write my own I either define a class with those two methods, or, more often, use `contextlib.contextmanager` on a generator: code before `yield` is the setup, the `yield` hands control to the block, and a `finally` after it is the teardown. That works well for timers, temporary directories, locks and database transactions.\n\nA practical detail for files: I always pass `encoding=\"utf-8\"` explicitly, since the default has traditionally depended on the platform and locale (newer Python releases are moving toward UTF-8, so check your version), and I read big files by iterating over the file object line by line instead of `read()` so memory stays flat.",
          keyPoints: [
            'with calls __enter__ and always calls __exit__',
            'Cleanup happens even when the block raises',
            'contextlib.contextmanager turns a generator into a context manager',
            'Always pass an explicit encoding',
            'Iterate lines instead of read() for large files',
          ],
          code: {
            lang: 'python',
            source:
              'import time\nfrom contextlib import contextmanager\n\n@contextmanager\ndef timed(label):\n    start = time.perf_counter()\n    try:\n        yield\n    finally:\n        print(f"{label}: {time.perf_counter() - start:.3f}s")\n\nwith timed("import"):\n    with open("users.csv", encoding="utf-8") as f:\n        rows = sum(1 for _ in f)',
          },
        },
        {
          id: 'py-files-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the version in our current script.',
          interviewer: 'This leaks a file handle when parsing fails, and breaks on some machines. Click the buggy line.',
          code: {
            lang: 'python',
            source:
              'def read_config(path):\n    f = open(path)\n    data = f.read()\n    f.close()\n    return data',
          },
          bugLines: [2],
          explanation:
            "If `f.read()` raises, `f.close()` never runs, so the handle leaks until garbage collection. And with no `encoding`, the file is decoded with the platform's default, which differs between machines. Use `with open(path, encoding=\"utf-8\") as f:` so the file is closed on every path and the encoding is explicit.",
          fixedSource:
            'def read_config(path):\n    with open(path, encoding="utf-8") as f:\n        return f.read()',
        },
        {
          id: 'py-files-3',
          kind: 'mcq',
          bridge: 'Right. Now a customer file arrives and the importer crashes.',
          interviewer: 'What does this tell you, and what is the best next step?',
          code: {
            lang: 'text',
            source:
              'Traceback (most recent call last):\n  File "import_users.py", line 4, in <module>\n    text = Path("users.csv").read_text(encoding="utf-8")\nUnicodeDecodeError: \'utf-8\' codec can\'t decode byte 0xe9 in position 12: invalid continuation byte',
          },
          options: [
            { text: 'The file is probably not UTF-8, for example Latin-1 or cp1252 from a spreadsheet export; find the real encoding and pass it, or ask the sender for UTF-8', why: 'Correct. Byte 0xe9 is "é" in Latin-1 and cp1252 but is not valid in this position in UTF-8. Confirm with the file source or `file -i`, then decode with the right encoding.' },
            { text: 'pathlib is buggy, switch to os.path', why: 'pathlib only opens the file. The decode step is the same regardless of how you build the path.' },
            { text: 'Add errors="ignore" so the import never fails', why: 'It silences the crash by dropping bytes, which corrupts names like José without anyone noticing. Use it only when data loss is acceptable.' },
            { text: 'Open it in binary mode and call str() on the bytes', why: 'str(bytes) gives the repr like "b\'...\'" rather than decoded text. You would need .decode() with the right encoding anyway.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'py-files-4',
          kind: 'code-fill',
          bridge: 'Good. Finally, build the config path in a portable way.',
          interviewer: 'Fill in the pathlib operator.',
          lang: 'python',
          template:
            'from pathlib import Path\n\ncfg = Path(__file__).parent ___ "config" ___ "app.toml"\ntext = cfg.read_text(encoding="utf-8")',
          blanks: [['/'], ['/']],
          explanation:
            "`Path` overloads `/` to join path segments, so this builds `<script dir>/config/app.toml` with the right separator on any OS. Anchoring on `__file__` avoids depending on the current working directory, which differs between a terminal, a test runner and a service.",
        },
      ],
      takeaway:
        'Use with for cleanup, pathlib for paths, and always name the encoding; never silence decode errors without deciding on data loss.',
    },

    // ───────────────────────── 15. Stdlib ─────────────────────────
    {
      id: 'py-stdlib',
      title: 'Everyday stdlib: collections, itertools, json and datetime',
      level: 'core',
      setup: 'The interviewer asks which parts of the standard library you reach for before installing a package.',
      steps: [
        {
          id: 'py-stdlib-1',
          kind: 'open',
          interviewer: 'Which collections and itertools tools do you use most, and what would you reach for to count items, group items and keep a queue?',
          modelAnswer:
            "For counting I use `collections.Counter`, which takes any iterable and has `most_common(n)`. For grouping into lists I use `defaultdict(list)`, so I don't need `if key not in d` checks. For a queue I use `collections.deque`, because `append` and `popleft` are constant time, where `list.pop(0)` is linear. `deque(maxlen=n)` is also a handy fixed-size window.\n\nFrom `itertools`, `chain.from_iterable` flattens one level lazily, `islice` takes a slice of any iterator, `groupby` groups consecutive items and so needs sorted input, which catches people out, and `zip_longest` pads shorter inputs. Everything is lazy, so I can wrap them over large data.\n\nIn the same spirit, `json` for serialising plain data, `datetime` with timezone-aware values for time, `logging` instead of print, and `pathlib` for paths. My general rule is to check the stdlib first, since it has no install, no version drift and no supply chain risk.",
          keyPoints: [
            'Counter for counting, defaultdict for grouping',
            'deque for O(1) queue operations',
            'itertools is lazy: chain, islice, groupby, zip_longest',
            'groupby groups only consecutive items',
            'Prefer the stdlib before adding a dependency',
          ],
          code: {
            lang: 'python',
            source:
              'from collections import Counter, defaultdict, deque\nfrom itertools import chain\n\nwords = ["a", "b", "a"]\nprint(Counter(words).most_common(1))  # [(\'a\', 2)]\n\nby_len = defaultdict(list)\nfor w in ["aa", "b", "cc"]:\n    by_len[len(w)].append(w)\n\nq = deque([1, 2, 3])\nq.append(4)\nprint(q.popleft())  # 1\nprint(list(chain.from_iterable([[1], [2, 3]])))  # [1, 2, 3]',
          },
        },
        {
          id: 'py-stdlib-2',
          kind: 'mcq',
          bridge: 'Good. Let me check the details of two of those.',
          interviewer: 'What are the two printed lines?',
          code: {
            lang: 'python',
            source:
              'from collections import Counter, defaultdict\n\nc = Counter("banana")\nprint(c.most_common(1))\nd = defaultdict(list)\nd["a"].append(1)\nprint(d["b"], len(d))',
          },
          options: [
            { text: "[('a', 3)]\n[] 1", why: 'Reading d["b"] on a defaultdict inserts the key with a new empty list, so len(d) is 2, not 1.' },
            { text: "[('a', 3)]\n[] 2", why: 'Correct. banana has three a letters. defaultdict creates and stores the missing key on lookup, so b is added with an empty list, giving two keys.' },
            { text: "[('n', 2)]\n[] 2", why: 'Counter("banana") has a=3, n=2, b=1, so the most common letter is a.' },
            { text: "[('a', 3)]\nKeyError: 'b'", why: 'defaultdict calls its factory for missing keys instead of raising KeyError. A plain dict would raise.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'py-stdlib-3',
          kind: 'mcq',
          bridge: 'Right. And json round trips have surprises of their own.',
          interviewer: 'What are the two lines of output?',
          code: {
            lang: 'python',
            source:
              'import json\n\ndata = {"id": 1, "tags": ("a", "b"), "ok": True, "note": None}\ntext = json.dumps(data)\nprint(text)\nprint(json.loads(text)["tags"])',
          },
          options: [
            { text: '{"id": 1, "tags": ["a", "b"], "ok": true, "note": null}\n[\'a\', \'b\']', why: 'Correct. JSON has no tuple, so the tuple becomes an array and returns as a list. True and None become true and null.' },
            { text: '{"id": 1, "tags": ("a", "b"), "ok": True, "note": None}\n(\'a\', \'b\')', why: 'That is the Python repr, not JSON. JSON uses true, null and square brackets.' },
            { text: '{"id": 1, "tags": ["a", "b"], "ok": true, "note": null}\n(\'a\', \'b\')', why: 'The round trip does not restore tuples. JSON arrays always load back as Python lists.' },
            { text: "TypeError: Object of type tuple is not JSON serializable", why: 'json handles tuples by writing them as arrays. The usual TypeError cases are objects like datetime or set.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'py-stdlib-4',
          kind: 'code-bug',
          bridge: 'Good. Now time, which is where most stdlib bugs live.',
          interviewer: 'Expiry timestamps arrive from an API with a UTC offset, and this check crashes in production. Click the buggy line.',
          code: {
            lang: 'python',
            source:
              'from datetime import datetime\n\ndef is_expired(expires_at):\n    return expires_at < datetime.now()',
          },
          bugLines: [4],
          explanation:
            "`datetime.now()` returns a naive datetime, with no timezone, and comparing it with an offset-aware value raises `TypeError: can't compare offset-naive and offset-aware datetimes`. Even if both were naive, local time is ambiguous. Use `datetime.now(timezone.utc)` and keep timestamps timezone-aware in UTC throughout.",
          fixedSource:
            'from datetime import datetime, timezone\n\ndef is_expired(expires_at):\n    return expires_at < datetime.now(timezone.utc)',
        },
        {
          id: 'py-stdlib-5',
          kind: 'oneword',
          bridge: 'Fixed. Last one.',
          interviewer: 'Which itertools function lazily joins several iterables into a single one?',
          accepted: ['chain', 'itertools.chain', 'chain.from_iterable', 'itertools.chain.from_iterable'],
          explanation:
            '`itertools.chain(a, b)` yields everything from a, then everything from b without building a new list. `chain.from_iterable(list_of_lists)` takes one iterable of iterables, which is the usual way to flatten one level.',
        },
      ],
      takeaway:
        'Counter, defaultdict, deque and itertools cover most needs; json drops tuples to lists, and datetimes should be timezone-aware UTC.',
    },

    // ───────────────────────── 16. Debug: pdb and logging ─────────────────────────
    {
      id: 'py-debug-pdb-logging',
      title: 'Debug: using breakpoint() and logging instead of print',
      level: 'core',
      setup: 'A pricing function gives the wrong number for exactly one input, and there is no exception to read.',
      steps: [
        {
          id: 'py-debug-pdb-logging-1',
          kind: 'mcq',
          interviewer: 'There is no traceback, only a wrong value. What is the best first move?',
          code: {
            lang: 'python',
            source:
              'def apply_discount(price, pct):\n    return price - price * pct / 100\n\nprint(apply_discount(80, 0.25))\n# expected 60.0, but it returns almost the full price',
          },
          options: [
            { text: 'Reproduce with that exact input, put breakpoint() before the return and inspect price and pct', why: 'Correct. A minimal reproduction plus a debugger lets you see the real values, and you would notice pct is 0.25 where the formula expects 25, a unit mismatch.' },
            { text: 'Sprinkle prints through every function in the module', why: 'This is slow, noisy, and easy to forget to remove. Stopping at the suspicious line is faster and shows more.' },
            { text: 'Rewrite the function with Decimal', why: 'Floating point is not the cause here. The result is wrong by a large amount, which points to a logic or unit error.' },
            { text: 'Wrap it in try/except and log the exception', why: 'No exception is raised. The function runs successfully and returns the wrong value.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'py-debug-pdb-logging-2',
          kind: 'oneword',
          bridge: 'Yes. You are now stopped at the (Pdb) prompt.',
          interviewer: 'Which single-letter pdb command executes the current line and stops at the next line in the same function, stepping over calls?',
          accepted: ['n', 'next'],
          explanation:
            "`n` (next) runs the current line, stepping over function calls. `s` steps into a call, `c` continues to the next breakpoint, `p expr` or `pp expr` prints a value, `l` lists source, `w` shows the stack, and `q` quits. `python -m pdb script.py` starts a script under the debugger.",
        },
        {
          id: 'py-debug-pdb-logging-3',
          kind: 'code-bug',
          bridge: 'Found it, a unit mismatch. In production you cannot attach a debugger, so look at how this service logs failures.',
          interviewer: 'The on-call engineer only sees "sync failed: timed out" with no stack trace. Click the line that loses the evidence.',
          code: {
            lang: 'python',
            source:
              'import logging\n\nlog = logging.getLogger(__name__)\n\ndef sync(client):\n    try:\n        client.push()\n    except Exception as exc:\n        log.error(f"sync failed: {exc}")',
          },
          bugLines: [9],
          explanation:
            "`log.error` with a formatted message records only the text of the exception, not the traceback, and the f-string also formats eagerly. Inside an `except` block, `log.exception(\"sync failed\")` logs at ERROR level with the full traceback attached. If the caller needs to know, also re-raise.",
          fixedSource:
            'import logging\n\nlog = logging.getLogger(__name__)\n\ndef sync(client):\n    try:\n        client.push()\n    except Exception:\n        log.exception("sync failed")\n        raise',
        },
        {
          id: 'py-debug-pdb-logging-4',
          kind: 'open',
          bridge: 'Right. How should the team set up logging so this is easy next time?',
          interviewer: 'Compare print, breakpoint() and logging, and tell me how you would configure logging for a service.',
          modelAnswer:
            "`print` is fine for a five-second local check but it has no levels, no timestamps, no destination control, and it gets left behind. `breakpoint()` is for interactive investigation on my machine: it drops into pdb, I inspect state, step, and leave. I never ship it, and setting `PYTHONBREAKPOINT=0` disables every call in an environment. `logging` is for evidence in running systems, where I can't attach a debugger.\n\nFor a service, I configure logging once at the entry point with `logging.basicConfig` or `dictConfig`: a level from an environment variable, a format with time, level, logger name and message, and output to stdout so the platform collects it. In each module I use `log = logging.getLogger(__name__)` so the name shows where it came from and levels can be tuned per module. I use `debug` for details, `info` for events, `warning` and `error` for problems, and `log.exception` inside handlers to keep tracebacks. I pass values as arguments, `log.info(\"user %s\", uid)`, so work is skipped when the level is off. And I never log secrets or full personal data.",
          keyPoints: [
            'print: quick and throwaway; breakpoint(): interactive; logging: production evidence',
            'Configure once at the entry point; level from the environment',
            'getLogger(__name__) per module',
            'log.exception keeps the traceback',
            'Lazy % arguments and no secrets in logs',
          ],
          code: {
            lang: 'python',
            source:
              'import logging\nimport os\n\nlogging.basicConfig(\n    level=os.environ.get("LOG_LEVEL", "INFO"),\n    format="%(asctime)s %(levelname)s %(name)s %(message)s",\n)\nlog = logging.getLogger(__name__)\n\ndef sync(client):\n    try:\n        client.push()\n    except Exception:\n        log.exception("sync failed for client %s", client.id)\n        raise',
          },
        },
      ],
      takeaway:
        'Reproduce, then use breakpoint() locally and logging with log.exception in production; never rely on scattered prints.',
    },
  ],
}
