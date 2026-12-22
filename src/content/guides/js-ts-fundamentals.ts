import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "js-ts-fundamentals",
  "intro": "This guide explains how JavaScript and TypeScript actually behave, and shows each idea running on Node 20. You will learn how values are stored and compared, why truthiness and loose equality cause bugs, how scope and closures decide what stays in memory, how this is chosen at the call site, how prototypes and classes relate, how the event loop orders microtasks and timers, how promises and async code fail, how ES modules and CommonJS differ, why numbers, JSON and dates change data in transit, and what TypeScript checks and what it deletes before the code runs. Every concept section ends in a script with its real output, and four labs have you fix a module, predict an event loop, reproduce module errors and close a compile-time blind spot. It does not cover browser rendering, the DOM, bundlers, React, or the V8 internals beyond what an operator needs; the sources point to where to go next.",
  "readingMinutes": 85,
  "sections": [
    {
      "id": "values-and-types",
      "title": "Values, types and the runtime they live in",
      "blocks": [
        {
          "type": "p",
          "text": "Most bugs a new engineer ships in JavaScript come from one wrong assumption about what a value is. This chapter builds the model from the bottom: values and comparison, then scope, `this`, prototypes, the event loop, promises, modules and finally TypeScript, which disappears before the code runs. Every section ends with a script and its real output, so you check the model against a machine."
        },
        {
          "type": "p",
          "text": "A value is either a **primitive** or an **object**. There are seven primitives: `string`, `number`, `boolean`, `null`, `undefined`, `symbol` and `bigint`. A primitive is immutable and compared by content. Everything else is an object: plain objects, arrays, functions, dates, maps, class instances. A variable holding an object holds a reference, so two variables can point at one object, and `===` compares identity, not contents. Assignment and argument passing copy the variable's content, which for an object is the reference. That one rule explains most aliasing bugs."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Primitive",
              "meaning": "An immutable value compared by content: string, number, boolean, null, undefined, symbol, bigint."
            },
            {
              "term": "Reference",
              "meaning": "What a variable holds for an object. Copying the variable copies the reference, so both names reach the same object."
            },
            {
              "term": "Binding",
              "meaning": "The link between a name and a value in a scope. `const` fixes the binding, not the object it points to."
            },
            {
              "term": "Coercion",
              "meaning": "Automatic conversion of a value to another type, for example by `==`, `+` or an `if` condition."
            },
            {
              "term": "Runtime",
              "meaning": "The host that executes your code and supplies the event loop and APIs: Node.js, a browser, Deno or Bun. The language and the runtime are separate things."
            },
            {
              "term": "Type erasure",
              "meaning": "TypeScript types exist only at compile time. The emitted JavaScript contains none of them, so they cannot check data arriving at runtime."
            }
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "types.ts. The typeof results worth memorising; null reports object and arrays are objects.",
          "source": "const rows: [string, unknown][] = [\n  ['typeof null', typeof null],\n  ['typeof undefined', typeof undefined],\n  ['typeof []', typeof []],\n  ['typeof (() => 1)', typeof (() => 1)],\n  ['typeof NaN', typeof NaN],\n  ['typeof 10n', typeof 10n],\n  ['typeof Symbol()', typeof Symbol()],\n  ['Array.isArray([])', Array.isArray([])],\n]\nfor (const [label, value] of rows) console.log(label.padEnd(20), value)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (Node 20.20.2 through tsx 4.23.16).",
          "source": "$ npx tsx types.ts\ntypeof null          object\ntypeof undefined     undefined\ntypeof []            object\ntypeof (() => 1)     function\ntypeof NaN           number\ntypeof 10n           bigint\ntypeof Symbol()      symbol\nArray.isArray([])    true"
        },
        {
          "type": "p",
          "text": "`typeof null` is `'object'`, a first-implementation bug that cannot be fixed without breaking the web. Check null with `=== null` and arrays with `Array.isArray`. `typeof` on an undeclared identifier returns `'undefined'` instead of throwing, which is how code that runs on both server and browser tests for `window`."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "refs.ts. Primitives copy by value, objects by reference, strings never mutate, and NaN is the one value not equal to itself.",
          "source": "let a = 1\nlet b = a\nb++\nconst x = { count: 1 }\nconst y = x\ny.count++\nconsole.log({ a, b, xCount: x.count, sameObject: x === y, twoLiterals: {} === {} })\n\nconst s = 'abc'\nconsole.log(s.toUpperCase(), s)\n\nconsole.log(NaN === NaN, Object.is(NaN, NaN), 0 === -0, Object.is(0, -0))\nconsole.log(null == undefined, null == 0, undefined == 0, null === undefined)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output, plus the undeclared-identifier check run with node -e.",
          "source": "$ npx tsx refs.ts\n{ a: 1, b: 2, xCount: 2, sameObject: true, twoLiterals: false }\nABC abc\nfalse true true false\ntrue false false false\n\n$ node -e \"console.log(typeof neverDeclared)\"\nundefined"
        },
        {
          "type": "p",
          "text": "`NaN === NaN` is false, so a NaN produced by a bad parse slips past every equality check; `Number.isNaN` and `Object.is` are the reliable tests. And `null == undefined` is true while `null == 0` is false, a special rule that makes `value == null` the one idiomatic use of loose equality: it matches exactly null and undefined."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Set up the workspace (5 minutes, Node 20 and npm)",
          "text": "Every snippet in this guide runs in one throwaway directory. Create it with `mkdir jslab && cd jslab && npm init -y && npm pkg set type=module && npm i -D tsx typescript@5 @types/node@20 zod`, then save each file under the name in its caption. Outputs shown here come from Node 20.20.2, tsx 4.23.16, TypeScript 5.9.3 and zod 4.6.7. Timing numbers are machine dependent and are marked as such; everything else should match line for line. Delete the directory when you finish."
        }
      ]
    },
    {
      "id": "coercion-and-truthiness",
      "title": "Coercion, truthiness and the bugs they cause",
      "blocks": [
        {
          "type": "p",
          "text": "JavaScript converts values automatically in three places: the `==` operator, arithmetic like `+`, and any condition (`if`, `&&`, `||`, `!`). The rules are deterministic but full of special cases. Use `===` everywhere, spell out what you mean in conditions, and treat the output below as a list of traps."
        },
        {
          "type": "p",
          "text": "A **falsy** value is one that becomes false in a condition: `false`, `0`, `-0`, `0n`, the empty string, `null`, `undefined` and `NaN`. Everything else is truthy, including `'0'`, `' '`, `[]` and `{}`. `if (!quantity)` does not mean quantity is missing; it means missing, zero, empty or NaN."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "coercion.ts. Loose versus strict equality on the pairs that surprise people, then the falsy set.",
          "source": "const pairs: [string, unknown, unknown][] = [\n  ['0 vs \"\"', 0, ''],\n  ['\"0\" vs \"\"', '0', ''],\n  ['0 vs \"0\"', 0, '0'],\n  ['[] vs false', [], false],\n  ['[] vs \"\"', [], ''],\n  ['null vs 0', null, 0],\n  ['null vs undefined', null, undefined],\n  ['NaN vs NaN', NaN, NaN],\n]\nconsole.log('pair'.padEnd(20), '==      ===')\nfor (const [label, l, r] of pairs) {\n  console.log(label.padEnd(20), String(l == r).padEnd(7), l === r)\n}\n\nconst candidates: unknown[] = [false, 0, -0, 0n, '', null, undefined, NaN, '0', ' ', [], {}]\nfunction label(v: unknown): string {\n  if (typeof v === 'string') return JSON.stringify(v)\n  if (typeof v === 'bigint') return v + 'n'\n  if (Object.is(v, -0)) return '-0'\n  return String(v)\n}\nconst falsy = candidates.filter((v) => !v).map(label)\nconsole.log('falsy:', falsy.join(' '))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output.",
          "source": "$ npx tsx coercion.ts\npair                 ==      ===\n0 vs \"\"              true    false\n\"0\" vs \"\"            false   false\n0 vs \"0\"             true    false\n[] vs false          true    false\n[] vs \"\"             true    false\nnull vs 0            false   false\nnull vs undefined    true    false\nNaN vs NaN           false   false\nfalsy: false 0 -0 0n \"\" null undefined NaN"
        },
        {
          "type": "p",
          "text": "Notice `[] == false` is true while `[]` is truthy on its own: the array becomes `''`, then 0, and `false` becomes 0. `'0' == ''` is false because two strings are compared without conversion. Nobody predicts these reliably, which is why linters ban `==` (ESLint's `eqeqeq`, with the `null` exception so `== null` stays legal)."
        },
        {
          "type": "p",
          "text": "Now the shape of a real bug. A stock-adjustment endpoint rejects a quantity of 0 with 'quantity required' because it tests truthiness. The fix is to test the thing you mean, and to validate input once, at the boundary, so the rest of the code works with a number it can trust."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "boundary.ts. A truthiness check versus a strict check, plus destructuring defaults, optional chaining and the nullish operator.",
          "source": "import { inspect } from 'node:util'\n\nfunction truthyCheck(qty: unknown) {\n  if (!qty) return 'rejected'\n  return 'ok'\n}\nfunction strictCheck(qty: unknown) {\n  if (typeof qty === 'number' && Number.isFinite(qty)) return 'ok'\n  return 'rejected'\n}\n\nconsole.log('input'.padEnd(10), 'truthy'.padEnd(10), 'strict')\nfor (const q of [5, 0, -3, '', '7', NaN, null, undefined]) {\n  console.log(inspect(q).padEnd(10), truthyCheck(q).padEnd(10), strictCheck(q))\n}\n\nconst { retries = 3, label = 'none' } = { retries: null, label: undefined } as {\n  retries: number | null\n  label: string | undefined\n}\nconsole.log('destructuring defaults:', retries, label)\n\nconst port = 0\nconsole.log('or vs nullish:', port || 8080, port ?? 8080)\n\nconst user = {} as { address: { city: string } | undefined }\nconsole.log('optional chain:', user.address?.city.toUpperCase() ?? 'Unknown')\ntry {\n  console.log(user.address!.city)\n} catch (e) {\n  console.log((e as Error).message)\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Destructuring defaults fire only for undefined; the nullish operator keeps a legitimate 0 where the or operator replaces it.",
          "source": "$ npx tsx boundary.ts\ninput      truthy     strict\n5          ok         ok\n0          rejected   ok\n-3         ok         ok\n''         rejected   rejected\n'7'        ok         rejected\nNaN        rejected   rejected\nnull       rejected   rejected\nundefined  rejected   rejected\ndestructuring defaults: null none\nor vs nullish: 8080 0\noptional chain: Unknown\nCannot read properties of undefined (reading 'city')"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why quantity 0 was rejected",
          "text": "The first table is the whole story. Under the truthy check the inputs 0, the empty string and NaN are all rejected, so a legitimate adjustment of zero fails with a message that says required while the code tested truthy. The strict check accepts only a finite number, which also rejects the string '7' that the truthy check let through. That second row matters as much as the first: '7' is truthy, so the old code accepted a string and later did `stock + '7'`, which concatenates. Both bugs have one root cause, an implicit conversion nobody wrote down."
        },
        {
          "type": "p",
          "text": "Two operators fix most of the daily friction. **Optional chaining** stops at null or undefined and yields undefined instead of throwing. The **nullish coalescing operator** supplies a default only for null and undefined, unlike `||`, which also replaces 0 and the empty string. Both appear in the last lines of `boundary.ts`. The last line of the output is the error you get without them: `Cannot read properties of undefined (reading 'city')`. Read it literally. The thing before the dot (`user.address`) is undefined, and `city` is the property you tried to read from it. The bug is one step earlier than the line that threw."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: validate where data enters",
          "text": "Zod, Valibot and similar schema libraries parse unknown input into a typed value at the edge of a service, so handlers receive typed data. The reason is the one above: a schema states 'quantity is an integer' once, rejects strings and NaN, and the handler never needs a truthiness check. Pair that with ESLint's `eqeqeq` and, for numbers and strings inside conditions, the typescript-eslint rule `strict-boolean-expressions`, and this class of bug is caught before review."
        }
      ]
    },
    {
      "id": "scope-and-closures",
      "title": "Scope, hoisting and closures",
      "blocks": [
        {
          "type": "p",
          "text": "A **scope** is the region of code where a name is visible. `var` is function-scoped; `let` and `const` are block-scoped, so a variable declared inside an `if` or a loop body cannot leak out. Every declaration is **hoisted**, meaning the engine registers the name when it enters the scope, before running any line. What differs is the state it is in. A `var` is initialised to `undefined` immediately. A `let` or `const` exists but is uninitialised until execution reaches its line, and touching it in that window, the **temporal dead zone**, throws a ReferenceError. That is a feature: it replaces a silent undefined with a loud failure at the exact line."
        },
        {
          "type": "p",
          "text": "Function declarations hoist with their body. A function expression assigned to a `var` is undefined until assigned, so calling it early gives 'is not a function'. `const` freezes the binding, not the value; a `const` array can still be pushed to."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "scope.ts. Hoisting, the temporal dead zone, and the classic loop with var versus let.",
          "source": "console.log('var before declaration:', hoistedVar)\nvar hoistedVar = 1\n\ntry {\n  console.log(late)\n} catch (e) {\n  console.log(`${(e as Error).name}: ${(e as Error).message}`)\n}\nlet late = 2\n\nconsole.log('function declaration hoists whole:', double(4))\nfunction double(n: number) {\n  return n * 2\n}\ntry {\n  console.log(triple(4))\n} catch (e) {\n  console.log(`${(e as Error).name}: ${(e as Error).message}`)\n}\nvar triple = (n: number) => n * 3\n\nconst list = [1]\nlist.push(2)\nconsole.log('const array mutated:', list)\n\nconst out: number[] = []\nfor (var i = 0; i < 3; i++) setTimeout(() => out.push(i), 0)\nconst out2: number[] = []\nfor (let j = 0; j < 3; j++) setTimeout(() => out2.push(j), 0)\nsetTimeout(() => console.log('var loop:', out, 'let loop:', out2), 1)\n\nfunction makeCounter() {\n  let count = 0\n  return { inc: () => ++count, get: () => count }\n}\nconst c1 = makeCounter()\nconst c2 = makeCounter()\nc1.inc()\nc1.inc()\nc2.inc()\nconsole.log('counters are independent:', c1.get(), c2.get())"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output.",
          "source": "$ npx tsx scope.ts\nvar before declaration: undefined\nReferenceError: Cannot access 'late' before initialization\nfunction declaration hoists whole: 8\nTypeError: triple is not a function\nconst array mutated: [ 1, 2 ]\ncounters are independent: 2 1\nvar loop: [ 3, 3, 3 ] let loop: [ 0, 1, 2 ]"
        },
        {
          "type": "p",
          "text": "With `var` there is one `i` for the whole function, and all three callbacks run after the loop ends, when `i` is 3. With `let`, the loop header creates a fresh binding per iteration. This is a **closure**: a function bundled with the variables of the scope where it was created. It captures the variable, not a copy of its value."
        },
        {
          "type": "p",
          "text": "Closures give you private state without classes: `makeCounter` returns two functions sharing a hidden `count`, and each call creates an independent one (the `counters` line). Debounce and memoise are the same pattern."
        },
        {
          "type": "p",
          "text": "The cost of closures is memory. The engine keeps a scope alive for as long as any function created in it is reachable. In V8 the scope is shared between all closures created in the same function call, so one closure that mentions a big object keeps it alive even if you only hold on to a different closure that never touches it. The next script shows that, using four 50 MB buffers."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "closure-memory.ts. Run with node --expose-gc so the script can force a collection and read exact numbers.",
          "source": "const gc = (globalThis as unknown as { gc: () => void }).gc\nconst mb = () => Math.round(process.memoryUsage().arrayBuffers / 1e6)\n\nfunction holdsBigAndSmall() {\n  const big = Buffer.alloc(50e6)\n  const useBig = () => big.length\n  void useBig\n  return () => 'small'\n}\n\ngc()\nconsole.log('baseline MB:', mb())\nlet keep: (() => string)[] = []\nfor (let i = 0; i < 4; i++) keep.push(holdsBigAndSmall())\ngc()\nconsole.log('4 returned closures that never touch big, MB:', mb())\nkeep = []\ngc()\nconsole.log('after dropping closures, MB:', mb())"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. arrayBuffers is the memory held by Buffers, in megabytes.",
          "source": "$ node --expose-gc --import tsx closure-memory.ts\nbaseline MB: 0\n4 returned closures that never touch big, MB: 200\nafter dropping closures, MB: 0"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: 200 MB retained by closures that never read it",
          "text": "Each call to `holdsBigAndSmall` allocates 50 MB, and `useBig` (never returned) mentions `big`, so V8 stores `big` in the scope shared by every closure from that call. The function we return does not read `big`, yet four of them hold 4 x 50 = 200 MB, which is exactly what the second line reports. Dropping the array and collecting returns it to 0. The lesson is practical: a long-lived listener, cache or timer callback can retain far more than it uses. Keep closures small, create them in a function with a narrow scope, and remove listeners on teardown."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: how leaks are found",
          "text": "The usual method is to take a heap snapshot (Chrome DevTools can attach to Node through `--inspect`), exercise the suspect path, take a second and compare what grew. The script above is the same idea in miniature."
        }
      ]
    },
    {
      "id": "this-prototypes-classes",
      "title": "How this is decided, then prototypes and classes",
      "blocks": [
        {
          "type": "p",
          "text": "`this` is the most misread keyword in the language because it looks like a variable and behaves like an argument. For an ordinary function, `this` is decided at the call site, by how the function is invoked, never by where it was written. There are four rules and a precedence between them."
        },
        {
          "type": "list",
          "items": [
            "`obj.method()` sets `this` to `obj`, the object before the dot (the receiver).",
            "A plain call `fn()` has no receiver, so `this` is `undefined` in strict mode. Modules and class bodies are always strict; only old sloppy scripts fall back to the global object.",
            "`fn.call(thisArg, ...args)` and `fn.apply(thisArg, argsArray)` call immediately with an explicit `this`. `fn.bind(thisArg)` returns a new function with `this` permanently fixed, and a bound function ignores later call, apply or bind.",
            "`new Fn()` creates a fresh object and uses it as `this`. Arrow functions are the exception to everything above: they have no `this` of their own and read it from the surrounding scope, which nothing can change."
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "this.ts. Receivers, call, bind, a detached method, an arrow versus a function callback, and the Cart bug.",
          "source": "type Named = { name: string }\nconst user = {\n  name: 'Ada',\n  greet(this: Named) {\n    return 'hi ' + this.name\n  },\n}\nconsole.log(user.greet())\nconsole.log(user.greet.call({ name: 'Bob' }))\nconsole.log(user.greet.bind(user).call({ name: 'Cy' }))\n\nconst detached = user.greet as () => string\ntry {\n  detached()\n} catch (e) {\n  console.log((e as Error).message)\n}\n\nconst timer = {\n  n: 0,\n  withArrow() {\n    ;[1, 2, 3].forEach(() => { this.n++ })\n    return this.n\n  },\n  withFunction() {\n    ;[1, 2, 3].forEach(function (this: { n: number }) { this.n++ })\n    return this.n\n  },\n}\nconsole.log('arrow keeps this:', timer.withArrow())\ntry {\n  timer.withFunction()\n} catch (e) {\n  console.log('function callback:', (e as Error).message)\n}\n\nclass Cart {\n  items: string[] = []\n  add(item: string) {\n    this.items.push(item)\n  }\n  handle = (item: string) => this.add(item)\n  addAllBroken(list: string[]) {\n    list.forEach(this.add)\n  }\n  addAll(list: string[]) {\n    list.forEach((item) => this.add(item))\n  }\n}\nconst cart = new Cart()\ntry {\n  cart.addAllBroken(['a'])\n} catch (e) {\n  console.log('forEach(this.add):', (e as Error).message)\n}\ncart.addAll(['a', 'b'])\nconst cb = cart.handle\ncb('c')\nconsole.log(cart.items)\nconsole.log('Math.max.apply:', Math.max.apply(null, [4, 9, 2]))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output.",
          "source": "$ npx tsx this.ts\nhi Ada\nhi Bob\nhi Ada\nCannot read properties of undefined (reading 'name')\narrow keeps this: 3\nfunction callback: Cannot read properties of undefined (reading 'n')\nforEach(this.add): Cannot read properties of undefined (reading 'items')\n[ 'a', 'b', 'c' ]\nMath.max.apply: 9"
        },
        {
          "type": "p",
          "text": "The third line shows bind winning over call: the bound function ignores the `{ name: 'Cy' }` receiver and still says Ada. The detached method fails because `const detached = user.greet` copies the function and leaves the object behind. This is also what happens to `list.forEach(this.add)`: the method is read off the instance and handed over as a bare function, `forEach` calls it with no receiver, and `this.items` throws. The error message even tells you which: the thing read from was undefined and the property was `items`."
        },
        {
          "type": "p",
          "text": "Three fixes, in the order I would reach for them. Wrap in an arrow at the call site: `list.forEach((item) => this.add(item))`. Use `for...of`, which has no callback and so no `this` problem. Or define the member as an arrow class field (`handle = (item) => this.add(item)`), right for members passed around as event handlers, at the cost of one function per instance and no `super` access. The `[ 'a', 'b', 'c' ]` line shows the field working detached."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: catch it before runtime",
          "text": "The typescript-eslint rule `unbound-method` flags a method reference used without being called, which would have caught `forEach(this.add)`. In TypeScript you can also declare a `this` parameter (`greet(this: Named)`), as the script above does, so calling a detached method is a compile error. And write the test through the real call path, since a test that calls `track(event)` directly keeps the receiver intact and passes while production fails."
        },
        {
          "type": "p",
          "text": "Every object has an internal link to another object, its **prototype**. Reading `obj.x` checks obj's own properties first, then follows the link to its prototype, then that object's prototype, and so on until `Object.prototype` and finally `null`. That ordered walk is the **prototype chain**. Writing a property always creates or updates an own property on the object itself; it never changes the prototype, which is what lets a single method be shared by a million instances while each instance still has its own state."
        },
        {
          "type": "p",
          "text": "A constructor function has a `prototype` property, and `new Fn()` creates an object whose link points at it. The `class` keyword is mostly syntax over that mechanism: methods go on `Class.prototype`, `extends` wires up the chain and `super` calls up it. The differences are real, though, and the script below demonstrates each: class constructors cannot be called without `new`, class methods are not enumerable, derived constructors must call `super()` before touching `this`, and `#private` fields are enforced by the engine while TypeScript's `private` keyword is erased."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "prototypes.ts. Walks the chain, shows shadowing, hand-rolls new, then the class rules and a prototype pollution bug with its fix.",
          "source": "class Animal {\n  speak() { return 'generic noise' }\n}\nclass Dog extends Animal {\n  bark() { return 'woof' }\n}\nconst d = new Dog()\n\nconst chain: string[] = []\nfor (let p = Object.getPrototypeOf(d); p; p = Object.getPrototypeOf(p)) chain.push(p.constructor.name)\nconsole.log('chain:', 'd ->', chain.join(' -> '), '-> null')\nconsole.log('own keys of d:', Object.keys(d), 'speak is own:', Object.hasOwn(d, 'speak'))\nconsole.log('methods on Dog.prototype:', Object.getOwnPropertyNames(Dog.prototype))\n\nd.speak = () => 'shadowed'\nconsole.log('write creates own property:', d.speak(), '| prototype untouched:', new Animal().speak())\n\nfunction myNew<T>(Ctor: { prototype: object }, init: (self: T) => void): T {\n  const obj = Object.create(Ctor.prototype) as T\n  init(obj)\n  return obj\n}\nfunction Legacy(this: { name: string }, name: string) {\n  this.name = name\n}\nLegacy.prototype.hi = function (this: { name: string }) {\n  return 'hi ' + this.name\n}\nconst l = myNew<{ name: string; hi(): string }>(Legacy, (self) => Legacy.call(self, 'Ada'))\nconsole.log('hand-made new:', l.hi(), '| instanceof:', l instanceof (Legacy as unknown as new () => object))\nconsole.log('for...in sees prototype methods:', (() => { const k: string[] = []; for (const key in l) k.push(key); return k })())\nconsole.log('for...in on class instance:', (() => { const k: string[] = []; for (const key in d) k.push(key); return k })())\n\ntry {\n  ;(Dog as unknown as () => void)()\n} catch (e) {\n  console.log((e as Error).message)\n}\n\nclass Base { constructor(public id: number) {} }\nclass Derived extends Base {\n  constructor(id: number, public label: string) {\n    // @ts-expect-error demonstrating the runtime error: this before super()\n    this.label = label\n    super(id)\n  }\n}\ntry { new Derived(1, 'x') } catch (e) { console.log(`${(e as Error).name}: ${(e as Error).message}`) }\n\nclass Counter {\n  #hidden = 1\n  private visible = 2\n  read() { return this.#hidden + this.visible }\n}\nconst c = new Counter()\nconsole.log('keys:', Object.keys(c), '| TS private is a runtime field:', (c as unknown as { visible: number }).visible)\n\nfunction unsafeMerge(target: Record<string, unknown>, source: Record<string, unknown>) {\n  for (const key of Object.keys(source)) {\n    const value = source[key]\n    if (typeof value === 'object' && value !== null) {\n      if (target[key] === undefined) target[key] = {}\n      unsafeMerge(target[key] as Record<string, unknown>, value as Record<string, unknown>)\n    } else {\n      target[key] = value\n    }\n  }\n}\nfunction safeMerge(target: Record<string, unknown>, source: Record<string, unknown>) {\n  for (const key of Object.keys(source)) {\n    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue\n    const value = source[key]\n    if (typeof value === 'object' && value !== null) {\n      if (!Object.hasOwn(target, key)) target[key] = {}\n      safeMerge(target[key] as Record<string, unknown>, value as Record<string, unknown>)\n    } else {\n      target[key] = value\n    }\n  }\n}\nconst payload = JSON.parse('{\"__proto__\":{\"isAdmin\":true}}')\nsafeMerge({}, payload)\nconsole.log('after safeMerge, fresh {}.isAdmin =', ({} as Record<string, unknown>).isAdmin)\nunsafeMerge({}, payload)\nconsole.log('after unsafeMerge, fresh {}.isAdmin =', ({} as Record<string, unknown>).isAdmin)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output.",
          "source": "$ npx tsx prototypes.ts\nchain: d -> Dog -> Animal -> Object -> null\nown keys of d: [] speak is own: false\nmethods on Dog.prototype: [ 'constructor', 'bark' ]\nwrite creates own property: shadowed | prototype untouched: generic noise\nhand-made new: hi Ada | instanceof: true\nfor...in sees prototype methods: [ 'name', 'hi' ]\nfor...in on class instance: [ 'speak' ]\nClass constructor Dog cannot be invoked without 'new'\nReferenceError: Must call super constructor in derived class before accessing 'this' or returning from derived constructor\nkeys: [ 'visible' ] | TS private is a runtime field: 2\nafter safeMerge, fresh {}.isAdmin = undefined\nafter unsafeMerge, fresh {}.isAdmin = true"
        },
        {
          "type": "p",
          "text": "Read the first four lines as the model: the chain is `d -> Dog -> Animal -> Object -> null`, `d` owns nothing, the methods live on `Dog.prototype`, and assigning `d.speak` shadows the inherited method on that one object while `new Animal()` is untouched. `myNew` is what `new` does: create an object linked to the prototype, run the constructor against it, return it. `for...in` lists inherited enumerable properties, which is why it lists `hi` for the old-style object but only `speak` (the own shadow) for the class instance."
        },
        {
          "type": "p",
          "text": "The last two lines are a security lesson worth knowing by name, **prototype pollution**. A recursive merge that copies keys from untrusted JSON walks into `__proto__`, which `JSON.parse` creates as an ordinary own key, and writes to `Object.prototype`. Afterwards every object in the process has `isAdmin` set to true. The fix has three layers: skip `__proto__`, `constructor` and `prototype` keys when merging; check own properties with `Object.hasOwn` rather than reading through the chain; and when you want a dictionary of arbitrary keys use a `Map` or `Object.create(null)`. The defensive position is to assume any recursive merge of request data is a risk until it handles those keys."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: composition over inheritance",
          "text": "Classes earn their place when you need many instances with shared methods. I keep hierarchies one level deep and pass collaborators in as constructor arguments. Use `#private` when privacy is a real guarantee, and remember TypeScript's `private` is only advice to the compiler."
        }
      ]
    },
    {
      "id": "arrays-collections-iterators",
      "title": "Arrays, copying, Map, Set and iterators",
      "blocks": [
        {
          "type": "p",
          "text": "Most state bugs in application code are mutation bugs, so it pays to know which array methods change the array. `push`, `pop`, `shift`, `unshift`, `splice`, `sort` and `reverse` mutate in place. `map`, `filter`, `slice`, `concat` and spread build new arrays. Node 20 and current browsers also have `toSorted`, `toReversed` and `toSpliced`, the non-mutating versions of the three awkward ones. `reduce` folds an array into a single value; always pass the initial value, because without it an empty array throws and the first element silently becomes the accumulator."
        },
        {
          "type": "p",
          "text": "Sorting has the famous trap. With no comparator, `sort` converts elements to strings and compares them, so `[10, 9, 1, 100]` becomes `[1, 10, 100, 9]`. Always pass `(a, b) => a - b` for numbers. And before sorting data you do not own, such as React state or a function argument, copy first or use `toSorted`."
        },
        {
          "type": "p",
          "text": "Copying is the other half. Spread (`{ ...obj }`) and `Object.assign` are **shallow**: they copy the top-level properties, so nested objects and arrays are still shared. `structuredClone` makes a deep copy of plain data, including dates, maps, sets and cycles, but it throws a `DataCloneError` on functions, and class instances come back as plain objects with no prototype."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "arrays.ts. Default versus numeric sort, mutating versus non-mutating, reduce without an initial value, shallow versus deep copies.",
          "source": "console.log('default sort:', [10, 9, 1, 100].sort())\nconsole.log('comparator  :', [10, 9, 1, 100].sort((a, b) => a - b))\n\nconst original = [3, 1, 2]\nconst sorted = original.toSorted((a, b) => a - b)\nconsole.log('toSorted leaves original:', original, sorted)\nconst mutated = [3, 1, 2]\nmutated.sort()\nconsole.log('sort mutates in place:', mutated)\n\ntry {\n  ;([] as number[]).reduce((a, b) => a + b)\n} catch (e) {\n  console.log((e as Error).message)\n}\nconsole.log('with initial value:', ([] as number[]).reduce((a, b) => a + b, 0))\n\nconst rec = { name: 'report', tags: ['x'], meta: { v: 1 } }\nconst shallow = { ...rec }\nshallow.tags.push('y')\nshallow.name = 'copy'\nconsole.log('shallow copy leaks nested:', rec)\nconst deep = structuredClone(rec)\ndeep.tags.push('z')\nconsole.log('structuredClone isolates:', rec.tags, deep.tags)\n\nclass Money { constructor(public cents: number) {} format() { return '$' + this.cents / 100 } }\nconst clone = structuredClone({ at: new Date(0), tags: new Set([1]), m: new Money(150) })\nconsole.log('Date kept:', clone.at instanceof Date, '| Set kept:', clone.tags instanceof Set, '| class instance has format():', typeof clone.m.format)\ntry {\n  structuredClone({ fn: () => 1 })\n} catch (e) {\n  console.log((e as Error).name + ': ' + (e as Error).message)\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output.",
          "source": "$ npx tsx arrays.ts\ndefault sort: [ 1, 10, 100, 9 ]\ncomparator  : [ 1, 9, 10, 100 ]\ntoSorted leaves original: [ 3, 1, 2 ] [ 1, 2, 3 ]\nsort mutates in place: [ 1, 2, 3 ]\nReduce of empty array with no initial value\nwith initial value: 0\nshallow copy leaks nested: { name: 'report', tags: [ 'x', 'y' ], meta: { v: 1 } }\nstructuredClone isolates: [ 'x', 'y' ] [ 'x', 'y', 'z' ]\nDate kept: true | Set kept: true | class instance has format(): undefined\nDataCloneError: ()=>1 could not be cloned."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why edits to the draft changed the saved record",
          "text": "A form copies the saved record with `{ ...saved }` into a draft and pushes a tag onto `draft.tags`. The line `shallow copy leaks nested` shows the saved record gaining the tag: the spread copied the reference to the tags array, not the array. Two honest fixes exist. `structuredClone(saved)` works when the record is plain data (the Money line shows it dropping the class's `format` method, so it is the wrong tool for class instances). For large state, copy only the path you change: `{ ...saved, tags: [...saved.tags, 'y'] }`. I prefer the second, because it is cheap and keeps unchanged parts shared."
        },
        {
          "type": "p",
          "text": "A plain object is a record with a fixed shape. When you need a dictionary, use a **Map**. It accepts any key type, keeps insertion order, has a `size`, and has no inherited keys; a plain object already answers true for `'toString' in {}`, which bites you when keys come from users. A **Set** stores unique values with constant-time membership checks, and `[...new Set(items)]` is the one-line dedupe. Both compare keys with SameValueZero, the rule that treats `NaN` as equal to itself (and `+0` as equal to `-0`) but compares objects by identity, so two objects with equal contents are different entries."
        },
        {
          "type": "p",
          "text": "A **WeakMap** holds its object keys weakly: if nothing else references a key, the entry can be garbage collected. That makes it the right place for metadata about objects you do not own, such as per-DOM-node state, without a leak. The trade-off is that it is not iterable and has no size, because its contents can disappear at any time. For a cache with an eviction policy use a normal Map with explicit limits."
        },
        {
          "type": "p",
          "text": "Iteration runs on one protocol. An **iterable** has a `[Symbol.iterator]()` method returning an **iterator**, an object with `next()` that returns `{ value, done }`. `for...of`, spread, destructuring, `Array.from` and `new Map(...)` all consume it, which is why they work on arrays, strings, maps and your own types. A **generator** (`function*`) is the easy way to write one: it pauses at each `yield` and resumes when the consumer asks for the next value, so a sequence can be lazy, even infinite. Leaving a `for...of` early with `break` calls the iterator's `return`, which runs the generator's `finally` block."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "collections.ts. Set equality, Map identity keys, WeakMap limits, a hand-written iterator, a generator with cleanup and an async generator.",
          "source": "console.log('Set size:', new Set([1, 2, 2, '2', NaN, NaN]).size)\n\nconst key = { id: 1 }\nconst m = new Map<object, string>([[key, 'by identity']])\nconsole.log('Map get with same object:', m.get(key), '| with equal literal:', m.get({ id: 1 }))\nconst o: Record<string, string> = {}\no[{ id: 1 } as unknown as string] = 'a'\no[{ id: 2 } as unknown as string] = 'b'\nconsole.log('plain object collapses object keys:', o)\nconst dict: Record<string, number> = {}\nconsole.log('\"toString\" in {}:', 'toString' in dict, '| in Map:', new Map().has('toString'))\n\nconst wm = new WeakMap<object, number>()\nwm.set(key, 1)\nconsole.log('WeakMap has size:', 'size' in wm, '| is iterable:', Symbol.iterator in wm)\n\nconst iterable = {\n  from: 1,\n  to: 3,\n  [Symbol.iterator]() {\n    let n = this.from\n    const to = this.to\n    return {\n      next() {\n        if (n > to) return { value: undefined, done: true }\n        return { value: n++, done: false }\n      },\n    }\n  },\n}\nconsole.log('spread of hand-written iterable:', [...iterable])\n\nfunction* naturals() {\n  try {\n    let n = 1\n    while (true) yield n++\n  } finally {\n    console.log('generator cleanup ran')\n  }\n}\nfor (const n of naturals()) {\n  if (n > 3) break\n  console.log('pulled', n)\n}\n\nasync function* pages() {\n  for (let p = 1; p <= 3; p++) {\n    await new Promise((r) => setTimeout(r, 5))\n    yield { page: p, items: [p * 10, p * 10 + 1] }\n  }\n}\nfor await (const pg of pages()) {\n  console.log('page', pg.page, pg.items)\n  if (pg.page === 2) break\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The Set holds 1, 2, the string 2 and NaN, so its size is 4.",
          "source": "$ npx tsx collections.ts\nSet size: 4\nMap get with same object: by identity | with equal literal: undefined\nplain object collapses object keys: { '[object Object]': 'b' }\n\"toString\" in {}: true | in Map: false\nWeakMap has size: false | is iterable: false\nspread of hand-written iterable: [ 1, 2, 3 ]\npulled 1\npulled 2\npulled 3\ngenerator cleanup ran\npage 1 [ 10, 11 ]\npage 2 [ 20, 21 ]"
        },
        {
          "type": "p",
          "text": "Two details in that output. The plain object turned both key objects into the string `[object Object]`, so the second write overwrote the first; a Map would have kept both. And the generator printed `generator cleanup ran` after the break, not before: `break` triggered the cleanup. Async generators plus `for await...of` are how you page through an API one request at a time while letting the consumer stop early, and I reach for them before writing manual cursor loops."
        }
      ]
    },
    {
      "id": "event-loop",
      "title": "The event loop: one thread, a call stack and two kinds of queue",
      "blocks": [
        {
          "type": "p",
          "text": "JavaScript runs your code on one thread. There is a **call stack** of functions currently executing, and when it is empty the runtime picks the next piece of waiting work. Waiting work comes in two kinds. **Microtasks** are promise callbacks (`then`, `catch`, `finally`, the code after `await`) and `queueMicrotask`; the runtime drains the whole microtask queue after each task, before anything else. **Macrotasks** are timers, I/O completions and, in browsers, UI events; the loop takes one, runs it, drains microtasks, and repeats. Node adds `process.nextTick`, a queue that is processed before promise microtasks in a CommonJS script."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The shape of one turn of the loop, simplified. Node splits the macrotask side into phases.",
          "source": "  call stack (your synchronous code)\n        |\n        v   stack empty\n  +-----------------------------+\n  | 1. process.nextTick queue   |  Node only\n  | 2. promise microtask queue  |  drained completely, including new entries\n  +-----------------------------+\n        |\n        v\n  +-----------------------------+      Node phases per turn (libuv):\n  | next macrotask              |      timers -> pending -> poll (I/O) ->\n  | (timer, I/O, setImmediate)  |      check (setImmediate) -> close\n  +-----------------------------+\n        |\n        +----> back to the top"
        },
        {
          "type": "p",
          "text": "Node's documentation lists the phases: timers, pending callbacks, idle and prepare (internal), poll (I/O callbacks), check (`setImmediate`) and close callbacks. It adds that from libuv 1.45.0, shipped in Node 20, timers run after the poll phase. The two ordering rules that matter: from the main module `setTimeout(fn, 0)` versus `setImmediate(fn)` is non-deterministic, but inside an I/O callback `setImmediate` always runs first."
        },
        {
          "type": "p",
          "text": "The script below puts one of everything in the queue and numbers each line in the order a CommonJS file prints them. It exists in two forms, an ES module (`order.mjs`) and a CommonJS file (`order.cjs`), because the two differ in a way that surprises people."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "order.mjs. Run it as written, then again as order.cjs with the two lines marked in the file changed to require and __filename.",
          "source": "import { readFile } from 'node:fs'\n\nconsole.log('1 sync start')\nsetTimeout(() => console.log('7 setTimeout 0'), 0)\nsetImmediate(() => console.log('8 setImmediate'))\nprocess.nextTick(() => console.log('3 process.nextTick'))\nPromise.resolve().then(() => console.log('4 promise.then'))\nqueueMicrotask(() => console.log('5 queueMicrotask'))\n\nasync function job() {\n  console.log('2 job starts (sync part of an async function)')\n  await null\n  console.log('6 job resumes after await')\n}\njob()\nconsole.log('2b sync end')\n\nreadFile(import.meta.filename, () => {\n  setTimeout(() => console.log('io: setTimeout 0'), 0)\n  setImmediate(() => console.log('io: setImmediate'))\n})"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output, ES module first, then the CommonJS version of the same program.",
          "source": "$ node order.mjs\n1 sync start\n2 job starts (sync part of an async function)\n2b sync end\n4 promise.then\n5 queueMicrotask\n6 job resumes after await\n3 process.nextTick\n8 setImmediate\n7 setTimeout 0\nio: setImmediate\nio: setTimeout 0\n\n$ node order.cjs\n1 sync start\n2 job starts (sync part of an async function)\n2b sync end\n3 process.nextTick\n4 promise.then\n5 queueMicrotask\n6 job resumes after await\n7 setTimeout 0\n8 setImmediate\nio: setImmediate\nio: setTimeout 0"
        },
        {
          "type": "p",
          "text": "In both, synchronous lines run first, including an `async` function up to its first `await`. Then microtasks. In CommonJS, `process.nextTick` runs before the promise callbacks; in the ES module it runs after them, because an ES module is itself evaluated inside a promise job and the microtask queue drains first. Do not write code that depends on this: use `queueMicrotask` or a promise, and avoid `nextTick` in new code. The last two lines show the I/O rule: inside a `readFile` callback, `setImmediate` beat `setTimeout(0)`. From the main module those two can print in either order, so lines 7 and 8 can swap between runs."
        },
        {
          "type": "p",
          "text": "Now the consequences. With one thread, synchronous work blocks everything: timers fire late, requests wait, a browser page freezes. And because the microtask queue drains to empty, microtasks that keep scheduling microtasks starve timers and I/O just as surely. The script measures both with a probe timer that should fire every 10 ms."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "lag.ts. A 300 ms synchronous loop delays a 10 ms timer; 200,000 chained microtasks delay a 0 ms timer.",
          "source": "let last = performance.now()\nlet worst = 0\nconst probe = setInterval(() => {\n  const now = performance.now()\n  worst = Math.max(worst, now - last - 10)\n  last = now\n}, 10)\n\nsetTimeout(() => {\n  const end = Date.now() + 300\n  while (Date.now() < end) { /* synchronous work: nothing else can run */ }\n}, 50)\n\nsetTimeout(() => {\n  clearInterval(probe)\n  console.log('worst extra delay of a 10ms timer, ms:', Math.round(worst / 50) * 50, '(approximate, machine dependent)')\n}, 600)\n\nlet n = 0\nfunction spin() {\n  if (++n < 200_000) queueMicrotask(spin)\n}\nsetTimeout(() => {\n  setTimeout(() => console.log('0ms timer finally ran after', n, 'chained microtasks'), 0)\n  spin()\n}, 700)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The delay value is machine dependent and rounded to the nearest 50 ms; the microtask count is deterministic.",
          "source": "$ npx tsx lag.ts\nworst extra delay of a 10ms timer, ms: 300 (approximate, machine dependent)\n0ms timer finally ran after 200000 chained microtasks"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: reading the lag number",
          "text": "The probe timer asked to fire every 10 ms and the worst gap was about 300 ms longer. That matches the loop that blocked for 300 ms: nothing else on the thread, including the probe, could run until it returned. If that loop were a `JSON.parse` of a 40 MB request or a regex with catastrophic backtracking, every other request on the process would wait the same 300 ms, which shows up as a latency spike across unrelated endpoints. The fix is to move heavy work off the main thread (worker threads or another process), stream large inputs, or split the work into chunks that yield with `setImmediate`."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: measure loop delay in production",
          "text": "Node ships `perf_hooks.monitorEventLoopDelay`, a histogram of how late the loop runs its timers. Export its p99 next to request latency; a rising p99 with flat I/O latency points at CPU work on the main thread. Field troubleshooting runs it against a blocked loop."
        }
      ]
    },
    {
      "id": "promises-and-async",
      "title": "Promises, async/await and the combinators",
      "blocks": [
        {
          "type": "p",
          "text": "A **promise** is an object representing a value that will exist later. It is pending, then settles once, either fulfilled with a value or rejected with a reason. `then` registers callbacks and returns a new promise, so chains compose: a value returned from a `then` callback fulfils the next promise, and a thrown error rejects it and skips forward to the next `catch`. `finally` runs either way and passes the result through."
        },
        {
          "type": "p",
          "text": "`async` and `await` are syntax over the same machinery. An `async` function always returns a promise. `await x` pauses that function, schedules its continuation as a microtask once `x` settles, and lets the caller continue; a rejection becomes a thrown exception at the `await`, which a normal `try/catch` handles. The code before the first `await` runs synchronously, as the previous section's output showed."
        },
        {
          "type": "p",
          "text": "Four combinators cover almost every need. `Promise.all` waits for every promise and rejects on the first failure. `Promise.allSettled` waits for everything and reports each outcome, so one failure never hides the others. `Promise.race` settles with the first promise to settle, success or failure. `Promise.any` fulfils with the first success and rejects with an `AggregateError` only if all fail."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "promises.ts. Sequential versus parallel waiting, the four combinators over the same three tasks, and a then-chain with a thrown error.",
          "source": "const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))\nconst ok = (v: string, ms: number) => sleep(ms).then(() => v)\nconst fail = (v: string, ms: number) => sleep(ms).then(() => { throw new Error(v) })\nconst round = (ms: number) => Math.round(ms / 50) * 50\n\nasync function timed(label: string, fn: () => Promise<unknown>) {\n  const t0 = performance.now()\n  let result: unknown\n  try { result = await fn() } catch (e) { result = 'rejected: ' + (e as Error).message }\n  console.log(label.padEnd(24), JSON.stringify(result), `~${round(performance.now() - t0)}ms`)\n}\nconst mk = () => [ok('A', 100), fail('B', 50), ok('C', 150)] as const\n\nawait timed('sequential 3 x 100ms', async () => { for (let i = 0; i < 3; i++) await sleep(100); return 'done' })\nawait timed('parallel 3 x 100ms', () => Promise.all([sleep(100), sleep(100), sleep(100)]).then(() => 'done'))\nawait timed('Promise.all', () => Promise.all(mk()))\nawait timed('Promise.allSettled', () => Promise.allSettled(mk()).then((r) => r.map((x) => x.status)))\nawait timed('Promise.race', () => Promise.race(mk()))\nawait timed('Promise.any', () => Promise.any(mk()))\nawait timed('Promise.any all fail', () => Promise.any([fail('x', 10), fail('y', 20)]).catch((e: AggregateError) => e.constructor.name + ' of ' + e.errors.length))\n\nconst chain = await Promise.resolve(1)\n  .then((v) => v + 1)\n  .then(() => { throw new Error('boom') })\n  .then(() => 'skipped')\n  .catch((e: Error) => 'caught ' + e.message)\n  .finally(() => console.log('finally runs either way'))\nconsole.log(chain)\nawait sleep(150)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Each task is A succeeds at 100 ms, B fails at 50 ms, C succeeds at 150 ms. Times are rounded to 50 ms and machine dependent.",
          "source": "$ npx tsx promises.ts\nsequential 3 x 100ms     \"done\" ~300ms\nparallel 3 x 100ms       \"done\" ~100ms\nPromise.all              \"rejected: B\" ~50ms\nPromise.allSettled       [\"fulfilled\",\"rejected\",\"fulfilled\"] ~150ms\nPromise.race             \"rejected: B\" ~50ms\nPromise.any              \"A\" ~100ms\nPromise.any all fail     \"AggregateError of 2\" ~0ms\nfinally runs either way\ncaught boom"
        },
        {
          "type": "p",
          "text": "Read the timings as the semantics. Three 100 ms sleeps take about 300 ms awaited one after another and about 100 ms started together, so awaiting independent calls in a loop is the commonest accidental slowdown. `all` and `race` both finish at the 50 ms failure; `allSettled` waits for the slowest (150 ms) and returns three outcomes; `any` ignores B and returns A at 100 ms. In the chain, the thrown error skipped the next `then` and landed in `catch`, and `finally` ran regardless."
        },
        {
          "type": "p",
          "text": "Now the bug that every team ships once. `forEach` does not wait for the promises its async callback returns, so the surrounding function carries on before any work is done, and any error inside becomes an unhandled rejection that no `try/catch` around the loop can see. Use `for...of` with `await` when order matters, `Promise.all(items.map(...))` when it does not, and a small pool when you need a concurrency limit, because firing 10,000 requests at once exhausts sockets and rate limits."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "foreach.ts. forEach(async) returns before the work, for...of and Promise.all both finish it, and a worker pool caps concurrency.",
          "source": "const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))\nconst saved: number[] = []\nasync function save(id: number) { await sleep(20); saved.push(id) }\n\nconst ids = [1, 2, 3]\nids.forEach(async (id) => { await save(id) })\nconsole.log('forEach(async): saved right after =', saved)\n\nawait sleep(50)\nsaved.length = 0\nfor (const id of ids) await save(id)\nconsole.log('for...of + await: saved =', saved)\n\nsaved.length = 0\nawait Promise.all(ids.map(save))\nconsole.log('Promise.all(map): saved =', saved.sort())\n\nasync function pool<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {\n  const results: R[] = new Array(items.length)\n  let next = 0\n  async function worker() {\n    while (next < items.length) {\n      const i = next++\n      results[i] = await fn(items[i])\n    }\n  }\n  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))\n  return results\n}\nlet running = 0, peak = 0\nconst out = await pool([1, 2, 3, 4, 5, 6], 2, async (n) => {\n  running++; peak = Math.max(peak, running)\n  await sleep(20)\n  running--\n  return n * n\n})\nconsole.log('pool results:', out, '| peak concurrency:', peak)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The pool processed six items with at most two running at once.",
          "source": "$ npx tsx foreach.ts\nforEach(async): saved right after = []\nfor...of + await: saved = [ 1, 2, 3 ]\nPromise.all(map): saved = [ 1, 2, 3 ]\npool results: [ 1, 4, 9, 16, 25, 36 ] | peak concurrency: 2"
        },
        {
          "type": "p",
          "text": "The first line is the bug: right after `forEach`, `saved` is empty. The pool works by starting `limit` workers that each pull the next index until none remain; `next++` is safe without locks because JavaScript runs one piece of code at a time, so the increment cannot interleave with another worker's. The peak-concurrency counter confirms the limit of 2."
        },
        {
          "type": "p",
          "text": "Finally, a rejection nobody handles. As of Node 15 and later, the default mode for an unhandled rejection is `throw`: it is raised as an uncaught exception and the process exits with a non-zero code. The Node CLI documentation lists the alternatives (`strict`, `warn`, `none`, `warn-with-error-code`), and you will see `warn` in old configs that were written to make the crash go away. A crash is the better default. It tells you a failure has no owner."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "unhandled.mjs. An async function throws and nothing awaits or catches it.",
          "source": "async function charge() {\n  throw new Error('card declined')\n}\ncharge()\nsetTimeout(() => console.log('never printed'), 100)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of the default mode, its exit code, and the same program with the older warn mode.",
          "source": "$ node unhandled.mjs\n  throw new Error('card declined')\nError: card declined\nNode.js v20.20.2\n\n$ node unhandled.mjs; echo \"exit code: $?\"\nexit code: 1\n\n$ node --unhandled-rejections=warn unhandled.mjs\n(node:PID) UnhandledPromiseRejectionWarning: Error: card declined\n(node:16953) UnhandledPromiseRejectionWarning: Unhandled promise rejection. This error originated either by throwing inside of an async function without a catch block, or by rejecting a promise which was not handled with .catch(). To terminate the node process on unhandled promise rejection, use the CLI flag `--unhandled-rejections=strict` (see https://nodejs.org/api/cli.html#cli_unhandled_rejections_mode). (rejection id: 1)\nnever printed"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: floating promises are lint errors",
          "text": "The typescript-eslint rule `no-floating-promises` reports a promise that is neither awaited nor given a `catch`, which is exactly the shape of `charge()` above. Turn it on, add a top-level `process.on('unhandledRejection')` handler that logs and exits so a crash leaves evidence, and let the process manager restart the service. For timeouts, `AbortSignal.timeout(ms)` passed to `fetch` is the modern replacement for racing a timer by hand; the fetch section shows it."
        }
      ]
    },
    {
      "id": "modules",
      "title": "Modules: ES modules, CommonJS and the interop between them",
      "blocks": [
        {
          "type": "p",
          "text": "JavaScript has two module systems and a decade of tools that blur them. **CommonJS** is the original Node system: `require()` is an ordinary synchronous function, `module.exports` is whatever you assign, and `__dirname` and `__filename` are injected per file. **ES modules** are the language standard: static `import` and `export` statements resolved before any code runs, always strict, with `await` allowed at the top level, and `import.meta` instead of injected variables. Node decides which system a file uses from its extension (`.mjs` is ESM, `.cjs` is CommonJS) and, for `.js`, from the nearest `package.json`: `\"type\": \"module\"` makes `.js` files ESM."
        },
        {
          "type": "table",
          "caption": "The differences you actually trip over",
          "head": [
            "Topic",
            "CommonJS",
            "ES modules"
          ],
          "rows": [
            [
              "Loading",
              "require(), synchronous, resolved at run time",
              "import, static, resolved before execution; import() is the dynamic form"
            ],
            [
              "Relative imports",
              "Extension optional, directory index works",
              "Extension required: import './util.js'"
            ],
            [
              "File path of the current file",
              "__dirname, __filename",
              "import.meta.dirname and import.meta.filename (added in Node 21.2.0 and 20.11.0), or fileURLToPath(import.meta.url)"
            ],
            [
              "Top-level await",
              "Not allowed",
              "Allowed"
            ],
            [
              "Exports",
              "module.exports = anything",
              "Named exports and one default"
            ],
            [
              "Strictness",
              "Sloppy unless declared",
              "Always strict"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Interop is where the errors are. An ES module can import CommonJS: the default import is the whole `module.exports`, and Node tries to detect named exports with static analysis. The Node documentation calls this a heuristic that does not always correctly detect named exports, and says the default import is the safer form. The other direction used to be impossible. As of Node 20.19.0 (and 22.12.0) `require()` can load a synchronous ES module without a flag, and the returned object is the module namespace with the default export under `.default`; a module graph that contains top-level `await` throws `ERR_REQUIRE_ASYNC_MODULE`. On a Node older than 20.19, you must use `import()`, which works from both systems and returns a promise."
        },
        {
          "type": "p",
          "text": "Lab 3 reproduces each error message. Here are the two most useful checks first: the portable way to get the current directory, and the named-export detection rule on two CommonJS files written differently."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "The four files behind the output below. Lab 3 creates them in lab3/esm, a folder whose package.json says type module.",
          "source": "// c-dirname-ok.js\nimport { dirname, join } from 'node:path'\nimport { fileURLToPath } from 'node:url'\n\nconsole.log('import.meta.dirname :', import.meta.dirname.endsWith('esm'))\nconsole.log('portable equivalent  :', join(dirname(fileURLToPath(import.meta.url)), 'data.json').endsWith('esm/data.json'))\n\n// legacy.cjs\nmodule.exports = { sub: (a, b) => a - b, version: '1.0.0' }\n\n// legacy2.cjs\nexports.sub = (a, b) => a - b\nexports.version = '1.0.0'\n\n// f2-cjs-detected.js\nimport { sub } from './legacy2.cjs'\nimport legacy from './legacy.cjs'\nconsole.log(sub(5, 3), legacy.sub(5, 3), Object.keys(legacy))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Both CommonJS files work through the default import, and the exports.sub style is also detected as a named export.",
          "source": "$ node c-dirname-ok.js\nimport.meta.dirname : true\nportable equivalent  : true\n\n$ node f2-cjs-detected.js\n2 2 [ 'sub', 'version' ]"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: pick one system and write it down",
          "text": "New code should be ESM with `\"type\": \"module\"` and explicit file extensions in relative imports. When TypeScript compiles for Node (`\"module\": \"nodenext\"`), it enforces the same extension rule at compile time, so a missing `.js` fails in `tsc` and not in production. Keep CommonJS only for tools that demand it, and use the `.cjs` extension so the intent is visible in the file name."
        }
      ]
    },
    {
      "id": "data-at-the-boundaries",
      "title": "Data at the boundaries: numbers, JSON, dates and fetch",
      "blocks": [
        {
          "type": "p",
          "text": "JavaScript has one number type, an IEEE 754 double. It represents integers exactly up to `Number.MAX_SAFE_INTEGER` (2^53 - 1, which is 9007199254740991) and most decimal fractions only approximately, because they have no finite binary expansion. So `0.1 + 0.2` is `0.30000000000000004`. For money, store integer cents (or use a decimal library), do arithmetic on the integers and format at the edge. Compare floats with a tolerance, never `===`. `BigInt` handles integers beyond the safe range, but it does not mix with numbers in arithmetic and `JSON.stringify` refuses it."
        },
        {
          "type": "p",
          "text": "JSON carries only strings, numbers, booleans, null, arrays and objects. `JSON.stringify` silently drops `undefined` and function properties, turns `NaN` into `null`, turns an `undefined` array slot into `null`, and turns a `Date` into its ISO string. `JSON.parse` does not turn it back, so a field that was a Date on the way out is a string on the way in."
        },
        {
          "type": "p",
          "text": "Dates have two traps. A date-only ISO string such as `'2024-03-10'` is parsed as UTC midnight, while `'2024-03-10T00:00:00'` with a time and no zone is parsed as local time, so the same calendar day gives different instants. And `getMonth()` is zero-based. Store and transmit instants as ISO strings in UTC, convert to a time zone only for display, and set `TZ` explicitly in tests so they do not depend on the machine."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "numbers.ts. Floating point, cents, toFixed, safe integers, JSON round trips and time zone handling.",
          "source": "console.log('0.1 + 0.2 =', 0.1 + 0.2, '| equals 0.3:', 0.1 + 0.2 === 0.3)\nconsole.log('within EPSILON:', Math.abs(0.1 + 0.2 - 0.3) < Number.EPSILON)\nconsole.log('19.99 * 3 =', 19.99 * 3, '| in cents:', Math.round(19.99 * 100) * 3)\nconsole.log('1.005.toFixed(2) =', (1.005).toFixed(2), '| 1.255.toFixed(2) =', (1.255).toFixed(2))\nconsole.log('MAX_SAFE_INTEGER + 2 =', Number.MAX_SAFE_INTEGER + 2, '| as bigint:', BigInt(Number.MAX_SAFE_INTEGER) + 2n)\n\ntry { JSON.stringify({ id: 10n }) } catch (e) { console.log((e as Error).message) }\nconsole.log(JSON.stringify({ a: undefined, b: () => 1, c: NaN, d: new Date(0), e: [undefined] }))\nconst parsed = JSON.parse('{\"at\":\"1970-01-01T00:00:00.000Z\"}') as { at: unknown }\nconsole.log('JSON.parse leaves dates as', typeof parsed.at)\n\nconsole.log('TZ =', process.env.TZ)\nconsole.log('date-only string  :', new Date('2024-03-10').toString())\nconsole.log('date-time string  :', new Date('2024-03-10T00:00:00').toString())\nconsole.log('toISOString       :', new Date('2024-03-10T00:00:00').toISOString())\nconsole.log('invalid date:', new Date('not a date').getTime(), String(new Date('x')))\nconsole.log('getMonth() of March:', new Date(2024, 2, 1).getMonth())"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output with TZ=America/New_York so the date lines are reproducible.",
          "source": "$ TZ=America/New_York npx tsx numbers.ts\n0.1 + 0.2 = 0.30000000000000004 | equals 0.3: false\nwithin EPSILON: true\n19.99 * 3 = 59.97 | in cents: 5997\n1.005.toFixed(2) = 1.00 | 1.255.toFixed(2) = 1.25\nMAX_SAFE_INTEGER + 2 = 9007199254740992 | as bigint: 9007199254740993n\nDo not know how to serialize a BigInt\n{\"c\":null,\"d\":\"1970-01-01T00:00:00.000Z\",\"e\":[null]}\nJSON.parse leaves dates as string\nTZ = America/New_York\ndate-only string  : Sat Mar 09 2024 19:00:00 GMT-0500 (Eastern Standard Time)\ndate-time string  : Sun Mar 10 2024 00:00:00 GMT-0500 (Eastern Standard Time)\ntoISOString       : 2024-03-10T05:00:00.000Z\ninvalid date: NaN Invalid Date\ngetMonth() of March: 2"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: three items at 19.99",
          "text": "`19.99 * 3` happens to print `59.97`, but the stored double is only the nearest representable value. Summing in cents, `Math.round(19.99 * 100) * 3`, gives `5997` exactly, and you divide by 100 once, at display time. The `toFixed` line shows why rounding a float is unreliable: `1.005.toFixed(2)` is `1.00` because 1.005 is stored slightly below 1.005. Round integer cents with an explicit rule instead."
        },
        {
          "type": "p",
          "text": "Read the two date lines together. In New York, `new Date('2024-03-10')` printed Saturday March 9 at 19:00, the previous evening, because UTC midnight is 7 PM the day before in that zone, UTC-5 on that date. A calendar date field in an API should be parsed as a date string and kept as one, not turned into an instant."
        },
        {
          "type": "p",
          "text": "`fetch` returns a promise that rejects only when the request itself fails: a network error, a bad URL, a timeout or an abort. MDN states it plainly: a `fetch()` promise does not reject on HTTP status codes such as 404 or 504, and the caller must check `Response.ok` or `Response.status`. `ok` is true for statuses 200 to 299. So `await fetch(url)` followed by `res.json()` on a 404 does not fail at the request; it fails one line later, on parsing an HTML error page as JSON, with a message that points at the wrong line."
        },
        {
          "type": "p",
          "text": "The correct wrapper does four things in order: set a timeout, check `res.ok`, check the content type, then parse. The script runs a local server with three routes and exercises every outcome, including connection refused."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "fetch.ts. A local server and a getJson wrapper, run against a good route, a 404, a slow route and a closed port.",
          "source": "import { createServer } from 'node:http'\n\nconst server = createServer((req, res) => {\n  if (req.url === '/ok') {\n    res.writeHead(200, { 'content-type': 'application/json' }).end('{\"name\":\"Ada\"}')\n  } else if (req.url === '/slow') {\n    setTimeout(() => res.end('late'), 2000)\n  } else {\n    res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html><h1>Not found</h1>')\n  }\n})\nawait new Promise<void>((r) => server.listen(0, r))\nconst base = `http://127.0.0.1:${(server.address() as { port: number }).port}`\n\nconst naive = await fetch(base + '/missing')\nconsole.log('status:', naive.status, '| ok:', naive.ok, '| content-type:', naive.headers.get('content-type'))\ntry { await naive.json() } catch (e) { console.log(`${(e as Error).name}: ${(e as Error).message}`) }\n\nasync function getJson(url: string, ms = 500): Promise<unknown> {\n  const res = await fetch(url, { signal: AbortSignal.timeout(ms) })\n  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).pathname}`)\n  if (!(res.headers.get('content-type') || '').includes('application/json')) throw new Error('expected JSON')\n  return res.json()\n}\nconsole.log(await getJson(base + '/ok'))\nfor (const path of ['/missing', '/slow']) {\n  try { await getJson(base + path) } catch (e) { console.log(`${path} ->`, (e as Error).name + ':', (e as Error).message) }\n}\nconst dead = createServer()\nawait new Promise<void>((r) => dead.listen(0, r))\nconst deadPort = (dead.address() as { port: number }).port\nawait new Promise((r) => dead.close(r))\ntry { await fetch(`http://127.0.0.1:${deadPort}/`) } catch (e) { const err = e as Error\n  console.log(err.name + ':', err.message, '| cause:', String(err.cause)) }\nserver.closeAllConnections()\nserver.close()"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The port number in the last line changes on every run.",
          "source": "$ npx tsx fetch.ts\nstatus: 404 | ok: false | content-type: text/html\nSyntaxError: Unexpected token '<', \"<!doctype \"... is not valid JSON\n{ name: 'Ada' }\n/missing -> Error: HTTP 404 for /missing\n/slow -> TimeoutError: The operation was aborted due to timeout\nTypeError: fetch failed | cause: Error: connect ECONNREFUSED 127.0.0.1:PORT"
        },
        {
          "type": "p",
          "text": "The first two lines are the trap: a 404 arrives as an ordinary response with `ok: false` and `content-type: text/html`, and `json()` then fails with `Unexpected token '<'`. That message means you parsed HTML; check the status before anything else. The wrapper turns each failure into a distinct error: `HTTP 404` for the status, `TimeoutError` from `AbortSignal.timeout`, and for an unreachable server `TypeError: fetch failed` with the real reason (`ECONNREFUSED`) on `error.cause`."
        },
        {
          "type": "p",
          "text": "There is a deeper problem the wrapper does not solve. Even a 200 response with valid JSON is only data you did not write. A TypeScript interface describing it is a claim, and the compiler never checks claims about the outside world. Lab 4 shows this failing and the fix: parse the response with a runtime schema where it arrives."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: retries and idempotency",
          "text": "Retrying is safe only for idempotent requests (GET, PUT, DELETE by id) or POSTs that carry an idempotency key. When you add retries, use exponential backoff with jitter, cap the attempts, and retry only on network errors, 429 and 5xx. Payment APIs use idempotency keys for this reason, and the same reasoning applies to your own services."
        }
      ]
    },
    {
      "id": "typescript-essentials",
      "title": "TypeScript essentials: what the compiler checks and what it forgets",
      "blocks": [
        {
          "type": "p",
          "text": "TypeScript adds a static type system to JavaScript and removes it again at build time. The types describe what you believe values look like; the compiler checks your code against those beliefs and then emits plain JavaScript with every annotation deleted. Two consequences drive everything in this section: the compiler catches inconsistencies inside your program, and it cannot know anything about data that arrives at runtime."
        },
        {
          "type": "p",
          "text": "Turn on `\"strict\": true`. The TypeScript reference lists what it enables: `noImplicitAny`, `strictNullChecks`, `strictFunctionTypes`, `strictBindCallApply`, `strictPropertyInitialization`, `noImplicitThis`, `useUnknownInCatchVariables` and `strictBuiltinIteratorReturn`. The same page says `strict` defaults to true starting in TypeScript 6.0. Set it explicitly anyway so a version bump never changes your build. `noUncheckedIndexedAccess` is not part of `strict`; it adds `undefined` to every array element and index-signature read, which is accurate and a little noisy, and I turn it on for new projects."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "tsdemo/bad.ts. One file with the mistakes strict mode exists to catch.",
          "source": "function double(n) {\n  return n * 2\n}\n\nfunction length(s: string | undefined) {\n  return s.length\n}\n\nlet port: number = null\n\nconst names: string[] = ['ada']\nconst first: string = names[0]\n\nconst parsed: unknown = JSON.parse('{\"name\":\"Ada\"}')\nconsole.log(parsed.name)\n\ntry {\n  JSON.parse('{')\n} catch (e) {\n  console.log(e.message)\n}\n\ntype Shape = { kind: 'circle'; r: number } | { kind: 'square'; side: number } | { kind: 'tri'; b: number; h: number }\nfunction area(s: Shape): number {\n  switch (s.kind) {\n    case 'circle': return Math.PI * s.r ** 2\n    case 'square': return s.side ** 2\n    default: {\n      const unreachable: never = s\n      return unreachable\n    }\n  }\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real compiler output (TypeScript 5.9.3, strict and noUncheckedIndexedAccess on, tsconfig below).",
          "source": "$ npx tsc -p .\nbad.ts(1,17): error TS7006: Parameter 'n' implicitly has an 'any' type.\nbad.ts(6,10): error TS18048: 's' is possibly 'undefined'.\nbad.ts(9,5): error TS2322: Type 'null' is not assignable to type 'number'.\nbad.ts(12,7): error TS2322: Type 'string | undefined' is not assignable to type 'string'.\n  Type 'undefined' is not assignable to type 'string'.\nbad.ts(15,13): error TS18046: 'parsed' is of type 'unknown'.\nbad.ts(20,15): error TS18046: 'e' is of type 'unknown'.\nbad.ts(29,13): error TS2322: Type '{ kind: \"tri\"; b: number; h: number; }' is not assignable to type 'never'."
        },
        {
          "type": "code",
          "lang": "json",
          "caption": "tsdemo/tsconfig.json. The configuration used for the run above.",
          "source": "{\n  \"compilerOptions\": {\n    \"target\": \"es2022\",\n    \"module\": \"nodenext\",\n    \"strict\": true,\n    \"noUncheckedIndexedAccess\": true,\n    \"noEmit\": true,\n    \"skipLibCheck\": true,\n    \"types\": [\"node\"]\n  },\n  \"include\": [\"bad.ts\"]\n}"
        },
        {
          "type": "p",
          "text": "Go down the errors. TS7006 is an implicit `any` parameter. TS18048 and TS2322 are the null checks: `s.length` on `string | undefined`, and `null` assigned to `number`. The `names[0]` line fails only because of `noUncheckedIndexedAccess`. TS18046 on `parsed.name` is the point of `unknown`: it is the type for a value you have not checked, and it forces a check before use, unlike `any`, which turns checking off. The catch variable is `unknown` for the same reason under strict mode, so read `e.message` after narrowing, as in `(e as Error).message` or an `instanceof Error` test. The last error is the exhaustiveness trick: assigning the leftover value to `never` fails when a union member (here `'tri'`) has no `case`, so adding a new variant breaks the build where it must be handled."
        },
        {
          "type": "p",
          "text": "Enums need a decision. A TypeScript `enum` is not erased: it compiles to code. A string-literal union plus an `as const` object gives the same autocomplete with no emitted runtime object."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "tsdemo/enum.ts. An enum, a literal union and an as-const object side by side.",
          "source": "enum Role { Admin, Member }\ntype Status = 'active' | 'blocked'\nconst ROLES = { Admin: 'admin', Member: 'member' } as const\ntype RoleName = (typeof ROLES)[keyof typeof ROLES]\nconst s: Status = 'active'\nconst r: RoleName = ROLES.Admin\nconsole.log(Role.Admin, s, r)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The JavaScript emitted for enum.ts by tsc. The union and the as-const object cost nothing but the object literal; the enum became a helper function.",
          "source": "$ npx tsc enum.ts --target es2022 --outDir out && cat out/enum.js\nvar Role;\n(function (Role) {\n    Role[Role[\"Admin\"] = 0] = \"Admin\";\n    Role[Role[\"Member\"] = 1] = \"Member\";\n})(Role || (Role = {}));\nconst ROLES = { Admin: 'admin', Member: 'member' };\nconst s = 'active';\nconst r = ROLES.Admin;\nconsole.log(Role.Admin, s, r);"
        },
        {
          "type": "p",
          "text": "My default is the union or the `as const` object, because the emitted code is what you read in a debugger. Numeric enums also print as bare integers in logs. Where enums already exist, stay consistent."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: the tsconfig most new services start from",
          "text": "Start with `strict`, `noUncheckedIndexedAccess`, `module` and `moduleResolution` set to `nodenext` for Node targets, and `skipLibCheck`. Run `tsc --noEmit` in CI next to the linter and the tests; a bundler or `tsx` runs your code without type checking at all, so it will not find these errors for you. The next section shows what the compiler still cannot catch."
        }
      ]
    },
    {
      "id": "lab-1-this-closures-copies",
      "title": "Lab 1: Fix three bugs in an analytics module, test first",
      "blocks": [
        {
          "type": "p",
          "text": "Goal: take a small module with three of the most common JavaScript bugs, watch the tests fail with the exact symptoms from the earlier sections, fix each at its root and see the tests pass. You will observe a lost receiver, a shared loop variable and a shallow copy, in a test run you can read."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 1 logistics",
          "text": "About 20 minutes. Needs the jslab workspace from the first section (Node 20, tsx). Everything happens in a lab1 folder you can delete afterwards. The test runner is `node:test`, built into Node, so no extra dependency is needed."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "In the jslab directory run `mkdir lab1 && cd lab1` and create `package.json` containing `{\"type\":\"module\"}`.",
            "Save the module as `analytics.ts` and the three tests as `analytics.test.ts` (both below).",
            "Run the tests with `node --import tsx --test analytics.test.ts` and read each failure before touching the code.",
            "For each failing test, name the cause: which call lost its receiver, which variable is shared, which object is aliased.",
            "Apply the three one-line fixes shown after the first run, then rerun until all three pass.",
            "Do the Break it on purpose step, then clean up."
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "lab1/analytics.ts. Three bugs are planted: flush hands this.track to forEach, makeLabels uses var, snapshot spreads this.",
          "source": "export type Snapshot = { total: number; tags: string[] }\n\nexport class Analytics {\n  total = 0\n  tags: string[] = []\n\n  track(event: { name: string }) {\n    this.total++\n    this.tags.push(event.name)\n  }\n\n  flush(events: { name: string }[]) {\n    events.forEach(this.track)\n  }\n\n  snapshot(): Snapshot {\n    return { ...this }\n  }\n}\n\nexport function makeLabels(names: string[]) {\n  const labels: (() => string)[] = []\n  for (var i = 0; i < names.length; i++) {\n    labels.push(() => `#${i + 1} ${names[i]}`)\n  }\n  return labels\n}"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "lab1/analytics.test.ts. Each test targets one bug through its real call path.",
          "source": "import assert from 'node:assert/strict'\nimport test from 'node:test'\nimport { Analytics, makeLabels } from './analytics.ts'\n\ntest('flush tracks every event', () => {\n  const a = new Analytics()\n  a.flush([{ name: 'open' }, { name: 'click' }])\n  assert.equal(a.total, 2)\n})\n\ntest('labels remember their own index', () => {\n  const labels = makeLabels(['a', 'b', 'c']).map((f) => f())\n  assert.deepEqual(labels, ['#1 a', '#2 b', '#3 c'])\n})\n\ntest('snapshot is isolated from later changes', () => {\n  const a = new Analytics()\n  a.track({ name: 'open' })\n  const snap = a.snapshot()\n  a.track({ name: 'click' })\n  assert.deepEqual(snap, { total: 1, tags: ['open'] })\n})"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output, trimmed to the pass or fail lines and the error messages. Reading it: test 1 is the lost receiver, test 2 the shared var, test 3 the aliased tags array.",
          "source": "$ node --import tsx --test analytics.test.ts\nnot ok 1 - flush tracks every event\n  error: \"Cannot read properties of undefined (reading 'total')\"\nnot ok 2 - labels remember their own index\n  error: |-\n    + actual - expected\n    +   '#4 undefined',\n    +   '#4 undefined',\n    +   '#4 undefined'\n    -   '#1 a',\n    -   '#2 b',\n    -   '#3 c'\nnot ok 3 - snapshot is isolated from later changes\n  error: |-\n    + actual - expected\n    +     'click'\n# tests 3\n# pass 0\n# fail 3"
        },
        {
          "type": "p",
          "text": "Map each symptom to its section. Test 1: `Cannot read properties of undefined (reading 'total')` is `this` being undefined inside `track`, because `forEach` called it bare. Test 2: `#4 undefined` three times is the `var i` shared by all closures, ending at 3 so that `i + 1` is 4 and `names[3]` is undefined. Test 3: the snapshot gained `click` because `{ ...this }` copied the reference to the `tags` array."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "The three fixes. Each one changes the line that holds the root cause, not the test.",
          "source": "// flush: wrap in an arrow so the receiver is kept\nevents.forEach((event) => this.track(event))\n\n// makeLabels: let gives each iteration its own binding\nfor (let i = 0; i < names.length; i++) {\n\n// snapshot: copy the nested array, not just the top level\nreturn { total: this.total, tags: [...this.tags] }"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output after applying the fixes.",
          "source": "$ node --import tsx --test analytics.test.ts\nok 1 - flush tracks every event\nok 2 - labels remember their own index\nok 3 - snapshot is isolated from later changes\n# tests 3\n# pass 3\n# fail 0"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Break it on purpose: reintroduce one bug",
          "text": "Change `let i` back to `var i` in the fixed file and rerun. Only test 2 fails, with the same `#4 undefined` symptom, which proves the other two fixes are independent. Then try making `snapshot` return `this.tags` instead of the copy and watch test 3 fail again. A failing test that names the exact value is the fastest debugging tool you have; write one before fixing any bug."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output with var restored in the fixed file.",
          "source": "$ node --import tsx --test analytics.test.ts\nok 1 - flush tracks every event\nnot ok 2 - labels remember their own index\n  error: |-\n    + actual - expected\n    +   '#4 undefined',\n    +   '#4 undefined',\n    +   '#4 undefined'\n    -   '#1 a',\n    -   '#2 b',\n    -   '#3 c'\nok 3 - snapshot is isolated from later changes\n# tests 3\n# pass 2\n# fail 1"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "cd .. && rm -rf lab1"
        }
      ]
    },
    {
      "id": "lab-2-event-loop-and-async",
      "title": "Lab 2: Predict the event loop, then debug an async handler",
      "blocks": [
        {
          "type": "p",
          "text": "Goal: predict the order of ten log lines before running a script, then diagnose a handler that returns early and crashes the process on the first database error. You will observe the microtask and macrotask order, an unhandled rejection killing the process, and the fix with `Promise.allSettled`."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 2 logistics",
          "text": "About 25 minutes. Needs Node 20 only. Run the files with plain `node`, not tsx, because tsx wraps the entry point and changes the ordering of `process.nextTick`."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create a `lab2` folder inside jslab with a `package.json` of `{\"type\":\"module\"}` and save `puzzle.mjs` below.",
            "Before running anything, write down the order in which the ten lines will print. Use these rules: synchronous code first, then promise microtasks (including new ones queued while draining), then `nextTick` in an ES module, then timers in the order they were queued.",
            "Run `node puzzle.mjs` and compare. Find the first line where your prediction differs and explain it.",
            "Save `handler.mjs`, run it, and read the order of its two outputs. Note the exit code.",
            "Rerun with `node --unhandled-rejections=warn handler.mjs` to see what the old behaviour hides.",
            "Replace the handler with `handler-fixed.mjs` and rerun. Then do the Break it on purpose step."
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "lab2/puzzle.mjs. Ten lines, five sources of asynchrony.",
          "source": "console.log('A start')\nsetTimeout(() => console.log('B timeout'), 0)\nPromise.resolve().then(() => {\n  console.log('C then')\n  setTimeout(() => console.log('D timeout queued from then'), 0)\n  queueMicrotask(() => console.log('E microtask queued from then'))\n})\nprocess.nextTick(() => console.log('F nextTick'))\n;(async () => {\n  console.log('G async body')\n  await Promise.resolve()\n  console.log('H after first await')\n  await new Promise((resolve) => setTimeout(resolve, 0))\n  console.log('I after timer await')\n})()\nconsole.log('J end of script')"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output.",
          "source": "$ node puzzle.mjs\nA start\nG async body\nJ end of script\nC then\nH after first await\nE microtask queued from then\nF nextTick\nB timeout\nD timeout queued from then\nI after timer await"
        },
        {
          "type": "p",
          "text": "Check your prediction against the reasoning. A, G and J are synchronous, and G is printed during the call to the async function because code before the first `await` runs immediately. Then the microtask queue drains: `C then` was queued first, `H` is the continuation after `await Promise.resolve()`, and `E` was queued by C while the queue was draining, so it runs after H but before anything else. `F nextTick` is next (ES module rule), then the timers in queue order: B, then D, which C queued, then the timer behind `await` whose continuation prints I."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "lab2/handler.mjs. Looks reasonable and is wrong in two ways.",
          "source": "const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))\n\nasync function loadUser(id) {\n  await sleep(10)\n  if (id === 2) throw new Error('db down for user 2')\n  return { id }\n}\n\nasync function handler(ids) {\n  const loaded = []\n  try {\n    ids.forEach(async (id) => {\n      loaded.push(await loadUser(id))\n    })\n  } catch (err) {\n    console.log('handler caught:', err.message)\n  }\n  console.log('handler returns with', loaded.length, 'users')\n  return loaded\n}\n\nawait handler([1, 2, 3])\nawait sleep(50)\nconsole.log('still alive')"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output, trimmed to the lines that matter, then the exit code, then the warn-mode run.",
          "source": "$ node handler.mjs\nhandler returns with 0 users\n  if (id === 2) throw new Error('db down for user 2')\nError: db down for user 2\nNode.js v20.20.2\n\n$ node handler.mjs >/dev/null 2>&1; echo \"exit code: $?\"\nexit code: 1\n\n$ node --unhandled-rejections=warn handler.mjs\nhandler returns with 0 users\n(node:PID) UnhandledPromiseRejectionWarning: Error: db down for user 2\nstill alive"
        },
        {
          "type": "p",
          "text": "Two bugs, one cause. `forEach(async ...)` returned immediately, so `handler returns with 0 users` printed before any lookup finished. The `try/catch` could not catch the error either, because the rejection happens later inside a promise the loop never awaited; it arrives as an unhandled rejection, and in Node 20 the default mode ends the process. In warn mode the process survives and prints 'still alive', which is worse than a crash: the failure is only a log line and the caller got the wrong answer."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "lab2/handler-fixed.mjs. One await on allSettled; every id gets an outcome and failures are reported by name.",
          "source": "const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))\n\nasync function loadUser(id) {\n  await sleep(10)\n  if (id === 2) throw new Error('db down for user 2')\n  return { id }\n}\n\nasync function handler(ids) {\n  const results = await Promise.allSettled(ids.map(loadUser))\n  const loaded = results.filter((r) => r.status === 'fulfilled').map((r) => r.value)\n  for (const r of results) if (r.status === 'rejected') console.log('failed:', r.reason.message)\n  console.log('handler returns with', loaded.length, 'users')\n  return loaded\n}\n\nawait handler([1, 2, 3])\nconsole.log('still alive')"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output.",
          "source": "$ node handler-fixed.mjs\nfailed: db down for user 2\nhandler returns with 2 users\nstill alive"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Break it on purpose: swap allSettled for all",
          "text": "Replace the `allSettled` lines with `const loaded = await Promise.all(ids.map(loadUser))` and run the file again. A single failing id now rejects the whole call, the other two results are thrown away, and the top-level `await handler(...)` ends the process. Neither behaviour is wrong in general: use `all` when partial results are useless, `allSettled` when the caller can work with what succeeded. Decide on purpose, and say which in the function name or a comment."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of the Promise.all variant.",
          "source": "$ node handler-all.mjs\n  if (id === 2) throw new Error('db down for user 2')\nError: db down for user 2\nNode.js v20.20.2"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "cd .. && rm -rf lab2"
        }
      ]
    },
    {
      "id": "lab-3-modules-esm-cjs",
      "title": "Lab 3: Reproduce the module errors and fix each one",
      "blocks": [
        {
          "type": "p",
          "text": "Goal: trigger the five module errors you will meet most often when a project moves between CommonJS and ES modules, read each message, and apply the fix it points to. You will observe the exact text Node prints, which is worth recognising on sight."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 3 logistics",
          "text": "About 20 minutes. Needs Node 20.19 or later for the last file (require of an ES module); earlier 20.x versions print ERR_REQUIRE_ESM there instead. No packages are installed. The first block creates every file."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "From the jslab directory, run the setup block below. It creates `lab3/esm`, a folder where `package.json` says `\"type\": \"module\"`, and `lab3/cjs`, where it says commonjs.",
            "From `lab3/esm` run each file in order and compare with the transcript. Files a, b, d, f and g are expected to fail.",
            "For each failure, write down the fix before reading on: use import, use import.meta.dirname, add the extension, use the default import, add an exports.name assignment.",
            "Run `h-dynamic.js` and the CommonJS file in `lab3/cjs` to see the two bridges between the systems.",
            "Do the Break it on purpose step, then clean up."
          ]
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Setup: creates every file used in this lab (heredocs; paste the block into a shell inside jslab).",
          "source": "mkdir -p lab3/esm lab3/cjs && cd lab3\necho '{\"type\":\"module\"}' > esm/package.json\necho '{\"type\":\"commonjs\"}' > cjs/package.json\ncat > esm/a-require.js <<'EOF'\nconst fs = require('node:fs')\nconsole.log(typeof fs.readFileSync)\nEOF\ncat > esm/b-dirname.js <<'EOF'\nimport { join } from 'node:path'\nconsole.log(join(__dirname, 'data.json'))\nEOF\ncat > esm/c-dirname-ok.js <<'EOF'\nimport { dirname, join } from 'node:path'\nimport { fileURLToPath } from 'node:url'\n\nconsole.log('import.meta.dirname :', import.meta.dirname.endsWith('esm'))\nconsole.log('portable equivalent  :', join(dirname(fileURLToPath(import.meta.url)), 'data.json').endsWith('esm/data.json'))\nEOF\ncat > esm/util.js <<'EOF'\nexport const add = (a, b) => a + b\nexport default function describe() { return 'util default' }\nEOF\ncat > esm/d-noext.js <<'EOF'\nimport { add } from './util'\nconsole.log(add(1, 2))\nEOF\ncat > esm/e-ext.js <<'EOF'\nimport describe, { add } from './util.js'\nconsole.log(add(1, 2), describe())\nEOF\ncat > esm/legacy.cjs <<'EOF'\nmodule.exports = { sub: (a, b) => a - b, version: '1.0.0' }\nEOF\ncat > esm/f-cjs-named.js <<'EOF'\nimport legacy, { sub } from './legacy.cjs'\nconsole.log(sub(5, 3), legacy.version, Object.keys(legacy))\nEOF\ncat > esm/legacy2.cjs <<'EOF'\nexports.sub = (a, b) => a - b\nexports.version = '1.0.0'\nEOF\ncat > esm/f2-cjs-detected.js <<'EOF'\nimport { sub } from './legacy2.cjs'\nimport legacy from './legacy.cjs'\nconsole.log(sub(5, 3), legacy.sub(5, 3), Object.keys(legacy))\nEOF\ncat > esm/g-cjs-missing.js <<'EOF'\nimport { mul } from './legacy.cjs'\nconsole.log(mul)\nEOF\ncat > esm/h-dynamic.js <<'EOF'\nconst { add } = await import('./util.js')\nconsole.log('dynamic import works anywhere:', add(2, 2))\nEOF\ncat > cjs/i-require-esm.cjs <<'EOF'\ntry {\n  const util = require('../esm/util.js')\n  console.log('require(esm) worked:', Object.keys(util))\n} catch (e) {\n  console.log(e.code, e.message.split('\\n')[0])\n}\nimport('../esm/util.js').then((m) => console.log('import() from CJS works:', m.add(1, 1)))\nEOF"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Long absolute paths are shortened to ~/jslab; stack frames are removed.",
          "source": "$ cd esm && node a-require.js\nReferenceError: require is not defined in ES module scope, you can use import instead\n\n$ node b-dirname.js\nReferenceError: __dirname is not defined in ES module scope\n\n$ node c-dirname-ok.js\nimport.meta.dirname : true\nportable equivalent  : true\n\n$ node d-noext.js\nError [ERR_MODULE_NOT_FOUND]: Cannot find module '~/jslab/lab3/esm/util' imported from ~/jslab/lab3/esm/d-noext.js\nDid you mean to import \"./util.js\"?\n  code: 'ERR_MODULE_NOT_FOUND',\n\n$ node e-ext.js\n3 util default\n\n$ node f-cjs-named.js\nSyntaxError: Named export 'sub' not found. The requested module './legacy.cjs' is a CommonJS module, which may not support all module.exports as named exports.\nimport pkg from './legacy.cjs';\nconst { sub } = pkg;\n\n$ node g-cjs-missing.js\nSyntaxError: Named export 'mul' not found. The requested module './legacy.cjs' is a CommonJS module, which may not support all module.exports as named exports.\nimport pkg from './legacy.cjs';\nconst { mul } = pkg;\n\n$ node h-dynamic.js\ndynamic import works anywhere: 4\n\n$ cd ../cjs && node i-require-esm.cjs\nrequire(esm) worked: [ '__esModule', 'add', 'default' ]\nimport() from CJS works: 2"
        },
        {
          "type": "p",
          "text": "The five failures and their fixes, plus the bridge that works. `require is not defined in ES module scope`: the file is ESM because of `\"type\": \"module\"`, so use `import`, or rename the file to `.cjs`. `__dirname is not defined`: use `import.meta.dirname` on Node 20.11 and later, or `dirname(fileURLToPath(import.meta.url))` everywhere. `ERR_MODULE_NOT_FOUND` with 'Did you mean to import ./util.js': ESM needs the extension. `Named export 'sub' not found` for `legacy.cjs`: Node could not detect `sub` as a named export because the object literal has inline functions, so import the default and destructure (`import legacy from './legacy.cjs'`), or write the CommonJS as `exports.sub = ...` as `legacy2.cjs` does. The same message for `mul` is simply a typo, a name that does not exist. And `require()` of an ES module works on this Node because 20.19 and later load synchronous ES modules; the namespace has `default`, the named exports and an `__esModule` marker."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Break it on purpose: flip the package type",
          "text": "Copy `lab3/esm` to `lab3/esm-broken` and change its `package.json` to `{\"type\":\"commonjs\"}`, then run `node e-ext.js`, the file that worked before. Its `import` statement now sits in a CommonJS package. Read the message before the explanation below. This is the shape of the error after a library publishes an ES-only release, or after someone copies a file into a package of the other type."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output for the flipped package.",
          "source": "$ cd ../esm-broken && node e-ext.js\n(node:PID) Warning: To load an ES module, set \"type\": \"module\" in the package.json or use the .mjs extension.\nimport describe, { add } from './util.js'\nSyntaxError: Cannot use import statement outside a module"
        },
        {
          "type": "p",
          "text": "Node 20.20.2 refuses with `Cannot use import statement outside a module` and a warning that names both ways out: set `\"type\": \"module\"` or use the `.mjs` extension. Newer Node releases may try to detect ES module syntax in an ambiguous file, so the symptom can differ by version; the fix does not. Decide the package's type once, in `package.json`, and use `.mjs` or `.cjs` only for the deliberate exceptions."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "cd .. && rm -rf lab3"
        }
      ]
    },
    {
      "id": "lab-4-types-are-erased",
      "title": "Lab 4: tsc passes, the runtime fails, and a schema fixes it",
      "blocks": [
        {
          "type": "p",
          "text": "Goal: reproduce the bug where the compiler is happy and production crashes, then close the hole with a runtime check. A backend renames `email` to `emailAddress`; your TypeScript client still says `email: string`. You will observe a clean `tsc` run followed by a crash, and then a precise contract error from a schema."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 4 logistics",
          "text": "About 20 minutes. Needs the jslab workspace with tsx, TypeScript and zod installed (the setup command in the first section). The server is in-process, so there is nothing to start or stop."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create `lab4` inside jslab with a `package.json` of `{\"type\":\"module\"}` and the `tsconfig.json` below.",
            "Save `server.ts` (a tiny HTTP server that returns whatever body you give it) and `client.ts`, which types the response with `as User`.",
            "Run `npx tsc -p .` and confirm it reports no errors.",
            "Run `npx tsx client.ts` and read the stack: find the line, then find what was undefined.",
            "Save `client-checked.ts`, which parses the response with a zod schema, and run it with the broken body, a body with the wrong id type, and a good body.",
            "Do the Break it on purpose step: decide where in your own code the schema belongs, then clean up."
          ]
        },
        {
          "type": "code",
          "lang": "json",
          "caption": "lab4/tsconfig.json. Strict, with the .ts import extension allowed for tsx.",
          "source": "{\n  \"compilerOptions\": {\n    \"target\": \"es2022\",\n    \"module\": \"nodenext\",\n    \"strict\": true,\n    \"noEmit\": true,\n    \"skipLibCheck\": true,\n    \"allowImportingTsExtensions\": true,\n    \"types\": [\"node\"]\n  },\n  \"include\": [\"*.ts\"]\n}"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "lab4/server.ts. Returns any body as JSON on any path.",
          "source": "import { createServer, type Server } from 'node:http'\n\nexport async function startServer(body: unknown): Promise<{ server: Server; base: string }> {\n  const server = createServer((_req, res) => {\n    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body))\n  })\n  await new Promise<void>((resolve) => server.listen(0, resolve))\n  const { port } = server.address() as { port: number }\n  return { server, base: `http://127.0.0.1:${port}` }\n}"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "lab4/client.ts. The interface says email; the response says emailAddress; the cast tells the compiler to believe us.",
          "source": "import { startServer } from './server.ts'\n\ninterface User {\n  id: number\n  name: string\n  email: string\n}\n\nasync function getUser(base: string): Promise<User> {\n  const res = await fetch(`${base}/api/users/1`)\n  return (await res.json()) as User\n}\n\n// The backend renamed \"email\" to \"emailAddress\" in a release nobody told us about.\nconst { server, base } = await startServer({ id: 1, name: 'Ada', emailAddress: 'ada@example.com' })\ntry {\n  const user = await getUser(base)\n  console.log('typed as User, name =', user.name)\n  console.log(user.email.toLowerCase())\n} finally {\n  server.close()\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The compiler is silent; the crash is on the line that uses the missing field.",
          "source": "$ npx tsc -p .\n(no output, exit code 0)\n\n$ npx tsx client.ts\ntyped as User, name = Ada\nTypeError: Cannot read properties of undefined (reading 'toLowerCase')"
        },
        {
          "type": "p",
          "text": "The cast `(await res.json()) as User` is an assertion, not a check. `res.json()` returns `any` at runtime and the assertion tells the compiler to trust you, and the interface is deleted before the code runs, so nothing ever compares the real body to it. The stack points at the use (`user.email.toLowerCase()`), but the cause is at the boundary, where untrusted data was labelled as trusted. A stack trace shows where it blew up, not where it went wrong."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "lab4/client-checked.ts. The schema is the single source of truth: z.infer produces the type, and parsing enforces it.",
          "source": "import { z } from 'zod'\nimport { startServer } from './server.ts'\n\nconst User = z.object({ id: z.number(), name: z.string(), email: z.string() })\ntype User = z.infer<typeof User>\n\nasync function getUser(base: string): Promise<User> {\n  const res = await fetch(`${base}/api/users/1`)\n  if (!res.ok) throw new Error(`GET /api/users/1 failed: ${res.status}`)\n  const parsed = User.safeParse(await res.json())\n  if (!parsed.success) {\n    const where = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')\n    throw new Error(`GET /api/users/1 broke its contract (${where})`)\n  }\n  return parsed.data\n}\n\nconst body = JSON.parse(process.argv[2] || '{\"id\":1,\"name\":\"Ada\",\"emailAddress\":\"ada@example.com\"}')\nconst { server, base } = await startServer(body)\ntry {\n  const user = await getUser(base)\n  console.log(user.email.toLowerCase())\n} catch (e) {\n  console.log((e as Error).message)\n} finally {\n  server.close()\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output for three bodies: renamed field, wrong id type, valid.",
          "source": "$ npx tsx client-checked.ts\nGET /api/users/1 broke its contract (email: Invalid input: expected string, received undefined)\n\n$ npx tsx client-checked.ts '{\"id\":\"1\",\"name\":\"Ada\",\"email\":\"ADA@Example.com\"}'\nGET /api/users/1 broke its contract (id: Invalid input: expected number, received string)\n\n$ npx tsx client-checked.ts '{\"id\":1,\"name\":\"Ada\",\"email\":\"ADA@Example.com\"}'\nada@example.com"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Break it on purpose: decide where the schema lives",
          "text": "Run the second body again and notice that the unchecked client would have accepted `id: \"1\"` without complaint and passed a string to code expecting a number. Now move the parsing into a single `getUser` function that every caller uses and delete the casts. Put the schema in one module, export both the schema and the inferred type, and make the contract error name the endpoint and the field as above. In a real service, send that error to your tracker with the response status; a spike of contract errors after a deploy is the earliest signal that a backend changed under you."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "cd .. && rm -rf lab4"
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting: five failures and the first three commands",
      "blocks": [
        {
          "type": "p",
          "text": "These are the failures a JavaScript or TypeScript service shows in production, with the evidence order I would follow. The commands and outputs reuse the labs, so you can reproduce every one of them at your desk."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 1: profile page crashes after a backend release",
          "text": "Symptom: `TypeError: Cannot read properties of undefined (reading 'email')` appears in the error tracker minutes after a deploy elsewhere. First three commands: fetch the real response (`curl -s` or the Network tab), compare its keys with what the code reads, reproduce locally with that body. The property in the message is the last word; the object before the dot is the undefined one, so a field is missing or renamed. Root cause: the backend renamed `email`, and the cast `as User` kept the compiler unaware. Fix: parse the response with a schema at the boundary (Lab 4). Prevention: a contract test or generated client in CI, and source maps uploaded per release."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Evidence for scenario 1, from Lab 4 (the schema names the field and the problem).",
          "source": "$ npx tsx client-checked.ts\nGET /api/users/1 broke its contract (email: Invalid input: expected string, received undefined)"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 2: the service restarts with exit code 1 and no request context",
          "text": "Symptom: pods restart every few hours and the last log line is an Error whose stack starts in an async function. First three commands: read the process exit status from your supervisor or `kubectl describe pod`, search the log for the first stack line, then run the suspect path locally with `node --unhandled-rejections=warn` to see the rejection as a warning. Exit code 1 with a thrown error means the process ended itself, which is Node's default for an unhandled rejection. Root cause: a promise nobody awaited, often `forEach(async ...)`. Fix: await it or attach a catch (Lab 2). Prevention: the `no-floating-promises` lint rule and a top-level handler that logs context before exiting."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Evidence for scenario 2, from Lab 2.",
          "source": "$ node handler.mjs >/dev/null 2>&1; echo \"exit code: $?\"\nexit code: 1"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 3: every endpoint slows down together while one CPU core is pinned",
          "text": "Symptom: p99 latency jumps on unrelated routes, database latency is flat, one core sits near 100 percent. First three commands: read the event loop delay (`monitorEventLoopDelay`, below), take a CPU profile with `node --cpu-prof`, and open the largest synchronous frame. High loop delay with flat I/O means the main thread is busy running JavaScript. Root cause: a long synchronous task such as a huge `JSON.parse`, a sync file call or a backtracking regex. Fix: move it to a worker thread or another service, stream the input, or chunk it. Prevention: alert on loop delay p99."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Evidence for scenario 3: a 250 ms synchronous task shows up as a p99 and max delay of about that size (machine dependent).",
          "source": "$ npx tsx eld.ts\np50 delay ms: 12 | p99 delay ms: 255 | max delay ms: 255"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 4: memory grows each time a feature registers callbacks",
          "text": "Symptom: resident memory climbs and restarts hide it. First three commands: log `process.memoryUsage()` over time, take two heap snapshots minutes apart through `--inspect`, and compare what grew and what retains it. Growth that survives a forced collection is reachable from something, often a listener, timer or cache. Root cause: a long-lived function closing over more than it needs, as the closure script showed with 200 MB held by functions that never read it. Fix: remove the listener on teardown, narrow the closure, bound the cache. Prevention: a test that creates and destroys the feature a few hundred times and checks memory returns near baseline."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Evidence for scenario 4: the same script as the closures section, run again.",
          "source": "$ node --expose-gc --import tsx closure-memory.ts\nbaseline MB: 0\n4 returned closures that never touch big, MB: 200\nafter dropping closures, MB: 0"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 5: ERR_MODULE_NOT_FOUND after switching a package to ESM",
          "text": "Symptom: the build is green but `node dist/index.js` fails at startup with Cannot find module for a file that exists. First three commands: read the error, which names the specifier, check `package.json` for `type` and the compiler's `module` setting, and list the emitted files. ESM needs the extension, and the emitted name is `.js`, not the `.ts` source name. Root cause: relative imports without extensions left over from CommonJS or a bundler. Fix: write `.js` extensions in imports; TypeScript with `nodenext` reports TS2835 for a missing one. Prevention: run the built output in CI, because tsx and bundlers resolve more loosely than Node."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Evidence for scenario 5, from Lab 3.",
          "source": "$ node d-noext.js\nError [ERR_MODULE_NOT_FOUND]: Cannot find module '~/jslab/lab3/esm/util' imported from ~/jslab/lab3/esm/d-noext.js\n  code: 'ERR_MODULE_NOT_FOUND',"
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Node.js documentation: ECMAScript modules",
      "url": "https://nodejs.org/api/esm.html",
      "note": "Opened to check import.meta.dirname availability (v21.2.0 and v20.11.0), the mandatory file extension rule and the heuristic named-export detection for CommonJS."
    },
    {
      "title": "Node.js documentation: Modules, CommonJS (loading ES modules with require)",
      "url": "https://nodejs.org/api/modules.html",
      "note": "Opened to check the require(esm) history table (no longer behind a flag in v20.19.0 and v22.12.0), the top-level await error and the namespace shape."
    },
    {
      "title": "Node.js guide: The event loop, timers and process.nextTick",
      "url": "https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick",
      "note": "Opened to check the phase order, the libuv 1.45 change in Node 20 and the setTimeout versus setImmediate ordering rules."
    },
    {
      "title": "Node.js documentation: Command-line API",
      "url": "https://nodejs.org/api/cli.html",
      "note": "Opened for the unhandled-rejections modes and expose-gc; only the first part of this very long page was read, and the mode behaviour was confirmed by running each mode."
    },
    {
      "title": "TypeScript reference: tsconfig strict and noUncheckedIndexedAccess",
      "url": "https://www.typescriptlang.org/tsconfig/#strict",
      "note": "Opened to check the flags strict enables, that noUncheckedIndexedAccess is separate, and that strict defaults to true from TypeScript 6.0. Labs ran on TypeScript 5.9.3."
    },
    {
      "title": "MDN: Window.fetch()",
      "url": "https://developer.mozilla.org/en-US/docs/Web/API/Window/fetch",
      "note": "Opened for the statement that a fetch promise rejects only on request failure and not on HTTP error statuses."
    },
    {
      "title": "MDN: structuredClone()",
      "url": "https://developer.mozilla.org/en-US/docs/Web/API/Window/structuredClone",
      "note": "Opened for the DataCloneError exception; the class-instance and function behaviour shown in the guide was confirmed by running the script."
    },
    {
      "title": "MDN: Equality comparisons and sameness",
      "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Equality_comparisons_and_sameness",
      "note": "Opened for the SameValueZero rule used by Map and Set and the NaN and signed zero differences between ==, ===, Object.is and SameValueZero."
    }
  ]
}
