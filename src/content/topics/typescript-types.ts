import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'typescript-types',
  number: 32,
  title: 'TypeScript type system',
  tier: 'Tier 7 · Language & framework fundamentals',
  emoji: '🧬',
  blurb: 'Narrowing, generics, unions, utility types, and type-level debugging.',
  chains: [
    // ───────────────────────── 1. Structural typing ─────────────────────────
    {
      id: 'tst-structural',
      title: 'Structural typing and assignability',
      level: 'warmup',
      setup:
        'A screening round for a TypeScript-heavy backend team. The interviewer opens with the question every Java or C# developer asks in their first week.',
      steps: [
        {
          id: 'tst-structural-1',
          kind: 'open',
          interviewer:
            'A teammate from a Java background asks why this compiles even though Vec never says it implements Point. Explain it simply, and tell me where the rule stops helping you.',
          modelAnswer:
            "TypeScript is structurally typed. Assignability asks whether the value has at least the members the target type requires, with compatible types. It does not ask what the type is called or whether it declared an interface. Vec has numeric `x` and `y`, so a Vec is a valid Point. The extra `z` is fine, because a subtype can carry more than the supertype needs.\n\nThat is great for tests and for passing plain objects around, because I don't need a class hierarchy to satisfy a contract. The place it hurts is when two types are shaped the same but mean different things. A `UserId` and an `OrderId` that are both `string` are interchangeable, and the compiler won't catch me passing one for the other.\n\nFor those I use a **branded type**, which adds a phantom property that only exists at the type level. The other caveat is that fresh object literals get the extra excess property check, which I'd call out as the exception to the 'extra members are fine' rule.",
          keyPoints: [
            'Compatibility is decided by shape, not by name or declared inheritance',
            'Extra members are allowed on a subtype',
            'Same-shaped types with different meaning are interchangeable (the downside)',
            'Branded types give nominal-like safety',
            'Fresh object literals get the excess property check',
          ],
          code: {
            lang: 'typescript',
            source:
              "interface Point { x: number; y: number }\n\nclass Vec {\n  constructor(public x: number, public y: number, public z = 0) {}\n}\n\nconst p: Point = new Vec(1, 2) // OK: Vec has x and y",
          },
        },
        {
          id: 'tst-structural-2',
          kind: 'mcq',
          bridge: "Good. Now let's see whether you can predict what the compiler flags.",
          interviewer: 'Under strict mode, which lines of this snippet produce a compile error?',
          code: {
            lang: 'typescript',
            source:
              "interface User { id: number; name: string }\nconst a = { id: 1, name: 'ada', admin: true }\nconst u1: User = a\nconst u2: User = { id: 1, name: 'ada', admin: true }\nconst u3: User = { id: 1 }",
          },
          options: [
            {
              text: 'Only line 5',
              why: 'Line 5 is missing name, but line 4 also errors: an object literal assigned directly to a typed target is checked for unknown properties.',
            },
            {
              text: 'Lines 4 and 5',
              why: 'Line 4 trips the excess property check because admin is not in User and the literal is fresh. Line 5 is missing the required name. Line 3 is fine because a is a variable, not a fresh literal.',
            },
            {
              text: 'Lines 3, 4 and 5',
              why: 'Line 3 compiles: a has id and name, and the extra admin property is allowed when the source is a variable rather than a fresh literal.',
            },
            {
              text: 'None, because extra properties are always allowed',
              why: 'Extra properties are allowed for subtype assignment, but fresh literals get the excess property check, and line 5 lacks a required property.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-structural-3',
          kind: 'oneword',
          bridge: 'Exactly. That asymmetry between lines 3 and 4 has a name.',
          interviewer: 'What is the name of the check that rejects unknown properties on a fresh object literal?',
          accepted: ['excess property check', 'excess property checking', 'excess property', 'excess properties'],
          explanation:
            'The excess property check only applies when an object literal is assigned directly to a typed target. It exists to catch typos in option bags, and it disappears once the value goes through a variable.',
        },
        {
          id: 'tst-structural-4',
          kind: 'code-fill',
          bridge: 'Back to the UserId and OrderId problem you mentioned. How would you make them incompatible?',
          interviewer: 'Complete the branded type and the single place where a raw string is turned into one.',
          lang: 'typescript',
          template:
            "type UserId = string & { readonly __brand: ___ }\n\nfunction asUserId(raw: string): UserId {\n  return raw ___ UserId\n}",
          blanks: [["'UserId'", '"UserId"'], ['as']],
          explanation:
            "The brand is a phantom property that never exists at runtime. A plain string is not assignable to UserId because it lacks __brand, so the only way in is through the one cast in asUserId, ideally after validating the input. A branded OrderId with a different literal is then incompatible with UserId.",
        },
      ],
      takeaway:
        'Assignability is about shape. Extra members are fine, fresh literals get the excess property check, and brands add the nominal safety that shapes alone cannot.',
    },

    // ───────────────────────── 2. type vs interface ─────────────────────────
    {
      id: 'tst-type-vs-interface',
      title: 'type vs interface',
      level: 'warmup',
      setup: 'A code review comment on your PR says "use interface here". You have to explain what you actually pick and why.',
      steps: [
        {
          id: 'tst-type-vs-interface-1',
          kind: 'open',
          interviewer:
            "What's the difference between type and interface, and which do you reach for by default in a new codebase?",
          modelAnswer:
            "For plain object shapes they overlap almost completely. The real differences are three. Interfaces support **declaration merging**: two `interface User` declarations in the same scope become one type, which is how libraries let you augment them. A `type` alias can't be declared twice. Type aliases can name anything, including unions, tuples, primitives and conditional or mapped types, while an interface only describes an object shape. And for composition, `interface B extends A` checks that B is compatible with A and reports conflicts at the declaration, while `A & {...}` just intersects, so a conflicting property quietly becomes `never`.\n\nMy default is `type` for unions, utility results and anything computed, and `interface` for public object contracts that others may extend or augment, like props of a library component or an Express `Request` extension. In an application codebase I care more about consistency than the choice, so I'd follow the lint rule the team already has. I'd avoid `interface` for things that must not be merged by accident.",
          keyPoints: [
            'Interfaces merge, type aliases cannot be redeclared',
            'Type aliases can express unions, tuples, mapped and conditional types',
            'extends reports conflicts, intersection does not',
            'Pick a default and stay consistent with the codebase',
          ],
          code: {
            lang: 'typescript',
            source:
              "interface User { id: string }\ninterface User { email: string } // merges: User now has id and email\n\ntype Shape = { color: string }\ninterface Circle extends Shape { radius: number }\ntype Square = Shape & { size: number }\n\ntype Id = string | number // only a type alias can do this",
          },
        },
        {
          id: 'tst-type-vs-interface-2',
          kind: 'mcq',
          bridge: 'You mentioned merging. Let me see if you catch it when it bites.',
          interviewer: 'What does the compiler say about this snippet?',
          code: {
            lang: 'typescript',
            source:
              "interface Account { id: number }\ninterface Account { name: string }\n\nconst acc: Account = { id: 1 }",
          },
          options: [
            {
              text: 'Error on line 2: duplicate identifier Account',
              why: 'That is what you would get with two type aliases. Interfaces with the same name in the same scope are merged on purpose.',
            },
            {
              text: 'Error on line 4: property name is missing',
              why: 'The two declarations merge into one Account with id and name, so an object with only id is missing a required property.',
            },
            {
              text: 'No error, the second declaration is ignored',
              why: 'Nothing is ignored. Merging adds the members of both declarations to the type.',
            },
            {
              text: 'No error, because name can be undefined',
              why: 'name is declared as string, not optional, so with strictNullChecks it cannot simply be omitted.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-type-vs-interface-3',
          kind: 'mcq',
          bridge: 'Right. Now the other difference you named, extends versus intersection.',
          interviewer: 'Both Child types try to change the type of id. What happens?',
          code: {
            lang: 'typescript',
            source:
              "interface Base { id: string }\n\ninterface ChildA extends Base { id: number }\ntype ChildB = Base & { id: number }",
          },
          options: [
            {
              text: 'Both compile, and id is string | number in both',
              why: 'Neither widens to a union. Extending checks compatibility, and intersecting combines requirements rather than unioning them.',
            },
            {
              text: 'ChildA errors at its declaration; ChildB compiles and its id is never',
              why: 'An interface must remain assignable to what it extends, so the conflict is reported immediately. The intersection id is string & number, which is never, so the error only shows up when you try to build a value.',
            },
            {
              text: 'ChildB errors at its declaration; ChildA compiles',
              why: 'This is backwards. Intersections do not validate their members against each other at the alias declaration.',
            },
            {
              text: 'Both error, because overriding a property is never allowed',
              why: 'Overriding with a narrower, compatible type is allowed in an extending interface. Only incompatible overrides error.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-type-vs-interface-4',
          kind: 'code-fill',
          bridge: 'Good. Write both composition styles for an admin that has everything a user has.',
          interviewer: 'Fill in the two keywords.',
          lang: 'typescript',
          template:
            "interface User { id: string }\n\ntype AdminA = User ___ { role: 'admin' }\ninterface AdminB ___ User { role: 'admin' }",
          blanks: [['&'], ['extends']],
          explanation:
            'The intersection operator & combines the two object types in a type alias, while an interface uses extends. Both give an object with id and role, but only extends will flag an incompatible override, and interface extends is usually cheaper for the compiler to check in large codebases.',
        },
      ],
      takeaway:
        'Interfaces merge and check extension; type aliases express anything and intersect silently. Pick a default, be consistent, and use interfaces where outsiders need to augment.',
    },

    // ───────────────────────── 3. Narrowing ─────────────────────────
    {
      id: 'tst-narrowing',
      title: 'Narrowing and type guards',
      level: 'core',
      setup:
        'The interviewer is reviewing a function that takes string | number | Date | null and wants to hear how you get from the union to something you can use.',
      steps: [
        {
          id: 'tst-narrowing-1',
          kind: 'open',
          interviewer:
            'Walk me through how TypeScript narrows a union inside a function, and which checks you can rely on.',
          modelAnswer:
            "Narrowing is control-flow analysis: at each point the compiler tracks the most specific type a variable can have, given the checks that guard that branch. The built-in guards are `typeof` for primitives, `instanceof` for classes like Date, the `in` operator for checking whether a property exists on an object union, equality checks including `=== null`, and truthiness.\n\nTruthiness is the one I'm careful with. `if (x)` also removes `0`, empty string and `NaN` from consideration, so for something like `string | null` I'd rather write `x !== null`, or use `??` so empty strings survive.\n\nWhen the built-ins aren't enough I write a **user-defined type guard**, which is a function returning `x is T`. The compiler trusts that predicate completely, so a wrong body is a lie it will not catch. There are also **assertion functions** with `asserts x is T`, which throw instead of returning false and narrow everything after the call. I use those for validating inputs at the edge of a module.",
          keyPoints: [
            'Narrowing follows control flow through typeof, instanceof, in, equality and truthiness',
            'Truthiness also removes 0, empty string and NaN',
            'Type predicates (x is T) are trusted, not checked',
            'Assertion functions throw and narrow the code that follows',
          ],
          code: {
            lang: 'typescript',
            source:
              "function format(x: string | number | Date | null): string {\n  if (x === null) return 'n/a'\n  if (typeof x === 'string') return x.trim()\n  if (typeof x === 'number') return x.toFixed(2)\n  return x.toISOString() // narrowed to Date\n}",
          },
        },
        {
          id: 'tst-narrowing-2',
          kind: 'mcq',
          bridge: 'You flagged truthiness as a trap. Show me what it does here.',
          interviewer: 'What does len(\'\') return at runtime?',
          code: {
            lang: 'typescript',
            source:
              "function len(s: string | null): number {\n  if (s) {\n    return s.length\n  }\n  return -1\n}\n\nconsole.log(len(''))",
          },
          options: [
            {
              text: '0',
              why: "The empty string's length is 0, but the code never reaches s.length for it. An empty string is falsy, so the if branch is skipped.",
            },
            {
              text: '-1',
              why: 'Correct. The truthiness check treats the empty string as falsy, so it falls through to the null branch. The compiler is happy, but the logic confuses empty with missing.',
            },
            {
              text: 'It throws a TypeError',
              why: 'Nothing is dereferenced on a null value, and an empty string is a valid string, so there is no exception.',
            },
            {
              text: 'It does not compile',
              why: 'The code type-checks fine. Truthiness narrowing is valid; it is just semantically wrong for this intent.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-narrowing-3',
          kind: 'code-bug',
          bridge: 'Now the predicate you mentioned that the compiler trusts blindly. Find the lie.',
          interviewer: 'A Dog gets routed to meow() in production, and tsc is green. Which line is wrong?',
          code: {
            lang: 'typescript',
            source:
              "interface Cat { meow(): void }\ninterface Dog { bark(): void }\nfunction isCat(pet: Cat | Dog): pet is Cat { return 'bark' in pet }\nfunction speak(pet: Cat | Dog) {\n  if (isCat(pet)) pet.meow()\n  else pet.bark()\n}",
          },
          bugLines: [3],
          explanation:
            "The predicate body is inverted: it returns true for animals that have bark, which are Dogs. TypeScript does not verify that the body matches the pet is Cat claim, so every Dog is narrowed to Cat and speak calls meow on it, which throws at runtime.",
          fixedSource:
            "function isCat(pet: Cat | Dog): pet is Cat { return 'meow' in pet }",
        },
        {
          id: 'tst-narrowing-4',
          kind: 'code-fill',
          bridge: 'Fine. For validating input at a boundary I prefer the throwing variant. Write it.',
          interviewer: 'Complete the assertion function signature so the caller sees a string after the call.',
          lang: 'typescript',
          template:
            "function assertString(value: unknown): ___ value ___ string {\n  if (typeof value !== 'string') throw new TypeError('expected a string')\n}\n\nconst input: unknown = process.argv[2]\nassertString(input)\ninput.toUpperCase() // input is string here",
          blanks: [['asserts'], ['is']],
          explanation:
            'The signature asserts value is string tells the compiler that if the function returns normally, value is a string. Everything after the call in the same scope is narrowed, so there is no need for an if. As with type predicates, the body is trusted, not verified.',
        },
      ],
      takeaway:
        'Narrowing follows control flow. Prefer explicit checks over truthiness when empty values are valid, and remember predicates and assertions are promises the compiler never audits.',
    },

    // ───────────────────────── 4. Discriminated unions ─────────────────────────
    {
      id: 'tst-discriminated',
      title: 'Discriminated unions and exhaustive checks',
      level: 'core',
      setup: 'You are modelling UI events for an analytics pipeline. The interviewer wants to see how you make adding a new variant safe.',
      steps: [
        {
          id: 'tst-discriminated-1',
          kind: 'open',
          interviewer:
            'How do you model a value that is one of several shapes, and how do you make sure every variant is handled when someone adds a new one?',
          modelAnswer:
            "I use a **discriminated union**: every member has a shared property with a unique literal type, like `kind: 'circle' | 'square'`. Checking that property in a `switch` or an `if` narrows the whole object, so inside `case 'circle'` I get `r` and nothing else. It's better than optional fields on one type, because impossible combinations simply can't be built.\n\nFor exhaustiveness I add a default branch that assigns the leftover value to `never`, usually through an `assertNever(x: never)` helper. If every variant has been handled, the leftover type is `never` and it compiles. When someone adds a new member, the leftover is no longer `never`, and the compiler reports an error at that default call, which points straight at the switch that needs updating. The helper also throws at runtime, so data that bypassed the types still fails loudly instead of returning garbage.\n\nI'd put a lint rule such as switch-exhaustiveness-check on top, and avoid a default that returns a fallback value, because that silently swallows new variants.",
          keyPoints: [
            'Shared literal-typed discriminant property',
            'Switch or if on the discriminant narrows to one member',
            'Default branch assigns the leftover to never (assertNever)',
            'Adding a variant becomes a compile error where it is unhandled',
            'A silent fallback default defeats exhaustiveness',
          ],
          code: {
            lang: 'typescript',
            source:
              "type Shape =\n  | { kind: 'circle'; r: number }\n  | { kind: 'square'; size: number }\n\nfunction assertNever(x: never): never {\n  throw new Error('Unhandled: ' + JSON.stringify(x))\n}\n\nfunction area(s: Shape): number {\n  switch (s.kind) {\n    case 'circle': return Math.PI * s.r ** 2\n    case 'square': return s.size ** 2\n    default: return assertNever(s)\n  }\n}",
          },
        },
        {
          id: 'tst-discriminated-2',
          kind: 'mcq',
          bridge: 'A teammate now adds a triangle variant but forgets area(). What do you see?',
          interviewer: 'With the code from your answer, what happens after someone adds { kind: \'tri\'; base: number; height: number } to Shape?',
          options: [
            {
              text: 'Nothing at compile time; area returns undefined for triangles at runtime',
              why: 'That is what happens with a fallback default or without the never check. With assertNever in place the compiler complains.',
            },
            {
              text: 'A compile error at assertNever(s): the triangle is not assignable to never',
              why: 'In the default branch s has been narrowed to the unhandled member, the triangle, and a triangle cannot be passed where never is expected.',
            },
            {
              text: 'A compile error inside the circle case',
              why: 'The existing cases are unchanged and still narrow correctly. The error appears where the new variant falls through.',
            },
            {
              text: 'A runtime-only error, because never exists only at runtime',
              why: 'never is a compile-time type. The compile error comes first, and the thrown Error is only the safety net for untyped data.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-discriminated-3',
          kind: 'code-bug',
          bridge: 'Good. Here is the kind of default that quietly defeats all of that.',
          interviewer: 'A scroll event handler was added months ago, but analytics shows scroll as "unknown". Which line is responsible?',
          code: {
            lang: 'typescript',
            source:
              "type UiEvent = { type: 'click'; x: number } | { type: 'key'; code: string } | { type: 'scroll'; dy: number }\nfunction describe(e: UiEvent): string {\n  switch (e.type) {\n    case 'click': return 'click at ' + e.x\n    case 'key': return 'key ' + e.code\n    default: return 'unknown'\n  }\n}",
          },
          bugLines: [6],
          explanation:
            "The default returns a fallback string, so when the scroll variant was added the switch still compiled and scroll silently fell into 'unknown'. Replace the default with a case for scroll plus assertNever(e) so any new variant becomes a compile error.",
          fixedSource:
            "    case 'scroll': return 'scroll ' + e.dy\n    default: return assertNever(e)",
        },
        {
          id: 'tst-discriminated-4',
          kind: 'code-fill',
          bridge: 'So the helper itself matters. Write its signature.',
          interviewer: 'Complete the exhaustiveness helper.',
          lang: 'typescript',
          template:
            "function assertNever(x: ___): ___ {\n  throw new Error('Unexpected value: ' + JSON.stringify(x))\n}",
          blanks: [['never'], ['never']],
          explanation:
            'The parameter is typed never so the call only compiles when the argument has been narrowed away completely. The return type never says the function does not return normally, which lets it be used as the last statement of a branch that must return a value.',
        },
      ],
      takeaway:
        'Discriminated unions plus an assertNever default turn forgotten cases into compile errors. A fallback default hides them.',
    },

    // ───────────────────────── 5. Literals, as const, satisfies, enums ─────────────────────────
    {
      id: 'tst-literals',
      title: 'Literal types, as const, satisfies and enums',
      level: 'core',
      setup: 'Config objects and route tables everywhere in your codebase are typed as string. The interviewer asks how you keep the specifics.',
      steps: [
        {
          id: 'tst-literals-1',
          kind: 'open',
          interviewer:
            'How do you derive a union of allowed route strings from a config object instead of writing it twice?',
          modelAnswer:
            "By default TypeScript widens: a mutable property initialised with 'x' is typed as `string`, and a `let` declared with a literal is widened too, because it might be reassigned. A `const` keeps the literal type. To keep literal types inside an object I add `as const`, which makes the whole object deeply readonly and keeps each value as its literal.\n\nThen the union comes from the object itself: `typeof routes[keyof typeof routes]` gives `'/' | '/users'`. There is one source of truth, and adding a route updates the type automatically.\n\nThe other tool is `satisfies`, from TS 4.9. It checks a value against a type without changing the inferred type. If I annotate `const palette: Record<string, string | number[]>`, I lose the specifics and `palette.red.map` fails because red is the whole union. With `satisfies`, I still catch typos and wrong shapes, but `palette.red` stays `number[]`. I'd combine them, `as const satisfies ...`, when I want both validation and literals.",
          keyPoints: [
            'Mutable properties and let widen literals to string',
            'as const keeps literals and makes the object readonly',
            'typeof obj[keyof typeof obj] derives a union from one source of truth',
            'satisfies validates without widening the inferred type',
          ],
          code: {
            lang: 'typescript',
            source:
              "const routes = { home: '/', users: '/users' } as const\n\ntype Route = (typeof routes)[keyof typeof routes] // '/' | '/users'\n\nconst palette = {\n  red: [255, 0, 0],\n  green: '#00ff00',\n} satisfies Record<string, string | number[]>\n\npalette.red.map((c) => c / 255) // still number[]",
          },
        },
        {
          id: 'tst-literals-2',
          kind: 'mcq',
          bridge: 'Let me check the widening rules directly.',
          interviewer: 'What are the types of o.k and c.k?',
          code: {
            lang: 'typescript',
            source:
              "const o = { k: 'x' }\nconst c = { k: 'x' } as const",
          },
          options: [
            {
              text: "o.k is 'x', c.k is 'x'",
              why: "Without as const the property is mutable, so its literal is widened to string.",
            },
            {
              text: "o.k is string, c.k is 'x' (readonly)",
              why: 'A plain object literal widens mutable properties to string, while as const keeps the literal and marks the property readonly.',
            },
            {
              text: 'o.k is string, c.k is string',
              why: 'as const exists precisely to prevent that widening, so c.k stays a literal.',
            },
            {
              text: "o.k is 'x', c.k is string",
              why: 'This is reversed. The default behaviour is to widen; as const is what preserves the literal.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-literals-3',
          kind: 'code-fill',
          bridge: 'And the operator that validates without widening?',
          interviewer: 'Fill in the operator so typos in the keys are caught but the literal types survive.',
          lang: 'typescript',
          template:
            "type Level = 'debug' | 'info' | 'error'\n\nconst limits = {\n  debug: 10,\n  info: 20,\n  error: 50,\n} ___ Record<Level, number>\n\nlimits.info.toFixed(1)",
          blanks: [['satisfies']],
          explanation:
            'satisfies checks that the object has exactly the Level keys with number values, so a misspelled key is an error, but the inferred type stays the specific object type instead of the annotation. A plain annotation would also validate, but it would erase what the compiler knows about each property.',
        },
        {
          id: 'tst-literals-4',
          kind: 'open',
          bridge: 'Last one in this cluster, because it splits teams. Enums.',
          interviewer: 'Would you use a TypeScript enum, or a const object with a union type? What are the trade-offs?',
          modelAnswer:
            "My default is a const object plus a derived union. An `enum` is one of the few TypeScript features that emits runtime code, an object with, for numeric enums, reverse mappings. It's not erasable, so it doesn't fit tooling that strips types without understanding them. Node's built-in type stripping, which runs .ts files directly on recent versions, rejects enums for exactly that reason, and TS 5.8 added `erasableSyntaxOnly` to make tsc flag enums, namespaces and parameter properties up front. `const enum` makes that worse, since inlining needs whole-program knowledge, and it is a known source of trouble across package boundaries.\n\nA const object with `as const` gives me the same dotted access, `Status.Active`, and the derived type `(typeof Status)[keyof typeof Status]` is a plain union of string literals. It's erased cleanly, JSON-friendly, and what an API returns is directly assignable to it.\n\nI'd still accept enums where the codebase already uses them or where I want a nominal type, since two different enums are not interchangeable even if their values match. For anything crossing a network boundary I prefer string literal unions.",
          keyPoints: [
            'Enums emit runtime code and are not erasable syntax',
            'const enum has isolatedModules and cross-package problems',
            'const object plus derived union is erased and API-friendly',
            'Enums are nominal-ish, which is the main reason to keep them',
          ],
          code: {
            lang: 'typescript',
            source:
              "export const Status = {\n  Active: 'active',\n  Suspended: 'suspended',\n} as const\n\nexport type Status = (typeof Status)[keyof typeof Status] // 'active' | 'suspended'\n\nfunction isActive(s: Status) {\n  return s === Status.Active\n}",
          },
        },
      ],
      takeaway:
        'Let one const object be the source of truth. Use as const to keep literals, satisfies to validate without widening, and prefer const objects over enums unless you need nominal behaviour.',
    },

    // ───────────────────────── 6. Generics ─────────────────────────
    {
      id: 'tst-generics',
      title: 'Generics: constraints, defaults and inference',
      level: 'core',
      setup: 'The interviewer asks you to write a typed helper live and to explain why inference does what it does.',
      steps: [
        {
          id: 'tst-generics-1',
          kind: 'open',
          interviewer:
            'Explain generics simply, then tell me the difference between a generic function and a generic type, and when you need a constraint or a default.',
          modelAnswer:
            "A generic is a type-level parameter, so one definition works for many types and still keeps the relationship between input and output. `first<T>(xs: T[]): T` says the result has the same type as the array's elements, which `any` can't express.\n\nA generic function gets its type argument from the call, mostly by **inference**: `first([1, 2])` infers `T = number`. A generic type, like `ApiResponse<T>`, is a template I instantiate explicitly, `ApiResponse<User>`, and there is no call to infer from. Type arguments of a generic type can have defaults, so `ApiResponse` alone can mean `ApiResponse<unknown>`.\n\nI add a **constraint** with `extends` when the body needs some capability of T, such as `K extends keyof T` for a property lookup, or `T extends { id: string }` for something that reads `id`. Without it, the compiler only lets me use what every type has.\n\nOne warning: if a type parameter appears only once in a signature, it's usually pointless and a plain type would be clearer. I try to keep generics to cases where they link two positions.",
          keyPoints: [
            'Generics keep the relationship between input and output types',
            'Functions infer type arguments from the call; generic types are instantiated explicitly',
            'Constraints (extends) unlock operations the body needs',
            'Defaults make type arguments optional',
            'A type parameter used only once is a smell',
          ],
          code: {
            lang: 'typescript',
            source:
              "function first<T>(xs: T[]): T | undefined {\n  return xs[0]\n}\n\ninterface ApiResponse<T = unknown> {\n  data: T\n  error?: string\n}\n\nfunction getProp<T, K extends keyof T>(obj: T, key: K): T[K] {\n  return obj[key]\n}",
          },
        },
        {
          id: 'tst-generics-2',
          kind: 'mcq',
          bridge: 'Check your understanding of inference with these two calls.',
          interviewer: 'What are the inferred types of a and b?',
          code: {
            lang: 'typescript',
            source:
              "function first<T>(xs: T[]): T {\n  return xs[0]\n}\n\nconst a = first([1, 2, 3])\nconst b = first(['a', 1])",
          },
          options: [
            {
              text: 'a is number, b is string | number',
              why: 'T is inferred from the array literal elements. The elements of the second array are string and number, so T becomes the union.',
            },
            {
              text: 'a is number, b is a compile error',
              why: 'Mixed arrays are valid. The element type of the literal is the union string | number, and T takes that type.',
            },
            {
              text: 'a is number[], b is (string | number)[]',
              why: 'The parameter is T[], and the return is T, so the result is the element type, not an array.',
            },
            {
              text: 'Both are any',
              why: 'Inference never falls back to any here. It would only be any if the argument itself was any.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'tst-generics-3',
          kind: 'code-bug',
          bridge: 'Good. Here is the usual first attempt at the property helper.',
          interviewer: 'This helper does not compile. Which line holds the root cause?',
          code: {
            lang: 'typescript',
            source:
              "function pluck<T, K>(items: T[], key: K) {\n  return items.map((item) => item[key])\n}",
          },
          bugLines: [1],
          explanation:
            "K is unconstrained, so nothing guarantees that it is a valid key of T and the indexing on line 2 is rejected. The root cause is the missing constraint in the signature: K extends keyof T. That also makes the return type T[K][] instead of an error or any.",
          fixedSource:
            "function pluck<T, K extends keyof T>(items: T[], key: K): T[K][] {\n  return items.map((item) => item[key])\n}",
        },
        {
          id: 'tst-generics-4',
          kind: 'code-fill',
          bridge: 'Right. Write the fixed signature of the single-property accessor.',
          interviewer: 'Fill the constraint keyword and the return type.',
          lang: 'typescript',
          template:
            "function getProp<T, K ___ keyof T>(obj: T, key: K): ___ {\n  return obj[key]\n}",
          blanks: [['extends'], ['T[K]']],
          explanation:
            'K extends keyof T restricts the key to the real keys of T, and the indexed access type T[K] returns the exact property type for that key. Calling getProp(user, "id") gives the type of user.id, not a union of all property types.',
        },
      ],
      takeaway:
        'Generics link types across positions. Constrain with extends when the body needs a capability, default when callers often do not care, and let inference do the rest.',
    },

    // ───────────────────────── 7. Utility types ─────────────────────────
    {
      id: 'tst-utility',
      title: 'Utility types, keyof, typeof and indexed access',
      level: 'core',
      setup: 'You are building a PATCH endpoint and the interviewer asks how you derive its types from the existing model instead of copying fields.',
      steps: [
        {
          id: 'tst-utility-1',
          kind: 'open',
          interviewer:
            'You have a User model with id, name, email and createdAt. How do you type the body of a PATCH /users/:id request, and which built-in utility types do you use?',
          modelAnswer:
            "I derive it from the model so the two can't drift. For a patch the client may change name and email but never id or createdAt, so I write `Partial<Pick<User, 'name' | 'email'>>`, or equivalently `Partial<Omit<User, 'id' | 'createdAt'>>`. I prefer `Pick` when the editable set is small and explicit, because a new sensitive field added to User won't leak into the patch type, whereas with `Omit` it would.\n\nThe others I use daily: `Required` flips optionals to required, `Record<K, V>` for lookup tables, `NonNullable<T>` to strip null and undefined, `ReturnType` and `Parameters` to reuse the signature of a function I don't own, and `Awaited` to unwrap a promise, so `Awaited<ReturnType<typeof fetchUser>>` is the resolved user type.\n\nUnderneath, they rely on `keyof T` for a union of keys, `typeof value` to take the type of a value, and indexed access `T['email']` for a single property type. They exist only at the type level, so none of this validates the actual request body at runtime.",
          keyPoints: [
            'Derive from the model with Partial, Pick and Omit',
            'Pick is safer than Omit for write payloads',
            'ReturnType, Parameters and Awaited reuse existing signatures',
            'keyof, typeof and indexed access underlie utility types',
            'Types do not validate runtime input',
          ],
          code: {
            lang: 'typescript',
            source:
              "interface User {\n  id: string\n  name: string\n  email: string\n  createdAt: Date\n}\n\ntype UserPatch = Partial<Pick<User, 'name' | 'email'>>\n\nasync function fetchUser(id: string): Promise<User> {\n  throw new Error('not implemented')\n}\n\ntype Loaded = Awaited<ReturnType<typeof fetchUser>> // User",
          },
        },
        {
          id: 'tst-utility-2',
          kind: 'mcq',
          bridge: 'Let me test composing two of them.',
          interviewer: 'What is the type of A?',
          code: {
            lang: 'typescript',
            source:
              "type User = { id: number; name: string; email?: string }\ntype A = Required<Pick<User, 'id' | 'email'>>",
          },
          options: [
            {
              text: '{ id: number; email?: string }',
              why: 'Pick keeps the original modifiers, but Required then removes the optional marker from every remaining property.',
            },
            {
              text: '{ id: number; email: string }',
              why: 'Pick selects id and email, and Required makes both mandatory, so email loses its optional modifier and its undefined.',
            },
            {
              text: '{ id: number; name: string; email: string }',
              why: 'Pick restricts the type to only the listed keys, so name is not part of the result.',
            },
            {
              text: 'Required<User>',
              why: 'Pick runs first and narrows the keys; the result is not the whole User with Required applied.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-utility-3',
          kind: 'oneword',
          bridge: 'Good. Name the primitive underneath Pick and Record.',
          interviewer: 'Which operator turns the type { a: 1; b: 2 } into the union "a" | "b"?',
          accepted: ['keyof', 'keyof operator'],
          explanation:
            "keyof T produces the union of T's known property names. Pick<T, K> is declared with K extends keyof T, and Record<K, V> maps over the keys you pass in.",
        },
        {
          id: 'tst-utility-4',
          kind: 'code-fill',
          bridge: 'And the combination you used for the resolved user.',
          interviewer: 'Fill in the two utility types to get the resolved value of an async function.',
          lang: 'typescript',
          template:
            "async function loadUser(id: string) {\n  return { id, name: 'ada' }\n}\n\ntype LoadedUser = ___<___<typeof loadUser>>",
          blanks: [['Awaited'], ['ReturnType']],
          explanation:
            'typeof loadUser takes the type of the function value, ReturnType extracts Promise<{ id: string; name: string }>, and Awaited unwraps the promise to the object type. Without Awaited you would get the Promise type itself.',
        },
      ],
      takeaway:
        'Derive types from one model with Pick, Omit, Partial and friends, and reuse function signatures with ReturnType, Parameters and Awaited so copies never drift.',
    },

    // ───────────────────────── 8. Mapped, conditional, template literal ─────────────────────────
    {
      id: 'tst-mapped-conditional',
      title: 'Mapped, conditional and template literal types',
      level: 'deep',
      setup: 'A senior-level round. The interviewer wants to know whether you can read and write the type-level code in your own libraries.',
      steps: [
        {
          id: 'tst-mapped-conditional-1',
          kind: 'open',
          interviewer:
            'Explain mapped types, conditional types and infer. How would you write ReturnType yourself, and what is the catch with conditional types over unions?',
          modelAnswer:
            "A **mapped type** loops over keys: `{ [K in keyof T]: ... }` builds a new object type, and modifiers like `readonly` and `?` can be added or removed with `+` or `-`. Key remapping with `as` lets me rename or filter keys.\n\nA **conditional type** is an if on types: `T extends U ? X : Y`. `infer` introduces a type variable inside the check, so ReturnType is `T extends (...args: any[]) => infer R ? R : never`: if T is a function, capture its return type as R.\n\nThe catch is distribution. When the checked type is a naked type parameter and a union is passed, the conditional is applied to each member and the results are unioned. `ToArray<string | number>` becomes `string[] | number[]`, not `(string | number)[]`. To turn it off I wrap both sides in a tuple, `[T] extends [U]`. That also matters for `never`: a distributive conditional over `never` yields `never`.\n\nI use these in a library layer and keep the generated types out of application code. They're powerful, but error messages from deep conditional types are hard to read, and compile times suffer, so I'd keep them small and tested with type-level assertions.",
          keyPoints: [
            'Mapped types iterate keys and can add or remove modifiers',
            'Conditional types with infer extract parts of a type',
            'Conditionals distribute over naked type-parameter unions',
            'Wrapping in a tuple disables distribution',
            'Keep type-level code small and tested',
          ],
          code: {
            lang: 'typescript',
            source:
              "type MyReturn<T> = T extends (...args: any[]) => infer R ? R : never\n\ntype Getters<T> = {\n  [K in keyof T as \`get\${Capitalize<string & K>}\`]: () => T[K]\n}\n\ntype ToArray<T> = T extends unknown ? T[] : never // distributive\ntype ToArrayNoDist<T> = [T] extends [unknown] ? T[] : never",
          },
        },
        {
          id: 'tst-mapped-conditional-2',
          kind: 'mcq',
          bridge: 'Show me you know the distribution rule, not just the words.',
          interviewer: 'What are A and B?',
          code: {
            lang: 'typescript',
            source:
              "type ToArray<T> = T extends unknown ? T[] : never\ntype ToArrayNoDist<T> = [T] extends [unknown] ? T[] : never\n\ntype A = ToArray<string | number>\ntype B = ToArrayNoDist<string | number>",
          },
          options: [
            {
              text: 'A is (string | number)[], B is string[] | number[]',
              why: 'This is swapped. The naked type parameter distributes, the tuple-wrapped one does not.',
            },
            {
              text: 'A is string[] | number[], B is (string | number)[]',
              why: 'A distributes over each union member and unions the results. B treats the union as a single type because of the tuple wrapper.',
            },
            {
              text: 'Both are (string | number)[]',
              why: 'Only the tuple-wrapped version avoids distribution. The naked T in A distributes.',
            },
            {
              text: 'Both are string[] | number[]',
              why: 'B does not distribute, because [T] is not a naked type parameter.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-mapped-conditional-3',
          kind: 'code-fill',
          bridge: 'Now write a mapped type from scratch.',
          interviewer: 'Complete the mapped type that removes optionality from every property, which is what the built-in Required does.',
          lang: 'typescript',
          template:
            "type Concrete<T> = {\n  [K ___ keyof T]___: T[K]\n}",
          blanks: [['in'], ['-?']],
          explanation:
            'The in keyword iterates over the keys of T, and the -? modifier removes the optional flag from each property, which also removes undefined that came from optionality. This is how the built-in Required is defined.',
        },
        {
          id: 'tst-mapped-conditional-4',
          kind: 'mcq',
          bridge: 'Last piece, the string-level one that powers typed event names and route params.',
          interviewer: 'What is the type Handler?',
          code: {
            lang: 'typescript',
            source:
              "type UiEvent = 'click' | 'focus'\ntype Handler = \`on\${Capitalize<UiEvent>}\`",
          },
          options: [
            {
              text: "string",
              why: 'Template literal types over literal unions stay precise. They only widen to string when given plain string.',
            },
            {
              text: "'onclick' | 'onfocus'",
              why: 'Capitalize upper-cases the first character of each member before it is spliced in, so the result is not all lower case.',
            },
            {
              text: "'onClick' | 'onFocus'",
              why: 'Template literals distribute over unions, and Capitalize turns click into Click and focus into Focus.',
            },
            {
              text: "'on' | 'click' | 'focus'",
              why: 'The template concatenates its parts instead of building a union of the parts.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'Mapped types iterate keys, conditional types plus infer extract pieces, and unions distribute over naked parameters. Keep them small and test them.',
    },

    // ───────────────────────── 9. Function types ─────────────────────────
    {
      id: 'tst-functions',
      title: 'Function types: overloads, this and variance',
      level: 'deep',
      setup: 'The interviewer moves to function signatures: how callers see them, how callbacks are checked, and what breaks at runtime anyway.',
      steps: [
        {
          id: 'tst-functions-1',
          kind: 'open',
          interviewer:
            'When would you write overloads instead of a union parameter or a generic, and what do you need to know about how they work?',
          modelAnswer:
            "I use overloads when the return type depends on which argument shape was passed and a union or a generic would lose that link. For example `parse(x: string): number` and `parse(x: number): string`. With a union parameter, the return would have to be `number | string` and every caller would need to narrow it.\n\nThree things to know. The overload signatures are what callers see, and the **implementation signature is not visible** to them, so it has to be broad enough to cover all overloads but isn't a callable option itself. Resolution is top to bottom and the first match wins, so I put the most specific signatures first. And the compiler doesn't check that the implementation really returns the right type for each overload, only that it's compatible with them, so a wrong branch can still compile.\n\nBefore reaching for overloads I check whether a generic with a conditional return type or a simple union fits better, since overloads are verbose and can be awkward for callers who hold a union and want to pass it through. I'd also test them with type-level assertions.",
          keyPoints: [
            'Overloads link the argument shape to the return type',
            'The implementation signature is not visible to callers',
            'First matching overload wins, so order specific to general',
            'Implementation compatibility is loosely checked',
            'Consider generics or unions first',
          ],
          code: {
            lang: 'typescript',
            source:
              "function parse(x: string): number\nfunction parse(x: number): string\nfunction parse(x: string | number): number | string {\n  return typeof x === 'string' ? Number(x) : String(x)\n}\n\nconst n = parse('42') // number\nconst s = parse(42)   // string",
          },
        },
        {
          id: 'tst-functions-2',
          kind: 'mcq',
          bridge: 'Now callbacks. This is where variance shows up in practice.',
          interviewer: 'With strict mode on, which assignment errors?',
          code: {
            lang: 'typescript',
            source:
              "class Animal { name = '' }\nclass Dog extends Animal { bark() {} }\n\nlet onAnimal: (a: Animal) => void = (a) => {}\nlet onDog: (d: Dog) => void = (d) => d.bark()\n\nonDog = onAnimal\nonAnimal = onDog",
          },
          options: [
            {
              text: 'Line 7 only',
              why: 'A handler that accepts any Animal is safe wherever a Dog handler is expected, so assigning onAnimal to onDog is allowed.',
            },
            {
              text: 'Line 8 only',
              why: 'Parameters are contravariant under strictFunctionTypes. onDog may call d.bark(), but callers of onAnimal can pass a plain Animal that has no bark, so line 8 is rejected.',
            },
            {
              text: 'Both lines',
              why: 'Only the second is unsafe. Line 7 narrows what the callback must accept, which is always safe.',
            },
            {
              text: 'Neither line',
              why: 'This was the old bivariant behaviour. With strictFunctionTypes, part of strict, function type parameters are checked contravariantly.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-functions-3',
          kind: 'code-bug',
          bridge: 'Good. Now a bug the type checker does not catch by default: passing a method as a callback.',
          interviewer: 'The counter never moves and no error is thrown. Which line is the bug?',
          code: {
            lang: 'typescript',
            source:
              "class Counter {\n  count = 0\n  inc() { this.count++ }\n}\nconst counter = new Counter()\ndocument.querySelector('button')?.addEventListener('click', counter.inc)",
          },
          bugLines: [6],
          explanation:
            "Passing counter.inc detaches the method from its object. When the browser calls it, this is the button element, so this.count++ turns count on the button into NaN and counter.count stays 0. Nothing throws and the compiler is silent because inc declares no this parameter. Use an arrow wrapper, bind, or declare inc as an arrow function property; declaring inc(this: Counter) would turn the mistake into a compile error.",
          fixedSource:
            "document.querySelector('button')?.addEventListener('click', () => counter.inc())",
        },
        {
          id: 'tst-functions-4',
          kind: 'code-fill',
          bridge: 'Finish by writing the overload set from your first answer.',
          interviewer: 'Complete the implementation signature so it is compatible with both overloads.',
          lang: 'typescript',
          template:
            "function parse(x: string): number\nfunction parse(x: number): string\nfunction parse(x: ___) {\n  return typeof x === 'string' ? Number(x) : String(x)\n}",
          blanks: [['string | number', 'number | string']],
          explanation:
            'The implementation signature must accept everything any overload accepts, so it takes string | number. Callers never see this signature. They can only call the two overloads above it.',
        },
      ],
      takeaway:
        'Overloads tie argument shape to return type but hide the implementation. Callback parameters are contravariant under strict, and detached methods lose this without any compiler warning.',
    },

    // ───────────────────────── 10. tsconfig and declaration files ─────────────────────────
    {
      id: 'tst-tsconfig-decl',
      title: 'tsconfig, declaration files and module augmentation',
      level: 'core',
      setup: 'You are setting up a new Node and React monorepo package. The interviewer asks what goes in tsconfig and how you deal with untyped code.',
      steps: [
        {
          id: 'tst-tsconfig-decl-1',
          kind: 'open',
          interviewer:
            'What does strict turn on, what would you enable beyond it on a new project, and what do you set for module resolution?',
          modelAnswer:
            "`strict: true` is a bundle: `strictNullChecks`, `noImplicitAny`, `strictFunctionTypes`, `strictBindCallApply`, `strictPropertyInitialization`, `noImplicitThis`, `useUnknownInCatchVariables`, `alwaysStrict` and, since TS 5.6, `strictBuiltinIteratorReturn`. On a new project there is no reason to start without it, since turning it on later is a long migration.\n\nBeyond strict I add `noUncheckedIndexedAccess`, which makes `xs[i]` and record lookups return `T | undefined`. It is not part of strict, because it causes many errors in existing code, but it matches reality. I'd consider `exactOptionalPropertyTypes` too, but it's noisy with libraries, so I'd evaluate it before committing.\n\nFor module resolution it depends on who consumes the output. For a bundled app, such as Vite or Next, I use `moduleResolution: bundler`. For code run directly by Node I use `NodeNext` with matching module settings, which requires file extensions in relative ESM imports. And I turn on `isolatedModules`, or the stricter `verbatimModuleSyntax` (TS 5.0), so the compiler flags constructs that a single-file transpiler like esbuild or SWC cannot handle correctly and forces `import type` for type-only imports.",
          keyPoints: [
            'strict is a bundle of flags, including strictNullChecks and noImplicitAny',
            'noUncheckedIndexedAccess is separate and worth enabling',
            'bundler vs NodeNext module resolution depends on the runtime',
            'isolatedModules aligns type-checking with single-file transpilers',
          ],
          code: {
            lang: 'text',
            caption: 'tsconfig.json compilerOptions for a bundled app',
            source:
              '{\n  "compilerOptions": {\n    "target": "ES2022",\n    "module": "ESNext",\n    "moduleResolution": "bundler",\n    "strict": true,\n    "noUncheckedIndexedAccess": true,\n    "isolatedModules": true,\n    "noEmit": true,\n    "skipLibCheck": true\n  }\n}',
          },
        },
        {
          id: 'tst-tsconfig-decl-2',
          kind: 'mcq',
          bridge: 'You said noUncheckedIndexedAccess matches reality. Let me see it in action.',
          interviewer: 'With noUncheckedIndexedAccess enabled, what does the compiler say about line 3?',
          code: {
            lang: 'typescript',
            source:
              "const xs: number[] = [1, 2, 3]\nconst x = xs[5]\nx.toFixed()",
          },
          options: [
            {
              text: 'Nothing; x is number',
              why: 'That is the behaviour without the flag, and it lets a runtime TypeError through when the index is out of range.',
            },
            {
              text: "Error: 'x' is possibly 'undefined'",
              why: 'With the flag, indexing an array yields number | undefined, so using x without a check is rejected.',
            },
            {
              text: 'Error: index 5 is out of bounds',
              why: 'Arrays are not length-checked at compile time. Only tuples with fixed length report that.',
            },
            {
              text: 'Error: toFixed does not exist on number',
              why: 'toFixed is a normal Number method. The problem is the undefined part of the union.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-tsconfig-decl-3',
          kind: 'oneword',
          bridge: 'Good. Imports with @/ aliases next.',
          interviewer: 'Which compilerOptions key maps aliases like @/utils to a folder, for type resolution only?',
          accepted: ['paths', 'compilerOptions.paths'],
          explanation:
            'paths (resolved relative to the tsconfig, or to baseUrl if you set one) only tells the type checker how to resolve the import. tsc does not rewrite the specifier in emitted code, so the bundler, Node loader or test runner needs the same alias configured separately.',
        },
        {
          id: 'tst-tsconfig-decl-4',
          kind: 'oneword',
          bridge: 'And the flag that keeps type-checking honest about what esbuild and SWC can do.',
          interviewer: 'Which flag makes tsc flag code that single-file transpilers cannot compile correctly, such as re-exporting a type without export type?',
          accepted: ['isolatedModules', 'isolated modules'],
          explanation:
            'With isolatedModules, each file must be transformable on its own, without knowing the types of other files. That bans things like re-exporting a type without export type and ambient const enum use, which a per-file transpiler would otherwise get wrong.',
        },
        {
          id: 'tst-tsconfig-decl-5',
          kind: 'open',
          bridge: 'Now the untyped world. Your Express middleware sets req.user, and TypeScript says it does not exist.',
          interviewer: 'How do you add a user property to Express Request, and how do you handle a JS package with no types?',
          modelAnswer:
            "For the Request case I use **module augmentation** in a `.d.ts` or a regular file inside the tsconfig `include`. I import from the package, which makes the file a module, and then `declare module 'express-serve-static-core'` and re-open the `Request` interface, which merges my property into it. I mark it optional unless middleware guarantees it, because a route that skips auth would otherwise lie to me.\n\nFor a package without types, I first check whether the package ships its own, through a `types` field, or whether DefinitelyTyped has `@types/<name>`. If neither exists, I write a minimal declaration file with `declare module 'legacy-lib'` that types only the functions I use, and put it in a `types/` folder that's covered by the `include` setting. Starting with a bare `declare module 'x';` makes everything `any`, so I treat that as a temporary stub, not a fix.\n\nI don't turn off `noImplicitAny` or cast to any to get past the error. And I keep `skipLibCheck` on, so a broken `.d.ts` in node_modules doesn't block the build, though it means errors there are hidden.",
          keyPoints: [
            'Augment with declare module and interface merging',
            'The file must be a module and be included by tsconfig',
            'Check for bundled types or @types first',
            'Write a minimal declare module stub, not a blanket any',
            'Do not disable noImplicitAny to silence it',
          ],
          code: {
            lang: 'typescript',
            caption: 'types/express.d.ts',
            source:
              "import 'express'\n\ndeclare module 'express-serve-static-core' {\n  interface Request {\n    user?: { id: string; role: 'admin' | 'member' }\n  }\n}",
          },
        },
      ],
      takeaway:
        'Start strict, add noUncheckedIndexedAccess, pick moduleResolution by runtime, and fix missing types with augmentation or small declaration stubs rather than loosening the compiler.',
    },

    // ───────────────────────── 11. React and API types ─────────────────────────
    {
      id: 'tst-app-types',
      title: 'Typing React props, hooks and API responses',
      level: 'core',
      setup: 'A React and Node product team. The interviewer asks how types work at the edges: components, hooks and network data.',
      steps: [
        {
          id: 'tst-app-types-1',
          kind: 'open',
          interviewer:
            'How do you type a reusable Button component that wraps a native button, and a hook that returns state and a setter?',
          modelAnswer:
            "For a wrapper component I extend the native element's props, so callers get `onClick`, `disabled` and `aria-*` without me re-declaring them: `ComponentProps<'button'>` or `ButtonHTMLAttributes<HTMLButtonElement>`, plus my own props such as `variant`. I destructure my own props and spread the rest onto the element. I skip `React.FC` by default, because plain function components with typed props are simpler and give accurate inference, including for generics.\n\nFor state I let inference work when the initial value shows the whole type, and give an explicit generic when it doesn't: `useState<User | null>(null)`. Otherwise `useState(null)` is typed as just `null` and the setter rejects a user. Event handlers get typed through the element, like `React.ChangeEvent<HTMLInputElement>`, or inline arrow functions, where contextual typing supplies it.\n\nFor custom hooks I annotate the return explicitly, or use `as const` for tuple returns, so the consumer sees `[value, setValue]` rather than an array of a union. I'd make a hook generic, `useLocalStorage<T>`, only if the type links input to output.",
          keyPoints: [
            'Extend native element props with ComponentProps or HTMLAttributes',
            'Prefer plain function components over React.FC',
            'Give useState an explicit generic when the initial value is null or empty',
            'Return tuples with as const or an explicit annotation',
            'Event types come from the element generics',
          ],
          code: {
            lang: 'tsx',
            source:
              "import { useState, type ComponentProps } from 'react'\n\ntype ButtonProps = ComponentProps<'button'> & { variant?: 'primary' | 'ghost' }\n\nexport function Button({ variant = 'primary', ...rest }: ButtonProps) {\n  return <button data-variant={variant} {...rest} />\n}\n\nexport function useToggle(initial = false) {\n  const [on, setOn] = useState(initial)\n  return [on, () => setOn((v) => !v)] as const\n}",
          },
        },
        {
          id: 'tst-app-types-2',
          kind: 'mcq',
          bridge: 'You mentioned the null initial value. Here is the classic.',
          interviewer: 'What does the compiler say about the second line?',
          code: {
            lang: 'tsx',
            source:
              "const [user, setUser] = useState(null)\nsetUser({ id: 1, name: 'ada' })",
          },
          options: [
            {
              text: 'Nothing; user is inferred as the object type after the call',
              why: 'Inference happens once at the declaration. It does not update later based on what you pass to the setter.',
            },
            {
              text: "Error: the object is not assignable to SetStateAction<null>",
              why: 'useState(null) infers the state as null, so the setter only accepts null. Use useState<User | null>(null).',
            },
            {
              text: 'Error: useState requires an explicit generic argument',
              why: 'The generic is optional. It is only needed when the initial value does not describe the whole type.',
            },
            {
              text: 'A runtime warning from React, but it compiles',
              why: 'This is a pure compile-time error. React has no way of knowing about the type mismatch at runtime.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-app-types-3',
          kind: 'open',
          bridge: 'Good. Now the network edge, where the types are only wishes.',
          interviewer: 'You fetch JSON from your API. How do you get both a TypeScript type and real safety, and where does Zod fit?',
          modelAnswer:
            "Types are erased at compile time, so `res.json() as User` only states what I hope the server sent. If the shape changes, nothing fails until some line reads a missing field. At a trust boundary, I validate at runtime and derive the static type from the validator, so there is one definition.\n\nWith Zod I define a schema once and write `type User = z.infer<typeof UserSchema>`. Then `UserSchema.parse(await res.json())` throws a structured error if the data is wrong, and `safeParse` returns a result object when I want to handle failure without exceptions. After the parse, the value is really a `User`, not just labelled as one.\n\nWhere the backend is mine, I also generate types from its contract. FastAPI publishes an OpenAPI document, and a tool like `openapi-typescript` turns it into types that I can reference in my client. That keeps the frontend in sync at compile time, and I'd still run a runtime schema parse on responses where the server is outside my control or where a bad value would be expensive, such as payments. The cost of parsing is real on very large payloads, so I decide per endpoint.",
          keyPoints: [
            'Types are erased, so a cast does not validate anything',
            'Define a Zod schema and derive the type with z.infer',
            'parse throws and safeParse returns a result',
            'OpenAPI-generated types keep client and server in sync at compile time',
            'Runtime validation where the source is untrusted or costly to get wrong',
          ],
          code: {
            lang: 'typescript',
            source:
              "import { z } from 'zod'\n\nconst UserSchema = z.object({\n  id: z.number(),\n  name: z.string(),\n})\ntype User = z.infer<typeof UserSchema>\n\nasync function getUser(id: number): Promise<User> {\n  const res = await fetch('/api/users/' + id)\n  if (!res.ok) throw new Error('HTTP ' + res.status)\n  return UserSchema.parse(await res.json())\n}",
          },
        },
        {
          id: 'tst-app-types-4',
          kind: 'code-fill',
          bridge: 'Write the two moving parts yourself.',
          interviewer: 'Fill in the helper that derives the static type and the method that validates at runtime and throws on mismatch.',
          lang: 'typescript',
          template:
            "const OrderSchema = z.object({ id: z.string(), total: z.number() })\ntype Order = z.___<typeof OrderSchema>\n\nconst order: Order = OrderSchema.___(JSON.parse(body))",
          blanks: [['infer'], ['parse']],
          explanation:
            'z.infer extracts the static type from the schema, and parse validates at runtime and throws a ZodError when the data does not match. safeParse is the non-throwing variant that returns a success flag and either data or error.',
        },
      ],
      takeaway:
        'Extend native props instead of redeclaring them, give null-initialised state an explicit generic, and validate network data at the boundary with a schema that also produces the type.',
    },

    // ───────────────────────── 12. Typed clients ─────────────────────────
    {
      id: 'tst-typed-clients',
      title: 'Type-safe Express and FastAPI client patterns',
      level: 'deep',
      setup: 'Your React app talks to an Express service and a FastAPI service. The interviewer asks how you stop the types from drifting apart.',
      steps: [
        {
          id: 'tst-typed-clients-1',
          kind: 'open',
          interviewer:
            'The frontend and the backend each have their own hand-written copy of the response types, and they have drifted. What are your options to fix it, and which would you pick?',
          modelAnswer:
            "There are three families. First, **generate types from a contract**: FastAPI already produces OpenAPI, so I run `openapi-typescript` against it and the frontend imports `paths` and `components`. For Express I'd write the contract first, an OpenAPI file or Zod schemas, since Express has no built-in reflection. Second, **share schemas in a TypeScript monorepo**: one Zod schema package that both Express and the React app import, so validation and types come from the same definition. Third, **end-to-end inference** with something like tRPC, which removes the contract entirely but only works when both sides are TypeScript and I own both.\n\nMy pick depends on the stack. With FastAPI I generate from OpenAPI, because the backend is Python and the schema is the one thing both sides can agree on. In an all-TypeScript monorepo I'd share Zod schemas. Whatever I pick, I'd regenerate in CI and fail the build on a diff, so drift becomes a failing check instead of a production surprise. Generated types still describe only the compile-time contract, so I'd keep runtime parsing on anything crossing a trust boundary.",
          keyPoints: [
            'Generate types from OpenAPI for FastAPI backends',
            'Share Zod schemas in an all-TypeScript monorepo',
            'tRPC or similar when both sides are TypeScript and owned',
            'Regenerate in CI and fail on diff',
            'Compile-time contract is not runtime validation',
          ],
          code: {
            lang: 'bash',
            caption: 'Generate frontend types from the FastAPI schema',
            source:
              'npx openapi-typescript http://localhost:8000/openapi.json -o src/api/schema.d.ts\ngit diff --exit-code src/api/schema.d.ts',
          },
        },
        {
          id: 'tst-typed-clients-2',
          kind: 'mcq',
          bridge: 'Say you take the Express route. Here is a handler a teammate calls "fully typed".',
          interviewer: 'Does TypeScript guarantee that req.body.name is a string at runtime?',
          code: {
            lang: 'typescript',
            source:
              "import express, { type Request } from 'express'\n\nconst app = express()\napp.use(express.json())\n\napp.post('/users', (req: Request<{}, {}, { name: string }>, res) => {\n  res.json({ shout: req.body.name.toUpperCase() })\n})",
          },
          options: [
            {
              text: 'Yes, the generic on Request enforces the body shape',
              why: 'The generic only tells the compiler what to assume. Express performs no validation on it.',
            },
            {
              text: 'No, the generic is an unchecked claim; a client can send anything',
              why: 'express.json() parses whatever JSON arrives. A missing or numeric name would crash on toUpperCase, so validate with a schema before trusting the type.',
            },
            {
              text: 'Yes, but only because express.json() is registered',
              why: 'express.json() parses the body, but it does not check its shape or types.',
            },
            {
              text: 'No, because Express 5 removed the body generic',
              why: 'The generics for the body still exist. The problem is validation, not the generic.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-typed-clients-3',
          kind: 'code-fill',
          bridge: 'Right. Let us read a generated type properly. Here is how you pull a response out of the OpenAPI types.',
          interviewer: 'Fill in the status code key to extract the successful response body.',
          lang: 'typescript',
          template:
            "import type { paths } from './api/schema'\n\ntype UserResponse =\n  paths['/users/{id}']['get']['responses'][___]['content']['application/json']",
          blanks: [['200']],
          explanation:
            "openapi-typescript generates a nested type keyed by path, method, status code and media type, so indexed access walks to the JSON body of the 200 response. The exact keys depend on the document, so check the generated file; a 201 or default response would use that key instead.",
        },
        {
          id: 'tst-typed-clients-4',
          kind: 'open',
          bridge: 'Now the failure case. The backend team ships a rename.',
          interviewer: 'FastAPI renames a field from full_name to name. How does your setup make sure the frontend finds out before users do?',
          modelAnswer:
            "The rename changes the OpenAPI document, so the pipeline needs to carry that change into the frontend as a failing check. In the backend repo CI I export the schema, `app.openapi()` dumped to a file, and commit or publish it. In the frontend CI I regenerate `schema.d.ts` from that file and run `git diff --exit-code`, followed by `tsc --noEmit`. If the types changed, either the diff check fails and I commit the regenerated file, or `tsc` fails because `full_name` no longer exists on the type, which points to every usage that needs updating.\n\nThat covers the compile-time side. For deploy ordering I would never remove or rename a field in a single release. The backend adds `name` and keeps `full_name` for a deprecation window, the frontend migrates, and only then is the old field removed. A contract test or schema-diff tool such as oasdiff can flag breaking changes on the backend PR itself.\n\nAnd I'd keep runtime parsing for critical responses, so that a stale client talking to a new server fails with a clear parse error instead of rendering undefined.",
          keyPoints: [
            'Export OpenAPI in backend CI and regenerate types in frontend CI',
            'Fail on diff and run tsc --noEmit',
            'Rename in two steps with a deprecation window',
            'Breaking-change detection on the backend PR',
            'Runtime parsing gives clear errors for stale clients',
          ],
          code: {
            lang: 'yaml',
            caption: 'Frontend CI step',
            source:
              "- name: Check API types are current\n  run: |\n    npx openapi-typescript ./openapi.json -o src/api/schema.d.ts\n    git diff --exit-code src/api/schema.d.ts\n    npx tsc --noEmit",
          },
        },
      ],
      takeaway:
        'Generate or share types from one contract, regenerate them in CI so drift fails a build, and keep runtime validation on the trust boundary.',
    },

    // ───────────────────────── D1. Reading errors ─────────────────────────
    {
      id: 'tst-debug-assignable',
      title: 'Debug: Type X is not assignable to type Y',
      level: 'core',
      setup:
        'CI fails after a refactor with a wall of red text. The interviewer hands you the error and watches how you read it.',
      steps: [
        {
          id: 'tst-debug-assignable-1',
          kind: 'mcq',
          interviewer:
            'You get this error in a PR check. What does it tell you, and where do you actually start reading?',
          code: {
            lang: 'text',
            source:
              "src/orders.ts:14:20 - error TS2345: Argument of type '{ id: number; items: { sku: string; qty: string; }[]; }' is not assignable to parameter of type 'Order'.\n  Types of property 'items' are incompatible.\n    Type '{ sku: string; qty: string; }[]' is not assignable to type 'OrderItem[]'.\n      Type '{ sku: string; qty: string; }' is not assignable to type 'OrderItem'.\n        Types of property 'qty' are incompatible.\n          Type 'string' is not assignable to type 'number'.",
          },
          options: [
            {
              text: 'Read the first line only; the rest is noise',
              why: 'The first line says where it failed, but the indented chain is the useful part because it narrows down which property is the mismatch.',
            },
            {
              text: 'Read the last, deepest line: qty is a string where a number is expected; line 14 column 20 is where it surfaced',
              why: 'TypeScript prints a chain from the outer mismatch down to the actual cause. The innermost line names the real conflict, and the first line gives the location.',
            },
            {
              text: 'The Order type is wrong; change it so qty is a string',
              why: 'That silences the error but may break the consumers that need a number. First find out why the source has a string, often a form value that was never parsed.',
            },
            {
              text: 'Add a cast to Order on line 14',
              why: 'A cast hides the mismatch, and the string quantity will reach code that does arithmetic on it.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-debug-assignable-2',
          kind: 'open',
          bridge: 'Right. The chain is clear, but in the real PR it points at a function call with a big inline expression.',
          interviewer: 'What tools and steps do you use to narrow down a type error that is still unclear after reading it?',
          modelAnswer:
            "I start by hovering in the editor, because it shows the inferred type of the exact expression and the declared type of the parameter side by side. If the error is on a large expression, I split it: assign the pieces to variables, give each an explicit annotation, and the error moves to the one line that is wrong. For nested object literals, `satisfies` on the literal does the same and shows the property that's incompatible.\n\nIf the error talks about a type I don't recognise, I go to its definition and check where it's declared. A common surprise is two different versions of the same package in the lockfile, so the types look identical but aren't the same declaration. `npm ls <pkg>` shows duplicates.\n\nWhen the editor and CI disagree, I check which TypeScript version each uses, since VS Code can use its bundled version rather than the workspace one. I'd run `npx tsc --noEmit --pretty false` to reproduce exactly what CI sees, and `npx tsc --showConfig` to confirm which options apply. If it's still a mystery, I reduce it to a minimal reproduction in the TypeScript playground.",
          keyPoints: [
            'Hover to compare the inferred and expected types',
            'Split the expression and annotate the pieces',
            'Check for duplicate package versions with npm ls',
            'Confirm editor and CI use the same TypeScript version and config',
            'Reduce to a minimal reproduction',
          ],
          code: {
            lang: 'bash',
            source:
              'npx tsc --version\nnpx tsc --noEmit --pretty false\nnpx tsc --showConfig\nnpm ls typescript @types/react',
          },
        },
        {
          id: 'tst-debug-assignable-3',
          kind: 'code-bug',
          bridge: 'Good method. Now a case where the compiler is silent but should not be. A typo in an options object.',
          interviewer: 'The connection always waits 5000 ms, even though the caller passed a timeout. tsc is green. Which line is the root cause?',
          code: {
            lang: 'typescript',
            source:
              "interface Options { retries: number; timeout?: number }\nfunction connect(opts: Options) { return opts.timeout ?? 5000 }\nconst opts = { retries: 3, timeuot: 1000 }\nconnect(opts)",
          },
          bugLines: [3],
          explanation:
            "The excess property check only runs on a fresh object literal passed or assigned directly to a typed target. Here the literal is stored in an untyped variable first, so the extra timeuot is allowed, the optional timeout is simply absent, and the default silently wins. Annotate the variable or use satisfies so the literal is checked against Options.",
          fixedSource:
            "const opts = { retries: 3, timeout: 1000 } satisfies Options",
        },
        {
          id: 'tst-debug-assignable-4',
          kind: 'open',
          bridge: 'That is the sort of bug that lives for months. How do you stop the next one?',
          interviewer: 'How would you prevent this class of mistakes, and how do you test type-level behaviour itself?',
          modelAnswer:
            "At the declaration, I annotate option bags or use `satisfies`, so the excess property check runs where the literal is written. For public APIs I'd go further and make options required where a typo would be costly, or use a branded or discriminated shape so unknown keys are impossible to pass by accident.\n\nIn CI I run `tsc --noEmit` as a required check, separate from the unit tests, and with the same `strict` flags as local development. ESLint with type-aware rules, through typescript-eslint, catches a different class: floating promises, unsafe `any` usage and unnecessary conditions.\n\nTo test the types themselves, I use `expectTypeOf` from Vitest, or `tsd`, and for must-fail cases a `// @ts-expect-error` line. The advantage of `@ts-expect-error` over `@ts-ignore` is that it fails when the error goes away, so the test notices if a type becomes too loose. I'd add one of these for any shared helper or public type, and a runtime test for the actual behaviour, such as that the timeout from the caller is honoured.",
          keyPoints: [
            'Annotate literals or use satisfies so the excess property check runs',
            'Run tsc --noEmit as its own required CI check',
            'Use typescript-eslint type-aware rules',
            'Type tests with expectTypeOf, tsd or @ts-expect-error',
            'Pair type tests with a runtime behaviour test',
          ],
          code: {
            lang: 'typescript',
            source:
              "import { expectTypeOf, it } from 'vitest'\n\nit('rejects unknown option keys', () => {\n  // @ts-expect-error timeuot is not a known option\n  connect({ retries: 3, timeuot: 1000 })\n\n  expectTypeOf(connect).parameter(0).toEqualTypeOf<Options>()\n})",
          },
        },
      ],
      takeaway:
        'Read assignability errors from the deepest line up, split big expressions to localise them, and remember that excess property checks only fire on fresh literals.',
    },

    // ───────────────────────── D2. Undefined and failed narrowing ─────────────────────────
    {
      id: 'tst-debug-undefined',
      title: 'Debug: possibly undefined and narrowing that did not stick',
      level: 'core',
      setup: 'Strict mode was just enabled on a Node service. A teammate pings you with the first error they cannot get past.',
      steps: [
        {
          id: 'tst-debug-undefined-1',
          kind: 'mcq',
          interviewer:
            "A teammate sends this error and proposes adding a non-null assertion. What is the best response?",
          code: {
            lang: 'typescript',
            source:
              "const users = new Map<string, User>()\n\nfunction greet(id: string) {\n  const user = users.get(id)\n  return 'Hi ' + user.name\n}\n\n// error TS18048: 'user' is possibly 'undefined'.",
          },
          options: [
            {
              text: 'Use user!.name; the map surely has the id',
              why: 'The assertion only silences the compiler. If the id is missing, the code still throws a TypeError at runtime, which is exactly what the error warned about.',
            },
            {
              text: 'Decide what a missing user means and handle it explicitly, for example throw a 404 or return a fallback',
              why: 'Map.get returns V | undefined because a key may be absent. The compiler found a real missing-case decision that nobody made.',
            },
            {
              text: 'Cast the result with as User',
              why: 'A cast is just a non-null assertion in another form. It hides the same runtime failure.',
            },
            {
              text: 'Turn off strictNullChecks in tsconfig',
              why: 'That removes the entire safety net across the codebase because of one line.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-debug-undefined-2',
          kind: 'mcq',
          bridge: 'Good. The next report is more confusing, because they did check for the value.',
          interviewer: 'Why does the compiler still complain about the callback, even though the code checks token first?',
          code: {
            lang: 'typescript',
            source:
              "declare function readToken(): string | undefined\n\nlet token: string | undefined = readToken()\nif (token) {\n  setTimeout(() => console.log(token.length), 0)\n}\ntoken = undefined\n\n// error: 'token' is possibly 'undefined'.",
          },
          options: [
            {
              text: 'Narrowing never works inside callbacks',
              why: 'It does for const variables and, in recent versions, for let variables that are not reassigned after the closure is created. The reassignment is the issue here.',
            },
            {
              text: 'token is a let that is reassigned later, so the compiler cannot assume the check still holds when the callback runs',
              why: 'The callback runs later, after the code has had a chance to change token. TypeScript only keeps narrowing in closures for bindings that cannot change.',
            },
            {
              text: 'Truthiness checks do not narrow strings',
              why: 'They do. Inside the if block, token is a string; the problem only appears inside the closure.',
            },
            {
              text: 'setTimeout is typed to hide narrowing',
              why: 'setTimeout has no effect on narrowing. Any closure over a reassigned let behaves the same way.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-debug-undefined-3',
          kind: 'code-fill',
          bridge: 'The fix is to capture the narrowed value or handle absence. Write the handled version of the first function.',
          interviewer: 'Fill in the two operators so a missing user yields a safe default instead of a crash.',
          lang: 'typescript',
          template:
            "function greet(id: string): string {\n  const user = users.get(id)\n  return 'Hi ' + (user___name ___ 'guest')\n}",
          blanks: [['?.'], ['??']],
          explanation:
            "Optional chaining user?.name short-circuits to undefined when user is missing, and the nullish coalescing operator ?? supplies the default only for null or undefined. Unlike ||, it keeps an empty string name as is. Whether a default is right, or a thrown error is better, is a product decision.",
        },
        {
          id: 'tst-debug-undefined-4',
          kind: 'open',
          bridge: 'Fine. Last thing: how do you keep people from reaching for the exclamation mark?',
          interviewer: 'What would you put in place so that unsafe non-null assertions do not creep back in?',
          modelAnswer:
            "I'd keep `strict` on, including `strictNullChecks`, and add `noUncheckedIndexedAccess`, so array and record lookups show up as possibly undefined instead of being a surprise at runtime. Then I'd turn on the typescript-eslint rule `no-non-null-assertion`, as an error for new code, and `no-unnecessary-condition` to catch checks that the types already make impossible. If the codebase has many existing `!`, I'd ratchet: fail only on new ones and burn the old ones down.\n\nWhen an assertion is truly needed, such as a DOM element that the HTML guarantees, I'd prefer a small helper `invariant(value, message)` that narrows and throws a clear error at runtime. That makes the assumption explicit, and the failure message names the missing thing rather than reporting a TypeError somewhere downstream.\n\nOn the test side, I'd add a regression test for the missing-id path, a request for an unknown user returning a 404, since that's the behaviour the original code never defined.",
          keyPoints: [
            'Keep strictNullChecks and add noUncheckedIndexedAccess',
            'Lint non-null assertions and unnecessary conditions',
            'Use an invariant or assert helper that throws a clear error',
            'Ratchet an existing codebase instead of a big-bang change',
            'Add a regression test for the missing case',
          ],
          code: {
            lang: 'typescript',
            source:
              "export function invariant(value: unknown, message: string): asserts value {\n  if (!value) throw new Error(message)\n}\n\nconst root = document.getElementById('root')\ninvariant(root, 'missing #root element in index.html')\nroot.classList.add('ready')",
          },
        },
      ],
      takeaway:
        'A possibly-undefined error is a missing decision, not a nuisance. Handle the absent case, capture narrowed values in a const, and lint the escape hatches.',
    },

    // ───────────────────────── D3. any, casts, index signatures ─────────────────────────
    {
      id: 'tst-debug-runtime-mismatch',
      title: 'Debug: the types say fine, the runtime says no (any, casts, index signatures)',
      level: 'core',
      setup: 'Production throws a TypeError in code that passed tsc and review. The interviewer gives you the log line.',
      steps: [
        {
          id: 'tst-debug-runtime-mismatch-1',
          kind: 'mcq',
          interviewer:
            'The type check is clean, but production logs this error. The API actually returns { "id": 1, "fullName": "Ada" }. What is the root cause?',
          code: {
            lang: 'typescript',
            source:
              "interface User { id: number; name: string }\n\nconst res = await fetch('/api/user/1')\nconst user = (await res.json()) as User\nconsole.log(user.name.toUpperCase())\n\n// TypeError: Cannot read properties of undefined (reading 'toUpperCase')",
          },
          options: [
            {
              text: 'TypeScript has a bug in how it checks fetch responses',
              why: 'The compiler is behaving as designed. res.json() returns any, and the cast tells it to trust you.',
            },
            {
              text: 'The as User cast only asserts the shape; res.json() returns any and nothing validates the data, because types are erased at runtime',
              why: 'A type assertion is a promise to the compiler, not a check. The server field is fullName, so name is undefined, and the first dereference crashes.',
            },
            {
              text: 'toUpperCase is not defined for strings in strict mode',
              why: 'toUpperCase exists on every string. The failure is that name is undefined, not that the method is missing.',
            },
            {
              text: 'The interface should be a class so it is checked at runtime',
              why: 'Declaring a class does not make an assertion validate anything. A JSON object is not an instance of the class.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-debug-runtime-mismatch-2',
          kind: 'oneword',
          bridge: 'Right. So the data is untrusted until proven otherwise. What type should JSON.parse results have before validation?',
          interviewer: 'Which type forces you to narrow or validate a value before using it, unlike any?',
          accepted: ['unknown'],
          explanation:
            'unknown accepts any value but allows no operation until you narrow it with typeof, a type guard, or a schema parse. any switches off checking for everything it touches, and it spreads through inferred return types and assignments.',
        },
        {
          id: 'tst-debug-runtime-mismatch-3',
          kind: 'code-bug',
          bridge: 'Exactly. Here is how any quietly spreads through a helper.',
          interviewer: 'cfg.prot is a typo and the compiler accepts it. Which line is the root cause?',
          code: {
            lang: 'typescript',
            source:
              "function parseConfig(raw: string) { return JSON.parse(raw) }\nconst cfg = parseConfig('{\"port\":8080}')\nconsole.log(cfg.prot.toFixed())",
          },
          bugLines: [1],
          explanation:
            "JSON.parse returns any, and with no return annotation the inferred return type of parseConfig is any too. Every caller then loses checking, including typos like prot. The fix is at the boundary: validate the parsed value and give the function a precise return type, so any never escapes.",
          fixedSource:
            "const ConfigSchema = z.object({ port: z.number() })\nfunction parseConfig(raw: string) { return ConfigSchema.parse(JSON.parse(raw)) }",
        },
        {
          id: 'tst-debug-runtime-mismatch-4',
          kind: 'code-bug',
          bridge: 'Another place where types over-promise: dictionaries.',
          interviewer: 'This throws for any name that is not in the table, and tsc is happy. Which line is the bug?',
          code: {
            lang: 'typescript',
            source:
              "const scores: Record<string, number> = { ada: 10 }\nconst bobScore = scores['bob'].toFixed(1)\nconsole.log(bobScore)",
          },
          bugLines: [2],
          explanation:
            "An index signature claims every string key maps to a number, so scores['bob'] is typed number even though the key is absent and the value is undefined at runtime. Enabling noUncheckedIndexedAccess makes the lookup number | undefined, and using a Map makes absence explicit through get returning undefined.",
          fixedSource:
            "const bobScore = scores['bob']?.toFixed(1) ?? 'n/a'",
        },
        {
          id: 'tst-debug-runtime-mismatch-5',
          kind: 'open',
          bridge: 'Three different escapes, one theme. Pull it together.',
          interviewer: 'How do you stop these types-versus-runtime mismatches from reaching production, and how do you find existing ones in a large codebase?',
          modelAnswer:
            "The principle is that types describe what code assumes, and boundaries are where assumptions get checked. So at every boundary, such as HTTP responses, request bodies, queue messages, environment variables and `JSON.parse`, I validate with a schema, Zod or similar, and derive the type from it. Inside the boundary, I trust the types.\n\nFor tooling, I enable `noUncheckedIndexedAccess`, and typescript-eslint's `no-explicit-any` plus the `no-unsafe-assignment`, `no-unsafe-member-access` and `no-unsafe-return` rules, which flag exactly where an `any` flows into typed code. I'd also review `as` casts the way I review `eval`: a cast to a non-trivial type needs a reason.\n\nTo find existing problems, I run the lint rules and look at the count by file, or use `type-coverage` to measure the percentage of identifiers typed `any`, then fix the files that sit on boundaries first. For an incident like this one, I'd add a test that feeds a recorded real response through the parser, so a contract change fails in CI. And I would log the schema validation error with the field path, not the whole payload, which avoids leaking user data.",
          keyPoints: [
            'Validate at every boundary and derive types from the schema',
            'Lint any flows with typescript-eslint no-unsafe rules',
            'Treat as casts as needing justification',
            'Enable noUncheckedIndexedAccess',
            'Measure any with type-coverage and fix boundary files first',
            'Log validation failures without leaking payloads',
          ],
          code: {
            lang: 'text',
            caption: 'typescript-eslint rules worth enabling (flat config rule names)',
            source:
              '@typescript-eslint/no-explicit-any\n@typescript-eslint/no-unsafe-assignment\n@typescript-eslint/no-unsafe-member-access\n@typescript-eslint/no-unsafe-return\n@typescript-eslint/no-non-null-assertion',
          },
        },
      ],
      takeaway:
        'Types are erased and any is contagious. Validate untrusted data at the boundary, use unknown until then, and let noUncheckedIndexedAccess admit that lookups can miss.',
    },

    // ───────────────────────── D4. Generics, circular types, missing declarations ─────────────────────────
    {
      id: 'tst-debug-generics-modules',
      title: 'Debug: missing declarations, wrong inference and circular types',
      level: 'deep',
      setup: 'You are the person on the team who is asked when the build is red for a reason that is not an ordinary type mismatch.',
      steps: [
        {
          id: 'tst-debug-generics-modules-1',
          kind: 'mcq',
          interviewer:
            'After adding a dependency, the build fails with this. What is your first move?',
          code: {
            lang: 'text',
            source:
              "src/slug.ts:1:25 - error TS7016: Could not find a declaration file for module 'legacy-slug'. '/app/node_modules/legacy-slug/index.js' implicitly has an 'any' type.\n  Try \`npm i --save-dev @types/legacy-slug\` if it exists or add a new declaration (.d.ts) file containing \`declare module 'legacy-slug';\`",
          },
          options: [
            {
              text: 'Set noImplicitAny to false in tsconfig',
              why: 'That silences the error everywhere and lets every untyped import become any across the codebase.',
            },
            {
              text: 'Check whether the package ships types or has @types on DefinitelyTyped; if not, add a small declare module stub for what you use',
              why: 'Real types are best, and a minimal local declaration keeps the rest of the code checked. The error message itself lists these two options.',
            },
            {
              text: 'Import it with require to avoid the check',
              why: 'In a TypeScript ESM project that trades the error for an implicit any and may not even resolve correctly.',
            },
            {
              text: 'Add // @ts-ignore above every import of it',
              why: 'Each ignore hides the problem and still leaves the module as any, and you have to repeat it for every import.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-debug-generics-modules-2',
          kind: 'code-fill',
          bridge: 'No types exist for it. Write the minimal stub.',
          interviewer: 'Complete the declaration file for the one function the app uses.',
          lang: 'typescript',
          template:
            "declare ___ 'legacy-slug' {\n  export default function slugify(input: string): ___\n}",
          blanks: [['module'], ['string']],
          explanation:
            "declare module 'name' provides types for a module that has none, and the block lists only what the app needs. Put the file where tsconfig include picks it up, such as types/legacy-slug.d.ts. A bare declare module 'legacy-slug'; would make the whole module any.",
        },
        {
          id: 'tst-debug-generics-modules-3',
          kind: 'code-bug',
          bridge: 'Next report: a state helper that is supposed to only accept three statuses.',
          interviewer: 'A typo, laoding, compiled and shipped. Which line is the root cause?',
          code: {
            lang: 'typescript',
            source:
              "type Status = 'idle' | 'loading' | 'done'\nfunction makeState<T>(initial: T) { let value = initial; return { get: () => value, set: (next: T) => { value = next } } }\nconst state = makeState('idle')\nstate.set('laoding')",
          },
          bugLines: [3],
          explanation:
            "T is inferred from the argument, and the literal 'idle' is widened to string because T appears nested in the return type. So the state accepts any string. Pass the type argument explicitly, makeState<Status>('idle'), so the typo is rejected. When inference gives something too wide, the fix is to state the type you mean rather than to patch the helper.",
          fixedSource:
            "const state = makeState<Status>('idle')",
        },
        {
          id: 'tst-debug-generics-modules-4',
          kind: 'open',
          bridge: 'Good. One more kind of red build: the compiler itself is struggling.',
          interviewer: 'You see "Type alias circularly references itself" in one place and "Type instantiation is excessively deep" in another, plus the editor is lagging. How do you approach these?',
          modelAnswer:
            "For a circularly referencing alias, I look at how the recursion is expressed. Recursion through an object property, an array or a tuple is deferred and works, so the usual `Json` type with `Json[]` and `{ [k: string]: Json }` is fine. A direct self-reference at the top level of a union, like `type Bad = string | Bad`, is not, so I restructure it through an object type or an interface, which are resolved lazily.\n\nFor 'excessively deep' errors, there's usually a recursive conditional or mapped type with no good base case or a huge union. I simplify the type, add a depth counter, or stop recursing on a simpler condition, and I ask whether the library type is needed at all, since a readable manual type may be better.\n\nFor lag, I measure instead of guessing. `tsc --extendedDiagnostics` shows check time and type counts, and `tsc --generateTrace out` produces a trace that I open in Chrome's tracing tool or analyse with `@typescript/analyze-trace` to find the file or type that dominates. Common culprits are huge generated unions, deep inference in a hot utility and heavy intersection chains. Then I fix the one hot type, and check the numbers again.",
          keyPoints: [
            'Recursion through objects, arrays and interfaces is deferred and allowed',
            'Direct top-level self-reference in an alias is an error; restructure it',
            'Excessively deep means a recursive type needs a base case or simplification',
            'Measure with --extendedDiagnostics and --generateTrace',
            'Fix the one hot type and re-measure',
          ],
          code: {
            lang: 'typescript',
            source:
              "type Json =\n  | string\n  | number\n  | boolean\n  | null\n  | Json[]\n  | { [key: string]: Json }\n\n// type Bad = string | Bad // error: circularly references itself",
          },
        },
      ],
      takeaway:
        'For missing declarations write a minimal stub, for wide inference state the type argument, and for slow or recursive types measure with a trace before touching anything.',
    },
    // ───────────────────────── 17. Debug: module resolution ─────────────────────────
    {
      id: 'tst-debug-module-resolution',
      title: 'Debug: "Cannot find module" and missing .js extensions under NodeNext',
      level: 'core',
      setup:
        'A service type-checks fine in the editor but the build or the container fails on imports. This is one of the most common TypeScript-on-Node failures, and it comes from the compiler and the runtime disagreeing about how a path resolves.',
      steps: [
        {
          id: 'tst-debug-module-resolution-1',
          kind: 'mcq',
          interviewer: 'After you switch the project to run directly under Node ESM, tsc prints this. What does it want from you?',
          code: {
            lang: 'text',
            source: `src/server.ts:3:24 - error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean './routes.js'?

3 import { router } from './routes'
                         ~~~~~~~~~~`,
          },
          options: [
            {
              text: 'Write the extension of the emitted file, ./routes.js, even though the source file is routes.ts',
              why: 'Correct. Node ESM does not guess extensions, and TypeScript does not rewrite import specifiers when it emits. The specifier must be what Node will see at runtime, and tsc maps ./routes.js back to routes.ts for type checking.',
            },
            {
              text: 'Rename routes.ts to routes.js so the extension matches',
              why: 'That removes the types from the file. The extension in the import refers to the emitted JavaScript, not the source file name.',
            },
            {
              text: 'Delete moduleResolution so it falls back to the old node setting',
              why: 'It silences the compiler but not the runtime. Node ESM will still fail to load an extensionless relative import after the build.',
            },
            {
              text: 'Install @types/node, which adds the missing resolution rules',
              why: '@types/node types the Node built-ins. It has no say over how relative imports in your own code resolve.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'tst-debug-module-resolution-2',
          kind: 'oneword',
          bridge: 'Right. In a bigger project the error is less obvious, and you want to see why a given import resolved to a particular file or to nothing.',
          interviewer: 'Which tsc flag prints, for every import, each location the compiler tried and which one it picked?',
          accepted: ['traceResolution', '--traceResolution', 'tsc --traceResolution'],
          explanation:
            'tsc --traceResolution --noEmit lists the lookups per import: the paths it tried, the package.json exports conditions it applied and the final file. It is the quickest way to see that a package exports map hides a subpath or that a paths alias resolves to the wrong folder. Pair it with tsc --showConfig to confirm which options are really in effect.',
        },
        {
          id: 'tst-debug-module-resolution-3',
          kind: 'code-bug',
          bridge: 'Now the nastier version. The build is green with no extensions in the imports, and the container dies on startup.',
          interviewer:
            'The app is built with tsc and started with node dist/server.js in production, and the first error is ERR_MODULE_NOT_FOUND for ./routes. Which setting is the root cause?',
          code: {
            lang: 'text',
            source: `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "outDir": "dist",
    "strict": true
  }
}`,
          },
          bugLines: [5],
          explanation:
            'moduleResolution bundler assumes a bundler will resolve extensionless imports later, so tsc accepts them and emits them unchanged. Plain Node ESM then cannot load them. When Node runs the output directly, use module and moduleResolution NodeNext, which makes the compiler enforce the same rules as the runtime. Keep bundler for code that really goes through Vite, esbuild or Next.',
          fixedSource: `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "dist",
    "strict": true
  }
}`,
        },
        {
          id: 'tst-debug-module-resolution-4',
          kind: 'open',
          bridge: 'Good. Both of those compiled, so how do you make sure the compiler and the runtime cannot disagree again?',
          interviewer: 'What do you add to the pipeline so a resolution mismatch fails in CI, not in the container?',
          modelAnswer:
            "The root of it is that tsc checks against a model of the runtime, and if the model is wrong the types still pass. So the check that matters is running the real output.\n\nFirst, the tsconfig matches who consumes the build: `NodeNext` when Node runs it, `bundler` only when a bundler does. If I want to write extensionless or .ts imports, TS 5.7 added `rewriteRelativeImportExtensions`, but I would rather keep the explicit .js extensions and let the compiler enforce them.\n\nSecond, a smoke test in CI that builds and then starts the built artifact, for example `node dist/server.js` with a flag that exits after boot, or an import of every entry point. That catches ERR_MODULE_NOT_FOUND and the `__dirname` class of ESM mistakes before an image is pushed. I run it in the same Docker image I ship, because a different Node version can change the answer.\n\nThird, if I publish a library, `publint` and `@arethetypeswrong/cli` check that the `exports` map, the `types` condition and the dual ESM and CJS outputs line up.\n\nI also pin the Node version in `engines` and `.nvmrc`, and keep `package.json` `type` explicit so nobody has to guess whether a .js file is ESM.",
          keyPoints: [
            'tsconfig module and moduleResolution match the real consumer: NodeNext for Node, bundler for bundlers',
            'Run the built output in CI with a smoke test, in the shipped image',
            'Explicit .js extensions in relative imports, enforced by the compiler',
            'publint and arethetypeswrong for published libraries',
            'Pin the Node version and keep package.json type explicit',
          ],
          code: {
            lang: 'yaml',
            source: `- run: npm ci
- run: npx tsc -p tsconfig.build.json
- run: node dist/server.js --check-boot   # app exits 0 after wiring routes
- run: npx publint`,
          },
        },
      ],
      takeaway:
        'TypeScript checks against a model of the runtime: set module and moduleResolution to match who runs the output, and smoke-test the built artifact in CI.',
    },
    // ───────────────────────── 18. Modern TS features ─────────────────────────
    {
      id: 'tst-modern-features',
      title: 'TypeScript 5.x features that change how you write code',
      level: 'deep',
      setup:
        'The interviewer wants to know whether you keep up with the compiler, and more usefully whether you know which recent features remove real boilerplate or bugs.',
      steps: [
        {
          id: 'tst-modern-features-1',
          kind: 'open',
          interviewer:
            'Which TypeScript features from the 5.x line do you actually use, and what problem does each one remove?',
          modelAnswer:
            "A short list, each tied to a problem. **Inferred type predicates** from 5.5: `arr.filter((x) => x !== null)` now narrows to the non-null element type, where I used to write a manual `x is T` guard. **`NoInfer`** from 5.4 stops a parameter from contributing to inference, which fixes the case where a default value silently widens a generic. **`const` type parameters** from 5.0 let a generic function infer literal tuples and objects without the caller writing `as const`.\n\nOn the module side, `verbatimModuleSyntax` from 5.0 forces `import type` for types, which keeps emit predictable with esbuild and SWC. And `erasableSyntaxOnly` from 5.8 makes tsc reject enums, namespaces and parameter properties, so the code also runs under Node's built-in type stripping with no build step.\n\nTS 5.4 also kept narrowing inside closures after the last assignment, which removed a whole genre of needless `!` assertions. `using` declarations from 5.2 give deterministic cleanup for resources like file handles, if the runtime supports `Symbol.dispose`.\n\nI would not claim to use all of them. I check the release notes when I upgrade, turn on the flags that tighten the build, and avoid features my minimum runtime or my bundler cannot handle yet.",
          keyPoints: [
            'Inferred type predicates make filter(Boolean-like checks) narrow without a manual guard (5.5)',
            'NoInfer stops a position from driving inference (5.4)',
            'const type parameters infer literal shapes without as const at the call site (5.0)',
            'verbatimModuleSyntax and erasableSyntaxOnly keep emit and type stripping predictable',
            'Check runtime and bundler support before adopting syntax features such as using',
          ],
          code: {
            lang: 'typescript',
            source: `const raw: (string | null)[] = ['a', null, 'b']
const clean = raw.filter((x) => x !== null) // string[] on TS 5.5+

function routes<const T extends readonly string[]>(paths: T): T {
  return paths
}
const r = routes(['/users', '/orders']) // readonly ['/users', '/orders']`,
          },
        },
        {
          id: 'tst-modern-features-2',
          kind: 'mcq',
          bridge: 'Fine. Let me check the first one concretely, because it depends on your compiler version.',
          interviewer: 'What is the type of clean on TypeScript 5.5 or newer, and what was it before?',
          code: {
            lang: 'typescript',
            source: `const raw: (string | null)[] = ['a', null, 'b']
const clean = raw.filter((x) => x !== null)`,
          },
          options: [
            {
              text: '(string | null)[] on every version, because filter never changes the element type',
              why: 'That is the pre-5.5 behaviour. Newer compilers infer that the arrow function is a type predicate and pick the filter overload that narrows.',
            },
            {
              text: 'string[] on 5.5 and newer; (string | null)[] before, which needed a manual predicate',
              why: 'Correct. TS 5.5 infers x is string from the x !== null body. Older versions needed (x): x is string => x !== null. Not every body infers a predicate, so check the editor tooltip.',
            },
            {
              text: 'string[] | null[] on 5.5 and newer',
              why: 'filter returns one array type of the element type, not a union of arrays.',
            },
            {
              text: 'never[], because the predicate removes everything',
              why: 'Only null is excluded. The string members stay, so the element type is string.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tst-modern-features-3',
          kind: 'code-fill',
          bridge: 'Good. Now the one people find confusing. This helper should reject a default that is not in the allowed list, and it currently accepts anything.',
          interviewer: 'Fill in the utility type that stops the default from widening T.',
          lang: 'typescript',
          template: `function withDefault<T extends string>(allowed: T[], fallback: ___<T>): T {
  return allowed.includes(fallback) ? fallback : allowed[0]
}

withDefault(['asc', 'desc'], 'sideways') // should be an error`,
          blanks: [['NoInfer']],
          explanation:
            "Without NoInfer, T is inferred from both arguments, so 'sideways' joins the union and the call compiles. NoInfer<T> (TS 5.4) tells the compiler not to use that position as an inference site. T comes only from the allowed array, and the fallback must then be assignable to it.",
        },
        {
          id: 'tst-modern-features-4',
          kind: 'code-bug',
          bridge: 'Last one, on the runtime side. A teammate wants to drop the build step and run the TypeScript file directly with a recent Node.',
          interviewer: 'Running node src/server.ts with Node type stripping fails at startup. Which line causes it?',
          code: {
            lang: 'typescript',
            source: `import { createServer } from 'node:http'

enum Role { Admin, Member }

createServer((_req, res) => res.end(String(Role.Admin))).listen(3000)`,
          },
          bugLines: [3],
          explanation:
            'Node type stripping only erases type annotations, it does not transform syntax. An enum emits runtime code, so Node rejects the file with an unsupported TypeScript syntax error (ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX). Use a const object with a derived union, and set erasableSyntaxOnly in tsconfig so tsc reports enums, namespaces and parameter properties at compile time. Check the Node docs for your version, because the flags around TypeScript support have changed between releases.',
          fixedSource: `import { createServer } from 'node:http'

const Role = { Admin: 0, Member: 1 } as const

createServer((_req, res) => res.end(String(Role.Admin))).listen(3000)`,
        },
      ],
      takeaway:
        'Know the 5.x features that delete boilerplate, and use erasableSyntaxOnly and verbatimModuleSyntax to keep code compatible with strippers and single-file transpilers.',
    },
  ],
}
