import type { Guide } from '../guide-schema'

export const guide: Guide = {
  slug: "python-fundamentals",
  intro: "This guide explains how Python actually behaves, and shows each idea running on a real interpreter. You will learn the one mental model that explains most beginner bugs (names bound to objects, mutable versus immutable), how equality, truthiness and numbers work, how scope and closures are resolved, why default arguments and loop callbacks surprise people, how iterators and generators differ, how to read a traceback and design exceptions, how classes, dunder methods and dataclasses fit together, why imports and virtual environments fail the way they do, and how to debug with pdb and logging. Every concept ends in a script you can run, with its real output. Four labs use pytest in a throwaway virtual environment, and a troubleshooting section turns the lessons into the five failures you will meet first. It does not cover concurrency, type-hint systems, packaging for PyPI or profiling.",
  readingMinutes: 80,
  sections: [
    {
      id: "names-and-objects",
      title: "Names, objects and mutability: the model everything else rests on",
      blocks: [
        {
          type: "p",
          text: "Most of the Python bugs a new engineer ships come from one wrong picture. In C or Java you think of a variable as a labelled box that holds a value. In Python a variable is a **name** stuck onto an **object** that lives somewhere else. Assignment never copies the object; it sticks a name on it. `b = a` puts a second label on the same object, and if that object can change, both names see the change."
        },
        {
          type: "p",
          text: "Every object has an identity (`id(obj)`, an address in CPython), a type and a value. Identity never changes during the object's life. The type decides which operations are legal. Whether the value can change is the split that matters most: **immutable** objects (`int`, `float`, `bool`, `str`, `tuple`, `frozenset`, `bytes`) can never change after creation, and **mutable** ones (`list`, `dict`, `set`, instances of your own classes) can change in place. Methods on immutable types such as `str.upper()` return a new object and leave the original alone."
        },
        {
          type: "terms",
          items: [
            {
              term: "Name (binding)",
              meaning: "A label in some namespace that refers to an object. `x = 5` binds the name x; it does not put 5 inside x."
            },
            {
              term: "Object",
              meaning: "A thing in memory with an identity, a type and a value. Names refer to objects; objects know nothing about which names refer to them."
            },
            {
              term: "Alias",
              meaning: "A second name bound to the same object. Mutating through one alias is visible through all of them."
            },
            {
              term: "Mutable / immutable",
              meaning: "Whether an object's value can change in place. list, dict, set and most class instances are mutable; int, str, tuple and frozenset are not."
            },
            {
              term: "Hashable",
              meaning: "An object with a stable hash and an equality check, so it can be a dict key or set member. In practice that means immutable all the way down."
            },
            {
              term: "Shallow copy",
              meaning: "A new outer container whose elements are the same objects as the original's. `list(x)`, `x[:]`, `x.copy()` and `copy.copy(x)` are all shallow."
            },
            {
              term: "Deep copy",
              meaning: "A new outer container plus recursive copies of everything inside it, made by `copy.deepcopy`. Costs time and memory, and fails on things like open files."
            }
          ]
        },
        {
          type: "p",
          text: "Function calls follow the same rule. Python passes a reference to the object, and the parameter becomes a new name for it (the community calls this pass by assignment). So a function can mutate a list you give it, and the caller sees the change, but assigning a new value to the parameter only moves the local label. That is why the guideline is: a function should either mutate its argument and say so in its name (`list.sort()`), or leave it alone and return a new value (`sorted()`)."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as names.py in a fresh ~/pylab directory. Four things to watch: the alias, str.upper returning a new object, rebind versus mutate inside a function, and the tuple that fails and still changes.",
          source: "import copy\n\na = [1, 2]\nb = a\nb.append(3)\nprint(\"a:\", a, \"| same object:\", a is b)\n\ns = \"abc\"\nt = s.upper()\nprint(\"str unchanged:\", s, t)\n\n\ndef rebind(items):\n    items = [0]\n\n\ndef mutate(items):\n    items.append(99)\n\n\nrebind(a)\nprint(\"after rebind:\", a)\nmutate(a)\nprint(\"after mutate:\", a)\n\nt = ([1, 2], 3)\ntry:\n    t[0] += [9]\nexcept TypeError as exc:\n    print(\"TypeError:\", exc)\nprint(\"tuple now:\", t)\n\ndefaults = {\"retries\": 3, \"hosts\": [\"a\", \"b\"]}\nshallow = defaults.copy()\nshallow[\"hosts\"].append(\"c\")\nprint(\"after shallow copy edit:\", defaults)\n\ndefaults = {\"retries\": 3, \"hosts\": [\"a\", \"b\"]}\ndeep = copy.deepcopy(defaults)\ndeep[\"hosts\"].append(\"c\")\nprint(\"after deep copy edit:   \", defaults)\n\ntry:\n    {[1, 2]: \"x\"}\nexcept TypeError as exc:\n    print(\"TypeError:\", exc)\nprint({(1, 2): \"ok\"})"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output, Python 3.12.2. Line 3 shows rebinding leaves the caller untouched; line 4 shows mutation leaks out. The tuple line is the surprise: the TypeError is real and the list inside changed anyway.",
          source: "a: [1, 2, 3] | same object: True\nstr unchanged: abc ABC\nafter rebind: [1, 2, 3]\nafter mutate: [1, 2, 3, 99]\nTypeError: 'tuple' object does not support item assignment\ntuple now: ([1, 2, 9], 3)\nafter shallow copy edit: {'retries': 3, 'hosts': ['a', 'b', 'c']}\nafter deep copy edit:    {'retries': 3, 'hosts': ['a', 'b']}\nTypeError: unhashable type: 'list'\n{(1, 2): 'ok'}"
        },
        {
          type: "p",
          text: "The tuple line deserves an explanation because it looks like a bug in the language. `t[0] += [9]` runs in two steps: first `list.__iadd__` extends the list in place and returns it, then Python tries to store the result back into slot 0 of the tuple, which is forbidden. The first step already happened. A tuple is immutable in the sense that it cannot change which objects it holds, not that the objects it holds are frozen. This is also why a tuple containing a list is not hashable."
        },
        {
          type: "table",
          caption: "Which built-ins are which. When in doubt, ask whether the type has an append, update or item assignment.",
          head: [
            "Type",
            "Mutable",
            "Hashable",
            "Note"
          ],
          rows: [
            [
              "int, float, bool, complex",
              "no",
              "yes",
              "Python ints have no fixed size; 2**100 just works."
            ],
            [
              "str, bytes",
              "no",
              "yes",
              "Every string method returns a new object."
            ],
            [
              "tuple",
              "no (shape)",
              "only if every element is",
              "Elements can still be mutable objects."
            ],
            [
              "frozenset",
              "no",
              "yes",
              "The immutable twin of set."
            ],
            [
              "list, dict, set",
              "yes",
              "no",
              "Unhashable on purpose, so they cannot be dict keys."
            ],
            [
              "your class instance",
              "yes",
              "by identity, until you define __eq__",
              "See the classes section for the __hash__ trap."
            ]
          ]
        },
        {
          type: "p",
          text: "Copying is where aliasing bites in real code. The classic case is a module-level defaults dict that each caller is supposed to customise. `defaults.copy()` copies the outer dict only, so the nested `hosts` list is shared, and every caller that appends to it edits the defaults for everyone. `copy.deepcopy` fixes it. Reach for deepcopy deliberately: it walks the whole structure, so on a large object it is slow, and the better design is often to build the nested value fresh instead of copying it."
        },
        {
          type: "callout",
          tone: "example",
          title: "Worked example: how one shared list grows",
          text: "A module holds defaults with hosts [a, b]. make_config() does defaults.copy() and appends c to cfg hosts. Call 1 appends to the shared list: a, b, c. Call 2 appends again: a, b, c, c. Call 3 returns a, b, c, c, c, which is also what the defaults dict now holds, so after three calls there are three c entries and the dict you meant to keep pristine has grown by three. Lab 1 reproduces these numbers with pytest (two calls leave a, b, c, c in the defaults; the third call returns five items). With deepcopy every call returns exactly a, b, c and the defaults stay a, b."
        },
        {
          type: "callout",
          tone: "note",
          title: "What to remember",
          text: "Names point at objects. Mutation is visible through every alias. Copies are shallow unless you ask for deepcopy. Dict keys and set members must be hashable. Return a new value from a function unless its name announces mutation."
        }
      ]
    },
    {
      id: "equality-numbers",
      title: "Equality, truthiness, numbers and f-strings",
      blocks: [
        {
          type: "p",
          text: "`==` asks whether two objects have equal values and calls `__eq__`. `is` asks whether they are the same object, which is identity. Two lists with the same contents are `==` but not `is`. The right uses of `is` are narrow: `None`, `True`, `False`, and sentinel objects you create yourself. Write `x is None`, never `x == None`, because a class can define `__eq__` to return anything and `is` cannot be overridden."
        },
        {
          type: "p",
          text: "Do not use `is` to compare numbers or strings. CPython caches small integers and interns some strings, so `a is b` can be true for equal values, but that is an implementation detail that differs between objects and versions. Code that leans on it passes your test and fails in production. Recent Python versions emit a SyntaxWarning when you write `is` against a literal, which is the language telling you the same thing."
        },
        {
          type: "p",
          text: "A sentinel is the case where identity is exactly what you want. If a function needs to tell \"the caller passed None\" apart from \"the caller passed nothing\", create `_MISSING = object()` once and compare with `is`. No real value can ever be that object."
        },
        {
          type: "p",
          text: "Truthiness is separate from equality. In an `if`, these are false: `None`, `False`, zero of any numeric type, and empty containers and strings. Everything else is true, including the string \"0\" and the list `[0]`, because Python checks the container itself, not what is inside. That is why `if not tags` and `if tags is None` mean different things: an empty list passed on purpose is falsy but is not None."
        },
        {
          type: "p",
          text: "Numbers have three surprises worth knowing before they reach a code review. Floats are binary fractions, so 0.1 and 0.2 cannot be stored exactly and their sum is not 0.3. Use `math.isclose` for tolerance checks and `decimal.Decimal` (built from strings) for money, or store integer cents. `round()` uses banker's rounding, so ties go to the even neighbour. And `//` floors toward negative infinity while `%` takes the sign of the divisor, which keeps the identity `a == (a // b) * b + a % b` true."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as equality.py. Look for the AlwaysEqual class fooling == None, the sentinel, and each numeric surprise on its own line.",
          source: "import math\nfrom decimal import Decimal\n\na, b = [1, 2], [1, 2]\nprint(\"== :\", a == b, \"| is :\", a is b, \"| a is a:\", a is a)\n\n\nclass AlwaysEqual:\n    def __eq__(self, other):\n        return True\n\n\nx = AlwaysEqual()\nprint(\"x == None:\", x == None, \"| x is None:\", x is None)\n\n_MISSING = object()\n\n\ndef get(d, key, default=_MISSING):\n    if key in d:\n        return d[key]\n    if default is _MISSING:\n        raise KeyError(key)\n    return default\n\n\nprint(\"None as a real default:\", get({}, \"k\", None))\ntry:\n    get({}, \"k\")\nexcept KeyError as exc:\n    print(\"KeyError:\", exc)\n\nvalues = [0, \"\", \"0\", [], [0], None, 0.0]\nprint(\"truthy:\", [bool(v) for v in values])\n\nprint(0.1 + 0.2, \"|\", 0.1 + 0.2 == 0.3, \"|\", math.isclose(0.1 + 0.2, 0.3))\nprint(\"round:\", round(2.5), round(3.5), round(0.5), round(1.5))\nprint(\"floor div and mod:\", 7 // 2, -7 // 2, 7 % -3, -7 % 3)\nprint(\"divmod(-7, 2):\", divmod(-7, 2))\nprint(\"Decimal:\", Decimal(\"0.1\") + Decimal(\"0.2\"))\nprint(\"Decimal(0.1):\", Decimal(0.1))\nprint(\"big int:\", 2**100)\n\nprice, name = 1234.5, \"tea\"\nprint(f\"{name:>6}|{price:,.2f}|\")\nprint(f\"{0.0725:.1%}  {255:#x}  {255:08b}  {1_000_000:,}\")\ntotal = 3\nprint(f\"{total=}  {total * 2=}\")"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. The truthy list is positional: only index 2 (the string \"0\") and index 4 (the list [0]) are true. Decimal(0.1) shows the exact value a float 0.1 really stores.",
          source: "== : True | is : False | a is a: True\nx == None: True | x is None: False\nNone as a real default: None\nKeyError: 'k'\ntruthy: [False, False, True, False, True, False, False]\n0.30000000000000004 | False | True\nround: 2 4 0 2\nfloor div and mod: 3 -4 -2 2\ndivmod(-7, 2): (-4, 1)\nDecimal: 0.3\nDecimal(0.1): 0.1000000000000000055511151231257827021181583404541015625\nbig int: 1267650600228229401496703205376\n   tea|1,234.50|\n7.2%  0xff  11111111  1,000,000\ntotal=3  total * 2=6"
        },
        {
          type: "p",
          text: "The last lines of the script show the f-string format mini-language, which pays for itself the first week. After the colon you write a spec: `>6` right-aligns in width 6, `,` adds thousands separators, `.2f` fixes two decimals, `.1%` multiplies by 100 and adds a percent sign, `#x` and `08b` give hex and zero-padded binary. `f\"{x=}\"` prints the expression and its value, which beats a hand-written debug print."
        },
        {
          type: "callout",
          tone: "example",
          title: "Worked example: three arithmetic checks",
          text: "7 // 2 is 3 and -7 // 2 is -4 because floor division rounds toward negative infinity (-3.5 becomes -4). Then 7 % -3 is -2: check with the identity, 7 == (7 // -3) * -3 + r, where 7 // -3 is -3, so r = 7 - 9 = -2. Finally round(2.5) is 2 and round(3.5) is 4: both ties go to the even neighbour, which is why summing rounded halves does not drift upward the way schoolbook rounding does."
        }
      ]
    },
    {
      id: "scope-closures",
      title: "Scope, LEGB and closures",
      blocks: [
        {
          type: "p",
          text: "When Python meets a name it looks in four places, in order: **L**ocal (the current function), **E**nclosing (any function this one is nested in), **G**lobal (the module) and **B**uilt-in (`len`, `print`). The part that surprises people is when the local-versus-global decision is made. It is made when the function is compiled, not when it runs. The language reference says that if a name is bound anywhere in a block, it is local to that block, and that all uses of it in the block refer to that local."
        },
        {
          type: "p",
          text: "So `count += 1` inside a function is an assignment, `count` becomes local for the whole body, and the read half of `+=` finds a local with no value yet. That is `UnboundLocalError`, a subclass of `NameError`. Reading a global without assigning to it needs no declaration. Writing needs `global` (module level) or `nonlocal` (nearest enclosing function). I treat both as a smell: hidden mutable state is hard to test, and the Google Python Style Guide says to avoid mutable global state. Pass values in and return values out, or keep state on an object."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as scope.py. `__code__.co_varnames` lists the names the compiler decided are local, which is direct evidence for the diagnosis; `__closure__` and `co_freevars` expose the cells behind closures.",
          source: "count = 0\n\n\ndef broken():\n    count += 1\n\n\ntry:\n    broken()\nexcept UnboundLocalError as exc:\n    print(type(exc).__name__, \"->\", exc)\nprint(\"broken locals:   \", broken.__code__.co_varnames)\n\n\ndef read_only():\n    return count\n\n\nprint(\"read_only locals:\", read_only.__code__.co_varnames, \"-> returns\", read_only())\n\n\ndef with_global():\n    global count\n    count += 1\n\n\nwith_global()\nprint(\"count:\", count, \"| with_global locals:\", with_global.__code__.co_varnames)\n\n\ndef make_counter():\n    n = 0\n\n    def inc():\n        nonlocal n\n        n += 1\n        return n\n\n    return inc\n\n\nc = make_counter()\nprint(c(), c(), \"| free vars:\", c.__code__.co_freevars,\n      \"| cell contents:\", [cell.cell_contents for cell in c.__closure__])\n\n\ndef build():\n    callbacks = []\n    for i in range(3):\n        callbacks.append(lambda: i)\n    return callbacks\n\n\ncbs = build()\nprint(\"late binding:\", [cb() for cb in cbs])\nprint(\"one shared cell:\", cbs[0].__closure__[0] is cbs[1].__closure__[0])\n\nbound = [lambda i=i: i for i in range(3)]\nprint(\"default arg fix:\", [cb() for cb in bound])\n\nfrom functools import partial\n\n\ndef show(i):\n    return i\n\n\nprint(\"partial fix:\", [partial(show, i)() for i in range(3)])\n\n\ndef make(i):\n    return lambda: i\n\n\nprint(\"factory fix:\", [make(i)() for i in range(3)])\n\nlen = 5\ntry:\n    len([1, 2, 3])\nexcept TypeError as exc:\n    print(\"shadowed builtin:\", exc)"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. broken() has count in co_varnames, so it is local; read_only() has none. The late-binding line prints [2, 2, 2], and all three lambdas share one cell.",
          source: "UnboundLocalError -> cannot access local variable 'count' where it is not associated with a value\nbroken locals:    ('count',)\nread_only locals: () -> returns 0\ncount: 1 | with_global locals: ()\n1 2 | free vars: ('n',) | cell contents: [2]\nlate binding: [2, 2, 2]\none shared cell: True\ndefault arg fix: [0, 1, 2]\npartial fix: [0, 1, 2]\nfactory fix: [0, 1, 2]\nshadowed builtin: 'int' object is not callable"
        },
        {
          type: "p",
          text: "Closures are functions that remember variables from the scope they were defined in. The word is variables, not values. The inner function holds a reference to a **cell**, and it reads the cell when it is called. Build callbacks in a loop and every one of them reads the same cell, which by the end holds the last value: this is late binding, and the Python FAQ describes it as the variable being accessed when the lambda is called, not when it is defined."
        },
        {
          type: "p",
          text: "There are three fixes and I prefer them in this order. A factory function (`make(i)`) creates a new scope per call, so each closure gets its own cell. `functools.partial(show, i)` stores the value explicitly and has no closure at all. A default argument (`lambda i=i: i`) evaluates `i` at definition time; the FAQ recommends it, but a caller can override it by passing an argument, so it is the weakest of the three. Ruff implements flake8-bugbear's B023 (function-uses-loop-variable) to flag the pattern in CI."
        },
        {
          type: "callout",
          tone: "example",
          title: "Worked example: reading the shadowed-builtin error",
          text: "The last lines of scope.py assign len = 5 at module level, then call len on a list. The error is 'int' object is not callable, not NameError, because the name resolved fine: the global len now shadows the built-in one, and LEGB finds Global before Built-in. The cure is renaming your variable. Common victims are list, dict, id, input, max, sum and type."
        },
        {
          type: "callout",
          tone: "practice",
          title: "In practice: how teams catch these",
          text: "The Python FAQ and the language reference describe both behaviours as defined, not accidental, so linters can flag them reliably. Ruff ships B023 for loop variables captured by functions, and pylint reports use-before-assignment cases. Wire one of them into CI and add a regression test that calls the closures after the loop has finished, because that is the moment the bug appears. Lab 1 does exactly that."
        }
      ]
    },
    {
      id: "functions",
      title: "Functions: defaults, arguments and first-class values",
      blocks: [
        {
          type: "p",
          text: "A `def` statement is executed, and executing it creates a function object. Two consequences follow. Default values are evaluated once, at that moment, and stored on the function in `__defaults__`. And the function is an ordinary value: you can bind it to another name, put it in a dict, pass it to another function, or return it. That second fact is what makes decorators, callbacks and dispatch tables work."
        },
        {
          type: "p",
          text: "The first consequence is the mutable default argument trap. `def add_tag(tag, tags=[])` builds one list when the `def` runs, and every call that omits `tags` appends to that same list. It looks like data leaking between requests in a web service, with no global variable anywhere. The Python FAQ says default values are created exactly once and recommends `None` as the default with the real object built inside the body. Google's Python Style Guide states it as a rule: do not use mutable objects as default values. Ruff flags it as B006."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as functions.py. Watch __defaults__ after the calls, the `if not tags` variant that quietly replaces the caller's list, and the TypeError messages from a positional-only, keyword-only signature.",
          source: "import inspect\nimport operator\nfrom functools import partial\n\n\ndef add_tag(tag, tags=[]):\n    tags.append(tag)\n    return tags\n\n\nprint(add_tag(\"a\"), add_tag(\"b\"), add_tag(\"c\", []))\nprint(\"stored defaults:\", add_tag.__defaults__)\n\n\ndef add_tag_fixed(tag, tags=None):\n    if tags is None:\n        tags = []\n    tags.append(tag)\n    return tags\n\n\nprint(add_tag_fixed(\"a\"), add_tag_fixed(\"b\"))\n\n\ndef add_tag_wrong(tag, tags=None):\n    if not tags:\n        tags = []\n    tags.append(tag)\n    return tags\n\n\nmine = []\nadd_tag_wrong(\"x\", mine)\nprint(\"caller's list after the `if not tags` variant:\", mine)\n\n\ndef connect(host, port=5432, /, *, timeout=5.0, **options):\n    return host, port, timeout, options\n\n\nprint(connect(\"db\", 5433, timeout=2, ssl=True))\nprint(inspect.signature(connect))\nfor label, call in [\n    (\"third positional\", lambda: connect(\"db\", 5433, 2)),\n    (\"host by keyword\", lambda: connect(host=\"db\")),\n]:\n    try:\n        call()\n    except TypeError as exc:\n        print(f\"{label}: TypeError: {exc}\")\n\n\ndef f(a, b=2, *args, c=4, **kw):\n    return a, b, args, c, kw\n\n\nprint(f(1, 3, 5, 6, c=7, d=8))\nparts, config = [\"db\", 5433], {\"timeout\": 2}\nprint(connect(*parts, **config))\n\nhandlers = {\"add\": operator.add, \"neg\": operator.neg}\nprint({name: fn(4, 3) if name == \"add\" else fn(4) for name, fn in handlers.items()})\n\nusers = [{\"name\": \"bo\", \"age\": 31}, {\"name\": \"al\", \"age\": 25}, {\"name\": \"cy\", \"age\": 31}]\nprint([u[\"name\"] for u in sorted(users, key=lambda u: (-u[\"age\"], u[\"name\"]))])\nprint([u[\"name\"] for u in sorted(users, key=operator.itemgetter(\"age\"))])\nparse_hex = partial(int, base=16)\nprint(parse_hex(\"ff\"), \"|\", (lambda: 1).__name__)"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. The first line shows a and b sharing a list while the explicit [] stays independent; __defaults__ holds the mutated list. The error messages count positional arguments, so read that count first.",
          source: "['a', 'b'] ['a', 'b'] ['c']\nstored defaults: (['a', 'b'],)\n['a'] ['b']\ncaller's list after the `if not tags` variant: []\n('db', 5433, 2, {'ssl': True})\n(host, port=5432, /, *, timeout=5.0, **options)\nthird positional: TypeError: connect() takes from 1 to 2 positional arguments but 3 were given\nhost by keyword: TypeError: connect() missing 1 required positional argument: 'host'\n(1, 3, (5, 6), 7, {'d': 8})\n('db', 5433, 2, {})\n{'add': 7, 'neg': -4}\n['bo', 'cy', 'al']\n['al', 'bo', 'cy']\n255 | <lambda>"
        },
        {
          type: "p",
          text: "Use `is None` in the fix, not `if not tags`. An empty list the caller passed on purpose is falsy, so the `not` version throws it away and builds a different list; the caller's list stays empty, as the output shows. Dataclasses protect you in one place: they refuse a list default at class-creation time and make you write `field(default_factory=list)`, as the classes section shows."
        },
        {
          type: "p",
          text: "Parameters come in four kinds. Plain parameters accept positional or keyword arguments. Everything before a `/` is **positional-only**, which lets you rename it later without breaking callers (this is why `len(obj)` has no keyword form). Everything after a bare `*` is **keyword-only**, which keeps call sites readable: `connect(host, timeout=5)` says what 5 means and survives reordering. `*args` collects extra positionals into a tuple and `**kwargs` collects extra keywords into a dict. At a call site the stars work in reverse and unpack a sequence or a mapping."
        },
        {
          type: "table",
          caption: "How the call f(1, 3, 5, 6, c=7, d=8) binds to def f(a, b=2, *args, c=4, **kw). Read left to right.",
          head: [
            "Argument",
            "Binds to",
            "Why"
          ],
          rows: [
            [
              "1",
              "a",
              "First positional fills the first plain parameter."
            ],
            [
              "3",
              "b",
              "The second positional overrides the default of b before anything reaches *args."
            ],
            [
              "5, 6",
              "args = (5, 6)",
              "Leftover positionals go into the tuple."
            ],
            [
              "c=7",
              "c",
              "c is declared keyword-only, so the keyword binds to it."
            ],
            [
              "d=8",
              "kw = {'d': 8}",
              "Unknown keywords land in the dict."
            ]
          ]
        },
        {
          type: "p",
          text: "My rule for public functions: required inputs positional, tuning knobs keyword-only, and `**options` only when you forward to another call. For short callables, `lambda` is fine as a sort key, because a lambda is limited to one expression and shows up as `<lambda>` in tracebacks. When the logic needs a name, a docstring or a second line, write a `def`. `operator.itemgetter` and `functools.partial` are usually clearer than a lambda for simple jobs."
        },
        {
          type: "callout",
          tone: "example",
          title: "Worked example: sorting with a tuple key",
          text: "Sort users by age descending, then name ascending. key=lambda u: (-u['age'], u['name']) returns tuples, and Python compares tuples element by element: ages 31, 25, 31 become -31, -25, -31, so the two 31s sort first and tie, and the second element (bo before cy) breaks the tie. The result is bo, cy, al, as the output above shows. sorted() is stable and reverse=True flips the whole order, not one field, which is why the negation trick is needed here."
        }
      ]
    },
    {
      id: "iteration",
      title: "Iteration: iterators, generators, comprehensions and sorting",
      blocks: [
        {
          type: "p",
          text: "A `for` loop does not know about lists. It calls `iter()` on the object to get an **iterator**, then calls `next()` on it until it raises `StopIteration`. An **iterable** is anything with `__iter__`; an iterator is an iterable with `__next__` that remembers its position and returns itself from `__iter__`. Lists, dicts, files and generators all follow this protocol, which is why one loop syntax works on all of them."
        },
        {
          type: "p",
          text: "A **generator** is the cheap way to write an iterator. A function containing `yield` returns a generator object when called; its body runs only when something asks for the next value, pausing at each `yield` with its local state intact. A generator expression, `(n * n for n in data)`, is the one-line form. Both are lazy and both are single-use: once exhausted they stay empty, and iterating again silently yields nothing."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as iteration.py. The Countdown class and the generator do the same job; the getsizeof line compares memory; the noisy pipeline shows when work actually happens.",
          source: "import sys\nfrom itertools import chain, groupby, islice, zip_longest\n\nnums = [1, 2, 3]\nit = iter(nums)\nprint(next(it), next(it), next(it))\ntry:\n    next(it)\nexcept StopIteration:\n    print(\"StopIteration raised\")\nprint(next(it, \"default\"))\n\n\nclass Countdown:\n    def __init__(self, n):\n        self.n = n\n\n    def __iter__(self):\n        return self\n\n    def __next__(self):\n        if self.n <= 0:\n            raise StopIteration\n        self.n -= 1\n        return self.n + 1\n\n\ndef countdown(n):\n    while n > 0:\n        yield n\n        n -= 1\n\n\nprint(list(Countdown(3)), list(countdown(3)))\ngen = countdown(3)\nprint(list(gen), list(gen))\n\nbig_list = [n * n for n in range(1_000_000)]\nbig_gen = (n * n for n in range(1_000_000))\nprint(\"bytes: list\", sys.getsizeof(big_list), \"| generator\", sys.getsizeof(big_gen))\nprint(\"sum:\", sum(big_gen))\n\n\ndef noisy(label, items):\n    for x in items:\n        print(f\"  {label} sees {x}\")\n        yield x\n\n\npipeline = (x * 10 for x in noisy(\"source\", [1, 2, 3]) if x != 2)\nprint(\"pipeline built, nothing printed yet\")\nprint(\"first:\", next(pipeline))\nprint(\"rest:\", list(pipeline))\n\nwords = [\"apple\", \"avocado\", \"banana\", \"blueberry\", \"apricot\"]\nprint([(k, list(g)) for k, g in groupby(words, key=lambda w: w[0])])\nprint([(k, list(g)) for k, g in groupby(sorted(words), key=lambda w: w[0])])\n\na, b = [1, 2, 3], [\"x\", \"y\"]\nprint(list(zip(a, b)))\nprint(list(zip_longest(a, b, fillvalue=\"-\")))\ntry:\n    list(zip(a, b, strict=True))\nexcept ValueError as exc:\n    print(\"ValueError:\", exc)\nprint(list(enumerate(b, start=1)))\nprint(list(chain.from_iterable([[1], [2, 3]])), list(islice(countdown(10), 3)))\n\nby_name = {u: len(u) for u in [\"al\", \"bo\", \"cyd\"]}\nunique = {n % 2 for n in nums}\nprint(by_name, unique)"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. [3, 2, 1] then [] is the exhausted generator. The byte counts depend on the Python build, but the gap (megabytes against a couple of hundred bytes) does not.",
          source: "1 2 3\nStopIteration raised\ndefault\n[3, 2, 1] [3, 2, 1]\n[3, 2, 1] []\nbytes: list 8448728 | generator 200\nsum: 333332833333500000\npipeline built, nothing printed yet\n  source sees 1\nfirst: 10\n  source sees 2\n  source sees 3\nrest: [30]\n[('a', ['apple', 'avocado']), ('b', ['banana', 'blueberry']), ('a', ['apricot'])]\n[('a', ['apple', 'apricot', 'avocado']), ('b', ['banana', 'blueberry'])]\n[(1, 'x'), (2, 'y')]\n[(1, 'x'), (2, 'y'), (3, '-')]\nValueError: zip() argument 2 is shorter than argument 1\n[(1, 'x'), (2, 'y')]\n[1, 2, 3] [10, 9, 8]\n{'al': 2, 'bo': 2, 'cyd': 3} {0, 1}"
        },
        {
          type: "p",
          text: "Choose between a list comprehension and a generator expression by asking how the result is used. If you index it, take its length or loop more than once, build the list. If you consume it once, such as `sum(x * x for x in data)` or feeding lines into a pipeline, use the generator and memory stays flat however large the input is. The pipeline in the output shows the laziness: building it printed nothing, and the source only saw 1 before the first result came out."
        },
        {
          type: "p",
          text: "`itertools` is the standard toolbox for lazy iteration: `chain.from_iterable` flattens one level, `islice` slices any iterator, `zip_longest` pads, and `groupby` groups **consecutive** items. That last word catches people out: groupby on unsorted data produces the key 'a' twice, as the output shows, so sort by the same key first. `zip` stops at the shortest input without complaint; in Python 3.10 and later `zip(..., strict=True)` raises ValueError instead, which is what you want when a length mismatch means corrupt data. `enumerate(items, start=1)` replaces manual counters."
        },
        {
          type: "p",
          text: "Dict and set comprehensions follow the same shape: `{u: len(u) for u in names}` and `{n % 2 for n in nums}`. Keep a comprehension to one loop and at most one condition. When it needs more, a named generator function reads better and gets a name in tracebacks."
        },
        {
          type: "callout",
          tone: "note",
          title: "Files are generators in disguise",
          text: "A text file object is an iterator over lines, so `for line in f` reads one line at a time and memory stays constant for a 50 GB log, where `f.read()` or `f.readlines()` would try to hold all of it. The same idea runs through the standard library: csv.reader, os.scandir and Path.rglob all return lazy iterators. Wrap them in generator functions to build pipelines that process data in one pass."
        }
      ]
    },
    {
      id: "exceptions",
      title: "Exceptions, tracebacks and how to read them",
      blocks: [
        {
          type: "p",
          text: "An exception is an object that unwinds the call stack until some `except` clause accepts it. The four clauses of a `try` statement each have one job. `try` holds the code that can fail. `except` handles specific types. `else` runs only when the try block raised nothing. `finally` runs no matter what, which makes it the place for cleanup. Keep the `try` body to the single line that can fail and put the success path in `else`; otherwise an unrelated bug inside the block gets caught by a handler written for something else."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as exceptions.py. Follow the print order for each call; then look at the two finally traps at the bottom.",
          source: "def parse_port(raw):\n    try:\n        print(\"  try: parsing\", repr(raw))\n        port = int(raw)\n    except ValueError:\n        print(\"  except: not a number\")\n        return None\n    else:\n        print(\"  else: parsed\", port)\n        return port\n    finally:\n        print(\"  finally: always runs\")\n\n\nprint(\"parse_port('80') ->\", parse_port(\"80\"))\nprint(\"parse_port('x') ->\", parse_port(\"x\"))\n\n\ndef f():\n    try:\n        return \"try\"\n    finally:\n        print(\"finally runs before the caller sees the value\")\n\n\nprint(f())\n\n\ndef swallow():\n    try:\n        raise RuntimeError(\"lost\")\n    finally:\n        return \"finally return wins\"\n\n\nprint(swallow())"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. The finally line prints before the caller sees try. The last line is the trap: a return inside finally replaces the in-flight RuntimeError, so the error vanishes.",
          source: "  try: parsing '80'\n  else: parsed 80\n  finally: always runs\nparse_port('80') -> 80\n  try: parsing 'x'\n  except: not a number\n  finally: always runs\nparse_port('x') -> None\nfinally runs before the caller sees the value\ntry\nfinally return wins"
        },
        {
          type: "p",
          text: "Python style prefers **EAFP**, easier to ask forgiveness than permission: attempt the operation and catch the failure. The alternative, **LBYL** (look before you leap), checks first. EAFP avoids races, because a file can disappear between `os.path.exists` and `open`, and it is often shorter. LBYL still wins when the check is cheap and failure is common, or when the exception would be too broad to catch safely."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as eafp.py. The same file read two ways, and a counting loop that uses KeyError as a control signal.",
          source: "import os\nimport tempfile\n\npath = os.path.join(tempfile.gettempdir(), \"eafp-demo-missing.txt\")\n\nif os.path.exists(path):\n    with open(path, encoding=\"utf-8\") as f:\n        print(\"LBYL read\", len(f.read()))\nelse:\n    print(\"LBYL: file missing, skipped\")\n\ntry:\n    with open(path, encoding=\"utf-8\") as f:\n        print(\"EAFP read\", len(f.read()))\nexcept FileNotFoundError as exc:\n    print(\"EAFP: FileNotFoundError ->\", exc.strerror)\n\ncounts = {}\nfor word in [\"a\", \"b\", \"a\"]:\n    try:\n        counts[word] += 1\n    except KeyError:\n        counts[word] = 1\nprint(counts)"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output on a machine where the file does not exist. exc.strerror is the OS message; the exception object also carries errno and filename.",
          source: "LBYL: file missing, skipped\nEAFP: FileNotFoundError -> No such file or directory\n{'a': 2, 'b': 1}"
        },
        {
          type: "p",
          text: "Catch narrow types. A bare `except:` also catches `KeyboardInterrupt`, `SystemExit` and every programming mistake, and the Google style guide says never to use catch-all handlers unless you re-raise or you are an isolation point that records the error. The script below shows the cost: a typo in a method name raises AttributeError, the bare handler converts it into None, and the caller concludes the user does not exist."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as bare_except.py. fetch_user_bare hides the typo; fetch_user_narrow only absorbs the expected KeyError, so passing None for the repo surfaces as a real error.",
          source: "class Repo:\n    def get(self, user_id):\n        return {1: \"al\"}[user_id]\n\n\ndef fetch_user_bare(repo, user_id):\n    try:\n        return repo.gett(user_id)\n    except:\n        return None\n\n\ndef fetch_user_narrow(repo, user_id):\n    try:\n        return repo.get(user_id)\n    except KeyError:\n        return None\n\n\nprint(\"bare:  \", fetch_user_bare(Repo(), 1))\nprint(\"narrow:\", fetch_user_narrow(Repo(), 1), fetch_user_narrow(Repo(), 2))\nfetch_user_narrow(None, 1)"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. Line 1 is a lie told by the bare except. The final traceback is the honest behaviour.",
          source: "bare:   None\nnarrow: al None\nTraceback (most recent call last):\n  File \"~/pylab/bare_except.py\", line 22, in <module>\n    fetch_user_narrow(None, 1)\n  File \"~/pylab/bare_except.py\", line 15, in fetch_user_narrow\n    return repo.get(user_id)\n           ^^^^^^^^\nAttributeError: 'NoneType' object has no attribute 'get'"
        },
        {
          type: "p",
          text: "For your own errors, subclass `Exception`, and when you translate a low-level failure into a domain one, use `raise NewError(...) from exc`. That sets `__cause__`, and the traceback prints both errors joined by the line saying the first was the direct cause of the second. `from None` suppresses the original on purpose, which is rarely what you want while debugging."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as chain.py. A ValueError from int() becomes a ConfigError that keeps its cause.",
          source: "class ConfigError(Exception):\n    \"\"\"Raised when configuration cannot be loaded.\"\"\"\n\n\ndef load_port(raw):\n    try:\n        return int(raw)\n    except ValueError as exc:\n        raise ConfigError(f\"bad port: {raw!r}\") from exc\n\n\nprint(load_port(\"8080\"))\nload_port(\"eighty\")"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output (this script exits with an error). Read a chained traceback from the bottom: the last block is what your code raised, the block above it is why. The carets point at the exact expression.",
          source: "8080\nTraceback (most recent call last):\n  File \"~/pylab/chain.py\", line 7, in load_port\n    return int(raw)\n           ^^^^^^^^\nValueError: invalid literal for int() with base 10: 'eighty'\n\nThe above exception was the direct cause of the following exception:\n\nTraceback (most recent call last):\n  File \"~/pylab/chain.py\", line 13, in <module>\n    load_port(\"eighty\")\n  File \"~/pylab/chain.py\", line 9, in load_port\n    raise ConfigError(f\"bad port: {raw!r}\") from exc\nConfigError: bad port: 'eighty'"
        },
        {
          type: "p",
          text: "Reading any traceback is a skill with a fixed order. Start at the last line: the exception type and message. The frame just above it is the line that raised. Frames above that are the callers, innermost last. The bug is often not in the raising line but in whatever handed it bad data. Two tracebacks account for most first-week alerts: `AttributeError: 'NoneType' object has no attribute 'email'` and `KeyError: 'plan'`."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as none_attr.py. find_user falls off the end of its loop and returns None implicitly.",
          source: "class Profile:\n    def __init__(self, email):\n        self.email = email\n\n\nclass User:\n    def __init__(self, name, profile=None):\n        self.name = name\n        self.profile = profile\n\n\ndef find_user(users, name):\n    for u in users:\n        if u.name == name:\n            return u\n\n\nusers = [User(\"al\", Profile(\"al@example.com\")), User(\"bo\")]\nprint(find_user(users, \"al\").profile.email)\nprint(find_user(users, \"bo\").profile.email)"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. The message names the attribute being looked up (email), so the None value is the thing to the left of it: profile, not user. The carets underline that whole left-hand expression.",
          source: "al@example.com\nTraceback (most recent call last):\n  File \"~/pylab/none_attr.py\", line 20, in <module>\n    print(find_user(users, \"bo\").profile.email)\n          ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^\nAttributeError: 'NoneType' object has no attribute 'email'"
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as keyerr.py. The ~ marks under payload[\"plan\"] point at the subscript that failed.",
          source: "def handle(payload):\n    plan = payload[\"plan\"]\n    return plan.upper()\n\n\nprint(handle({\"plan\": \"pro\"}))\nprint(handle({\"tier\": \"pro\"}))"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. KeyError tells you the missing key but not what the dict held; the next step is to log the keys, not to guess.",
          source: "PRO\nTraceback (most recent call last):\n  File \"~/pylab/keyerr.py\", line 7, in <module>\n    print(handle({\"tier\": \"pro\"}))\n          ^^^^^^^^^^^^^^^^^^^^^^^\n  File \"~/pylab/keyerr.py\", line 2, in handle\n    plan = payload[\"plan\"]\n           ~~~~~~~^^^^^^^^\nKeyError: 'plan'"
        },
        {
          type: "callout",
          tone: "example",
          title: "Worked example: from alert to fix in four steps",
          text: "Alert: AttributeError on NoneType with attribute email at the line user.profile.email. Step 1, read left to right: user.profile evaluated fine and returned None, so profile is the None. Step 2, find who produced it: User('bo') was created without a profile, and the default is None. Step 3, decide the contract: either every User has a profile (validate at creation) or profile is optional (check is None where it is used). Step 4, write the failing test for the empty case first. The same method works for KeyError: find the producer of the dict, decide whether the key is optional, and either use .get with a real default or validate at the boundary and return a clear 400 instead of a 500."
        },
        {
          type: "callout",
          tone: "practice",
          title: "In practice: what the style guides ask for",
          text: "The Google Python Style Guide says never to write catch-all except clauses, or catch Exception, unless you re-raise or you are an isolation point (a top-level worker or request handler) that records the error and carries on. It also warns that a bare except swallows Ctrl+C and sys.exit. Treat the not-found case as a design decision as well: raising LookupError forces callers to handle absence, while returning User | None plus a type checker such as mypy or pyright turns the forgotten check into a CI failure instead of a production AttributeError."
        }
      ]
    },
    {
      id: "classes",
      title: "Classes, dunder methods, properties and dataclasses",
      blocks: [
        {
          type: "p",
          text: "A class is a namespace plus a recipe for making objects. `self` is nothing magic: it is the first parameter of an instance method, and Python fills it in when you write `obj.method()`. `__init__` runs right after the object is created and sets **instance attributes**, which live in that object's own `__dict__`. A **class attribute** is defined in the class body and shared by every instance."
        },
        {
          type: "p",
          text: "Attribute lookup checks the instance first, then the class, then the base classes. Reading finds the class attribute as a default. **Assigning** through an instance never changes the class: it creates a new instance attribute that shadows it. So `a.n += 1` on an integer class attribute reads the class value and writes an instance value, while `a.tags.append('x')` on a list class attribute mutates the one shared list. The first looks safe and the second does not, for the same reason as every aliasing bug in this guide."
        },
        {
          type: "p",
          text: "`@classmethod` receives the class as `cls` and is the right tool for alternative constructors such as `User.from_dict(data)`; because it calls `cls(...)`, a subclass gets an instance of itself. `@staticmethod` receives nothing extra and is just a function parked in the class namespace; I usually write a module-level function instead."
        },
        {
          type: "p",
          text: "With inheritance, `super()` does not mean \"my parent\". It means \"the next class in this instance's **method resolution order**\". Python computes the order with the C3 linearisation algorithm (adopted in Python 2.3 and still used in Python 3, per the Python documentation), which keeps every class before its bases and respects the order bases are listed in. In a diamond, D(B, C) with B and C both extending Base, the order is D, B, C, Base, object, so B's `super()` call lands in C, not in Base."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as classes.py. Check, in order: the shared list versus the per-instance int, the classmethod on a subclass, the diamond MRO, the property that recurses, and a class with __eq__ but no __hash__.",
          source: "class A:\n    tags = []\n    n = 0\n\n\na, b = A(), A()\na.tags.append(\"x\")\na.n += 1\nprint(b.tags, b.n, A.n, \"| a.__dict__ =\", a.__dict__)\n\n\nclass User:\n    role = \"member\"\n\n    def __init__(self, name):\n        self.name = name\n\n    @classmethod\n    def from_dict(cls, data):\n        return cls(data[\"name\"])\n\n    @staticmethod\n    def is_valid_name(name):\n        return 0 < len(name) <= 50\n\n\nclass Admin(User):\n    role = \"admin\"\n\n\nu = Admin.from_dict({\"name\": \"al\"})\nprint(type(u).__name__, u.role, User.is_valid_name(u.name))\n\n\nclass Base:\n    def hi(self):\n        return \"Base\"\n\n\nclass B(Base):\n    def hi(self):\n        return \"B>\" + super().hi()\n\n\nclass C(Base):\n    def hi(self):\n        return \"C>\" + super().hi()\n\n\nclass D(B, C):\n    pass\n\n\nprint(D().hi(), [k.__name__ for k in D.__mro__])\n\n\nclass Account:\n    def __init__(self, balance):\n        self._balance = balance\n\n    @property\n    def balance(self):\n        return self.balance\n\n\ntry:\n    Account(5).balance\nexcept RecursionError as exc:\n    print(\"RecursionError:\", exc)\n\n\nclass Wallet:\n    def __init__(self, cents):\n        self._cents = cents\n\n    @property\n    def cents(self):\n        return self._cents\n\n    @cents.setter\n    def cents(self, value):\n        if value < 0:\n            raise ValueError(\"cents must not be negative\")\n        self._cents = value\n\n\nw = Wallet(100)\nw.cents = 250\nprint(w.cents)\ntry:\n    w.cents = -1\nexcept ValueError as exc:\n    print(\"ValueError:\", exc)\n\n\nclass P:\n    def __init__(self, x):\n        self.x = x\n\n    def __eq__(self, other):\n        return isinstance(other, P) and self.x == other.x\n\n\nprint(\"__hash__ is\", P.__hash__)\ntry:\n    {P(1)}\nexcept TypeError as exc:\n    print(\"TypeError:\", exc)\nprint(P(1) == P(1), P(1) == 1)\n\n\nclass Basket:\n    def __init__(self, *items):\n        self._items = list(items)\n\n    def __len__(self):\n        return len(self._items)\n\n    def __iter__(self):\n        return iter(self._items)\n\n    def __repr__(self):\n        return f\"Basket({', '.join(map(repr, self._items))})\"\n\n\nbk = Basket(\"tea\", \"jam\")\nprint(len(bk), list(bk), \"tea\" in bk, bk)"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. a.__dict__ holds only n, so the list lives on the class. B>C>Base proves the diamond route. The property recursion error is cut off by the interpreter's recursion limit. __hash__ is None once __eq__ is defined alone.",
          source: "['x'] 0 0 | a.__dict__ = {'n': 1}\nAdmin admin True\nB>C>Base ['D', 'B', 'C', 'Base', 'object']\nRecursionError: maximum recursion depth exceeded\n250\nValueError: cents must not be negative\n__hash__ is None\nTypeError: unhashable type: 'P'\nTrue False\n2 ['tea', 'jam'] True Basket('tea', 'jam')"
        },
        {
          type: "p",
          text: "Dunder (double-underscore) methods are the hooks the interpreter calls for syntax and built-ins: `__repr__` and `__str__` for display, `__eq__` for `==`, `__len__` for `len()`, `__iter__` for loops, `__contains__` for `in`, `__enter__` and `__exit__` for `with`. Define `__repr__` for every class: an unambiguous string that ideally looks like the constructor call, because it is what you see in logs, tracebacks and the debugger. `__str__` is for end users and falls back to `__repr__`."
        },
        {
          type: "p",
          text: "The rule to remember is that defining `__eq__` without `__hash__` sets `__hash__` to None, so instances become unhashable. Equal objects must hash equal, and Python will not guess your hash. For a mutable object I leave it unhashable. For a value type, a frozen dataclass generates both consistently."
        },
        {
          type: "p",
          text: "A **property** turns a method into an attribute, which lets you start with a plain attribute and add validation later without changing callers. The classic mistake is a getter named balance that returns `self.balance`: that is the property itself, so each read calls the getter again until RecursionError. Store the value under a different name such as `_balance`. A setter, as in the Wallet class, is where validation belongs."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as dataclasses_demo.py. A frozen dataclass gets repr, eq and hash for free; a list default is refused at class creation; __post_init__ normalises after the generated __init__.",
          source: "from dataclasses import dataclass, field\n\n\n@dataclass(frozen=True)\nclass Money:\n    cents: int\n    currency: str = \"USD\"\n\n\nm = Money(500)\nprint(m, m == Money(500), hash(m) == hash(Money(500)), len({m, Money(500)}))\ntry:\n    m.cents = 1\nexcept Exception as exc:\n    print(type(exc).__name__, \"->\", exc, \"| is AttributeError:\", isinstance(exc, AttributeError))\n\ntry:\n\n    @dataclass\n    class Bad:\n        tags: list[str] = []\n\nexcept ValueError as exc:\n    print(\"ValueError:\", exc)\n\n\n@dataclass\nclass Cart:\n    owner: str\n    items: list[str] = field(default_factory=list)\n\n    def __post_init__(self):\n        self.owner = self.owner.strip()\n\n\nc1, c2 = Cart(\"  al \"), Cart(\"bo\")\nc1.items.append(\"tea\")\nprint(c1, c2)"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. FrozenInstanceError subclasses AttributeError. The ValueError message names the fix, default_factory, and each Cart got its own list.",
          source: "Money(cents=500, currency='USD') True True 1\nFrozenInstanceError -> cannot assign to field 'cents' | is AttributeError: True\nValueError: mutable default <class 'list'> for field tags is not allowed: use default_factory\nCart(owner='al', items=['tea']) Cart(owner='bo', items=[])"
        },
        {
          type: "callout",
          tone: "example",
          title: "Worked example: why the diamond prints B>C>Base",
          text: "D().hi() finds hi on B first (the MRO is D, B, C, Base, object). B returns 'B>' plus super().hi(). The super() here is evaluated against D's MRO, where the class after B is C, not Base. C does the same and hands off to Base, which returns 'Base'. Concatenate: B>C>Base. If super() meant 'my declared parent', C would never run, and cooperative multiple inheritance would not work."
        }
      ]
    },
    {
      id: "modules-venv",
      title: "Modules, imports and virtual environments",
      blocks: [
        {
          type: "p",
          text: "`import x` runs a file once, caches the resulting module object in `sys.modules`, and binds the name. Where Python looks is the list `sys.path`: the directory of the script you ran (or the current directory for `-c`), then the standard library, then the `site-packages` of the active environment. Two of the most common beginner errors are direct consequences of that list. Running a file that has the same name as a library puts your file first (shadowing), and running a file from the wrong interpreter puts someone else's `site-packages` on the list (the missing-module error)."
        },
        {
          type: "p",
          text: "A **virtual environment** is a directory containing a copy of (or link to) an interpreter plus its own `site-packages`. The `pyvenv.cfg` file inside records which base Python it came from. The Python docs call it disposable: you should be able to delete and recreate it, and you should not move or copy it, because scripts inside contain absolute paths. Activation only edits PATH for your shell; calling `.venv/bin/python` directly works without activating anything."
        },
        {
          type: "code",
          lang: "bash",
          caption: "Run these in ~/pylab. They create the environment used by the guide's labs and show what is inside it.",
          source: "mkdir -p ~/pylab && cd ~/pylab\npython3 -m venv .venv\n.venv/bin/python -m pip install pytest\ncat .venv/pyvenv.cfg\nls .venv\n.venv/bin/python -c \"import sys; print(sys.executable); print(sys.prefix); print(sys.base_prefix); print(sys.path)\""
        },
        {
          type: "code",
          lang: "text",
          caption: "Real pyvenv.cfg on a macOS python.org build. home points at the base interpreter; include-system-site-packages = false is why system packages are invisible inside the environment.",
          source: "home = /Library/Frameworks/Python.framework/Versions/3.12/bin\ninclude-system-site-packages = false\nversion = 3.12.2\nexecutable = /Library/Frameworks/Python.framework/Versions/3.12/bin/python3.12\ncommand = /Library/Frameworks/Python.framework/Versions/3.12/bin/python3 -m venv ~/pylab/.venv"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output (the base paths are specific to this machine). The empty string first in sys.path means the current directory. prefix is the venv and base_prefix is the Python it was made from; if they were equal you would not be in a venv.",
          source: "$ .venv/bin/python -c \"import sys; print(sys.executable); print(sys.prefix); print(sys.base_prefix); print(sys.path)\"\n~/pylab/.venv/bin/python\n~/pylab/.venv\n/Library/Frameworks/Python.framework/Versions/3.12\n['', '/Library/Frameworks/Python.framework/Versions/3.12/lib/python312.zip', '/Library/Frameworks/Python.framework/Versions/3.12/lib/python3.12', '/Library/Frameworks/Python.framework/Versions/3.12/lib/python3.12/lib-dynload', '~/pylab/.venv/lib/python3.12/site-packages']"
        },
        {
          type: "p",
          text: "The classic report is \"I installed it and Python still cannot find it\". The cause is nearly always that `pip` and `python` on PATH belong to different installs. The cure is to always call pip through the interpreter you intend to use, `python -m pip install ...`, which guarantees the package lands where that interpreter looks. The commands below prove the diagnosis from evidence rather than guessing."
        },
        {
          type: "code",
          lang: "text",
          caption: "Real transcript. Two different pip versions, two different locations: the venv has pytest and the base interpreter does not. which -a lists every python3 on PATH, which is how you find the impostor.",
          source: "$ .venv/bin/python -m pip --version\npip 24.0 from ~/pylab/.venv/lib/python3.12/site-packages/pip (python 3.12)\n$ python3 -m pip --version\npip 24.3.1 from /Library/Frameworks/Python.framework/Versions/3.12/lib/python3.12/site-packages/pip (python 3.12)\n$ python3 -c \"import pytest\"\nModuleNotFoundError: No module named 'pytest'\n$ .venv/bin/python -c \"import pytest; print(pytest.__file__)\"\n~/pylab/.venv/lib/python3.12/site-packages/pytest/__init__.py\n$ which -a python3\n/Library/Frameworks/Python.framework/Versions/3.12/bin/python3\n/opt/homebrew/bin/python3\n/usr/local/bin/python3\n/usr/bin/python3"
        },
        {
          type: "p",
          text: "On many Linux distributions and other packaged Pythons a bare `pip install` into the system interpreter may be refused with an `externally-managed-environment` error. That is PEP 668: the distributor drops an `EXTERNALLY-MANAGED` marker file in the standard library directory, and pip stops when it is outside a virtual environment and sees the marker. The PEP's advice to users is to use a virtual environment. A tool such as `uv` does the same job faster, but the model is identical."
        },
        {
          type: "p",
          text: "Every module has a `__name__`. When it is run as a script it is the string `__main__`; when it is imported it is the module's dotted name. The guard `if __name__ == \"__main__\":` makes a file importable without side effects and runnable as a command."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as whoami.py and run it twice: as a script and as an import.",
          source: "print(\"module __name__ is\", __name__)\n\nif __name__ == \"__main__\":\n    print(\"running as a script\")"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. The same file reports two different names depending on how it was loaded.",
          source: "$ python whoami.py\nmodule __name__ is __main__\nrunning as a script\n$ python -c \"import whoami\"\nmodule __name__ is whoami"
        },
        {
          type: "p",
          text: "Packages add one more rule. Inside a package you write relative imports like `from .utils import slugify`, and they only work when the file is loaded as part of the package. `python shop/cli.py` runs the file as a top-level script with no parent package, so you get `ImportError: attempted relative import with no known parent package`. `python -m shop.cli` from the project root loads it properly. Lab 2 reproduces both."
        },
        {
          type: "p",
          text: "Two import failures have confusing messages. A **circular import** happens when module A imports B while B imports A: A is only partly executed when B asks it for a name, and you get `cannot import name 'x' from partially initialized module`. Fix it in this order of preference: restructure so the shared piece lives in a third module and dependencies point one way; import the module rather than the name and use it at call time; import inside the function that needs it; for type hints only, import under `typing.TYPE_CHECKING` with `from __future__ import annotations`. **Shadowing** is naming your own file after a standard-library module (`random.py`, `json.py`, `email.py`, `types.py`, `test.py`). Ruff has a rule for it, A005 (stdlib-module-shadowing), which comes from flake8-builtins."
        },
        {
          type: "callout",
          tone: "practice",
          title: "In practice: one environment per project, checked in CI",
          text: "The Python docs' guidance is a disposable environment per project, rebuilt from a requirements file rather than moved, and PEP 668 pushes the same way. Two cheap CI checks follow from that: install into a fresh venv with python -m pip, and run a smoke test that imports every module in the package so cycles fail on the pull request. Lab 2 builds that smoke test with pkgutil and importlib. For larger codebases, import-linter can enforce which layers may import which."
        }
      ]
    },
    {
      id: "files-stdlib",
      title: "Files, encodings, context managers and the everyday standard library",
      blocks: [
        {
          type: "p",
          text: "A `with` block guarantees cleanup. The object after `with` provides `__enter__` (its return value is bound by `as`) and `__exit__`, which Python calls when the block ends whether it finished or raised. For a file, `__exit__` closes it. It is the same guarantee as `try/finally` with less noise. Returning False (or None) from `__exit__` lets the exception continue; returning True swallows it, which you should almost never do."
        },
        {
          type: "p",
          text: "You rarely write the class by hand. `contextlib.contextmanager` turns a generator into a context manager: code before `yield` is setup, the yielded value is bound by `as`, and a `finally` after the yield is teardown. It suits timers, temporary directories, locks and transactions."
        },
        {
          type: "p",
          text: "Files hold **bytes**, text is **characters**, and an **encoding** is the translation between them. `open(path)` without an encoding uses a platform default that has varied by operating system and locale. PEP 686 (status Final) makes UTF-8 mode the default from Python 3.15, so older versions still depend on the environment. The habit that works on every version is to pass `encoding=\"utf-8\"` explicitly, and for data you receive from others, to find out the real encoding instead of guessing."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as files_demo.py. It writes a Latin-1 file, then reads it back with four different policies, then exercises __enter__ and __exit__, contextmanager, pathlib and line-by-line reading.",
          source: "import locale\nimport sys\nimport tempfile\nfrom contextlib import contextmanager\nfrom pathlib import Path\n\nwork = Path(tempfile.mkdtemp())\npath = work / \"users.csv\"\n\nraw = \"name,age\\nJosé,36\\n\".encode(\"latin-1\")\nprint(raw)\npath.write_bytes(raw)\ntry:\n    path.read_text(encoding=\"utf-8\")\nexcept UnicodeDecodeError as exc:\n    print(\"UnicodeDecodeError:\", exc)\nprint(\"latin-1:\", repr(path.read_text(encoding=\"latin-1\")))\nprint(\"replace:\", repr(path.read_text(encoding=\"utf-8\", errors=\"replace\")))\nprint(\"ignore: \", repr(path.read_text(encoding=\"utf-8\", errors=\"ignore\")))\nprint(\"e-acute in utf-8:\", \"é\".encode(\"utf-8\"), \"| in latin-1:\", \"é\".encode(\"latin-1\"))\nprint(\"default encoding:\", sys.getdefaultencoding(), \"| locale:\", locale.getencoding(), \"| utf8 mode:\", sys.flags.utf8_mode)\n\n\nclass Tracer:\n    def __enter__(self):\n        print(\"enter\")\n        return self\n\n    def __exit__(self, exc_type, exc, tb):\n        print(\"exit, saw:\", exc_type.__name__ if exc_type else None)\n        return False\n\n\ntry:\n    with Tracer():\n        print(\"inside\")\n        raise RuntimeError(\"boom\")\nexcept RuntimeError:\n    print(\"caller still sees the error\")\n\n\n@contextmanager\ndef cd_tmp(label):\n    print(\"setup\", label)\n    try:\n        yield label.upper()\n    finally:\n        print(\"teardown\", label)\n\n\nwith cd_tmp(\"db\") as handle:\n    print(\"using\", handle)\n\nwith path.open(encoding=\"latin-1\") as f:\n    pass\nprint(\"closed after with:\", f.closed)\n\ncfg = work / \"config\" / \"app.toml\"\ncfg.parent.mkdir(parents=True, exist_ok=True)\ncfg.write_text('name = \"demo\"\\n', encoding=\"utf-8\")\nprint(cfg.name, cfg.stem, cfg.suffix, cfg.with_suffix(\".json\").name, cfg.parent.name)\nprint(sorted(p.relative_to(work).as_posix() for p in work.rglob(\"*\")))\nprint(cfg.read_text(encoding=\"utf-8\").strip())\n\nwith path.open(encoding=\"latin-1\") as f:\n    for lineno, line in enumerate(f, 1):\n        print(lineno, line.rstrip())"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. byte 0xe9 is a valid Latin-1 e-acute but an invalid UTF-8 byte at that position. errors='replace' puts a replacement character in the data and errors='ignore' silently deletes the letter. Both lose information without telling anyone.",
          source: "b'name,age\\nJos\\xe9,36\\n'\nUnicodeDecodeError: 'utf-8' codec can't decode byte 0xe9 in position 12: invalid continuation byte\nlatin-1: 'name,age\\nJosé,36\\n'\nreplace: 'name,age\\nJos�,36\\n'\nignore:  'name,age\\nJos,36\\n'\ne-acute in utf-8: b'\\xc3\\xa9' | in latin-1: b'\\xe9'\ndefault encoding: utf-8 | locale: UTF-8 | utf8 mode: 0\nenter\ninside\nexit, saw: RuntimeError\ncaller still sees the error\nsetup db\nusing DB\nteardown db\nclosed after with: True\napp.toml app .toml app.json config\n['config', 'config/app.toml', 'users.csv']\nname = \"demo\"\n1 name,age\n2 José,36"
        },
        {
          type: "p",
          text: "`pathlib.Path` replaces string handling for paths. The `/` operator joins segments with the right separator, and `.name`, `.stem`, `.suffix`, `.parent`, `.with_suffix`, `.read_text`, `.write_text`, `.mkdir(parents=True, exist_ok=True)` and `.rglob` cover most needs. Anchor config paths on `Path(__file__).parent` instead of the current directory, which differs between your terminal, the test runner and a service. For big files, iterate the file object line by line."
        },
        {
          type: "p",
          text: "The standard library covers a lot before you add a dependency, and it has no install step, no version drift and no supply-chain risk. Four modules do most of the daily work. `collections` gives `Counter` for counting, `defaultdict` for grouping and `deque` for queues. `json` serialises plain data. `datetime` handles time. `logging` replaces print in running systems (next section)."
        },
        {
          type: "code",
          lang: "python",
          caption: "Save as stdlib_demo.py. Note that reading a missing key from a defaultdict inserts it, deque.popleft is the queue operation, json cannot encode datetime or set, and naive and aware datetimes refuse to compare.",
          source: "import json\nimport timeit\nfrom collections import Counter, defaultdict, deque\nfrom datetime import datetime, timedelta, timezone\nfrom zoneinfo import ZoneInfo\n\nprint(Counter(\"banana\").most_common(2))\nd = defaultdict(list)\nd[\"a\"].append(1)\nprint(d[\"b\"], len(d), dict(d))\nplain = {}\ntry:\n    plain[\"b\"]\nexcept KeyError as exc:\n    print(\"plain dict KeyError:\", exc)\nprint(plain.get(\"b\", \"fallback\"), plain.setdefault(\"b\", []), plain)\n\nq = deque([1, 2, 3], maxlen=3)\nq.append(4)\nprint(q)\nprint(q.popleft(), q)\n\nn = 50_000\nt_list = timeit.timeit(\"l.pop(0)\", setup=f\"l = list(range({n}))\", number=n)\nt_deque = timeit.timeit(\"q.popleft()\", setup=f\"from collections import deque; q = deque(range({n}))\", number=n)\nprint(f\"list.pop(0): {t_list:.3f}s  deque.popleft(): {t_deque:.4f}s  (machine dependent)\")\n\ndata = {\"id\": 1, \"tags\": (\"a\", \"b\"), \"ok\": True, \"note\": None}\ntext = json.dumps(data)\nprint(text)\nprint(json.loads(text)[\"tags\"], json.loads(text) == data)\nfor bad in ({\"when\": datetime(2026, 1, 1)}, {\"s\": {1, 2}}):\n    try:\n        json.dumps(bad)\n    except TypeError as exc:\n        print(\"TypeError:\", exc)\nprint(json.dumps({\"when\": datetime(2026, 1, 1)}, default=str))\nprint(json.dumps({\"b\": 1, \"a\": [1, 2]}, sort_keys=True, indent=2))\n\nnaive = datetime(2026, 1, 1, 12, 0)\naware = datetime(2026, 1, 1, 12, 0, tzinfo=timezone.utc)\ntry:\n    naive < aware\nexcept TypeError as exc:\n    print(\"TypeError:\", exc)\nprint(aware.isoformat(), \"|\", datetime.fromisoformat(\"2026-01-01T12:00:00+02:00\"))\nberlin = ZoneInfo(\"Europe/Berlin\")\nfor month in (1, 7):\n    utc = datetime(2026, month, 1, 12, 0, tzinfo=timezone.utc)\n    print(utc.isoformat(), \"->\", utc.astimezone(berlin).isoformat())\nprint(aware + timedelta(days=30), \"| tz-aware now ends in\", datetime.now(timezone.utc).isoformat()[-6:])"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. The list.pop(0) versus popleft timings are machine-dependent; only the ratio matters. After a JSON round trip the tuple comes back as a list, so the equality check prints False.",
          source: "[('a', 3), ('n', 2)]\n[] 2 {'a': [1], 'b': []}\nplain dict KeyError: 'b'\nfallback [] {'b': []}\ndeque([2, 3, 4], maxlen=3)\n2 deque([3, 4], maxlen=3)\nlist.pop(0): 0.316s  deque.popleft(): 0.0013s  (machine dependent)\n{\"id\": 1, \"tags\": [\"a\", \"b\"], \"ok\": true, \"note\": null}\n['a', 'b'] False\nTypeError: Object of type datetime is not JSON serializable\nTypeError: Object of type set is not JSON serializable\n{\"when\": \"2026-01-01 00:00:00\"}\n{\n  \"a\": [\n    1,\n    2\n  ],\n  \"b\": 1\n}\nTypeError: can't compare offset-naive and offset-aware datetimes\n2026-01-01T12:00:00+00:00 | 2026-01-01 12:00:00+02:00\n2026-01-01T12:00:00+00:00 -> 2026-01-01T13:00:00+01:00\n2026-07-01T12:00:00+00:00 -> 2026-07-01T14:00:00+02:00\n2026-01-31 12:00:00+00:00 | tz-aware now ends in +00:00"
        },
        {
          type: "p",
          text: "Time is where the standard library bites hardest. `datetime.now()` returns a **naive** value with no timezone. Compare it with an offset-aware timestamp from an API and you get the TypeError in the output. Even without the error, naive local time is ambiguous around daylight-saving changes. The working rule: keep every timestamp timezone-aware and in UTC inside the program (`datetime.now(timezone.utc)`), store and exchange ISO 8601 strings, and convert to a local zone with `zoneinfo.ZoneInfo` only for display. The output shows the same instant rendering as 13:00 in Berlin in January (+01:00) and 14:00 in July (+02:00)."
        },
        {
          type: "callout",
          tone: "example",
          title: "Worked example: queue cost with numbers",
          text: "The timing line pops 50,000 items from the front of each structure. list.pop(0) shifts every remaining element left, so popping n items costs about n squared over 2 moves: 50,000 x 50,000 / 2 = 1.25 billion element moves. deque.popleft is constant time, so the same job is 50,000 cheap operations. That is why the measured gap on the machine that produced the output is more than two orders of magnitude, and why a queue should be a deque."
        }
      ]
    },
    {
      id: "debugging-tools",
      title: "Debugging tools: pdb, breakpoint() and logging",
      blocks: [
        {
          type: "p",
          text: "There are three ways to find out what a program is doing, and each fits a different moment. `print` is fine for a five-second local check but has no levels, no timestamps, no destination control, and it gets committed by mistake. `breakpoint()` is interactive investigation on your own machine. `logging` is evidence from running systems, where you cannot attach a debugger. The mistake is using the wrong one: a service full of prints, or a breakpoint left in code that ships."
        },
        {
          type: "p",
          text: "`breakpoint()` calls `sys.breakpointhook`, which by default starts `pdb`. The environment variable `PYTHONBREAKPOINT=0` turns every `breakpoint()` call into a no-op, and other values name a different debugger to call (Python docs, `sys.breakpointhook`). The pdb commands worth memorising are small: `n` next line (steps over calls), `s` step into a call, `c` continue, `p expr` print a value, `l` list source, `w` show the stack, `b file:line` set a breakpoint, `q` quit. `python -m pdb script.py` starts a whole script under the debugger."
        },
        {
          type: "p",
          text: "The method for a wrong value with no traceback: reproduce with the exact input, stop on the suspicious line, and print the operands and the intermediate expression. Lab 4 walks it through on a discount function that returns almost the full price."
        },
        {
          type: "p",
          text: "For services, configure logging once at the entry point with `logging.basicConfig` or `dictConfig`: a level read from an environment variable, a format with level, logger name and message, output to stdout so the platform collects it. In each module write `log = logging.getLogger(__name__)`; the Logging HOWTO recommends exactly this because logger names then track the package hierarchy and levels can be tuned per module. Inside an `except` block use `log.exception(...)`, which logs at ERROR level and attaches the traceback. Pass values as arguments (`log.info(\"user %s\", uid)`) rather than building an f-string, because formatting of message arguments is deferred until it cannot be avoided, so a disabled DEBUG call costs almost nothing."
        },
        {
          type: "p",
          text: "Never log secrets, tokens or full personal data. A traceback can contain local variable reprs depending on your tooling, and a log line is copied to systems with wider access than your code. Log identifiers (user id, request id) and let the investigator look up the rest."
        },
        {
          type: "table",
          caption: "Picking the tool. The right column is the question to ask yourself.",
          head: [
            "Tool",
            "Use when",
            "Ask yourself"
          ],
          rows: [
            [
              "print",
              "Throwaway local check",
              "Will I delete this in five minutes"
            ],
            [
              "breakpoint() / pdb",
              "Wrong value, reproducible locally",
              "Can I reproduce this with one input"
            ],
            [
              "logging.debug / info",
              "Events a future reader needs",
              "What would on-call need at 3 a.m."
            ],
            [
              "log.exception",
              "Inside any except block that handles an error",
              "Does this keep the traceback"
            ]
          ]
        },
        {
          type: "callout",
          tone: "practice",
          title: "In practice: day-one logging setup",
          text: "The Python Logging HOWTO's convention is one module-level logger per module named with __name__, and a single configuration point at startup. Reading LOG_LEVEL from the environment lets you raise verbosity on one instance without a deploy, and setting PYTHONBREAKPOINT=0 in production environments means a stray breakpoint() call cannot hang a worker waiting on stdin. Lab 4 shows both on real output."
        }
      ]
    },
    {
      id: "lab-1-traps",
      title: "Lab 1: Pin the aliasing, default-argument, late-binding and scope traps with pytest",
      blocks: [
        {
          type: "callout",
          tone: "practice",
          title: "Lab 1 at a glance",
          text: "Time: 20 to 30 minutes. Prerequisites: Python 3.10 or newer and a shell. Real output below came from Python 3.12.2 and pytest 9.2.0 on macOS; test timings will differ. Nothing here touches the network except pip install pytest."
        },
        {
          type: "p",
          text: "Goal: write one failing test per trap, watch each fail for the exact reason the theory predicts, fix the code, and then break one fix on purpose to see which test notices. You will leave with a small regression suite and a habit: reproduce first, fix second."
        },
        {
          type: "list",
          ordered: true,
          items: [
            "Create the working directory and the shared virtual environment, then install pytest with the interpreter's own pip.",
            "Save traps.py (four buggy functions) and test_traps.py (six tests) exactly as shown.",
            "Run pytest and read the summary: five tests should fail and one should pass.",
            "Run the handler test and the add_tag test alone with --tb=short and match each assertion to a section of this guide.",
            "Replace traps.py with the fixed version and run again: all six pass.",
            "Break it on purpose: swap deepcopy back to dict.copy and see which tests catch it and what the numbers say.",
            "Clean up the lab directory."
          ]
        },
        {
          type: "code",
          lang: "bash",
          caption: "Setup. Creating the venv with python3 -m venv and installing with python -m pip means pytest lands in the interpreter you will run.",
          source: "mkdir -p ~/pylab/lab1 && cd ~/pylab\npython3 -m venv .venv\nsource .venv/bin/activate\npython -m pip install pytest\ncd lab1"
        },
        {
          type: "code",
          lang: "python",
          caption: "traps.py, the buggy version. Four functions, each with a different trap: shallow copy, mutable default, late-bound lambda, assignment making a name local.",
          source: "defaults = {\"retries\": 3, \"hosts\": [\"a\", \"b\"]}\n\n\ndef make_config():\n    cfg = defaults.copy()\n    cfg[\"hosts\"].append(\"c\")\n    return cfg\n\n\ndef add_tag(tag, tags=[]):\n    tags.append(tag)\n    return tags\n\n\ndef make_handlers(names):\n    return {name: (lambda: f\"handling {name}\") for name in names}\n\n\ndef make_counter():\n    count = 0\n\n    def increment():\n        count += 1\n        return count\n\n    return increment"
        },
        {
          type: "code",
          lang: "python",
          caption: "test_traps.py. Each test calls the code the way a real caller would, including calling the handlers after all of them were built.",
          source: "from traps import add_tag, defaults, make_config, make_counter, make_handlers\n\n\ndef test_make_config_leaves_defaults_alone():\n    make_config()\n    make_config()\n    assert defaults[\"hosts\"] == [\"a\", \"b\"]\n\n\ndef test_every_config_gets_exactly_one_extra_host():\n    assert make_config()[\"hosts\"] == [\"a\", \"b\", \"c\"]\n    assert make_config()[\"hosts\"] == [\"a\", \"b\", \"c\"]\n\n\ndef test_add_tag_calls_are_independent():\n    assert add_tag(\"a\") == [\"a\"]\n    assert add_tag(\"b\") == [\"b\"]\n\n\ndef test_add_tag_uses_the_callers_list_when_given():\n    mine = []\n    assert add_tag(\"x\", mine) is mine\n    assert mine == [\"x\"]\n\n\ndef test_each_handler_uses_its_own_name():\n    handlers = make_handlers([\"a\", \"b\"])\n    assert [h() for h in handlers.values()] == [\"handling a\", \"handling b\"]\n\n\ndef test_counter_counts_up():\n    inc = make_counter()\n    assert inc() == 1\n    assert inc() == 2"
        },
        {
          type: "code",
          lang: "bash",
          caption: "Run the suite, with tracebacks off so the summary is easy to read.",
          source: "python -m pytest -q --tb=no"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. Five failures, one pass. test_add_tag_uses_the_callers_list_when_given passes even on the buggy code, which is a useful reminder that a passing test does not prove the other behaviour is right.",
          source: "FFF.FF                                                                   [100%]\n=========================== short test summary info ============================\nFAILED test_traps.py::test_make_config_leaves_defaults_alone - AssertionError...\nFAILED test_traps.py::test_every_config_gets_exactly_one_extra_host - Asserti...\nFAILED test_traps.py::test_add_tag_calls_are_independent - AssertionError: as...\nFAILED test_traps.py::test_each_handler_uses_its_own_name - AssertionError: a...\nFAILED test_traps.py::test_counter_counts_up - UnboundLocalError: cannot acce...\n5 failed, 1 passed in 0.01s"
        },
        {
          type: "code",
          lang: "bash",
          caption: "Look at two failures in detail.",
          source: "python -m pytest -q --tb=short test_traps.py::test_each_handler_uses_its_own_name\npython -m pytest -q --tb=short test_traps.py::test_counter_counts_up"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output for the late-binding test. Both handlers return 'handling b': they read the one shared name, and by the time they run, the comprehension has finished with the value b.",
          source: "F                                                                        [100%]\n=================================== FAILURES ===================================\n_____________________ test_each_handler_uses_its_own_name ______________________\ntest_traps.py:28: in test_each_handler_uses_its_own_name\n    assert [h() for h in handlers.values()] == [\"handling a\", \"handling b\"]\nE   AssertionError: assert ['handling b', 'handling b'] == ['handling a', 'handling b']\nE     \nE     At index 0 diff: 'handling b' != 'handling a'\nE     Use -v to get more diff\n=========================== short test summary info ============================\nFAILED test_traps.py::test_each_handler_uses_its_own_name - AssertionError: a...\n1 failed in 0.02s"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output for the scope test. The UnboundLocalError message and the line `count += 1` are the whole diagnosis: an assignment made count local to increment.",
          source: "F                                                                        [100%]\n=================================== FAILURES ===================================\n____________________________ test_counter_counts_up ____________________________\ntest_traps.py:33: in test_counter_counts_up\n    assert inc() == 1\n           ^^^^^\ntraps.py:23: in increment\n    count += 1\n    ^^^^^\nE   UnboundLocalError: cannot access local variable 'count' where it is not associated with a value\n=========================== short test summary info ============================\nFAILED test_traps.py::test_counter_counts_up - UnboundLocalError: cannot acce...\n1 failed in 0.02s"
        },
        {
          type: "code",
          lang: "python",
          caption: "Replace traps.py with this. deepcopy gives each caller its own nested list; None plus an is-None check builds a fresh list per call; the default argument binds each name at definition time; nonlocal lets the inner function rebind the enclosing variable.",
          source: "import copy\n\ndefaults = {\"retries\": 3, \"hosts\": [\"a\", \"b\"]}\n\n\ndef make_config():\n    cfg = copy.deepcopy(defaults)\n    cfg[\"hosts\"].append(\"c\")\n    return cfg\n\n\ndef add_tag(tag, tags=None):\n    if tags is None:\n        tags = []\n    tags.append(tag)\n    return tags\n\n\ndef make_handlers(names):\n    return {name: (lambda name=name: f\"handling {name}\") for name in names}\n\n\ndef make_counter():\n    count = 0\n\n    def increment():\n        nonlocal count\n        count += 1\n        return count\n\n    return increment"
        },
        {
          type: "code",
          lang: "bash",
          caption: "Run again.",
          source: "python -m pytest -q"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. Six passed.",
          source: "......                                                                   [100%]\n6 passed in 0.01s"
        },
        {
          type: "p",
          text: "**Break it on purpose.** Change one line in traps.py back to the shallow copy: `cfg = defaults.copy()`. Run pytest with --tb=short and read what the failing tests say before reading the next paragraph."
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output with the shallow copy restored. Only the two config tests fail, which tells you the other three fixes are independent. The numbers are the evidence: after two calls the shared defaults hold a, b, c, c; the third call returns five items.",
          source: "FF....                                                                   [100%]\n=================================== FAILURES ===================================\n____________________ test_make_config_leaves_defaults_alone ____________________\ntest_traps.py:7: in test_make_config_leaves_defaults_alone\n    assert defaults[\"hosts\"] == [\"a\", \"b\"]\nE   AssertionError: assert ['a', 'b', 'c', 'c'] == ['a', 'b']\nE     \nE     Left contains 2 more items, first extra item: 'c'\nE     Use -v to get more diff\n________________ test_every_config_gets_exactly_one_extra_host _________________\ntest_traps.py:11: in test_every_config_gets_exactly_one_extra_host\n    assert make_config()[\"hosts\"] == [\"a\", \"b\", \"c\"]\nE   AssertionError: assert ['a', 'b', 'c', 'c', 'c'] == ['a', 'b', 'c']\nE     \nE     Left contains 2 more items, first extra item: 'c'\nE     Use -v to get more diff\n=========================== short test summary info ============================\nFAILED test_traps.py::test_make_config_leaves_defaults_alone - AssertionError...\nFAILED test_traps.py::test_every_config_gets_exactly_one_extra_host - Asserti...\n2 failed, 4 passed in 0.02s"
        },
        {
          type: "p",
          text: "Symptom: the config tests fail while the others pass, and the assertion shows more entries than expected. Cause: dict.copy() is shallow, so the nested hosts list is shared by every copy and by the module-level defaults. Fix: copy.deepcopy, or build the nested list fresh. Restore the deepcopy line before you finish."
        },
        {
          type: "code",
          lang: "bash",
          caption: "Cleanup. This removes only the lab directory; the shared .venv stays for the other labs.",
          source: "deactivate\nrm -r ~/pylab/lab1"
        }
      ]
    },
    {
      id: "lab-2-package-imports",
      title: "Lab 2: A package, an editable install, a circular import and a shadowed module",
      blocks: [
        {
          type: "callout",
          tone: "practice",
          title: "Lab 2 at a glance",
          text: "Time: 25 to 35 minutes. Prerequisites: Python 3.10 or newer, network access for pip, and Lab 1's habits. This lab builds its own venv inside lab2 because it installs the package in editable mode. Real output is from Python 3.12.2 with setuptools build isolation; the pip install step is trimmed to its last line."
        },
        {
          type: "p",
          text: "Goal: build a tiny package named shop, trigger the relative-import error by running a file the wrong way, install the package so imports work from anywhere, then create a circular import and a shadowed standard-library name and diagnose each from the traceback alone."
        },
        {
          type: "list",
          ordered: true,
          items: [
            "Create lab2 with its own venv and install pytest.",
            "Save the three package files and run cli.py two ways: as a script and as a module.",
            "Add pyproject.toml, install in editable mode, and call the console script and an import from another directory.",
            "Add billing.py, customers.py and two tests, run pytest, and read the circular-import error.",
            "Fix the cycle with TYPE_CHECKING and rerun.",
            "Debug this: save a file called random.py, run it, and find the cause from the traceback.",
            "Clean up the lab directory."
          ]
        },
        {
          type: "code",
          lang: "bash",
          caption: "Setup. The package directory shop must contain an __init__.py, which can be empty.",
          source: "mkdir -p ~/pylab/lab2/shop ~/pylab/lab2/tests && cd ~/pylab/lab2\npython3 -m venv .venv\nsource .venv/bin/activate\npython -m pip install pytest\ntouch shop/__init__.py"
        },
        {
          type: "code",
          lang: "python",
          caption: "shop/utils.py: one pure function.",
          source: "def slugify(text: str) -> str:\n    return \"-\".join(text.lower().split())"
        },
        {
          type: "code",
          lang: "python",
          caption: "shop/cli.py. The leading dot in the import means 'from the same package', which is why this file only works when loaded as part of shop.",
          source: "from .utils import slugify\n\n\ndef main() -> int:\n    print(slugify(\"Hello Big World\"))\n    return 0\n\n\nif __name__ == \"__main__\":\n    raise SystemExit(main())"
        },
        {
          type: "code",
          lang: "bash",
          caption: "Run it both ways.",
          source: "python shop/cli.py\npython -m shop.cli"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output (the first command's traceback path is shortened). The script form has no parent package; the module form, run from the project root, finds shop on sys.path because the current directory is first.",
          source: "$ python shop/cli.py\nTraceback (most recent call last):\n  File \"~/pylab/lab2/shop/cli.py\", line 1, in <module>\n    from .utils import slugify\nImportError: attempted relative import with no known parent package\n$ python -m shop.cli\nhello-big-world"
        },
        {
          type: "code",
          lang: "toml",
          caption: "pyproject.toml. The project.scripts table creates a `shop` command that calls shop.cli:main.",
          source: "[project]\nname = \"shop\"\nversion = \"0.1.0\"\nrequires-python = \">=3.10\"\n\n[project.scripts]\nshop = \"shop.cli:main\"\n\n[build-system]\nrequires = [\"setuptools>=68\"]\nbuild-backend = \"setuptools.build_meta\""
        },
        {
          type: "code",
          lang: "bash",
          caption: "Install in editable mode, then prove the import works from a different directory.",
          source: "python -m pip install -e .\nshop\n(cd / && ~/pylab/lab2/.venv/bin/python -c \"import shop; print(shop.__file__)\")"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output of the last line of the install.",
          source: "Successfully installed shop-0.1.0"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. The package resolves to the source tree: editable mode links site-packages to your directory, so edits take effect without reinstalling.",
          source: "~/pylab/lab2/shop/__init__.py"
        },
        {
          type: "p",
          text: "Now create the circular import. Two modules that need each other are the standard way this arises in business code: billing charges a customer, and a customer pays through billing."
        },
        {
          type: "code",
          lang: "python",
          caption: "shop/billing.py (cycle version). It imports Customer at module level, only to use it in a type hint.",
          source: "from shop.customers import Customer\n\n\ndef charge(customer: Customer, cents: int) -> str:\n    return f\"charged {customer.name} {cents} cents\""
        },
        {
          type: "code",
          lang: "python",
          caption: "shop/customers.py. It imports charge at module level and really uses it at call time.",
          source: "from shop.billing import charge\n\n\nclass Customer:\n    def __init__(self, name: str):\n        self.name = name\n\n    def pay(self, cents: int) -> str:\n        return charge(self, cents)"
        },
        {
          type: "code",
          lang: "python",
          caption: "tests/test_imports.py, the CI smoke test. It imports every module under shop with pkgutil and importlib, so a cycle fails here even if no other test touches the module.",
          source: "import importlib\nimport pkgutil\n\nimport shop\n\n\ndef test_every_module_imports():\n    for info in pkgutil.walk_packages(shop.__path__, prefix=\"shop.\"):\n        importlib.import_module(info.name)"
        },
        {
          type: "code",
          lang: "python",
          caption: "tests/test_customers.py, a normal behaviour test.",
          source: "from shop.customers import Customer\n\n\ndef test_pay_charges_the_customer():\n    assert Customer(\"al\").pay(500) == \"charged al 500 cents\""
        },
        {
          type: "code",
          lang: "bash",
          caption: "Run the smoke test on its own, then the whole suite.",
          source: "python -m pytest -q --tb=line tests/test_imports.py\npython -m pytest -q --tb=short"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output for the smoke test. Python names both modules and says most likely due to a circular import. Read the chain: billing wants Customer from customers while customers wants charge from billing.",
          source: "F                                                                        [100%]\n=================================== FAILURES ===================================\nE   ImportError: cannot import name 'charge' from partially initialized module 'shop.billing' (most likely due to a circular import) (~/pylab/lab2/shop/billing.py)\n~/pylab/lab2/shop/customers.py:1: ImportError: cannot import name 'charge' from partially initialized module 'shop.billing' (most likely due to a circular import) (~/pylab/lab2/shop/billing.py)\n=========================== short test summary info ============================\nFAILED tests/test_imports.py::test_every_module_imports - ImportError: cannot...\n1 failed in 0.01s"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output for the full run: collection of tests/test_customers.py fails first, with the same error. A cycle breaks any test that imports either module.",
          source: "\n==================================== ERRORS ====================================\n___________________ ERROR collecting tests/test_customers.py ___________________\nImportError while importing test module '~/pylab/lab2/tests/test_customers.py'.\nHint: make sure your test modules/packages have valid Python names.\nTraceback:\n/Library/Frameworks/Python.framework/Versions/3.12/lib/python3.12/importlib/__init__.py:90: in import_module\n    return _bootstrap._gcd_import(name[level:], package, level)\n           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^\ntests/test_customers.py:1: in <module>\n    from shop.customers import Customer\nshop/customers.py:1: in <module>\n    from shop.billing import charge\nshop/billing.py:1: in <module>\n    from shop.customers import Customer\nE   ImportError: cannot import name 'Customer' from partially initialized module 'shop.customers' (most likely due to a circular import) (~/pylab/lab2/shop/customers.py)\n=========================== short test summary info ============================\nERROR tests/test_customers.py\n!!!!!!!!!!!!!!!!!!!! Interrupted: 1 error during collection !!!!!!!!!!!!!!!!!!!!\n1 error in 0.12s"
        },
        {
          type: "p",
          text: "Which import is the real dependency. customers genuinely calls charge at runtime. billing only needs Customer for a type annotation. So the arrow that must go is the one used only by the type checker: put it under TYPE_CHECKING and turn annotations into strings with `from __future__ import annotations`."
        },
        {
          type: "code",
          lang: "python",
          caption: "Replace shop/billing.py with this. At runtime the import line never executes, so the cycle is gone; a type checker still sees it.",
          source: "from __future__ import annotations\n\nfrom typing import TYPE_CHECKING\n\nif TYPE_CHECKING:\n    from shop.customers import Customer\n\n\ndef charge(customer: Customer, cents: int) -> str:\n    return f\"charged {customer.name} {cents} cents\""
        },
        {
          type: "code",
          lang: "bash",
          caption: "Rerun.",
          source: "python -m pytest -q"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. Both tests pass.",
          source: "..                                                                       [100%]\n2 passed in 0.01s"
        },
        {
          type: "p",
          text: "**Debug this.** Save the file below as random.py in lab2 and run it. The goal is to find the cause using only the traceback."
        },
        {
          type: "code",
          lang: "python",
          caption: "random.py, a file named after a standard-library module. The script imports random and calls randint.",
          source: "import random\n\nprint(random.randint(1, 6))"
        },
        {
          type: "code",
          lang: "bash",
          caption: "Run it, then ask Python to import random from the same directory.",
          source: "python random.py\npython -c \"import random; print(random.__file__)\""
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output for the first command. The first traceback line names ~/pylab/lab2/random.py as the file being imported by itself, and the error says the module is partially initialized: Python found your file, not the standard library, because the script's directory comes first on sys.path.",
          source: "Traceback (most recent call last):\n  File \"~/pylab/lab2/random.py\", line 1, in <module>\n    import random\n  File \"~/pylab/lab2/random.py\", line 3, in <module>\n    print(random.randint(1, 6))\n          ^^^^^^^^^^^^^^\nAttributeError: partially initialized module 'random' has no attribute 'randint' (most likely due to a circular import)"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output for the second command. Even a one-liner picks up the local file, because with -c the current directory is first on sys.path. Fix: rename the file to anything that is not a standard-library name.",
          source: "Traceback (most recent call last):\n  File \"<string>\", line 1, in <module>\n  File \"~/pylab/lab2/random.py\", line 3, in <module>\n    print(random.randint(1, 6))\n          ^^^^^^^^^^^^^^\nAttributeError: partially initialized module 'random' has no attribute 'randint' (most likely due to a circular import)"
        },
        {
          type: "code",
          lang: "bash",
          caption: "Cleanup.",
          source: "mv random.py dice.py\npython dice.py\ndeactivate\nrm -r ~/pylab/lab2"
        }
      ]
    },
    {
      id: "lab-3-importer",
      title: "Lab 3: A CSV importer that survives odd encodings and naive timestamps",
      blocks: [
        {
          type: "callout",
          tone: "practice",
          title: "Lab 3 at a glance",
          text: "Time: 20 to 30 minutes. Prerequisites: the ~/pylab/.venv from the modules section with pytest installed. Real output is from Python 3.12.2 and pytest 9.2.0; the pytest assertion diff markers are trimmed from the break-it output."
        },
        {
          type: "p",
          text: "Goal: write a loader for a customer CSV that arrives in Latin-1 with a mix of naive and offset timestamps, make the encoding and timezone policy explicit in code, and prove both with tests. Then remove the timezone handling and read the failures."
        },
        {
          type: "list",
          ordered: true,
          items: [
            "Create lab3 and activate the shared venv.",
            "Save importer.py and test_importer.py.",
            "Run pytest: six tests pass.",
            "Run the JSON export and look at the output timestamps.",
            "Break it on purpose: replace parse_timestamp with a version that returns the parsed value unchanged, rerun, and read three different failures.",
            "Restore the correct function and rerun.",
            "Clean up the lab directory."
          ]
        },
        {
          type: "code",
          lang: "bash",
          caption: "Setup.",
          source: "mkdir -p ~/pylab/lab3 && cd ~/pylab/lab3\nsource ../.venv/bin/activate"
        },
        {
          type: "code",
          lang: "python",
          caption: "importer.py. Policy decisions are visible in code: encoding is a parameter with a stated default, a timestamp with no offset is read as UTC, and everything leaves parse_timestamp as aware UTC. newline='' is what the csv module asks for when opening files.",
          source: "import csv\nimport json\nfrom dataclasses import dataclass\nfrom datetime import datetime, timedelta, timezone\nfrom pathlib import Path\n\n\n@dataclass(frozen=True)\nclass Customer:\n    name: str\n    signed_up: datetime\n\n\ndef parse_timestamp(raw: str) -> datetime:\n    \"\"\"Return an aware UTC datetime; a timestamp with no offset is read as UTC.\"\"\"\n    parsed = datetime.fromisoformat(raw)\n    if parsed.tzinfo is None:\n        return parsed.replace(tzinfo=timezone.utc)\n    return parsed.astimezone(timezone.utc)\n\n\ndef load_customers(path: Path, encoding: str = \"utf-8\") -> list[Customer]:\n    with path.open(encoding=encoding, newline=\"\") as f:\n        return [Customer(row[\"name\"], parse_timestamp(row[\"signed_up\"])) for row in csv.DictReader(f)]\n\n\ndef recent(customers: list[Customer], now: datetime, days: int = 30) -> list[Customer]:\n    cutoff = now - timedelta(days=days)\n    return [c for c in customers if c.signed_up >= cutoff]\n\n\ndef to_json(customers: list[Customer]) -> str:\n    rows = [{\"name\": c.name, \"signed_up\": c.signed_up.isoformat()} for c in customers]\n    return json.dumps(rows, ensure_ascii=False, indent=2)"
        },
        {
          type: "code",
          lang: "python",
          caption: "test_importer.py. The fixture writes bytes with latin-1, which is what a spreadsheet export often is. Each test pins one decision.",
          source: "import json\nfrom datetime import datetime, timezone\n\nimport pytest\n\nfrom importer import load_customers, parse_timestamp, recent, to_json\n\nCSV = \"name,signed_up\\nJosé,2026-01-05T10:00:00\\nAnna,2026-01-20T09:30:00+02:00\\n\"\nNOW = datetime(2026, 2, 1, tzinfo=timezone.utc)\n\n\n@pytest.fixture\ndef latin1_file(tmp_path):\n    path = tmp_path / \"customers.csv\"\n    path.write_bytes(CSV.encode(\"latin-1\"))\n    return path\n\n\ndef test_default_encoding_rejects_latin1(latin1_file):\n    with pytest.raises(UnicodeDecodeError):\n        load_customers(latin1_file)\n\n\ndef test_explicit_encoding_reads_the_names(latin1_file):\n    names = [c.name for c in load_customers(latin1_file, encoding=\"latin-1\")]\n    assert names == [\"José\", \"Anna\"]\n\n\ndef test_every_timestamp_is_aware_utc(latin1_file):\n    for c in load_customers(latin1_file, encoding=\"latin-1\"):\n        assert c.signed_up.utcoffset().total_seconds() == 0\n\n\ndef test_offsets_are_converted_not_dropped():\n    assert parse_timestamp(\"2026-01-20T09:30:00+02:00\") == datetime(2026, 1, 20, 7, 30, tzinfo=timezone.utc)\n\n\ndef test_recent_window(latin1_file):\n    customers = load_customers(latin1_file, encoding=\"latin-1\")\n    assert [c.name for c in recent(customers, NOW, days=30)] == [\"José\", \"Anna\"]\n    assert [c.name for c in recent(customers, NOW, days=15)] == [\"Anna\"]\n\n\ndef test_json_round_trip_keeps_accents(latin1_file):\n    text = to_json(load_customers(latin1_file, encoding=\"latin-1\"))\n    assert \"José\" in text\n    assert json.loads(text)[1][\"signed_up\"] == \"2026-01-20T07:30:00+00:00\""
        },
        {
          type: "code",
          lang: "bash",
          caption: "Run the tests.",
          source: "python -m pytest -q"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. Six passed. test_default_encoding_rejects_latin1 passing means the loader fails loudly, not quietly, on the wrong encoding.",
          source: "......                                                                   [100%]\n6 passed in 0.03s"
        },
        {
          type: "code",
          lang: "python",
          caption: "peek.py: write the same Latin-1 file to a temporary directory and print the JSON export.",
          source: "from pathlib import Path\nfrom importer import load_customers, to_json\nimport tempfile\np = Path(tempfile.mkdtemp()) / \"c.csv\"\np.write_bytes(\"name,signed_up\\nJosé,2026-01-05T10:00:00\\nAnna,2026-01-20T09:30:00+02:00\\n\".encode(\"latin-1\"))\nprint(to_json(load_customers(p, encoding=\"latin-1\")))"
        },
        {
          type: "code",
          lang: "bash",
          caption: "Run it.",
          source: "python peek.py"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. The offset timestamp was converted (09:30 at +02:00 became 07:30 at +00:00), the naive one was labelled UTC, and the accented name survived because ensure_ascii=False keeps it as a character.",
          source: "[\n  {\n    \"name\": \"José\",\n    \"signed_up\": \"2026-01-05T10:00:00+00:00\"\n  },\n  {\n    \"name\": \"Anna\",\n    \"signed_up\": \"2026-01-20T07:30:00+00:00\"\n  }\n]"
        },
        {
          type: "p",
          text: "**Break it on purpose.** Replace the body of parse_timestamp so it returns the parsed value unchanged:"
        },
        {
          type: "code",
          lang: "python",
          caption: "The broken parse_timestamp. Everything else stays the same.",
          source: "def parse_timestamp(raw: str) -> datetime:\n    \"\"\"Return an aware UTC datetime; a timestamp with no offset is read as UTC.\"\"\"\n    return datetime.fromisoformat(raw)"
        },
        {
          type: "code",
          lang: "bash",
          caption: "Rerun.",
          source: "python -m pytest -q --tb=short"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output, trimmed. Three tests fail for three different symptoms of one root cause: an AttributeError because utcoffset() is None on a naive value, a TypeError comparing naive and aware datetimes, and a JSON string that kept +02:00.",
          source: "..F.FF                                                                   [100%]\n=================================== FAILURES ===================================\n______________________ test_every_timestamp_is_aware_utc _______________________\ntest_importer.py:31: in test_every_timestamp_is_aware_utc\n    assert c.signed_up.utcoffset().total_seconds() == 0\n           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^\nE   AttributeError: 'NoneType' object has no attribute 'total_seconds'\n______________________________ test_recent_window ______________________________\ntest_importer.py:40: in test_recent_window\n    assert [c.name for c in recent(customers, NOW, days=30)] == [\"José\", \"Anna\"]\n                            ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^\nimporter.py:26: in recent\n    return [c for c in customers if c.signed_up >= cutoff]\n                                    ^^^^^^^^^^^^^^^^^^^^^\nE   TypeError: can't compare offset-naive and offset-aware datetimes\n______________________ test_json_round_trip_keeps_accents ______________________\ntest_importer.py:47: in test_json_round_trip_keeps_accents\n    assert json.loads(text)[1][\"signed_up\"] == \"2026-01-20T07:30:00+00:00\"\nE   AssertionError: assert '2026-01-20T09:30:00+02:00' == '2026-01-20T07:30:00+00:00'\nE     \nE     - 2026-01-20T07:30:00+00:00\nE     + 2026-01-20T09:30:00+02:00\n=========================== short test summary info ============================\nFAILED test_importer.py::test_every_timestamp_is_aware_utc - AttributeError: ...\nFAILED test_importer.py::test_recent_window - TypeError: can't compare offset...\nFAILED test_importer.py::test_json_round_trip_keeps_accents - AssertionError:...\n3 failed, 3 passed in 0.06s"
        },
        {
          type: "p",
          text: "Walk it from symptom to cause. `'NoneType' object has no attribute 'total_seconds'` means utcoffset() returned None, which is how a naive datetime reports itself. The TypeError names the same mix in plain words. The assertion diff shows the offset was not normalised. All three point at the single function that creates the values, so the fix belongs there, not in each caller. Restore the correct function and rerun to see six passes."
        },
        {
          type: "code",
          lang: "bash",
          caption: "Cleanup.",
          source: "deactivate\nrm -r ~/pylab/lab3"
        }
      ]
    },
    {
      id: "lab-4-pdb-logging",
      title: "Lab 4: Find a wrong number with pdb, then log the failure so on-call can see it",
      blocks: [
        {
          type: "callout",
          tone: "practice",
          title: "Lab 4 at a glance",
          text: "Time: 20 to 30 minutes. Prerequisites: the ~/pylab/.venv from the modules section. The pdb session is scripted through stdin so the transcript is reproducible; you can type the same commands at the (Pdb) prompt instead. Output is from Python 3.12.2."
        },
        {
          type: "p",
          text: "Goal: a discount function returns almost the full price and raises no error. Reproduce it, stop inside the function with pdb, find the unit mismatch, fix the API so it cannot recur, then compare a logging call that loses the traceback with one that keeps it."
        },
        {
          type: "list",
          ordered: true,
          items: [
            "Create lab4, activate the venv and save pricing.py and checkout.py (the buggy versions).",
            "Run checkout.py and compare the result with the expected 60.0.",
            "Start it under pdb, set a breakpoint inside apply_discount, continue, and print price, pct and the intermediate expression.",
            "Fix the function with a keyword-only percent parameter and range check, add tests, run them.",
            "Save sync.py and run it at INFO and DEBUG levels; compare log.error with log.exception.",
            "Run a script containing breakpoint() normally and with PYTHONBREAKPOINT=0.",
            "Clean up the lab directory."
          ]
        },
        {
          type: "code",
          lang: "bash",
          caption: "Setup.",
          source: "mkdir -p ~/pylab/lab4 && cd ~/pylab/lab4\nsource ../.venv/bin/activate"
        },
        {
          type: "code",
          lang: "python",
          caption: "pricing.py, the buggy version. The formula divides by 100, so pct is expected to be a percentage such as 25.",
          source: "def apply_discount(price, pct):\n    return price - price * pct / 100"
        },
        {
          type: "code",
          lang: "python",
          caption: "checkout.py. The caller passes 0.25, meaning a quarter, because the author thought in fractions.",
          source: "from pricing import apply_discount\n\ntotal = apply_discount(80, 0.25)\nprint(f\"total: {total}\")"
        },
        {
          type: "code",
          lang: "bash",
          caption: "Run it. A quarter off 80 should be 60.0.",
          source: "python checkout.py"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output. 79.8 is the right answer to the wrong question: 0.25 percent off. No exception, so there is nothing to read; you must look at values.",
          source: "total: 79.8"
        },
        {
          type: "code",
          lang: "bash",
          caption: "Run the script under pdb with commands fed through stdin. b sets a breakpoint, c continues, p prints, q quits.",
          source: "printf 'b pricing.py:2\\nc\\np price\\np pct\\np price * pct / 100\\nq\\n' | python -m pdb checkout.py"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output with paths shortened. price is 80, pct is 0.25, and price * pct / 100 is 0.2, so the discount is two tenths of a unit. The formula is fine; the unit of pct is the bug.",
          source: "> ~/pylab/lab4/checkout.py(1)<module>()\n-> from pricing import apply_discount\n(Pdb) Breakpoint 1 at ~/pylab/lab4/pricing.py:2\n(Pdb) > ~/pylab/lab4/pricing.py(2)apply_discount()\n-> return price - price * pct / 100\n(Pdb) 80\n(Pdb) 0.25\n(Pdb) 0.2\n(Pdb)"
        },
        {
          type: "p",
          text: "The root cause is an ambiguous contract: a number called pct can mean 25 or 0.25. Fix the interface so the ambiguity cannot compile into a wrong answer. Make the parameter keyword-only and name it percent, so every call site says what it means, and reject values outside 0 to 100."
        },
        {
          type: "code",
          lang: "python",
          caption: "pricing.py, fixed. The star makes percent keyword-only, and the range check turns a unit error such as 250 into an immediate ValueError.",
          source: "def apply_discount(price: float, *, percent: float) -> float:\n    if not 0 <= percent <= 100:\n        raise ValueError(f\"percent must be between 0 and 100, got {percent}\")\n    return price - price * percent / 100"
        },
        {
          type: "code",
          lang: "python",
          caption: "checkout.py, fixed. The call now reads percent=25.",
          source: "from pricing import apply_discount\n\ntotal = apply_discount(80, percent=25)\nprint(f\"total: {total}\")"
        },
        {
          type: "code",
          lang: "python",
          caption: "test_pricing.py. The first test is the regression for the bug report; the others pin the new contract.",
          source: "import pytest\n\nfrom pricing import apply_discount\n\n\ndef test_quarter_off_eighty_is_sixty():\n    assert apply_discount(80, percent=25) == 60.0\n\n\ndef test_percent_is_keyword_only():\n    with pytest.raises(TypeError):\n        apply_discount(80, 25)\n\n\n@pytest.mark.parametrize(\"bad\", [-1, 100.5, 250])\ndef test_out_of_range_percent_is_rejected(bad):\n    with pytest.raises(ValueError, match=\"between 0 and 100\"):\n        apply_discount(80, percent=bad)"
        },
        {
          type: "code",
          lang: "bash",
          caption: "Run both.",
          source: "python checkout.py\npython -m pytest -q"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output of checkout.py.",
          source: "total: 60.0"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output of pytest. Five passed (three parametrised cases plus two).",
          source: ".....                                                                    [100%]\n5 passed in 0.01s"
        },
        {
          type: "p",
          text: "Now the production side. In a running service you cannot attach pdb, so the log line must carry the evidence. The script below defines one handler that logs with an f-string and `log.error`, and one that uses `log.exception`, plus an object whose __str__ announces when it is formatted."
        },
        {
          type: "code",
          lang: "python",
          caption: "sync.py. The Expensive class prints to stderr whenever its string form is built, which shows whether a log call formats its arguments.",
          source: "import logging\nimport os\nimport sys\n\nlogging.basicConfig(\n    level=os.environ.get(\"LOG_LEVEL\", \"INFO\"),\n    format=\"%(levelname)s %(name)s %(message)s\",\n)\nlog = logging.getLogger(\"sync\")\n\n\nclass FakeClient:\n    id = \"c-42\"\n\n    def push(self):\n        raise TimeoutError(\"timed out after 5s\")\n\n\nclass Expensive:\n    def __str__(self):\n        print(\"  (formatting happened)\", file=sys.stderr)\n        return \"payload\"\n\n\ndef sync_bad(client):\n    try:\n        client.push()\n    except Exception as exc:\n        log.error(f\"sync failed: {exc}\")\n\n\ndef sync_good(client):\n    try:\n        client.push()\n    except Exception:\n        log.exception(\"sync failed for client %s\", client.id)\n\n\nlog.debug(\"payload=%s\", Expensive())\nlog.info(\"starting\")\nsync_bad(FakeClient())\nsync_good(FakeClient())"
        },
        {
          type: "code",
          lang: "bash",
          caption: "Run at INFO, then at DEBUG (first five lines).",
          source: "LOG_LEVEL=INFO python sync.py\nLOG_LEVEL=DEBUG python sync.py 2>&1 | head -5"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output at INFO, paths shortened. The sync_bad line carries only the message text; the sync_good line carries the traceback with the exact raise site. Neither formatted the Expensive object, because the DEBUG call was skipped.",
          source: "INFO sync starting\nERROR sync sync failed: timed out after 5s\nERROR sync sync failed for client c-42\nTraceback (most recent call last):\n  File \"~/pylab/lab4/sync.py\", line 34, in sync_good\n    client.push()\n  File \"~/pylab/lab4/sync.py\", line 16, in push\n    raise TimeoutError(\"timed out after 5s\")\nTimeoutError: timed out after 5s"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output at DEBUG. Now the formatting happens, and only now. This is the cost saving of passing arguments instead of building an f-string.",
          source: "  (formatting happened)\nDEBUG sync payload=payload\nINFO sync starting\nERROR sync sync failed: timed out after 5s\nERROR sync sync failed for client c-42"
        },
        {
          type: "p",
          text: "**Debug this.** One more difference to see. A breakpoint() left in the code stops the process and waits for input, which in a container with no terminal means the process sits waiting for input on stdin. Save bp.py and run it with and without the environment variable."
        },
        {
          type: "code",
          lang: "python",
          caption: "bp.py: a breakpoint() between a calculation and a print.",
          source: "total = 2 + 2\nbreakpoint()\nprint(\"finished with\", total)"
        },
        {
          type: "code",
          lang: "bash",
          caption: "Run both ways. Input is piped so the session ends by itself.",
          source: "printf 'p total\\nc\\n' | python bp.py\nprintf 'p total\\nc\\n' | PYTHONBREAKPOINT=0 python bp.py"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output of the normal run. pdb stopped at line 3, printed 4 and then continued.",
          source: "> ~/pylab/lab4/bp.py(3)<module>()\n-> print(\"finished with\", total)\n(Pdb) 4\n(Pdb) finished with 4"
        },
        {
          type: "code",
          lang: "text",
          caption: "Real output with PYTHONBREAKPOINT=0. The breakpoint call did nothing and the program just finished.",
          source: "finished with 4"
        },
        {
          type: "code",
          lang: "bash",
          caption: "Cleanup.",
          source: "deactivate\nrm -r ~/pylab/lab4"
        }
      ]
    },
    {
      id: "field-troubleshooting",
      title: "Field troubleshooting: five failures you will actually meet",
      blocks: [
        {
          type: "p",
          text: "Each scenario below follows the same shape: the symptom, the first three commands, what each output tells you, the root cause, the fix, and how to prevent a repeat. The outputs referred to are the ones you produced in the labs."
        },
        {
          type: "callout",
          tone: "example",
          title: "Scenario 1: pip install succeeded, but ModuleNotFoundError",
          text: "Symptom: a new hire runs pip install requests, sees Successfully installed, then python app.py raises ModuleNotFoundError. First commands: (1) which -a python pip lists every candidate on PATH; two different directories means two installs. (2) python -c \"import sys; print(sys.executable)\" shows the interpreter that actually runs your code. (3) python -m pip --version shows which environment that interpreter's pip belongs to. If (3) and the pip from (1) disagree, you have found it: the package went to one environment and the script runs in another. Root cause: bare pip and bare python belong to different installs, often a system pip with a venv python, or an IDE using a third one. Fix: activate one project venv and install with python -m pip install. Prevention: one .venv per project, requirements file in version control, and the editor pointed at that interpreter. The transcript in the modules section shows exactly this split."
        },
        {
          type: "callout",
          tone: "example",
          title: "Scenario 2: tags from one request show up on the next",
          text: "Symptom: users report that labels from someone else's request appear on theirs, and there is no global variable in the handler. First commands: (1) grep -rn \"=\\[\\]\\|={}\" --include=*.py on the codebase for mutable defaults, or run ruff check --select B006. (2) In a REPL, print handler.__defaults__ for the suspect function and see whether the list already holds earlier requests' data. (3) Call the function twice with no second argument in a test. A non-empty default in step 2 is direct proof. Root cause: the default list is built once when def runs and shared by every call that omits the argument. Fix: tags=None with if tags is None inside the body. Prevention: B006 in CI, and a two-call regression test like Lab 1's. A restart hides the bug briefly because the default is rebuilt at import, which is why it looks intermittent."
        },
        {
          type: "callout",
          tone: "example",
          title: "Scenario 3: every callback does the same thing",
          text: "Symptom: buttons, routes or jobs registered in a loop all act on the last item. First commands: (1) print the closure cells: callbacks[0].__closure__[0].cell_contents and compare the cell objects with is; one shared cell is the diagnosis. (2) Call the handlers after the loop in a small test; testing inside the loop passes and misses it. (3) ruff check --select B023 to find every function defined in a loop that uses the loop variable. Root cause: closures capture the variable, and the loop variable ends at its last value. Fix: bind at definition time with a factory function, functools.partial or a default argument. Prevention: B023 in CI and the post-loop test."
        },
        {
          type: "callout",
          tone: "example",
          title: "Scenario 4: UnicodeDecodeError on a customer's file",
          text: "Symptom: the importer works on your files and crashes on one customer's export with invalid continuation byte at some position. First commands: (1) file -I customers.csv, or head -c 64 customers.csv | xxd, to see raw bytes. (2) Check the byte named in the message: 0xe9 alone between ASCII letters is e-acute in Latin-1 or cp1252. (3) Ask the sender what produced it, since a spreadsheet export on Windows often defaults to cp1252. Root cause: the file is not UTF-8 and the code assumed it was. Fix: read with the real encoding, or require UTF-8 in the upload contract and reject others with a clear message. Do not paper over it with errors='ignore': the files_demo output shows it silently deletes the letter. Prevention: make encoding an explicit parameter, test with a non-UTF-8 fixture as Lab 3 does."
        },
        {
          type: "callout",
          tone: "example",
          title: "Scenario 5: on-call sees 'sync failed: timed out' and nothing else",
          text: "Symptom: the alert text has a message and no stack trace, so nobody can tell which call timed out. First commands: (1) grep the logging calls inside except blocks for log.error with an f-string of the exception. (2) Check how the service configures logging at startup: level, format and destination. (3) Reproduce with a fake client that raises, as Lab 4's sync.py does, and compare output. Root cause: log.error with formatted text records the message only. Fix: log.exception(\"sync failed for client %s\", client.id) inside the handler, then re-raise if the caller needs to know. Prevention: a lint or review rule that except blocks either re-raise or call log.exception, ids in every message, and never secrets."
        },
        {
          type: "p",
          text: "Scope and next steps. This guide covers the Python a backend engineer reaches for in the first year: the object model, scope, functions, iteration, errors, classes, packaging basics, files, the standard library and debugging. It does not cover concurrency (threading, asyncio, multiprocessing and the GIL), type hints beyond the occasional annotation, packaging and publishing to PyPI, or performance profiling. The language reference and the standard library documentation in the sources list are the next stop; read the data model chapter once you are comfortable with the class section here."
        }
      ]
    }
  ],
  sources: [
    {
      title: "Python Programming FAQ",
      url: "https://docs.python.org/3/faq/programming.html",
      note: "Source for the statement that default values are created once at definition time, the None-default recommendation, and the explanation and default-argument fix for lambdas defined in a loop."
    },
    {
      title: "Python Language Reference: Execution model (naming and binding)",
      url: "https://docs.python.org/3/reference/executionmodel.html",
      note: "States that a name bound anywhere in a block is local to the block, defines UnboundLocalError as a NameError subclass, and describes global and nonlocal."
    },
    {
      title: "venv: creation of virtual environments",
      url: "https://docs.python.org/3/library/venv.html",
      note: "Describes pyvenv.cfg, environments as disposable and not movable or copyable, and that activation is optional because the interpreter can be called by path."
    },
    {
      title: "PEP 668: Marking Python base environments as externally managed",
      url: "https://peps.python.org/pep-0668/",
      note: "Defines the EXTERNALLY-MANAGED marker file and pip behaviour outside a virtual environment. The PEP is marked historical; the living spec is the PyPA Externally Managed Environments page, which was not opened."
    },
    {
      title: "PEP 686: Make UTF-8 mode default",
      url: "https://peps.python.org/pep-0686/",
      note: "Status Final; UTF-8 mode becomes the default from Python 3.15, which is why older versions still depend on the platform encoding."
    },
    {
      title: "Logging HOWTO",
      url: "https://docs.python.org/3/howto/logging.html",
      note: "Source for the getLogger(__name__) convention, Logger.exception behaviour and deferred formatting of message arguments."
    },
    {
      title: "sys.breakpointhook and PYTHONBREAKPOINT",
      url: "https://docs.python.org/3/library/sys.html#sys.breakpointhook",
      note: "Documents that breakpoint() calls pdb by default and that PYTHONBREAKPOINT=0 makes it a no-op."
    },
    {
      title: "The Python 2.3 Method Resolution Order",
      url: "https://docs.python.org/3/howto/mro.html",
      note: "Confirms Python uses the C3 linearisation introduced in 2.3 and still used in Python 3."
    },
    {
      title: "Google Python Style Guide",
      url: "https://google.github.io/styleguide/pyguide.html",
      note: "Rules on mutable default arguments, catch-all except clauses and mutable global state. Only the first 100,000 characters of the page were read."
    },
    {
      title: "Ruff rule B006: mutable-parameter-default",
      url: "https://docs.astral.sh/ruff/rules/mutable-parameter-default/",
      note: "Flags mutable objects used as parameter defaults; derived from flake8-bugbear."
    },
    {
      title: "Ruff rule B023: function-uses-loop-variable",
      url: "https://docs.astral.sh/ruff/rules/function-uses-loop-variable/",
      note: "Flags functions that use a loop variable they do not bind; derived from flake8-bugbear."
    },
    {
      title: "Ruff rule A005: stdlib-module-shadowing",
      url: "https://docs.astral.sh/ruff/rules/stdlib-module-shadowing/",
      note: "Flags module names that match standard-library modules, such as a top-level random.py; derived from flake8-builtins."
    }
  ]
}
