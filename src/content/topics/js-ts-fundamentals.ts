import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'js-ts-fundamentals',
  number: 31,
  title: 'JavaScript & TypeScript fundamentals',
  tier: 'Tier 7 · Language & framework fundamentals',
  emoji: '📜',
  blurb: 'Scope, this, closures, promises, the event loop, modules, and runtime bugs.',
  chains: [
    // ───────────────────────── 1. Values and types ─────────────────────────
    {
      id: 'jst-types',
      title: 'Values, types, null and undefined',
      level: 'warmup',
      setup:
        "A screening call for a full-stack role. The interviewer opens with the basics of the type system, because a surprising number of production bugs start with a wrong assumption about what a value is.",
      steps: [
        {
          id: 'jst-types-1',
          kind: 'open',
          interviewer:
            "Explain the difference between primitives and objects in JavaScript. What are the primitive types, and how does assignment behave differently for each?",
          modelAnswer:
            "JavaScript has seven primitive types: string, number, boolean, null, undefined, symbol and bigint. Primitives are immutable and compared by value. Everything else is an object: plain objects, arrays, functions, Dates, Maps. Objects are held by reference, so two variables can point at the same object, and equality compares identity, not contents.\n\nThe practical consequence is assignment. `let b = a` with a number copies the value, so changing b never touches a. With an object it copies the reference, so `b.count++` is visible through a. The same goes for passing arguments to functions: a function can mutate an object you pass in, but it cannot reassign your variable.\n\nA string looks like it has methods and properties because the engine temporarily wraps it, but the string itself is never mutated: `s.toUpperCase()` returns a new string.\n\nIn practice I treat state as immutable where I can, and I copy before mutating anything I received from a caller. That is the single habit that prevents most aliasing bugs.",
          keyPoints: [
            'Lists the seven primitives',
            'Primitives are immutable and compared by value',
            'Objects, arrays and functions are references compared by identity',
            'Assignment and argument passing copy the reference, so mutation is shared',
            'Strings never mutate; methods return new strings',
          ],
          code: {
            lang: 'typescript',
            caption: 'Value copy versus reference copy.',
            source:
              "let a = 1\nlet b = a\nb++\nconsole.log(a, b) // 1 2\n\nconst x = { count: 1 }\nconst y = x\ny.count++\nconsole.log(x.count) // 2, same object\nconsole.log({} === {}) // false, different identities",
          },
        },
        {
          id: 'jst-types-2',
          kind: 'mcq',
          bridge: "Good. Now let's see whether typeof's quirks are in your muscle memory.",
          interviewer: 'What does this print?',
          code: {
            lang: 'typescript',
            source:
              "console.log(typeof null, typeof undefined, typeof [], typeof function () {}, typeof NaN)",
          },
          options: [
            {
              text: 'null undefined array function NaN',
              why: 'typeof returns a fixed set of strings and never returns null, array or NaN. This guess assumes it reports the value itself.',
            },
            {
              text: 'object undefined object function number',
              why: "Correct. typeof null is 'object' (a historical bug that can't be fixed), arrays are objects, functions report 'function', and NaN is a number.",
            },
            {
              text: 'null undefined object function number',
              why: "typeof null is 'object', not 'null'. Checking null requires value === null.",
            },
            {
              text: 'object undefined array object number',
              why: "Arrays report 'object', so use Array.isArray. Functions do get their own 'function' result even though they are objects.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'jst-types-3',
          kind: 'oneword',
          bridge: 'Right. One more typeof detail, because it comes up when checking for optional globals.',
          interviewer:
            "What string does `typeof someUndeclaredVariable` return when the identifier was never declared anywhere? (It does not throw.)",
          accepted: ['undefined', "'undefined'"],
          explanation:
            "typeof is the one operator that can safely touch an undeclared identifier: it returns the string 'undefined' instead of throwing a ReferenceError. That is why feature checks like typeof window !== 'undefined' work in code that also runs on the server. Reading the bare identifier would throw.",
        },
        {
          id: 'jst-types-4',
          kind: 'code-fill',
          bridge: 'Good. Last one: the two checks people get wrong most often in code review.',
          interviewer:
            'Fill in the blanks: one helper that is true for both null and undefined, and one that reliably detects NaN.',
          lang: 'typescript',
          template:
            "const isMissing = (v: unknown) => v ___ null\nconst isNotANumber = (v: unknown) => Number.___(v)",
          blanks: [['=='], ['isNaN']],
          explanation:
            "v == null is the one idiomatic use of loose equality: it is true for null and undefined and nothing else (not 0, '' or false). NaN is the only value not equal to itself, so v === NaN is always false. Number.isNaN(v) is true only for the actual NaN value, while the global isNaN() coerces its argument first and says isNaN('abc') is true.",
        },
      ],
      takeaway:
        "Know the seven primitives, that objects are shared by reference, that typeof null is 'object', and that v == null is the safe check for 'missing'. Use Number.isNaN, never === NaN.",
    },

    // ───────────────────────── 2. Debug: == coercion ─────────────────────────
    {
      id: 'jst-debug-coercion',
      title: 'Debug: the == coercion and truthiness bug',
      level: 'warmup',
      setup:
        "A stock-adjustment form works for every quantity except zero, and a pricing helper flags free items that are not free. You are handed the handler and asked to find the cause.",
      steps: [
        {
          id: 'jst-debug-coercion-1',
          kind: 'open',
          interviewer:
            "Support says that adjusting stock by 0 returns 'quantity required', even though the form shows 0. Here is the handler. What does it tell you, and what is your first move?",
          modelAnswer:
            "The check `if (!qty)` asks whether the value is falsy, not whether it is missing. The falsy values are false, 0, -0, 0n, an empty string, null, undefined and NaN. So a legitimate 0 takes the error path, and so would an empty string from a blank input. The message says 'required' but the code tests 'truthy'.\n\nMy first move is to reproduce with the exact payload: in the Network tab I check the request body to see whether quantity is the number 0 or the string '0', because those behave differently. Then I print `typeof qty` and the value in a quick log or breakpoint. A string '0' is truthy, so the number 0 is what trips it.\n\nThe fix is to test for what I actually mean: `qty === undefined || qty === null`, or `qty == null`, and then validate that it is a finite number with `Number.isFinite`. I'd also add test cases for 0, an empty string, NaN and null, because those are the boundary values that this class of bug lives on.",
          keyPoints: [
            'Identifies truthiness as the cause: 0 is falsy',
            'Lists the falsy values',
            'Checks the real payload and typeof before assuming',
            "Distinguishes number 0 from string '0'",
            'Fixes with an explicit missing check plus Number.isFinite',
          ],
          code: {
            lang: 'typescript',
            caption: 'The handler that rejects zero.',
            source:
              "app.post('/stock/adjust', (req, res) => {\n  const qty = req.body.quantity\n  if (!qty) return res.status(400).json({ error: 'quantity required' })\n  stock.apply(req.body.sku, qty)\n  res.sendStatus(204)\n})",
          },
        },
        {
          id: 'jst-debug-coercion-2',
          kind: 'mcq',
          bridge: "Right. While you're in there, the pricing helper uses loose equality. Predict what it does.",
          interviewer: 'What does this print?',
          code: {
            lang: 'typescript',
            source:
              "console.log(0 == '', '0' == '', 0 == '0', [] == false, null == 0)",
          },
          options: [
            {
              text: 'false false false false false',
              why: "This is what === would give for mixed types. Loose equality converts operands, so several of these are true.",
            },
            {
              text: 'true true true true true',
              why: "'0' == '' compares two strings with no conversion, so it is false. And null only loosely equals undefined (and itself), so null == 0 is false.",
            },
            {
              text: 'true false true true false',
              why: "Correct. 0 == '' converts '' to 0 (true). '0' == '' compares two different strings (false). 0 == '0' converts to 0 (true). [] becomes '' then 0, and false becomes 0 (true). null == 0 is false by a special rule.",
            },
            {
              text: 'true false true false false',
              why: '[] == false is true: both sides go through ToPrimitive and ToNumber, giving 0 == 0. An empty array is truthy on its own, which is what makes this pair so confusing.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'jst-debug-coercion-3',
          kind: 'code-bug',
          bridge: 'Exactly, which is why 0 slips through. Now find the line in the pricing helper that causes the false positives.',
          interviewer: 'Items priced 0 are being reported as having a missing price. Click the line with the bug.',
          code: {
            lang: 'typescript',
            source:
              "function hasMissingPrice(price: number | string) {\n  return price == ''\n}\n\nhasMissingPrice(0) // true, but 0 is a valid price",
          },
          bugLines: [2],
          explanation:
            "Loose equality converts the empty string to the number 0, so 0 == '' is true and a valid price of 0 is reported as missing. The root cause is relying on implicit coercion between types. Use strict equality, which never converts: price === ''.",
          fixedSource:
            "function hasMissingPrice(price: number | string) {\n  return price === ''\n}",
        },
        {
          id: 'jst-debug-coercion-4',
          kind: 'open',
          bridge: 'Good diagnosis. Both bugs shipped, so what stops the next one?',
          interviewer:
            'What would you put in place so this class of bug is caught before production?',
          modelAnswer:
            "I'd work at three layers. First the linter: turn on ESLint's `eqeqeq` rule, with the null exception so `== null` stays allowed, and `@typescript-eslint/strict-boolean-expressions` for code where a number or string is used directly in a condition. That flags `if (!qty)` on a number.\n\nSecond, validate at the boundary. The request body is untrusted, so I'd parse it with a schema, for example Zod, that says quantity is a number and rejects strings, instead of hand-rolled truthiness checks. After that the rest of the code works with a typed, validated value.\n\nThird, tests on boundary values. For any function taking a number or string, I add a table test with 0, -0, an empty string, '0', NaN, null and undefined, and assert on each. Those values are where truthiness and coercion differ from intuition.\n\nI'd also mention that `NaN === NaN` is false, so a NaN produced by bad parsing slips past equality checks entirely; `Number.isNaN` or `Number.isFinite` is the right test.",
          keyPoints: [
            'ESLint eqeqeq rule with a null exception',
            'Strict boolean expression lint for numbers and strings in conditions',
            'Schema validation at the request boundary',
            'Table tests with 0, empty string, NaN, null, undefined',
            'Number.isNaN or Number.isFinite instead of equality for NaN',
          ],
          code: {
            lang: 'typescript',
            caption: 'Validate at the boundary instead of testing truthiness.',
            source:
              "import { z } from 'zod'\n\nconst Adjust = z.object({\n  sku: z.string().min(1),\n  quantity: z.number().int(),\n})\n\napp.post('/stock/adjust', (req, res) => {\n  const parsed = Adjust.safeParse(req.body)\n  if (!parsed.success) return res.status(400).json(parsed.error.flatten())\n  stock.apply(parsed.data.sku, parsed.data.quantity)\n  res.sendStatus(204)\n})",
          },
        },
      ],
      takeaway:
        "Truthiness is not presence. Test for what you mean (=== undefined, == null, Number.isFinite), validate input at the boundary, and test the values 0, '', NaN and null on every function that takes user input.",
    },

    // ───────────────────────── 3. Scope, hoisting, closures ─────────────────────────
    {
      id: 'jst-scope-closures',
      title: 'var, let, const, hoisting and closures',
      level: 'warmup',
      setup:
        "The interviewer moves to scope. This is the question that separates people who memorised 'use const' from people who know why.",
      steps: [
        {
          id: 'jst-scope-closures-1',
          kind: 'open',
          interviewer:
            "What are the differences between var, let and const? Include hoisting and the temporal dead zone.",
          modelAnswer:
            "`var` is function-scoped, `let` and `const` are block-scoped. All three declarations are hoisted, meaning the engine knows about them before running the code, but they are initialised differently. A `var` is initialised to undefined at the top of its function, so reading it early gives undefined. A `let` or `const` is hoisted but left uninitialised until execution reaches the declaration. Touching it in that window, the temporal dead zone, throws a ReferenceError. That is actually a feature: it turns a silent undefined into a loud failure.\n\n`const` prevents reassignment of the binding, not mutation of the value. A const object or array can still be changed.\n\nFunction declarations are hoisted with their body, so you can call them before they appear. Function expressions assigned to a variable follow the variable's rules.\n\nMy rule: `const` by default, `let` when I must reassign, and never `var` in new code. Block scope means a variable cannot leak out of an if or a loop, which removes a whole category of bugs.",
          keyPoints: [
            'var is function-scoped; let and const are block-scoped',
            'var hoists as undefined; let and const sit in the TDZ until declared',
            'TDZ access throws ReferenceError',
            'const freezes the binding, not the object',
            'Function declarations hoist whole; expressions follow variable rules',
          ],
          code: {
            lang: 'typescript',
            caption: 'Hoisting versus the temporal dead zone.',
            source:
              "console.log(a) // undefined\nvar a = 1\n\nconsole.log(b) // ReferenceError: Cannot access 'b' before initialization\nlet b = 2\n\nconst list = [1]\nlist.push(2) // fine, the value is mutable\n// list = [] // TypeError: assignment to constant variable",
          },
        },
        {
          id: 'jst-scope-closures-2',
          kind: 'mcq',
          bridge: "Good. Now the classic that tests whether you understand closures over a shared binding.",
          interviewer: 'What does this print?',
          code: {
            lang: 'typescript',
            source:
              "for (var i = 0; i < 3; i++) {\n  setTimeout(() => console.log(i), 0)\n}",
          },
          options: [
            {
              text: '0 1 2',
              why: "That would be the result with let. With var there is a single function-scoped i shared by all three callbacks.",
            },
            {
              text: '3 3 3',
              why: 'Correct. The callbacks run after the loop finished, when the one shared i is 3. Each callback closes over the same variable, not over a copy of its value.',
            },
            {
              text: '2 2 2',
              why: 'The loop condition fails when i reaches 3, and the increment already happened, so the final value is 3, not 2.',
            },
            {
              text: 'undefined undefined undefined',
              why: "i is hoisted and initialised to 0 before the loop, and it is never undefined by the time the callbacks run.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'jst-scope-closures-3',
          kind: 'code-fill',
          bridge: 'Right. Fix it with a single keyword.',
          interviewer: 'Fill in the blank so the loop prints 0 1 2.',
          lang: 'typescript',
          template:
            "for (___ i = 0; i < 3; i++) {\n  setTimeout(() => console.log(i), 0)\n}",
          blanks: [['let']],
          explanation:
            "A let in a for-loop header creates a fresh binding for each iteration, so each callback closes over its own i. const would throw on the i++ step. The older fix was an IIFE or passing i as an argument to setTimeout to capture the value.",
        },
        {
          id: 'jst-scope-closures-4',
          kind: 'oneword',
          bridge: 'Good. Back to the dead zone: name the error.',
          interviewer:
            'What is the name of the error thrown when you read a let variable inside its temporal dead zone?',
          accepted: ['ReferenceError', 'Reference Error'],
          explanation:
            "It is a ReferenceError with the message 'Cannot access x before initialization'. TypeError is a different case, for example reassigning a const or calling something that is not a function.",
        },
        {
          id: 'jst-scope-closures-5',
          kind: 'open',
          bridge: "Good. You've used the word closure a few times, so define it properly.",
          interviewer:
            'What is a closure, and where do you use one deliberately? Is there any way it can hurt you?',
          modelAnswer:
            "A closure is a function bundled with the variables of the scope where it was created. It keeps access to those variables even after the outer function has returned. The engine keeps that scope alive for as long as the inner function is reachable.\n\nI use closures on purpose for private state, for factories, and for configuring behaviour. A counter factory returns functions that share a hidden variable that nothing else can touch. Debounce and memoize are the same idea: a timer id or a cache lives in the closure. In React, every render's handlers close over that render's props and state, which explains stale-closure bugs.\n\nThe risks are memory and staleness. A long-lived closure, such as an event listener that is never removed, keeps everything it references alive, including big objects you forgot were in scope. That is a classic leak. And a closure sees the variable, not a snapshot, so a shared `var` in a loop gives the bug we just saw.\n\nI'd remove listeners on teardown, keep closed-over data small, and use `let` or `const` per iteration.",
          keyPoints: [
            'Function plus the scope it was created in',
            'Variables stay alive while the function is reachable',
            'Private state, factories, debounce and memoize',
            'Captures the variable, not a snapshot of its value',
            'Leaks from listeners or caches that are never released',
          ],
          code: {
            lang: 'typescript',
            caption: 'Private state via a closure.',
            source:
              "function makeCounter() {\n  let count = 0\n  return {\n    inc: () => ++count,\n    get: () => count,\n  }\n}\n\nconst c = makeCounter()\nc.inc()\nc.inc()\nconsole.log(c.get()) // 2, and count is unreachable from outside",
          },
        },
      ],
      takeaway:
        "var is function-scoped and hoists as undefined; let and const are block-scoped with a TDZ. Closures capture variables, not values, which is the root of both the loop bug and stale callbacks.",
    },

    // ───────────────────────── 4. this ─────────────────────────
    {
      id: 'jst-this',
      title: 'How this is decided: call, apply, bind and arrows',
      level: 'core',
      setup:
        "The interviewer wants to know whether you can predict `this` from reading the call site, since that is the only place it is decided.",
      steps: [
        {
          id: 'jst-this-1',
          kind: 'open',
          interviewer:
            "How does JavaScript decide what `this` is inside a function? Cover call, apply, bind, and arrow functions.",
          modelAnswer:
            "For a normal function, `this` is decided by how it is called, not where it is defined. If I call `obj.method()`, `this` is obj. If I call a plain `fn()`, `this` is undefined in strict mode, which includes modules and class bodies, and the global object in sloppy mode. With `new`, `this` is the freshly created object.\n\n`call` and `apply` invoke the function immediately with an explicit `this`; call takes arguments one by one, apply takes an array. `bind` returns a new function with `this` permanently fixed. A bound function ignores a later call or apply, which is why bind wins.\n\nArrow functions have no `this` of their own. They capture it lexically from the surrounding scope, and neither bind nor call can change it. That makes arrows ideal for callbacks inside methods, and wrong for object methods or prototype methods where I want `this` to be the receiver.\n\nThe mistake to avoid is extracting a method: `const f = obj.method; f()` loses the receiver.",
          keyPoints: [
            'this is set by the call site for ordinary functions',
            'Plain call gives undefined in strict mode',
            'call and apply invoke now; bind returns a new fixed function',
            'Arrow functions take this lexically and cannot be rebound',
            'Extracting a method loses the receiver',
          ],
          code: {
            lang: 'typescript',
            caption: 'Same function, different receivers.',
            source:
              "'use strict'\nconst user = {\n  name: 'Ada',\n  greet() {\n    return 'hi ' + this.name\n  },\n}\n\nuser.greet() // hi Ada, receiver is user\nuser.greet.call({ name: 'Bob' }) // hi Bob\nconst loose = user.greet\n// loose() // TypeError: Cannot read properties of undefined (reading 'name')",
          },
        },
        {
          id: 'jst-this-2',
          kind: 'mcq',
          bridge: "Good. Let's see whether you know which rule wins when two apply.",
          interviewer: 'What does this print (in strict mode)?',
          code: {
            lang: 'typescript',
            source:
              "'use strict'\nconst user = { name: 'Ada', greet() { return 'hi ' + this.name } }\nconsole.log(\n  user.greet(),\n  user.greet.call({ name: 'Bob' }),\n  user.greet.bind(user).call({ name: 'Cy' })\n)",
          },
          options: [
            {
              text: 'hi Ada hi Bob hi Cy',
              why: 'A bound function ignores later call and apply, so the last one cannot become Cy.',
            },
            {
              text: 'hi Ada hi Bob hi Ada',
              why: 'Correct. A normal method call uses the receiver, call overrides it, and bind fixes this to user permanently so the later call is ignored.',
            },
            {
              text: 'hi Ada hi undefined hi Ada',
              why: 'call passes the explicit object, so this.name is Bob. undefined would appear only if this were an object without a name property.',
            },
            {
              text: 'It throws a TypeError',
              why: "None of the three calls loses its receiver. A TypeError would come from calling a detached method such as const f = user.greet; f().",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'jst-this-3',
          kind: 'code-fill',
          bridge: 'Good. Now write them yourself.',
          interviewer:
            'Fill in the blanks: call Math.max with an array of arguments, and create a function that always has user as its receiver.',
          lang: 'typescript',
          template:
            "const nums = [4, 9, 2]\nconst biggest = Math.max.___(null, nums)\nconst bound = user.greet.___(user)",
          blanks: [['apply'], ['bind']],
          explanation:
            "apply takes the arguments as an array, so Math.max.apply(null, nums) is 9. Modern code usually writes Math.max(...nums) instead. bind returns a new function whose this is fixed to user, which is how you pass a method as a callback without losing the receiver.",
        },
        {
          id: 'jst-this-4',
          kind: 'open',
          bridge: "In a class, there's a popular alternative to bind. Compare them.",
          interviewer:
            'In a class, you can write a handler as a normal method or as an arrow function class field. What are the trade-offs?',
          modelAnswer:
            "A normal method lives once on the prototype and is shared by all instances. It is cheap, it can be overridden and called with `super.method()`, and it is easy to spy on in tests. The cost is that `this` depends on the call site, so passing it as a callback loses the receiver.\n\nAn arrow function class field, `handle = () => {...}`, is created per instance in the constructor, and it captures `this` lexically as the instance. Passing it around is safe, which is why it is common for event handlers in React class components.\n\nThe trade-offs are memory and flexibility. Each instance gets its own function object, which only matters with thousands of instances. It is not on the prototype, so subclasses cannot reach it through `super.handle`, and mocking it on the prototype does not work.\n\nMy recommendation: use normal methods by default, and use an arrow field only for members that are actually passed as callbacks. Alternatively bind once in the constructor, or wrap at the call site with `(e) => this.handle(e)`. And I'd turn on the `unbound-method` lint rule to catch the mistake.",
          keyPoints: [
            'Method is shared on the prototype; arrow field is per instance',
            'Arrow field captures this lexically, safe as a callback',
            'Arrow fields cannot be called via super or mocked on the prototype',
            'Alternatives: bind in the constructor or wrap at the call site',
            'Lint rule for unbound methods',
          ],
          code: {
            lang: 'typescript',
            caption: 'Method versus arrow field.',
            source:
              "class Toggle {\n  on = false\n\n  flip() {\n    this.on = !this.on\n  }\n\n  handleClick = () => {\n    this.flip()\n  }\n}\n\nconst t = new Toggle()\nconst cb = t.handleClick\ncb() // works, this is t\nt.on // true",
          },
        },
      ],
      takeaway:
        "this is decided at the call site: receiver, new, call/apply, or bind. Arrows capture it lexically and cannot be rebound. Extracting a method from its object is the classic way to lose it.",
    },

    // ───────────────────────── 5. Debug: this lost ─────────────────────────
    {
      id: 'jst-debug-this',
      title: 'Debug: this is undefined inside a callback',
      level: 'core',
      setup:
        "An analytics module worked in unit tests and crashes the first time it flushes real events. You get the stack trace from the logs.",
      steps: [
        {
          id: 'jst-debug-this-1',
          kind: 'mcq',
          interviewer:
            "Here is the error from the log. What does it tell you about the cause?",
          code: {
            lang: 'text',
            caption: 'Production log.',
            source:
              "TypeError: Cannot read properties of undefined (reading 'events')\n    at track (/app/src/analytics.js:4:10)\n    at Array.forEach (<anonymous>)\n    at Analytics.flush (/app/src/analytics.js:8:10)",
          },
          options: [
            {
              text: 'The events array was never initialised on the instance',
              why: 'If this.events were undefined the message would read reading push of undefined with a different property. Here the thing being read from is undefined, and events is the property being read.',
            },
            {
              text: 'track ran with this set to undefined, because it was passed to forEach as a bare function',
              why: "Correct. The failing read is this.events inside track, and the frame shows forEach calling it directly. forEach calls the callback without a receiver, and class bodies are strict, so this is undefined.",
            },
            {
              text: 'forEach is not supported on the list because it is not an array',
              why: 'If list were not an array the error would be about forEach not being a function, thrown in flush, not inside track.',
            },
            {
              text: 'A race condition: flush ran before the constructor finished',
              why: 'JavaScript runs a constructor to completion on one thread before any other code can use the instance. The stack shows a synchronous call chain, not a race.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'jst-debug-this-2',
          kind: 'oneword',
          bridge: "Right. You want to fix it without rewriting the class. Which Function method returns a copy with a fixed this?",
          interviewer:
            'Name the Function.prototype method that returns a new function with this permanently set.',
          accepted: ['bind', '.bind', 'Function.prototype.bind'],
          explanation:
            "bind creates a new function whose this is fixed, so this.track.bind(this) can be passed to forEach safely. The alternatives are an arrow wrapper, (e) => this.track(e), or passing this as forEach's optional second argument (thisArg).",
        },
        {
          id: 'jst-debug-this-3',
          kind: 'code-bug',
          bridge: 'Good. Here is the same mistake in another class. Find the line.',
          interviewer: 'Cart.addAll throws on the first item. Click the buggy line.',
          code: {
            lang: 'typescript',
            source:
              "class Cart {\n  items: string[] = []\n  add(item: string) { this.items.push(item) }\n  addAll(list: string[]) {\n    list.forEach(this.add)\n  }\n}",
          },
          bugLines: [5],
          explanation:
            "this.add is read off the instance and handed to forEach as a bare function, so the receiver is lost. forEach calls it with this undefined and this.items throws. The root cause is that method references do not carry their object. Wrap it: list.forEach((item) => this.add(item)), or use a for...of loop.",
          fixedSource:
            "class Cart {\n  items: string[] = []\n  add(item: string) { this.items.push(item) }\n  addAll(list: string[]) {\n    list.forEach((item) => this.add(item))\n  }\n}",
        },
        {
          id: 'jst-debug-this-4',
          kind: 'open',
          bridge: 'Fixed. How do you stop this from coming back?',
          interviewer:
            'The unit tests passed before the bug shipped. What test and tooling changes would you make?',
          modelAnswer:
            "The tests passed because they probably called `analytics.track(event)` directly, where the receiver is intact. The bug only appears when the method is passed around, so I'd write a test that goes through the real path: construct the object, call `flush` with a non-empty list, and assert on the resulting state. That test fails with the exact TypeError before the fix.\n\nFor tooling, I'd enable `@typescript-eslint/unbound-method`, which flags references to class methods that are used without being called, and that would have caught `forEach(this.add)` at lint time. With TypeScript I can also declare an explicit `this` parameter on a method, `add(this: Cart, item: string)`, so passing it bare to `forEach` becomes a compile error, and `noImplicitThis` inside `strict` keeps loose `this` usage honest.\n\nFor the code itself, I prefer wrapping in an arrow at the call site, or using for...of, because it is obvious to the next reader. When I do need a stable function reference, such as removing an event listener later, I'd bind once in the constructor and keep the reference.\n\nFinally I'd add a regression test with a comment pointing at the incident, so nobody 'simplifies' the arrow wrapper away.",
          keyPoints: [
            'Test through the real call path, not a direct method call',
            'Regression test that fails before the fix',
            'unbound-method ESLint rule',
            'Arrow wrapper or for...of at the call site',
            'Bind once in the constructor when a stable reference is needed',
          ],
          code: {
            lang: 'typescript',
            caption: 'A regression test that exercises the detached path.',
            source:
              "import { expect, it } from 'vitest'\n\nit('flush tracks every event', () => {\n  const a = new Analytics()\n  a.flush([{ name: 'open' }, { name: 'click' }])\n  expect(a.events).toHaveLength(2)\n})",
          },
        },
      ],
      takeaway:
        "When a method works when called directly but throws when passed as a callback, suspect a lost this. Wrap it in an arrow or bind it, test the real call path, and lint for unbound methods.",
    },

    // ───────────────────────── 6. Debug: undefined property read ─────────────────────────
    {
      id: 'jst-debug-undefined',
      title: 'Debug: Cannot read properties of undefined',
      level: 'core',
      setup:
        "The front-end error tracker shows a spike of TypeErrors on the profile page after a backend change. You need to find the cause from the browser.",
      steps: [
        {
          id: 'jst-debug-undefined-1',
          kind: 'open',
          interviewer:
            "The error is TypeError: Cannot read properties of undefined (reading 'city'), and it points at this function. How do you read that message, and what is your plan to find the root cause?",
          modelAnswer:
            "The message names the property being read, 'city', and says the thing I was reading it from is undefined. So the problem is one step earlier: `user.address` was undefined, not the city. Reading 'city' of null gives a similar message saying null.\n\nMy plan is evidence first. In the browser I open the Network tab, find the profile request, and look at the actual JSON response: is `address` missing, null, or renamed after the backend change? That tells me whether it is a contract change or only some accounts, like new users with no address. Then I open the Console, and if the stack is minified I need source maps to see the original file and line.\n\nTo confirm I reproduce with that payload and set a breakpoint or add a `debugger;` statement before the read to inspect the value.\n\nThe fix depends on the answer. If an absent address is legitimate, I handle it explicitly with optional chaining and a default. If the contract was broken, I raise it with the backend, and I validate the response at the boundary so the failure is reported there with a clear message rather than three layers deeper.",
          keyPoints: [
            "The value before '.city' is undefined, not city itself",
            'Network tab to inspect the real response payload',
            'Source maps to turn minified frames into real lines',
            'debugger statement or breakpoint to inspect the value',
            'Decide: legitimate absence versus broken contract',
          ],
          code: {
            lang: 'typescript',
            caption: 'The failing function.',
            source:
              "function formatLocation(user: { address: { city: string } }) {\n  return user.address.city.toUpperCase()\n}",
          },
        },
        {
          id: 'jst-debug-undefined-2',
          kind: 'mcq',
          bridge: "Good. The stack trace in the error tracker looks like the one below, which is useless. What fixes that?",
          interviewer:
            'The Console and the tracker show frames only in the minified bundle. What gives you the original file and line?',
          code: {
            lang: 'text',
            source:
              "TypeError: Cannot read properties of undefined (reading 'city')\n    at a (main.3f9a1c.js:1:20345)\n    at Array.map (<anonymous>)\n    at s (main.3f9a1c.js:1:20990)",
          },
          options: [
            {
              text: 'Emit source maps in the build and let DevTools or the error tracker load them',
              why: "Correct. A source map maps minified positions back to original files, names and lines. DevTools loads it automatically if it is reachable, and trackers accept uploaded maps so you need not serve them publicly.",
            },
            {
              text: 'Wrap the function in a try/catch and log the error',
              why: 'The error object would still carry the same minified stack. Catching does not recover names or lines.',
            },
            {
              text: 'Turn off strict mode so the error is not thrown',
              why: 'This error occurs in strict and sloppy mode alike, and hiding it would just move the failure later.',
            },
            {
              text: 'Refresh the page and look at the Network tab',
              why: 'The Network tab shows the data and requests, which is useful for the payload, but it does not translate stack frames to source lines.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'jst-debug-undefined-3',
          kind: 'code-fill',
          bridge: 'Right. The backend says address is legitimately absent for new users. Write the safe version.',
          interviewer:
            'Fill in the blanks so it returns the upper-cased city, or the string Unknown when anything is missing.',
          lang: 'typescript',
          template:
            "function formatLocation(user: { address?: { city?: string } }) {\n  return user.address___city___toUpperCase() ___ 'Unknown'\n}",
          blanks: [['?.'], ['?.'], ['??']],
          explanation:
            "Optional chaining (?.) short-circuits to undefined when the left side is null or undefined, instead of throwing. The nullish coalescing operator (??) supplies the default only for null and undefined. Unlike ||, it does not replace valid falsy values such as 0 or an empty string.",
        },
        {
          id: 'jst-debug-undefined-4',
          kind: 'mcq',
          bridge: "Good. The backend also sends nulls, so check your defaults. What happens here?",
          interviewer: 'What does this print?',
          code: {
            lang: 'typescript',
            source:
              "const { retries = 3, label = 'none' } = { retries: null, label: undefined }\nconsole.log(retries, label)",
          },
          options: [
            {
              text: '3 none',
              why: 'Destructuring defaults apply only to undefined. null is a real value, so it is kept.',
            },
            {
              text: 'null none',
              why: "Correct. retries is null, which is not undefined, so the default is skipped. label is undefined, so it gets 'none'. Use ?? afterwards if null should also fall back.",
            },
            {
              text: 'null undefined',
              why: "An explicit undefined property triggers the default, so label becomes 'none'.",
            },
            {
              text: 'It throws a TypeError',
              why: 'Destructuring an object literal with null property values is fine. It would throw only if the source itself were null or undefined.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'jst-debug-undefined-5',
          kind: 'open',
          bridge: "Good. Last: how do you stop it reaching users next time?",
          interviewer:
            'What would you do so a backend contract change is caught before users see a crash?',
          modelAnswer:
            "I'd validate responses at the boundary. The data from `fetch` is typed `any` at runtime, and a TypeScript interface is erased when the code compiles, so it cannot protect me. I'd parse the response with a Zod schema right where it arrives. If address is optional I model it as optional; if the backend breaks the contract, the schema fails with a clear message that names the field, and I report that to the error tracker with the endpoint.\n\nIn the UI I'd add an error boundary around the page so one bad widget degrades into a fallback rather than a blank screen.\n\nFor the pipeline, I'd keep source maps uploaded to the error tracker on each release, so every stack trace is readable. And I'd add a contract test, or a typed client generated from the OpenAPI spec, so a backend rename fails CI instead of production.\n\nI'd also turn on `strictNullChecks` through `strict` and `noUncheckedIndexedAccess`, so the compiler forces me to handle the possibly undefined values I can see, and runtime validation handles the ones I cannot.",
          keyPoints: [
            'Runtime schema validation where data enters',
            'Types are erased, so interfaces do not protect against bad payloads',
            'Error boundary to contain the failure',
            'Upload source maps per release',
            'Contract tests or generated clients; strictNullChecks',
          ],
          code: {
            lang: 'typescript',
            caption: 'Validate the response where it arrives.',
            source:
              "import { z } from 'zod'\n\nconst Profile = z.object({\n  name: z.string(),\n  address: z.object({ city: z.string() }).nullable().optional(),\n})\n\nexport async function getProfile(id: string) {\n  const res = await fetch('/api/profile/' + id)\n  if (!res.ok) throw new Error('profile request failed: ' + res.status)\n  return Profile.parse(await res.json())\n}",
          },
        },
      ],
      takeaway:
        "Read the message literally: the value before the dot is undefined. Inspect the real payload in the Network tab, use source maps for minified stacks, handle absence with ?. and ??, and validate at the boundary.",
    },

    // ───────────────────────── 7. Prototypes and classes ─────────────────────────
    {
      id: 'jst-prototypes-classes',
      title: 'Prototypes and classes',
      level: 'deep',
      setup:
        "The interviewer asks how objects get their behaviour, and checks whether you know what the class keyword actually does.",
      steps: [
        {
          id: 'jst-prototypes-classes-1',
          kind: 'open',
          interviewer:
            "How does property lookup work in JavaScript, and how is a class related to a prototype?",
          modelAnswer:
            "Every object has an internal link to another object, its prototype. When I read `obj.x`, the engine checks obj's own properties first, then follows the link to the prototype, then that object's prototype, up to `Object.prototype` and finally null. That is the prototype chain. Writing a property always creates or updates an own property on the object itself and does not modify the prototype.\n\nA constructor function has a `prototype` property. When I call it with `new`, the new object's internal link is set to that prototype. Methods defined on `Fn.prototype` are shared by every instance.\n\nA `class` is mostly syntax over that mechanism. Methods are put on `Class.prototype`, `extends` wires up the chain between two prototypes, and `super` calls up that chain. The differences are real, though: class bodies are strict, class constructors cannot be called without `new`, methods are non-enumerable, and classes support private fields with `#`.\n\nIn practice I use classes when I need instances with shared methods and identity, and plain functions and objects otherwise. I avoid deep inheritance and prefer composition.",
          keyPoints: [
            'Lookup walks own properties then the prototype chain',
            'Writes create own properties, not prototype changes',
            'new links the instance to Constructor.prototype',
            'class is syntax over prototypes, with real differences',
            'Prefer composition over deep inheritance',
          ],
          code: {
            lang: 'typescript',
            caption: 'The same thing two ways.',
            source:
              "function Dog(name) { this.name = name }\nDog.prototype.speak = function () { return this.name + ' barks' }\n\nclass Cat {\n  constructor(name) { this.name = name }\n  speak() { return this.name + ' meows' }\n}\n\nconsole.log(Object.getPrototypeOf(new Cat('Tom')) === Cat.prototype) // true",
          },
        },
        {
          id: 'jst-prototypes-classes-2',
          kind: 'mcq',
          bridge: "Good. Let's test that with output.",
          interviewer: 'What does this print?',
          code: {
            lang: 'typescript',
            source:
              "function Dog(name) { this.name = name }\nDog.prototype.speak = function () { return this.name + ' barks' }\nconst d = new Dog('Rex')\nconsole.log(\n  d.speak(),\n  d.hasOwnProperty('speak'),\n  Object.getPrototypeOf(d) === Dog.prototype,\n  d.constructor === Dog\n)",
          },
          options: [
            {
              text: 'Rex barks true true true',
              why: 'speak is defined on Dog.prototype, not on the instance, so hasOwnProperty is false.',
            },
            {
              text: 'Rex barks false true true',
              why: "Correct. speak is inherited, so it is not an own property. The instance's prototype is Dog.prototype, and d.constructor resolves through the prototype to Dog.",
            },
            {
              text: 'Rex barks false false true',
              why: "new sets the instance's prototype to Dog.prototype, so that comparison is true.",
            },
            {
              text: 'Rex barks false true false',
              why: "Dog.prototype.constructor points back to Dog by default, so d.constructor === Dog is true. It would be false only if the prototype object had been replaced.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'jst-prototypes-classes-3',
          kind: 'code-bug',
          bridge: 'Good. Now a bug that people hit the first time they write extends.',
          interviewer: 'Creating a User throws a ReferenceError. Click the buggy line.',
          code: {
            lang: 'typescript',
            source:
              "class Base {\n  constructor(id) { this.id = id }\n}\n\nclass User extends Base {\n  constructor(id, name) {\n    this.name = name\n    super(id)\n  }\n}\n\nnew User(1, 'Ada')",
          },
          bugLines: [7],
          explanation:
            "In a derived class, this does not exist until super() has returned, because the parent constructor is what creates the object. Touching this first throws a ReferenceError: Must call super constructor in derived class before accessing this. Call super(id) as the first statement, then assign this.name.",
          fixedSource:
            "class User extends Base {\n  constructor(id, name) {\n    super(id)\n    this.name = name\n  }\n}",
        },
        {
          id: 'jst-prototypes-classes-4',
          kind: 'code-fill',
          bridge: 'Right. Last, modern encapsulation.',
          interviewer: 'Fill in the blanks to make count a truly private field.',
          lang: 'typescript',
          template:
            "class Counter {\n  ___count = 0\n  inc() { this.___count++ }\n  get value() { return this.#count }\n}",
          blanks: [['#'], ['#']],
          explanation:
            "A name starting with # declares a private field that only code inside the class body can access. Outside access is a syntax error, not just a convention. This differs from TypeScript's private keyword, which is erased at compile time and does not stop a runtime read.",
        },
      ],
      takeaway:
        "Lookup walks the prototype chain; class is syntax over it with stricter rules. In derived classes call super() before this, and use # for real privacy.",
    },

    // ───────────────────────── 8. Arrays and copying ─────────────────────────
    {
      id: 'jst-arrays-copying',
      title: 'Array methods, sort pitfalls and copying objects',
      level: 'core',
      setup:
        "The interviewer moves to everyday data wrangling, where most state bugs come from mutation and shallow copies.",
      steps: [
        {
          id: 'jst-arrays-copying-1',
          kind: 'mcq',
          interviewer: 'What does this print?',
          code: {
            lang: 'typescript',
            source: "console.log([10, 9, 1, 100].sort())",
          },
          options: [
            {
              text: '[ 1, 9, 10, 100 ]',
              why: 'That is numeric order. Without a comparator, sort converts elements to strings and compares them.',
            },
            {
              text: '[ 100, 10, 9, 1 ]',
              why: 'That is descending numeric order. The default sort is ascending, but by string comparison.',
            },
            {
              text: '[ 1, 10, 100, 9 ]',
              why: "Correct. The elements compare as the strings '10', '9', '1', '100', which sort lexicographically: '1' < '10' < '100' < '9'.",
            },
            {
              text: '[ 10, 9, 1, 100 ]',
              why: 'sort works in place and does reorder the array. The unchanged order is not the result.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'jst-arrays-copying-2',
          kind: 'open',
          bridge: "Right, the classic. Let's widen it to the whole toolbox.",
          interviewer:
            "Walk me through map, filter, reduce, find, some and every, and which array methods mutate the original.",
          modelAnswer:
            "`map` returns a new array of the same length with each element transformed. `filter` returns a new array of the elements that pass a test. `find` returns the first matching element or undefined, `some` returns true if any element matches, and `every` returns true if all do, and both short-circuit. `reduce` folds the array into one value and I always pass an initial value, because without it an empty array throws and the first element becomes the accumulator.\n\nMutation is where people get caught. `push`, `pop`, `shift`, `unshift`, `splice`, `sort` and `reverse` all change the array in place. `map`, `filter`, `slice`, `concat` and spread return new arrays. Node 20 and modern browsers also have `toSorted`, `toReversed` and `toSpliced`, which are the non-mutating versions.\n\nFor sorting numbers I always pass a comparator, `(a, b) => a - b`, because the default converts to strings. And before sorting state, for instance in React, I copy first with `[...items].sort(...)` or use `toSorted`, otherwise I mutate state in place.\n\nMy rule: pure methods for derived data, and mutate only an array I created myself.",
          keyPoints: [
            'map, filter and find/some/every semantics',
            'Pass an initial value to reduce',
            'Mutating: push, pop, shift, splice, sort, reverse',
            'Non-mutating: slice, concat, spread, toSorted, toReversed',
            'Comparator needed for numeric sort; copy before sorting state',
          ],
          code: {
            lang: 'typescript',
            caption: 'Derived data without mutation.',
            source:
              "const orders = [\n  { id: 1, total: 30, paid: true },\n  { id: 2, total: 12, paid: false },\n  { id: 3, total: 50, paid: true },\n]\n\nconst paidTotal = orders\n  .filter((o) => o.paid)\n  .reduce((sum, o) => sum + o.total, 0) // 80\n\nconst byTotal = [...orders].sort((a, b) => b.total - a.total)\nconsole.log(orders[0].id, byTotal[0].id) // 1 3",
          },
        },
        {
          id: 'jst-arrays-copying-3',
          kind: 'code-bug',
          bridge: "Good. Now copying. Someone claims this keeps the original safe.",
          interviewer:
            'After this runs, original.tags has a y in it, and a bug report says edits to the draft change the saved record. Click the buggy line.',
          code: {
            lang: 'typescript',
            source:
              "const original = { name: 'report', tags: ['x'] }\nconst copy = { ...original }\ncopy.tags.push('y')\nconsole.log(original.tags) // [ 'x', 'y' ]",
          },
          bugLines: [2],
          explanation:
            "Spread and Object.assign are shallow: they copy the top-level properties, so copy.tags and original.tags are the same array. Mutating a nested value through the copy changes the original. For a real deep copy use structuredClone(original), or copy only the nested part you change.",
          fixedSource:
            "const original = { name: 'report', tags: ['x'] }\nconst copy = structuredClone(original)\ncopy.tags.push('y')",
        },
        {
          id: 'jst-arrays-copying-4',
          kind: 'code-fill',
          bridge: 'Right. Finish with the two idioms.',
          interviewer:
            'Fill in the blanks: sum the prices with a safe initial value, and make a deep copy.',
          lang: 'typescript',
          template:
            "const total = items.reduce((sum, i) => sum + i.price, ___)\nconst snapshot = ___(order)",
          blanks: [['0'], ['structuredClone']],
          explanation:
            "An initial value of 0 makes reduce work on an empty array and fixes the accumulator type. structuredClone deep copies plain data including Dates, Maps, Sets and cycles, but it throws DataCloneError for functions, and class instances come back as plain objects without their prototype. It is available in Node 17+ and modern browsers.",
        },
      ],
      takeaway:
        "sort without a comparator sorts as strings, many array methods mutate, and spread is shallow. Pass a comparator, copy before mutating, and use structuredClone for plain data.",
    },

    // ───────────────────────── 9. Map/Set/WeakMap, iterators ─────────────────────────
    {
      id: 'jst-collections-iterators',
      title: 'Map, Set, WeakMap, iterators and generators',
      level: 'deep',
      setup:
        "The interviewer asks about the built-in collections and the iteration protocol that for...of and spread rely on.",
      steps: [
        {
          id: 'jst-collections-iterators-1',
          kind: 'open',
          interviewer:
            "When would you reach for a Map instead of a plain object, a Set instead of an array, and what is a WeakMap for?",
          modelAnswer:
            "I use a `Map` when keys are not known strings, or when the collection is a dictionary that grows and shrinks. A Map accepts any key type, including objects, preserves insertion order, has a `size`, and has no inherited keys like `toString`, which avoids prototype surprises with user-controlled keys. A plain object is fine for fixed-shape records.\n\nA `Set` stores unique values. `new Set(array)` is the one-line way to dedupe, and `has` is constant time on average, versus a linear scan with `includes` on an array. Both use SameValueZero, so NaN equals NaN, but two objects with the same contents are different entries.\n\nA `WeakMap` holds its keys weakly, and keys must be objects. If nothing else references the key, the entry can be garbage collected. That makes it right for attaching private data or a cache to objects I do not own, without leaking memory. The trade-off is that it is not iterable and has no size, because the contents can vanish at any time.\n\nI'd reach for a plain `Map` for caches with an eviction policy, and `WeakMap` only when entry lifetime should follow the key's.",
          keyPoints: [
            'Map: any key type, ordered, size, no inherited keys',
            'Set: uniqueness and constant-time has',
            'SameValueZero: NaN equals NaN, objects by identity',
            'WeakMap: object keys held weakly, garbage collectable',
            'WeakMap is not iterable and has no size',
          ],
          code: {
            lang: 'typescript',
            caption: 'Per-object metadata without a leak.',
            source:
              "const meta = new WeakMap<object, { visits: number }>()\n\nfunction visit(node: object) {\n  const m = meta.get(node) ?? { visits: 0 }\n  m.visits++\n  meta.set(node, m)\n  return m.visits\n}\n\nconst unique = [...new Set([3, 1, 3, 2, 1])] // [3, 1, 2]",
          },
        },
        {
          id: 'jst-collections-iterators-2',
          kind: 'mcq',
          bridge: "Good. Check the equality rule you mentioned.",
          interviewer: 'What does this print?',
          code: {
            lang: 'typescript',
            source:
              "const s = new Set([1, 2, 2, '2', NaN, NaN])\nconsole.log(s.size)",
          },
          options: [
            {
              text: '6',
              why: 'That counts every element, which a Set does not do. Duplicates collapse.',
            },
            {
              text: '5',
              why: "This assumes NaN is never equal to itself, as with ===. Set uses SameValueZero, which treats NaN as equal to NaN, so the two collapse.",
            },
            {
              text: '4',
              why: "Correct. The entries are 1, 2, '2' and NaN. The string '2' is a different value from the number 2, and the two NaNs are the same under SameValueZero.",
            },
            {
              text: '3',
              why: "A Set does not coerce types, so '2' is not merged with 2.",
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'jst-collections-iterators-3',
          kind: 'code-fill',
          bridge: 'Right. Now iteration. Write a lazy sequence.',
          interviewer: 'Fill in the blanks to write a generator and consume it.',
          lang: 'typescript',
          template:
            "function* range(start: number, end: number) {\n  for (let i = start; i < end; i++) ___ i\n}\n\nfor (const n ___ range(0, 3)) console.log(n)",
          blanks: [['yield'], ['of']],
          explanation:
            "yield pauses the generator and hands a value to the consumer, which resumes it on the next request. for...of consumes any iterable, including generators. for...in would iterate property names instead. Because the generator is lazy, range(0, 1e9) costs nothing until you pull values.",
        },
        {
          id: 'jst-collections-iterators-4',
          kind: 'open',
          bridge: "Good. Explain what is happening underneath and when it is worth using.",
          interviewer:
            'What is the iterator protocol, and when would you use a generator in real code?',
          modelAnswer:
            "An iterable is an object with a `[Symbol.iterator]()` method that returns an iterator. An iterator has a `next()` method returning `{ value, done }`. `for...of`, spread, destructuring, `Array.from`, `new Map(...)` and `Promise.all` all consume that protocol, which is why they work on arrays, strings, Maps, Sets and my own types.\n\nA generator function, declared with `function*`, is the easy way to write an iterator. Execution pauses at each `yield` and resumes on the next pull, so state lives in local variables instead of a hand-written object.\n\nI use them for lazy or large sequences: walking a tree, generating IDs, or paginating an API with an async generator and `for await...of`, where I pull one page at a time and the consumer can stop early with `break`. Early exit calls the iterator's `return`, which lets `finally` blocks clean up.\n\nGotchas: iterators are one-shot, so a generator cannot be replayed. Spreading an infinite generator hangs. And for a small array a plain loop or `map` is clearer, so I use generators only when laziness or pausing buys something.",
          keyPoints: [
            'Iterable has Symbol.iterator returning an iterator with next()',
            'for...of, spread and destructuring consume the protocol',
            'Generators pause at yield and resume on demand',
            'Async generators for paginated sources',
            'One-shot and infinite sequences are the gotchas',
          ],
          code: {
            lang: 'typescript',
            caption: 'Paginate lazily, stop early.',
            source:
              "async function* pages(url: string) {\n  let next: string | null = url\n  while (next) {\n    const res = await fetch(next)\n    const body = await res.json()\n    yield body.items\n    next = body.next\n  }\n}\n\nfor await (const items of pages('/api/orders')) {\n  if (items.length === 0) break\n}",
          },
        },
      ],
      takeaway:
        "Use Map for arbitrary keys, Set for uniqueness, WeakMap for per-object data that must not leak. Iterables power for...of and spread; generators are the easy, lazy way to write them.",
    },

    // ───────────────────────── 10. Event loop ─────────────────────────
    {
      id: 'jst-event-loop',
      title: 'The event loop: stack, microtasks and macrotasks',
      level: 'core',
      setup:
        "The interviewer asks the question every JavaScript interview eventually asks: in what order does this code run?",
      steps: [
        {
          id: 'jst-event-loop-1',
          kind: 'open',
          interviewer:
            "Explain the event loop. What are the call stack, the microtask queue and the macrotask queue, and in what order do they run?",
          modelAnswer:
            "JavaScript runs one piece of code at a time on a single thread. The call stack holds the functions currently executing. Asynchronous work, such as timers, network responses and I/O, is handled by the host environment, and when it finishes, a callback is queued.\n\nThere are two kinds of queue. Macrotasks, or tasks, include `setTimeout`, `setInterval`, I/O callbacks and UI events. Microtasks include promise `.then` callbacks, `await` continuations and `queueMicrotask`.\n\nThe loop works like this: run the current script until the stack is empty, then drain the entire microtask queue, including microtasks queued by microtasks, then in a browser possibly render, then take the next macrotask and repeat. So promise callbacks always run before the next timer, even a `setTimeout(fn, 0)`.\n\nThe consequences are important. A long synchronous loop blocks everything, including timers and UI. A `setTimeout` delay is a minimum, not a guarantee. A microtask loop that keeps queuing microtasks can starve rendering and timers. In Node, `process.nextTick` runs even before promise microtasks.",
          keyPoints: [
            'Single thread with a call stack; the host handles async work',
            'Macrotasks: timers, I/O, UI events',
            'Microtasks: promise callbacks, await, queueMicrotask',
            'Drain all microtasks before the next macrotask',
            'Timer delays are minimums; sync work blocks everything',
          ],
          code: {
            lang: 'typescript',
            caption: 'The order of the queues.',
            source:
              "console.log('A')\nsetTimeout(() => console.log('B'), 0)\nPromise.resolve().then(() => console.log('C'))\nconsole.log('D')\n// A, D, C, B",
          },
        },
        {
          id: 'jst-event-loop-2',
          kind: 'mcq',
          bridge: "Good. Let's make it a bit harder with async and await.",
          interviewer: 'What does this print, in order?',
          code: {
            lang: 'typescript',
            source:
              "async function f() {\n  console.log(1)\n  await null\n  console.log(2)\n}\nconsole.log(0)\nf()\nconsole.log(3)",
          },
          options: [
            {
              text: '0 1 2 3',
              why: 'This treats await as blocking. It only pauses f; the caller continues, and the rest of f is queued as a microtask.',
            },
            {
              text: '0 1 3 2',
              why: "Correct. f runs synchronously up to the first await, so 1 is printed immediately. The remainder of f is a microtask that runs after the current script finishes, so 3 comes before 2.",
            },
            {
              text: '1 0 3 2',
              why: "f() is called after console.log(0), and an async function runs synchronously until its first await, so 0 comes before 1.",
            },
            {
              text: '0 3 1 2',
              why: "The body of an async function runs synchronously until the first await. Only the code after the await is deferred, so 1 prints before 3.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'jst-event-loop-3',
          kind: 'oneword',
          bridge: "Right. One term check.",
          interviewer:
            "What is the name of the queue that promise .then callbacks and await continuations go into, and which is drained before the next timer?",
          accepted: ['microtask', 'microtasks', 'microtask queue', 'the microtask queue'],
          explanation:
            "The microtask queue is drained completely after each macrotask and before the next one, which is why a resolved promise callback always beats setTimeout(fn, 0). Macrotasks include timers, I/O and UI events.",
        },
        {
          id: 'jst-event-loop-4',
          kind: 'open',
          bridge: "Good. Now the production angle: the server stops responding for two seconds.",
          interviewer:
            'A Node API handles a request that sorts a huge array synchronously, and every other request stalls. Why, and what would you do?',
          modelAnswer:
            "Node runs my JavaScript on a single thread. While the sort runs, the call stack is busy, so the event loop cannot take the next macrotask. Every other request waits, health checks time out, and timers fire late. Nothing is wrong with I/O; the thread is simply occupied.\n\nI'd confirm it before changing anything: measure event loop delay with `perf_hooks.monitorEventLoopDelay`, or take a CPU profile with `node --inspect` and look for one long synchronous frame. A p99 latency spike across unrelated endpoints is the signature.\n\nFor the fix I have options. If the work is CPU-bound and large, move it to a `worker_threads` worker or a separate service or job queue, so the main thread stays free. If it can be split, process in chunks and yield between them, for example with `setImmediate`, which lets other callbacks run in between. I would not use `await` inside the loop as a fix by itself, because awaiting an already resolved promise only yields to microtasks, and those do not let I/O callbacks run.\n\nI would also look for the cheaper fix first: an index, a limit, or sorting in the database.",
          keyPoints: [
            'Single thread: sync work blocks all callbacks',
            'Confirm with event loop delay or a CPU profile',
            'Worker threads or a job queue for CPU-heavy work',
            'Chunk and yield with setImmediate',
            'Awaiting a resolved promise yields only to microtasks',
          ],
          code: {
            lang: 'typescript',
            caption: 'Measure event loop delay before guessing.',
            source:
              "import { monitorEventLoopDelay } from 'node:perf_hooks'\n\nconst h = monitorEventLoopDelay({ resolution: 20 })\nh.enable()\n\nsetInterval(() => {\n  console.log('p99 loop delay ms', h.percentile(99) / 1e6)\n  h.reset()\n}, 10000)",
          },
        },
      ],
      takeaway:
        "Run the stack to empty, drain all microtasks, then take one macrotask. Promise callbacks beat timers, await only pauses its own function, and long synchronous work freezes everything.",
    },

    // ───────────────────────── 11. Promises ─────────────────────────
    {
      id: 'jst-promises',
      title: 'Promises, async/await and the combinators',
      level: 'core',
      setup:
        "The interviewer asks about concurrent calls in a dashboard endpoint, which leads straight into the promise combinators.",
      steps: [
        {
          id: 'jst-promises-1',
          kind: 'open',
          interviewer:
            "Compare Promise.all, allSettled, race and any. When would you use each?",
          modelAnswer:
            "All four take an iterable of promises and run them concurrently; they differ in what they wait for and how they fail.\n\n`Promise.all` resolves with an array of results when every promise fulfils, and rejects immediately with the first rejection. I use it when I need all the results and one failure makes the whole thing useless, like loading a user and their orders. Note that the other promises keep running; they are not cancelled.\n\n`Promise.allSettled` always waits for everything and returns an array of `{ status, value | reason }`. I use it for best-effort work, such as sending notifications or loading optional widgets, where I want to inspect the failures individually.\n\n`Promise.race` settles with the first promise to settle, whether it fulfils or rejects. The usual use is a timeout. `Promise.any` resolves with the first fulfilment and ignores rejections, and only if all reject does it reject with an `AggregateError`. I use it for redundant sources, like asking two mirrors.\n\nOn top of that, I would limit concurrency when the list is big, because firing 5,000 requests at once will overwhelm the target service.",
          keyPoints: [
            'all: all results, fails fast on first rejection',
            'allSettled: waits for everything, reports each outcome',
            'race: first to settle, win or lose; used for timeouts',
            'any: first fulfilment; AggregateError if all reject',
            'Losers are not cancelled; limit concurrency for big lists',
          ],
          code: {
            lang: 'typescript',
            caption: 'Different tools for different failure policies.',
            source:
              "const [user, orders] = await Promise.all([getUser(id), getOrders(id)])\n\nconst results = await Promise.allSettled(emails.map(send))\nconst failed = results.filter((r) => r.status === 'rejected')\n\nconst fastest = await Promise.any([fetch(mirrorA), fetch(mirrorB)])",
          },
        },
        {
          id: 'jst-promises-2',
          kind: 'code-fill',
          bridge: "Good. Write the two common cases.",
          interviewer:
            'Fill in the blanks: load two independent things in parallel and fail fast, and send many notifications while collecting every outcome.',
          lang: 'typescript',
          template:
            "const [user, orders] = await Promise.___([getUser(id), getOrders(id)])\nconst outcomes = await Promise.___(users.map(notify))",
          blanks: [['all'], ['allSettled']],
          explanation:
            "Promise.all rejects on the first failure and returns results in input order. Promise.allSettled never rejects: each entry reports status fulfilled with a value or rejected with a reason, which is what you want when one failed notification should not hide the rest.",
        },
        {
          id: 'jst-promises-3',
          kind: 'code-bug',
          bridge: "Now the common mistake behind slow endpoints.",
          interviewer:
            'This endpoint takes the sum of both latencies, and the two calls do not depend on each other. Click the line that causes it.',
          code: {
            lang: 'typescript',
            source:
              "async function loadDashboard(id: string) {\n  const user = await getUser(id)\n  const orders = await getOrders(id)\n  return { user, orders }\n}",
          },
          bugLines: [3],
          explanation:
            "Each await pauses the function until its promise settles, so the second request does not even start until the first has finished (a waterfall). Independent calls should be started together and awaited together: const [user, orders] = await Promise.all([getUser(id), getOrders(id)]). Keep sequential awaits only when the second call needs the first call's result.",
          fixedSource:
            "async function loadDashboard(id: string) {\n  const [user, orders] = await Promise.all([getUser(id), getOrders(id)])\n  return { user, orders }\n}",
        },
        {
          id: 'jst-promises-4',
          kind: 'mcq',
          bridge: "Right. Last, error handling inside async functions.",
          interviewer:
            'In an async function, what happens to a throw inside a try block when you return the promise without awaiting it?',
          code: {
            lang: 'typescript',
            source:
              "async function load() {\n  try {\n    return fetchJson('/api/x') // rejects\n  } catch (e) {\n    return 'fallback'\n  }\n}\nconsole.log(await load())",
          },
          options: [
            {
              text: "It prints 'fallback'",
              why: "The catch only sees errors that occur while the try block is executing. A returned promise settles later, after the function has already left the try block.",
            },
            {
              text: 'The awaited call rejects with the fetch error, and fallback is skipped',
              why: "Correct. return without await hands the pending promise to the caller, so the rejection bypasses the catch. Write return await fetchJson(...) inside try if the catch must handle it.",
            },
            {
              text: 'It prints undefined',
              why: 'The function returns the promise, which resolves or rejects with the fetch outcome. It does not return undefined.',
            },
            {
              text: 'It throws synchronously before the await',
              why: 'An async function never throws synchronously. Errors become rejections of the returned promise.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        "Independent work goes in Promise.all (fail fast) or allSettled (best effort). Sequential awaits create waterfalls, and inside try/catch you need return await for the catch to see the rejection.",
    },

    // ───────────────────────── 12. Debug: async in forEach / unhandled rejections ─────────────────────────
    {
      id: 'jst-debug-async-foreach',
      title: 'Debug: async in forEach and unhandled rejections',
      level: 'core',
      setup:
        "A batch endpoint reports success before the database writes land, and on some days the Node process dies with ERR_UNHANDLED_REJECTION. You suspect they share one root cause.",
      steps: [
        {
          id: 'jst-debug-async-foreach-1',
          kind: 'mcq',
          interviewer:
            "A colleague wrote this total calculator and it reports 0. What does it print, and why?",
          code: {
            lang: 'typescript',
            source:
              "const nums = [1, 2, 3]\nlet total = 0\nnums.forEach(async (n) => {\n  await Promise.resolve()\n  total += n\n})\nconsole.log(total)",
          },
          options: [
            {
              text: '6',
              why: 'This assumes forEach waits for async callbacks. It ignores their returned promises, so the code after it runs first.',
            },
            {
              text: '0',
              why: "Correct. Each callback runs until its await and returns a promise that forEach ignores. console.log runs synchronously, before any of the continuations have added to total.",
            },
            {
              text: 'undefined',
              why: 'total was initialised to 0 and is never reassigned to undefined. The log prints a number.',
            },
            {
              text: 'It throws because forEach cannot take an async function',
              why: 'forEach accepts any function. It simply discards what the function returns, so no error is raised.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'jst-debug-async-foreach-2',
          kind: 'oneword',
          bridge: "Good. To prove the ordering instead of reasoning about it, you attach a debugger to the Node process. What flag starts it paused on the first line?",
          interviewer:
            'Which Node CLI flag starts the inspector and pauses before the first line of the script, so you can attach Chrome DevTools via chrome://inspect and set breakpoints?',
          accepted: ['--inspect-brk', 'inspect-brk', 'node --inspect-brk'],
          explanation:
            "node --inspect-brk app.js opens the inspector port and waits for a debugger to attach. Plain --inspect starts the inspector without pausing. Then set a breakpoint after the loop, or put a debugger statement in the code, and look at the call stack and pending state. The debugger statement only does anything when a debugger is attached.",
        },
        {
          id: 'jst-debug-async-foreach-3',
          kind: 'code-bug',
          bridge: 'Now the real handler.',
          interviewer:
            'This function resolves with the count before the inserts finish, and if one insert fails nobody hears about it. Click the buggy line.',
          code: {
            lang: 'typescript',
            source:
              "async function saveAll(users: User[]) {\n  users.forEach(async (u) => { await db.insert(u) })\n  return users.length\n}",
          },
          bugLines: [2],
          explanation:
            "forEach discards the promises its async callbacks return, so saveAll resolves immediately, and a rejected insert becomes an unhandled rejection that nothing can catch. The root cause is using a method that does not await. Collect the promises and await them: await Promise.all(users.map((u) => db.insert(u))), or use for...of with await when the order or the load on the database matters.",
          fixedSource:
            "async function saveAll(users: User[]) {\n  await Promise.all(users.map((u) => db.insert(u)))\n  return users.length\n}",
        },
        {
          id: 'jst-debug-async-foreach-4',
          kind: 'code-fill',
          bridge: "Good. As a safety net, what does the process-level handler look like?",
          interviewer:
            'Fill in the blanks to register a last-resort handler that logs the reason and exits, since after an unhandled rejection the process state is unknown.',
          lang: 'typescript',
          template:
            "process.___('unhandledRejection', (reason) => {\n  logger.error({ reason }, 'unhandled rejection')\n  process.___(1)\n})",
          blanks: [['on', 'addListener'], ['exit']],
          explanation:
            "Since Node 15 the default for an unhandled rejection is to throw, which crashes the process with a non-zero exit. A handler lets you log structured detail first. Exit afterwards and let the supervisor restart, because continuing after a failed operation of unknown scope risks corrupt state. This is a safety net, not a substitute for handling the error where it happens.",
        },
        {
          id: 'jst-debug-async-foreach-5',
          kind: 'open',
          bridge: "Good. How do you make sure the next engineer cannot write this?",
          interviewer:
            'What regression test, lint rules and logging would you add so this cannot recur?',
          modelAnswer:
            "First, a regression test that fails against the old code. It calls `saveAll`, which takes the db as a parameter so I can fake it, with a db whose insert resolves after a short delay, awaits the result, and asserts that all inserts completed before it returned. A second test makes one insert reject and asserts that `saveAll` rejects. The old version resolves early and never rejects, so both fail.\n\nSecond, lint rules. `@typescript-eslint/no-floating-promises` flags a promise-returning call whose result is dropped, and `@typescript-eslint/no-misused-promises` flags an async function passed where a void return is expected, such as a forEach callback. Together they catch this pattern at commit time.\n\nThird, runtime visibility. A process-level `unhandledRejection` handler logs the reason with the request or job id, so a crash comes with a cause, and my alerting watches restarts and exit codes. In Express 4, an async route handler's rejection is not passed to the error middleware, so I'd wrap handlers or use a library that does, and Express 5 forwards them.\n\nFor the code itself I use `Promise.all` with `map` for concurrent work, a `for...of` with await when order matters, and a concurrency limiter for large lists.",
          keyPoints: [
            'Test that awaits and asserts completion, plus a failure-path test',
            'no-floating-promises and no-misused-promises lint rules',
            'unhandledRejection handler with context, then exit',
            'Alert on restarts and exit codes',
            'Promise.all with map, for...of for order, limiter for big lists',
          ],
          code: {
            lang: 'typescript',
            caption: 'Tests that pin the behaviour.',
            source:
              "import { expect, it } from 'vitest'\n\nit('waits for every insert before resolving', async () => {\n  const done: number[] = []\n  const db = { insert: async (u: { id: number }) => { await new Promise((r) => setTimeout(r, 5)); done.push(u.id) } }\n  await saveAll(db, [{ id: 1 }, { id: 2 }])\n  expect(done).toEqual([1, 2])\n})\n\nit('rejects when an insert fails', async () => {\n  const db = { insert: async () => { throw new Error('boom') } }\n  await expect(saveAll(db, [{ id: 1 }])).rejects.toThrow('boom')\n})",
          },
        },
      ],
      takeaway:
        "forEach ignores the promises its callbacks return, so the work finishes unobserved and failures become unhandled rejections. Use Promise.all with map or for...of, lint for floating promises, and keep a process-level handler as a safety net.",
    },

    // ───────────────────────── 13. Debug: wrong import ─────────────────────────
    {
      id: 'jst-debug-modules',
      title: 'Debug: wrong import, ESM versus CommonJS and __dirname',
      level: 'core',
      setup:
        "After a teammate added \"type\": \"module\" to package.json, a config loader and a logger broke. You are shown the error and asked to explain the module system behind it.",
      steps: [
        {
          id: 'jst-debug-modules-1',
          kind: 'mcq',
          interviewer:
            "Here is the error from node. What is the root cause?",
          code: {
            lang: 'text',
            source:
              "file:///app/src/config.js:3\nconst file = path.join(__dirname, 'config.json')\n                       ^\n\nReferenceError: __dirname is not defined in ES module scope",
          },
          options: [
            {
              text: 'path was never imported',
              why: 'A missing path import would say path is not defined. The error names __dirname specifically.',
            },
            {
              text: 'The file is now an ES module, and CommonJS-only globals like __dirname and require do not exist there',
              why: "Correct. With type module (or a .mjs extension), Node treats the file as ESM. __dirname, __filename, require and module are CommonJS wrapper variables and are absent, so they must be derived from import.meta.url.",
            },
            {
              text: 'Node 20 removed __dirname',
              why: '__dirname is still available in CommonJS files in current Node versions. It is not defined only in ES module scope.',
            },
            {
              text: 'config.json does not exist',
              why: 'A missing file would give an ENOENT error from the file system call. Here the code fails before it even builds the path.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'jst-debug-modules-2',
          kind: 'code-fill',
          bridge: "Right. Rebuild the old value the ESM way.",
          interviewer:
            'Fill in the blanks to derive __filename from the current module URL.',
          lang: 'typescript',
          template:
            "import path from 'node:path'\nimport { fileURLToPath } from 'node:url'\n\nconst __filename = ___(import.meta.___)\nconst __dirname = path.dirname(__filename)",
          blanks: [['fileURLToPath'], ['url']],
          explanation:
            "import.meta.url is a file:// URL string for the current module, and fileURLToPath turns it into a normal path. On recent Node versions (roughly 20.11 and 21.2 onward) import.meta.dirname and import.meta.filename exist directly, but check your minimum supported version before relying on them.",
        },
        {
          id: 'jst-debug-modules-3',
          kind: 'code-bug',
          bridge: "Good. Now the logger, which silently logged nothing useful.",
          interviewer:
            'logger.info throws TypeError: logger.info is not a function. Click the buggy line.',
          code: {
            lang: 'typescript',
            source:
              "// logger.js\nexport const logger = { info: (m) => console.log(m) }\nexport default function configure() {}\n\n// app.js\nimport logger from './logger.js'\nlogger.info('started')",
          },
          bugLines: [6],
          explanation:
            "A default import binds to the module's default export, which is the configure function, not the named logger export. configure has no info property. Named exports need braces: import { logger } from './logger.js'. Mixing default and named exports in one module is where this confusion starts, and many teams prefer named exports only.",
          fixedSource:
            "import { logger } from './logger.js'\nlogger.info('started')",
        },
        {
          id: 'jst-debug-modules-4',
          kind: 'open',
          bridge: "Good. Step back and compare the two systems, including cycles.",
          interviewer:
            'Compare ESM and CommonJS, and explain what goes wrong with a circular import in each.',
          modelAnswer:
            "CommonJS uses `require` and `module.exports`. It is synchronous, evaluated at runtime, so `require` can be called conditionally, and it exports a copy of the value at that moment. ES modules use `import` and `export`. They are statically analysable, so tools can tree-shake, they load asynchronously, they are always strict, and they export live bindings, which are references to the variable rather than a copy. In Node, `type: module` or `.mjs` selects ESM, relative imports need the full file extension, and top-level await works. ESM can always import CJS, while `require` of an ES module only works on newer lines (Node 22.12 and 20.19 onward, and not for modules with top-level await), so I'd check the version I target.\n\nCircular imports are the same shape in both. If a imports b and b imports a, one of them runs while the other is only partly evaluated. In CommonJS, the cycle gives you whatever `module.exports` held so far, often an empty object, so a function comes back as undefined. In ESM, bindings exist but may still be in the temporal dead zone, so a `const` read too early throws a ReferenceError, while function declarations are usable.\n\nThe fix is structural: move the shared code into a third module so the dependency points one way, or read the value lazily inside a function rather than at module load. I'd detect cycles with a tool like `madge` or an ESLint `import/no-cycle` rule.",
          keyPoints: [
            'CJS: require, synchronous, value copies; ESM: static, async, live bindings',
            'Node selects ESM via type module or .mjs; extensions required',
            'Interop: ESM can import CJS; require of ESM works only on Node 22.12+/20.19+ (no top-level await)',
            'Cycles: partial exports in CJS, TDZ errors in ESM',
            'Break cycles with a third module; lint with import/no-cycle or madge',
          ],
          code: {
            lang: 'typescript',
            caption: 'A cycle that breaks at load time in ESM.',
            source:
              "// a.js\nimport { b } from './b.js'\nexport const a = 'a'\nconsole.log(b)\n\n// b.js\nimport { a } from './a.js'\nexport const b = 'b'\nconsole.log(a) // ReferenceError: Cannot access 'a' before initialization",
          },
        },
      ],
      takeaway:
        "In ESM, __dirname and require are gone (use import.meta.url), default imports are not named imports, and circular imports expose half-initialised modules. Prefer named exports and one-way dependencies.",
    },

    // ───────────────────────── 14. Debug: floating point, JSON, Date ─────────────────────────
    {
      id: 'jst-debug-numbers-json',
      title: 'Debug: floating-point sums, JSON and Date surprises',
      level: 'core',
      setup:
        "A billing job marks invoices unpaid because totals are off by a fraction of a cent. While you are in there, JSON and date handling also look suspicious.",
      steps: [
        {
          id: 'jst-debug-numbers-json-1',
          kind: 'mcq',
          interviewer: 'What does this print?',
          code: {
            lang: 'typescript',
            source:
              "console.log(0.1 + 0.2, 0.1 + 0.2 === 0.3, (0.1 + 0.2).toFixed(2))",
          },
          options: [
            {
              text: '0.3 true 0.30',
              why: 'This is what decimal arithmetic would give. JavaScript numbers are binary floating point, and 0.1 and 0.2 have no exact binary representation.',
            },
            {
              text: '0.30000000000000004 false 0.30',
              why: "Correct. The sum is the nearest double to a slightly-too-large value, so the strict comparison with 0.3 fails. toFixed(2) rounds for display and returns the string '0.30'.",
            },
            {
              text: '0.30000000000000004 false 0.3',
              why: "toFixed(2) always pads to two decimals and returns a string, so it gives '0.30', not '0.3'.",
            },
            {
              text: '0.30000000000000004 true 0.30',
              why: 'The comparison uses the unrounded sum, which differs from the double nearest 0.3, so it is false.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'jst-debug-numbers-json-2',
          kind: 'open',
          bridge: "Right. Here is the actual billing code. How do you handle money correctly?",
          interviewer:
            'Totals are summed from decimal prices and compared with the amount charged. How do you diagnose it and what is the right design?',
          modelAnswer:
            "The cause is that JavaScript numbers are IEEE 754 doubles, so many decimals such as 0.1 are stored approximately and errors accumulate when I add them. Comparing a sum with `===` is the bug. I'd reproduce it in the Node REPL with the exact prices and print the sum to 17 digits, which shows the tiny error.\n\nFor money, the right design is to avoid fractions entirely. I'd store and compute amounts as integer minor units, cents, which are exact up to `Number.MAX_SAFE_INTEGER`, and convert to a display string only at the edge, with `Intl.NumberFormat`. Percentages and tax need an explicit rounding rule applied once, such as `Math.round`, so every system agrees. For arbitrary precision I'd use a decimal library or `BigInt` of minor units.\n\nWhen I really must compare floats, for example in a test, I compare within a tolerance, `Math.abs(a - b) < 1e-9`, or use `toBeCloseTo`, and never `toFixed` for logic, because it returns a string and rounds with its own quirks.\n\nRelated precision trap: integers above 2^53 lose precision, so 64-bit IDs from an API should travel as strings.",
          keyPoints: [
            'IEEE 754 doubles cannot represent most decimals exactly',
            'Never compare floating sums with ===',
            'Use integer minor units for money; format at the edge',
            'Explicit rounding rule; BigInt or decimal library when needed',
            'Integers beyond 2^53 lose precision, send big IDs as strings',
          ],
          code: {
            lang: 'typescript',
            caption: 'Integer cents and display-only formatting.',
            source:
              "const lines = [1999, 501, 10] // cents\nconst totalCents = lines.reduce((s, c) => s + c, 0)\nconsole.log(totalCents) // 2510\n\nconst fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })\nconsole.log(fmt.format(totalCents / 100)) // $25.10",
          },
        },
        {
          id: 'jst-debug-numbers-json-3',
          kind: 'code-bug',
          bridge: "Good. Here is the reconciliation check from the job.",
          interviewer: 'Invoices are never marked paid. Click the buggy line.',
          code: {
            lang: 'typescript',
            source:
              "const items = [0.1, 0.2]\nconst total = items.reduce((a, b) => a + b, 0)\nif (total === 0.3) markPaid()",
          },
          bugLines: [3],
          explanation:
            "The sum is 0.30000000000000004, so a strict equality check against 0.3 is false. The root cause is comparing floating-point results exactly. Keep amounts as integer cents so the comparison is exact, or compare within a tolerance such as Math.abs(total - 0.3) < 1e-9.",
          fixedSource:
            "const items = [10, 20] // cents\nconst total = items.reduce((a, b) => a + b, 0)\nif (total === 30) markPaid()",
        },
        {
          id: 'jst-debug-numbers-json-4',
          kind: 'mcq',
          bridge: "Right. Now the JSON the job sends to the ledger service. What does it produce?",
          interviewer: 'What does this print?',
          code: {
            lang: 'typescript',
            source:
              "console.log(JSON.stringify({ a: undefined, b: () => 1, c: new Date(0), d: NaN, e: null }))",
          },
          options: [
            {
              text: '{"a":null,"b":null,"c":"1970-01-01T00:00:00.000Z","d":null,"e":null}',
              why: 'undefined and function values are omitted from objects (they become null only inside arrays), so a and b do not appear.',
            },
            {
              text: '{"c":"1970-01-01T00:00:00.000Z","d":null,"e":null}',
              why: "Correct. undefined and function properties are dropped, a Date serialises through toJSON to an ISO string, and NaN becomes null because JSON has no NaN.",
            },
            {
              text: '{"c":0,"d":NaN,"e":null}',
              why: 'JSON cannot represent NaN, and Dates do not serialise as their timestamp. toJSON returns an ISO 8601 string.',
            },
            {
              text: 'It throws a TypeError',
              why: 'JSON.stringify silently skips values it cannot represent. It throws for circular references and for BigInt values.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'jst-debug-numbers-json-5',
          kind: 'open',
          bridge: "Good. Dates were the other suspicious part. Wrap up the prevention.",
          interviewer:
            'What Date and JSON pitfalls do you guard against, and how do you test for them?',
          modelAnswer:
            "For dates I treat them as instants. I store and transmit UTC in ISO 8601 form, and convert to a time zone only for display. The traps: months are zero-based in the constructor, so `new Date(2024, 0, 15)` is January. A date-only string like `'2024-01-15'` is parsed as UTC, while `'2024-01-15T00:00:00'` without an offset is parsed as local time, and that difference moves a date by a day for users west of UTC. `Date` is also mutable, so I copy before calling `setDate`. For real calendar arithmetic across DST I'd use a library or the Temporal API where available, rather than adding 24 hours of milliseconds.\n\nFor JSON: `JSON.parse(undefined)` throws a SyntaxError, so I guard a missing body. `JSON.stringify` drops undefined and functions, turns NaN into null, throws on BigInt and on cycles, and Dates come back as strings after `parse`, not as Date objects. A parse is untrusted input, so I validate the result with a schema.\n\nTesting: table tests for the boundary values, a test with a fixed time zone via the `TZ` environment variable, and fake timers rather than the real clock. I'd round-trip a sample payload through stringify and parse and assert on it.",
          keyPoints: [
            'Store UTC ISO 8601, convert for display only',
            'Zero-based months; date-only strings parse as UTC, no-offset datetimes as local',
            'Avoid adding fixed milliseconds across DST; use a library or Temporal',
            'JSON drops undefined and functions, NaN becomes null, BigInt throws',
            'Validate parsed JSON; test with fixed TZ and fake timers',
          ],
          code: {
            lang: 'typescript',
            caption: 'Same day, different instant.',
            source:
              "const a = new Date('2024-01-15') // UTC midnight\nconst b = new Date('2024-01-15T00:00:00') // local midnight\nconsole.log(a.toISOString())\nconsole.log(new Date(2024, 0, 15).getMonth()) // 0, January",
          },
        },
      ],
      takeaway:
        "Floating-point sums are inexact, so use integer cents and never compare with ===. JSON drops undefined and functions and turns NaN into null; keep dates as UTC ISO strings.",
    },

    // ───────────────────────── 15. TypeScript essentials ─────────────────────────
    {
      id: 'jst-ts-essentials',
      title: 'TypeScript essentials: types, unknown, enums and strict mode',
      level: 'core',
      setup:
        "The interviewer shifts to TypeScript and wants to know whether you use the type system as a tool or just as decoration.",
      steps: [
        {
          id: 'jst-ts-essentials-1',
          kind: 'open',
          interviewer:
            "What is the difference between a type alias and an interface, and what does it mean that TypeScript is structurally typed?",
          modelAnswer:
            "Structural typing means compatibility depends on shape, not on names or declarations. If a value has the properties a type requires, it is assignable, even if it was never declared as that type. That is different from nominal typing in Java or C#, and it makes TypeScript pleasant for duck-typed JavaScript. The catch is that two unrelated types with the same shape are interchangeable, so IDs like UserId and OrderId need a brand if I want them kept apart.\n\nOn `type` versus `interface`: for object shapes they overlap almost completely. An `interface` can be extended and merged, meaning two declarations of the same name combine, which is how libraries are augmented. A `type` alias can name anything: unions, tuples, primitives, mapped and conditional types. An interface reports slightly cleaner errors and extends cheaply.\n\nMy convention: `interface` for public object shapes that may be extended, `type` for unions and anything computed. The key point is consistency in the codebase.\n\nOne caveat: object literals get an excess property check, but a variable of a wider type does not, so extra properties pass when assigned indirectly.",
          keyPoints: [
            'Structural typing: compatibility by shape, not by name',
            'Same-shape types are interchangeable; brand IDs if needed',
            'Interface: extendable and mergeable; type: unions, tuples, computed types',
            'A consistent convention matters more than the choice',
            'Excess property checks apply only to fresh object literals',
          ],
          code: {
            lang: 'typescript',
            caption: 'Shape compatibility and a union alias.',
            source:
              "interface Named { name: string }\n\nconst dog = { name: 'Rex', tricks: 3 }\nconst n: Named = dog // fine: it has a name\n\ntype Status = 'pending' | 'paid' | 'failed'\ntype Result<T> = { ok: true; value: T } | { ok: false; error: string }",
          },
        },
        {
          id: 'jst-ts-essentials-2',
          kind: 'mcq',
          bridge: "Good. Let's see the excess property check in practice.",
          interviewer: 'Which line produces a compile error?',
          code: {
            lang: 'typescript',
            source:
              "interface Point { x: number; y: number }\nconst p3 = { x: 1, y: 2, z: 3 }\nconst a: Point = p3\nconst b: Point = { x: 1, y: 2, z: 3 }",
          },
          options: [
            {
              text: 'Line 3 only',
              why: 'p3 has every property Point needs, and structural typing allows extras when assigning a variable. There is no error.',
            },
            {
              text: 'Line 4 only',
              why: "Correct. A fresh object literal assigned directly to a typed target triggers the excess property check, so z is flagged. Line 3 assigns an existing variable, which is exempt.",
            },
            {
              text: 'Lines 3 and 4',
              why: 'Only fresh object literals are checked for excess properties. Line 3 is a variable, not a literal.',
            },
            {
              text: 'Neither, because objects can always have extra properties',
              why: 'The literal on line 4 is rejected: Object literal may only specify known properties. The check exists to catch typos.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'jst-ts-essentials-3',
          kind: 'code-fill',
          bridge: "Right. Now the two most useful alternatives to enums and any.",
          interviewer:
            'Fill in the blanks: derive a union type from a constant list, and accept an input of unknown type safely.',
          lang: 'typescript',
          template:
            "const ROLES = ['admin', 'user'] ___ const\ntype Role = (typeof ROLES)[number]\n\nfunction len(x: ___) {\n  if (typeof x === 'string') return x.length\n  return 0\n}",
          blanks: [['as'], ['unknown']],
          explanation:
            "as const makes the array a readonly tuple of literal types, so Role becomes 'admin' | 'user' with a single source of truth that also exists at runtime. unknown accepts any value but forces you to narrow before use, whereas any switches the type checker off. Plain unions are erased completely, while a regular enum emits runtime code.",
        },
        {
          id: 'jst-ts-essentials-4',
          kind: 'oneword',
          bridge: "Good. A config question.",
          interviewer:
            'Which tsconfig compilerOptions flag enables the whole family of strict checks, including strictNullChecks and noImplicitAny?',
          accepted: ['strict', '"strict"', 'strict: true', 'strict true'],
          explanation:
            "strict: true turns on the strict family: strictNullChecks, noImplicitAny, strictFunctionTypes, strictBindCallApply, strictPropertyInitialization, useUnknownInCatchVariables and others. It is the baseline for any new project, and noUncheckedIndexedAccess is a separate opt-in that goes further.",
        },
        {
          id: 'jst-ts-essentials-5',
          kind: 'open',
          bridge: "Good. Pull it together as you would on a real project.",
          interviewer:
            'What is the difference between any, unknown and never, how do type assertions fit in, and what is in your tsconfig for a new project?',
          modelAnswer:
            "`any` turns off checking: anything goes in and anything comes out, and it spreads silently through the code. `unknown` is the type-safe top type: I can assign anything to it, but I must narrow with `typeof`, `instanceof` or a schema before using it. So `unknown` is the right type for parsed JSON and caught errors. `never` is the empty type: a function that always throws returns it, and it is how I make a `switch` exhaustive, because if a new union member is added, assigning to `never` fails to compile.\n\nA type assertion, `value as User`, tells the compiler to trust me. It does not check or convert anything at runtime. I use it rarely and only where I know more than the compiler, and never to cast across unrelated data. Better is a type guard or a schema.\n\nFor tsconfig, I start with `strict: true`, add `noUncheckedIndexedAccess`, set `target` for the runtime, pick `module` and `moduleResolution` to match the bundler or Node, and set `skipLibCheck` for speed and `sourceMap` for debugging. For optional and readonly, `?` marks a property that may be absent and `readonly` blocks reassignment at compile time only.\n\nOn enums versus unions: I prefer string literal unions, because they emit no code and are easy to serialise.",
          keyPoints: [
            'any disables checking; unknown forces narrowing; never is the empty type',
            'never enables exhaustive switch checks',
            'as is an unchecked claim, not a runtime conversion',
            'strict, noUncheckedIndexedAccess, module and target settings',
            'Prefer literal unions over enums; readonly is compile-time only',
          ],
          code: {
            lang: 'typescript',
            caption: 'Exhaustive switch with never.',
            source:
              "type Shape = { kind: 'circle'; r: number } | { kind: 'square'; side: number }\n\nfunction area(s: Shape): number {\n  switch (s.kind) {\n    case 'circle':\n      return Math.PI * s.r ** 2\n    case 'square':\n      return s.side ** 2\n    default: {\n      const unreachable: never = s\n      throw new Error('unhandled shape ' + JSON.stringify(unreachable))\n    }\n  }\n}",
          },
        },
      ],
      takeaway:
        "TypeScript checks shapes, not names. Prefer unknown to any, literal unions to enums, turn on strict, and use never for exhaustiveness. Assertions are claims the compiler does not verify.",
    },

    // ───────────────────────── 16. Debug: tsc passes, runtime fails ─────────────────────────
    {
      id: 'jst-debug-types-erased',
      title: 'Debug: tsc passes but the runtime fails',
      level: 'deep',
      setup:
        "CI is green: tsc reports zero errors. In production the same code throws a TypeError when the API returns something the types did not promise.",
      steps: [
        {
          id: 'jst-debug-types-erased-1',
          kind: 'open',
          interviewer:
            "The build has no type errors, yet this throws 'Cannot read properties of undefined' in production. The code is below. How can that happen, and where do you start?",
          modelAnswer:
            "TypeScript types exist only at compile time. They are erased in the emitted JavaScript, so nothing checks the real data when the program runs. The compiler can only verify that my code is consistent with the types I declared, not that the declarations are true. Here `JSON.parse` returns `any`, and `as User` is an assertion, a claim that the compiler accepts without checking. If the API returns a null address, or renames a field, the code compiles fine and fails at runtime.\n\nI start by confirming where trust enters: any `as` cast, `any`, `JSON.parse`, `res.json()`, `process.env`, or data from a third-party library. I'd reproduce with the actual production payload, taken from the Network tab or the logs, and compare it to the interface. Source maps help me land on the original line.\n\nThe fix is to validate at that boundary. I'd define a Zod schema, parse the payload, and derive the type from the schema with `z.infer`, so the type and the runtime check cannot drift apart. Then an unexpected payload fails right at the boundary with a clear error naming the field, not three calls later.",
          keyPoints: [
            'Types are erased; nothing is checked at runtime',
            'JSON.parse and res.json() return any; as is an unchecked claim',
            'Find the trust boundaries: casts, any, env, external data',
            'Reproduce with the real payload',
            'Validate with a runtime schema and derive the type from it',
          ],
          code: {
            lang: 'typescript',
            caption: 'Compiles cleanly, fails at runtime.',
            source:
              "interface User { id: number; address: { city: string } }\n\nasync function load(id: number) {\n  const res = await fetch('/api/users/' + id)\n  const user = (await res.json()) as User\n  return user.address.city.toUpperCase()\n}",
          },
        },
        {
          id: 'jst-debug-types-erased-2',
          kind: 'mcq',
          bridge: "Good. Prove the erasure to a skeptical teammate. What does this print?",
          interviewer: 'The code compiles without errors. What does it print?',
          code: {
            lang: 'typescript',
            source:
              "interface User { id: number; name: string }\nconst data = JSON.parse('{\"id\":\"7\"}') as User\nconsole.log(typeof data.id, data.name)",
          },
          options: [
            {
              text: 'number undefined',
              why: "The id in the JSON is the string '7'. The cast does not convert it, so typeof reports 'string'.",
            },
            {
              text: 'string undefined',
              why: "Correct. as User only changes what the compiler believes. At runtime id is still the string '7' and name does not exist, so it is undefined.",
            },
            {
              text: 'It throws a TypeError at the cast',
              why: 'Assertions are erased and perform no runtime check, so nothing throws at that point.',
            },
            {
              text: 'It is a compile error because id is not a number',
              why: 'JSON.parse returns any, which is assignable to anything with an assertion. The compiler never sees the actual string.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'jst-debug-types-erased-3',
          kind: 'code-bug',
          bridge: "Right. Find the line that lets the bad data through.",
          interviewer: 'Click the line that creates the runtime hole.',
          code: {
            lang: 'typescript',
            source:
              "interface Order { id: string; total: number }\n\nexport async function getOrder(id: string): Promise<Order> {\n  const res = await fetch('/api/orders/' + id)\n  return (await res.json()) as Order\n}",
          },
          bugLines: [5],
          explanation:
            "The assertion on line 5 promises the compiler that the response is an Order without anything verifying it, so callers trust the type while the data may be anything. The root cause is crossing a trust boundary with a cast. Parse with a runtime schema so invalid data throws here: return OrderSchema.parse(await res.json()).",
          fixedSource:
            "export async function getOrder(id: string): Promise<Order> {\n  const res = await fetch('/api/orders/' + id)\n  return OrderSchema.parse(await res.json())\n}",
        },
        {
          id: 'jst-debug-types-erased-4',
          kind: 'code-fill',
          bridge: "Good. Write the fix with Zod.",
          interviewer:
            'Fill in the blanks to derive the type from the schema and validate the unknown payload.',
          lang: 'typescript',
          template:
            "import { z } from 'zod'\n\nconst UserSchema = z.object({ id: z.number(), name: z.string() })\ntype User = z.___<typeof UserSchema>\n\nconst user: User = UserSchema.___(JSON.parse(body))",
          blanks: [['infer'], ['parse']],
          explanation:
            "z.infer derives the static type from the schema, so the compile-time type and the runtime check cannot drift apart. parse throws a ZodError on invalid data and returns the typed value on success. Use safeParse to get a result object instead of an exception when you want to return a 400.",
        },
        {
          id: 'jst-debug-types-erased-5',
          kind: 'open',
          bridge: "Good. Last, how do you make the team stop reintroducing it?",
          interviewer:
            'What guardrails would you add so unchecked data cannot slip into typed code again?',
          modelAnswer:
            "I'd make the boundary the only place untrusted data enters, and put a validation step there. All HTTP clients, queue consumers and config loaders go through a function that returns schema-validated data. Everything past that point can trust its types.\n\nThen I'd make the unsafe patterns hard to write. ESLint with typescript-eslint: `no-explicit-any`, `no-unsafe-assignment`, `no-unsafe-member-access` and `no-unsafe-return` catch any leaking out of `JSON.parse` and `res.json()`. I'd also ban `as` on external data with a review convention or a lint rule for assertions. `useUnknownInCatchVariables` in strict mode makes caught errors unknown.\n\nFor tests, I'd add a contract test that feeds the schema real recorded payloads, plus a negative test with a missing field, which asserts a clear validation error. If the backend is also TypeScript or has OpenAPI, I would generate the client types and schemas from the spec, so a rename breaks CI.\n\nIn production I'd log schema failures with the endpoint and field path and alert on a spike, since that is the earliest sign of a contract change.\n\nThe one thing I'd avoid is double-declaring the type and the schema by hand.",
          keyPoints: [
            'One validated entry point for external data',
            'typescript-eslint no-unsafe-* and no-explicit-any rules',
            'Treat as casts on external data as a review smell',
            'Contract tests with real and malformed payloads',
            'Alert on validation failures; derive types from schemas or the spec',
          ],
          code: {
            lang: 'typescript',
            caption: 'Lint rules that catch any leaking from JSON.parse.',
            source:
              "// eslint.config.js (excerpt)\nrules: {\n  '@typescript-eslint/no-explicit-any': 'error',\n  '@typescript-eslint/no-unsafe-assignment': 'error',\n  '@typescript-eslint/no-unsafe-member-access': 'error',\n  '@typescript-eslint/no-unsafe-return': 'error',\n}",
          },
        },
      ],
      takeaway:
        "Types are erased: tsc proves your code matches your declarations, not that the data does. Validate at every trust boundary with a schema, derive types from it, and lint against any leakage.",
    },
    // ───────────────────────── 17. Debug: fetch ─────────────────────────
    {
      id: 'jst-debug-fetch',
      title: 'Debug: fetch "succeeds" on a 404 and then fails parsing HTML as JSON',
      level: 'core',
      setup:
        'A frontend and a Node service both call internal APIs with fetch. The bug reports say "Unexpected token <" and the interviewer wants to know whether you understand what fetch does and does not treat as an error.',
      steps: [
        {
          id: 'jst-debug-fetch-1',
          kind: 'mcq',
          interviewer:
            'A user report shows this error in the console after the backend deploy. The code is a plain fetch followed by res.json() inside a try/catch. What is the most likely cause, and what is your first move?',
          code: {
            lang: 'text',
            source: `Uncaught (in promise) SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
    at Response.json (<anonymous>)
    at loadOrders (orders.js:12:34)`,
          },
          options: [
            {
              text: 'The server returned an HTML page, probably a 404 or 502 from a proxy, and the code parsed it as JSON; open the Network tab and look at the status and response body of that request',
              why: 'Correct. The leading < is the start of an HTML document. fetch resolves for any HTTP status, so the code reached res.json() and the parser choked on the error page. The status and body in the Network tab tell you which layer answered.',
            },
            {
              text: 'The JSON is malformed, so add a JSON.parse try/catch with a reviver',
              why: 'A reviver transforms valid JSON. The text here is not JSON at all, and the < character points at an HTML response.',
            },
            {
              text: 'fetch rejected because of a network error, so retry the request',
              why: 'A network failure rejects the fetch promise itself with a TypeError and never reaches res.json(). Here the request completed.',
            },
            {
              text: 'The browser blocked the response with CORS, so add a header on the server',
              why: 'A CORS failure also rejects fetch with a TypeError such as Failed to fetch. The code got a response and tried to read it.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'jst-debug-fetch-2',
          kind: 'code-bug',
          bridge: 'Right, a 404 page. So here is the loader. Where does the bad data get through?',
          interviewer: 'Which line lets an error response flow into the success path?',
          code: {
            lang: 'typescript',
            source: `async function loadOrders(userId: string) {
  const res = await fetch('/api/users/' + userId + '/orders')
  const orders = await res.json()
  return orders.map((o: Order) => o.id)
}`,
          },
          bugLines: [3],
          explanation:
            'fetch only rejects when the request could not complete: DNS or connection failure, CORS, or an abort. A 404 or 500 is a successful HTTP exchange, so the promise resolves with res.ok set to false. Nothing checks that before res.json(), so an error body, HTML or a JSON error object, is treated as the orders. Check res.ok (or res.status) first and throw with the status and some body text, then parse.',
          fixedSource: `async function loadOrders(userId: string) {
  const res = await fetch('/api/users/' + userId + '/orders')
  if (!res.ok) throw new Error('GET orders failed: HTTP ' + res.status)
  const orders = await res.json()
  return orders.map((o: Order) => o.id)
}`,
        },
        {
          id: 'jst-debug-fetch-3',
          kind: 'code-fill',
          bridge: 'Good. Put the check in the one helper everyone uses, so nobody has to remember it.',
          interviewer: 'Complete the helper so every non-2xx response throws an error that includes the status.',
          lang: 'typescript',
          template: `async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.___) throw new Error('HTTP ' + res.___ + ' for ' + url)
  return (await res.json()) as T
}`,
          blanks: [['ok'], ['status']],
          explanation:
            'res.ok is true for status codes 200 to 299. Including res.status and the URL in the message makes the log line actionable. The cast on the last line is still an unchecked claim, so at a trust boundary I would parse the result with a schema instead.',
        },
        {
          id: 'jst-debug-fetch-4',
          kind: 'open',
          bridge: 'That fixes this one. What else do you build into a shared fetch helper so the next incident is shorter?',
          interviewer:
            'List what a production-grade fetch wrapper does, including the timeout and cancellation story in a React component and in a Node service.',
          modelAnswer:
            "I want one wrapper so the rules live in one place. It checks `res.ok` and throws an error type that carries the status, the URL and a short slice of the body, so a log line explains itself. It checks the `content-type` before calling `.json()` and reports the real status when it is not JSON, because that turns \"Unexpected token <\" into \"502 from the gateway\".\n\nIt always sets a deadline. `AbortSignal.timeout(ms)` works in browsers and in Node, and when I also need caller cancellation I combine it with the caller's signal using `AbortSignal.any`, if my runtime supports it. Without a deadline fetch can wait for minutes. In React I create an `AbortController` per effect and abort in the cleanup, which also stops a slow earlier response from overwriting a newer one. A cancelled request rejects with an `AbortError`, and I do not report that as a failure.\n\nOn the happy path it validates the parsed body with a schema. The body can only be read once, so calling `res.json()` and then `res.text()` throws, and I clone when I need both.\n\nFor retries I only retry idempotent requests, with backoff and jitter. In Node I would also reuse connections through the default agent and look at undici's options if I need pooling limits.",
          keyPoints: [
            'Check res.ok and throw with status, URL and a body snippet',
            'Check content-type before parsing JSON',
            'Always set a deadline with AbortSignal.timeout; abort on unmount in React',
            'A response body can be read once; use clone() if needed',
            'Validate parsed data and retry only idempotent requests with backoff',
          ],
          code: {
            lang: 'typescript',
            source: `export class HttpError extends Error {
  constructor(readonly status: number, readonly url: string, readonly body: string) {
    super('HTTP ' + status + ' for ' + url)
  }
}

export async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const res = await fetch(url, { signal: signal ?? AbortSignal.timeout(5000) })
  if (!res.ok) throw new HttpError(res.status, url, (await res.text()).slice(0, 200))
  if (!res.headers.get('content-type')?.includes('application/json')) {
    throw new HttpError(res.status, url, 'not JSON')
  }
  return res.json()
}`,
          },
        },
      ],
      takeaway:
        'fetch rejects only when the request cannot complete; check res.ok, check content-type, set a deadline, and validate what you parse.',
    },
  ],
}
