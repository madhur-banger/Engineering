import type { Block, Guide } from '../guide-schema'

const r = String.raw
// Code that contains template literals: § stands for a backtick and $⟦ for ${ so the String.raw source stays readable.
const tpl = (s: string) => s.replaceAll('§', '`').replaceAll('$⟦', '${')

const p = (text: string): Block => ({ type: 'p', text })
const ul = (items: string[]): Block => ({ type: 'list', items })
const ol = (items: string[]): Block => ({ type: 'list', ordered: true, items })
const code = (lang: Extract<Block, { type: 'code' }>['lang'], caption: string, source: string): Block => ({
  type: 'code',
  lang,
  caption,
  source: source.trim(),
})
const callout = (tone: 'example' | 'practice' | 'warning' | 'note', title: string, text: string): Block => ({
  type: 'callout',
  tone,
  title,
  text,
})

export const guide: Guide = {
  slug: 'typescript-types',
  intro:
    'This guide teaches the TypeScript type system as a small language with its own rules, and shows each rule working in a compiler you can run. You will learn what the checker actually compares (shapes, not names), how narrowing and discriminated unions turn a union into something safe to use, how literals, as const and satisfies keep the specifics, how generics, inference and constraints link types across a signature, how utility, mapped, conditional and template literal types are built from keyof and indexed access, why function parameters are checked the way they are, and how tsconfig and module resolution decide whether your code builds. It then covers the boundary where types stop being true (JSON, casts, untyped packages) and closes with four labs where you make the compiler fail, read the error, and fix it. All compiler output was produced with TypeScript 7.0.2. It does not cover the compiler internals, the full declaration-file language, or framework-specific type libraries beyond the React and Zod basics; the sources list where to go next.',
  readingMinutes: 85,
  sections: [
    {
      id: 'mental-model',
      title: 'The mental model: a second language that is erased before runtime',
      blocks: [
        p("TypeScript is JavaScript plus a checker. The checker reads your program, builds a type for every expression, compares those types against each other, and reports mismatches. Then it throws all of that away. The emitted JavaScript has no types in it, which means a type is a claim you made to the compiler, not a fact about the running program. Every failure in this guide that says 'tsc was green and production broke' comes from forgetting that sentence."),
        p("The checker compares **shapes**. Two types are compatible if one has at least the members the other requires, with compatible member types. Names and declared inheritance do not matter. This is called structural typing, and it is why a plain object literal can satisfy an interface it never mentions. It is also why two types that mean different things but look the same (a user id and an order id, both `string`) are interchangeable unless you do something about it."),
        p("The second idea is that types form a lattice. `never` is at the bottom (no values), `unknown` is at the top (every value), and a union like `string | number` is a set of possible values. Assignability means 'is every possible value of the source also a possible value of the target'. When you read an error, you are reading the checker's attempt to prove that, and the indented lines under the first line are the proof failing at its deepest step."),
        { type: 'terms', items: [
          { term: 'Structural typing', meaning: 'Compatibility is decided by the members a type has, not by its name or what it declares it implements.' },
          { term: 'Assignability', meaning: 'Whether a value of type S may be used where type T is expected. Most errors are a failed assignability check.' },
          { term: 'Widening', meaning: 'The compiler replacing a literal type such as "x" with its general type string, because a mutable location might hold other strings later.' },
          { term: 'Narrowing', meaning: 'Control-flow analysis shrinking a variable to a more specific type inside a branch after a check such as typeof or ===.' },
          { term: 'Type erasure', meaning: 'Types and interfaces are removed on emit. Nothing about them exists at runtime, so they cannot validate data.' },
          { term: 'never / unknown', meaning: 'never is the empty set of values (bottom type); unknown is every value (top type) and must be narrowed before use.' },
        ] },
        p("Start every project with `strict` on. As of TypeScript 6.0 it is the default, and the 7.0.2 compiler used for every run in this guide ships the same default. The practical set it turns on is `strictNullChecks`, `noImplicitAny`, `strictFunctionTypes`, `strictBindCallApply`, `strictPropertyInitialization`, `noImplicitThis`, `useUnknownInCatchVariables` and `strictBuiltinIteratorReturn`. Two options you want beyond it, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`, are separate. We will see why in the tsconfig section."),
        p("The best way to feel structural typing is to ask the compiler. The file below has a class that never mentions `Point`, an object literal with an extra property, a variable with the same extra property, and two branded id types. Run it with strict flags and read which lines fail."),
        code('typescript', 'Notice that line 7 compiles, line 12 and 13 fail, and the brand makes 20 and 21 fail even though both ids are plain strings underneath.', r`
interface Point { x: number; y: number }

class Vec {
  constructor(public x: number, public y: number, public z = 0) {}
}

const p: Point = new Vec(1, 2)

interface User { id: number; name: string }
const a = { id: 1, name: 'ada', admin: true }
const u1: User = a
const u2: User = { id: 1, name: 'ada', admin: true }
const u3: User = { id: 1 }

type UserId = string & { readonly __brand: 'UserId' }
type OrderId = string & { readonly __brand: 'OrderId' }
const asUserId = (raw: string): UserId => raw as UserId
function load(id: UserId) { return id }
load(asUserId('u_1'))
load('u_1')
load('o_1' as OrderId)
`),
        code('text', 'Real compiler output (TypeScript 7.0.2, strict). Line 11 passed: a is a variable, not a fresh literal, so the extra property is allowed. Line 12 failed: the same literal written in place gets the excess property check.', r`
s1.ts(12,40): error TS2353: Object literal may only specify known properties, and 'admin' does not exist in type 'User'.
s1.ts(13,7): error TS2741: Property 'name' is missing in type '{ id: number; }' but required in type 'User'.
s1.ts(20,6): error TS2345: Argument of type 'string' is not assignable to parameter of type 'UserId'.
  Type 'string' is not assignable to type '{ readonly __brand: "UserId"; }'.
s1.ts(21,6): error TS2345: Argument of type 'OrderId' is not assignable to parameter of type 'UserId'.
  Type 'OrderId' is not assignable to type '{ readonly __brand: "UserId"; }'.
    Types of property '__brand' are incompatible.
      Type '"OrderId"' is not assignable to type '"UserId"'.
`),
        p("Three things to take from that output. First, `new Vec(1, 2)` is a `Point` with no declaration linking them, because it has `x` and `y`. Second, the **excess property check** only fires on a fresh object literal assigned straight to a typed target. It exists to catch typos in option bags and it vanishes the moment the literal passes through a variable, which matters later. Third, a **branded type** (a primitive intersected with a phantom property that never exists at runtime) gives nominal safety: the only way in is the single cast inside `asUserId`, so that is where you put validation. The error even prints the proof chain, deepest line last."),
        callout('practice', 'In practice: reading the chain', "TypeScript prints a failed assignability proof from the outer mismatch down to the innermost cause. Read the first line for where it surfaced and the last line for why. When the chain is long, split the expression into named pieces with explicit annotations, and the error moves to the one piece that is wrong. The TypeScript handbook describes assignability as a comparison of shapes; the output above is that comparison failing at '__brand'."),
        callout('warning', 'A cast is a promise, not a check', "`raw as UserId` tells the compiler to believe you. The compiler checks only that the two types sufficiently overlap. Keep casts to a few named functions (like asUserId) that validate their input, and treat a cast anywhere else in a code review as a question."),
      ],
    },
    {
      id: 'shapes-interfaces',
      title: 'Describing shapes: type aliases, interfaces, intersections and extends',
      blocks: [
        p("Two keywords describe object shapes: `type` and `interface`. For plain objects they overlap almost completely, so the useful question is where they differ. There are three differences. Interfaces **merge**: two `interface Account` declarations in one scope become one type with both sets of members, which is how libraries let you augment their types (we use that for `Request` later). A type alias cannot be declared twice. Type aliases can also name things an interface cannot: unions, tuples, primitives, mapped and conditional types. And composition differs. `interface B extends A` verifies B stays assignable to A and reports a conflict at the declaration. `A & { ... }` just intersects, so a conflicting property quietly becomes `never`."),
        p("That third difference is the one that bites in code review. Intersecting `{ id: string }` with `{ id: number }` does not fail. It gives you a type whose `id` is `string & number`, which is `never`, and the error only appears later when someone tries to build a value of that type. Run the file below to see both behaviours, and merging, in one go."),
        code('typescript', 'ChildA fails at its own declaration. ChildB compiles; the error only appears at line 4 when a value is built. Account merges, so the literal on line 8 is missing name.', r`
interface Base { id: string }
interface ChildA extends Base { id: number }
type ChildB = Base & { id: number }
const b: ChildB = { id: 1 }

interface Account { id: number }
interface Account { name: string }
const acc: Account = { id: 1 }
`),
        code('text', 'Real compiler output (TypeScript 7.0.2, strict).', r`
s2.ts(2,11): error TS2430: Interface 'ChildA' incorrectly extends interface 'Base'.
  Types of property 'id' are incompatible.
    Type 'number' is not assignable to type 'string'.
s2.ts(4,21): error TS2322: Type 'number' is not assignable to type 'never'.
s2.ts(8,7): error TS2741: Property 'name' is missing in type '{ id: number; }' but required in type 'Account'.
`),
        p("My default: `interface` for public object contracts that other code may extend or augment (component props in a library, an extended `Request`), and `type` for unions, computed types and anything built from other types. In an application the choice matters much less than consistency, so follow the lint rule the team already has. The one rule I hold firmly is to prefer `extends` over `&` when you are deriving a named object type from another, because you get the conflict error at the declaration instead of a `never` at a distant use."),
        callout('example', 'Worked example: why the intersection did not fail', "ChildB is Base & { id: number }. The property id exists in both operands, so its type is the intersection string & number. No value is both, so TypeScript reduces it to never. The declaration is legal (an intersection is always allowed), the object type is satisfiable only by values that cannot exist, and the first place the compiler has to produce a value of that type is line 4, where 1 is not assignable to never. Same mistake, two different distances between cause and error."),
        p("A final note on shape rules. Optional properties (declared with a question mark after the name) mean the key may be absent, and under `strictNullChecks` its type includes `undefined`. `readonly` stops assignment through that name but does not make the object immutable at runtime. And the empty object type `{}` means 'any non-null value', not 'an empty object'; if you want an object with no keys, say `Record<string, never>`. These are cheap to learn and expensive to rediscover in a bug."),
      ],
    },
    {
      id: 'narrowing-unions',
      title: 'Narrowing, type guards and discriminated unions',
      blocks: [
        p("A union such as `string | number | Date | null` is useless until you tell the compiler which member you are holding. **Narrowing** is how you do that, and it is control-flow analysis: at every point in the function the checker tracks the most specific type the variable can have, given the checks that guard that branch. The built-in guards are `typeof` for primitives, `instanceof` for classes, the `in` operator for properties on an object union, equality checks including `=== null`, and truthiness."),
        p("Truthiness is the guard to be careful with. `if (x)` also removes `0`, the empty string and `NaN`, so for `string | null` it quietly treats an empty note as a missing one. The compiler accepts both readings, which is why this is a logic bug that no type system will find. When emptiness is a valid value, compare to `null` explicitly or use the nullish coalescing operator."),
        p("When the built-ins are not enough you write a **user-defined type guard**, a function whose return type is `x is T`. The compiler trusts the predicate completely. If the body is wrong, every caller is narrowed incorrectly, and nothing warns you. **Assertion functions** (`asserts x is T`) are the throwing variant: if the call returns normally, the code after it sees the narrowed type."),
        code('typescript', 'The first three functions narrow correctly. isCat is inverted on purpose: it returns true for things that have bark.', r`
function format(x: string | number | Date | null): string {
  if (x === null) return 'n/a'
  if (typeof x === 'string') return x.trim()
  if (typeof x === 'number') return x.toFixed(2)
  return x.toISOString()
}
function len(s: string | null): number {
  if (s) return s.length
  return -1
}
console.log(format(new Date(0)), len(''))

interface Cat { meow(): void }
interface Dog { bark(): void }
function isCat(pet: Cat | Dog): pet is Cat { return 'bark' in pet }
function speak(pet: Cat | Dog) {
  if (isCat(pet)) pet.meow()
  else pet.bark()
}
try { speak({ bark() { console.log('woof') } }) } catch (e) { console.log('runtime:', (e as Error).message) }
`),
        code('text', 'Real output after compiling with tsc and running with node. tsc reported no errors for this file. The empty string was reported as -1 (missing), and the Dog was routed to meow.', r`
1970-01-01T00:00:00.000Z -1
runtime: pet.meow is not a function
`),
        p("The second half of this section is the pattern I use more than any other: the **discriminated union**. Give every member a shared property with a unique literal type (`kind: 'circle'`), and a `switch` on that property narrows the whole object. It beats a single type with a pile of optional fields because impossible combinations cannot be built. The payoff comes with exhaustiveness: in the `default` branch, every handled member has been removed, so the leftover type is `never`. Assign it to a parameter of type `never` and the compiler tells you when someone adds a variant and forgets this switch."),
        code('typescript', 'The third variant (tri) is not handled. assertNever(s) is where the compiler objects, and the helper throws at runtime if untyped data reaches it anyway.', r`
type Shape =
  | { kind: 'circle'; r: number }
  | { kind: 'square'; size: number }
  | { kind: 'tri'; base: number; h: number }

function assertNever(x: never): never {
  throw new Error('Unhandled: ' + JSON.stringify(x))
}

function area(s: Shape): number {
  switch (s.kind) {
    case 'circle': return Math.PI * s.r ** 2
    case 'square': return s.size ** 2
    default: return assertNever(s)
  }
}
`),
        code('text', 'Real compiler output. The error names the exact variant that fell through.', r`
sh.ts(14,33): error TS2345: Argument of type '{ kind: "tri"; base: number; h: number; }' is not assignable to parameter of type 'never'.
`),
        callout('warning', 'The default that hides new variants', "A default branch that returns a fallback ('unknown', 0, null) compiles whether or not every variant is handled. When someone adds a variant, nothing fails and the fallback leaks into your analytics or your UI. Use assertNever in default, or turn on the typescript-eslint switch-exhaustiveness-check rule, and keep fallbacks out of exhaustive switches."),
        p("Narrowing has limits worth knowing. It only follows what the compiler can see: it does not survive an arbitrary function call that might mutate an object property, and for a `let` variable captured in a closure it depends on whether the variable is reassigned. Since TypeScript 5.4, narrowing is preserved in closures created after a variable's last assignment; before that, any closure reset it. A callback over a variable that is reassigned afterwards, however, still loses it, as we will reproduce in the troubleshooting section."),
        callout('practice', 'In practice: where the unions come from', "Zod's safeParse, used in the boundaries section, returns a discriminated union: a result whose success flag narrows to either data or error. An API response modelled as { ok: true, data } or { ok: false, error } is the same pattern. Reach for it whenever a value is one of several shapes."),
      ],
    },
    {
      id: 'literals-satisfies',
      title: 'Literal types, as const, satisfies and the enum question',
      blocks: [
        p("By default TypeScript **widens**. A mutable property initialised with `'x'` is typed `string`, because you might assign another string later; a `const` declaration keeps the literal because it cannot change. When you want a config object or a route table to keep its exact values, add `as const`: the whole object becomes deeply `readonly` and every value keeps its literal type. From that single object you can derive a union of allowed values, so there is one source of truth: add a route and the type updates."),
        p("The other tool is `satisfies` (TypeScript 4.9). It checks a value against a type without changing the inferred type. If you annotate `const palette: Record<string, string | number[]>`, the compiler forgets which key holds which, and `palette.red.map` fails because `red` is now the whole union. With `satisfies`, a typo or wrong shape is still an error but `palette.red` stays `number[]`. The two combine as `as const satisfies T` when you want validation and literals together."),
        code('typescript', 'Compare the probes at the bottom: each assigns a value to never so the compiler prints the type it inferred.', r`
const routes = { home: '/', users: '/users' } as const
type Route = (typeof routes)[keyof typeof routes]
const o = { k: 'x' }
const c = { k: 'x' } as const
const palette = { red: [255, 0, 0], green: '#00ff00' } satisfies Record<string, string | number[]>
const palette2: Record<string, string | number[]> = { red: [255, 0, 0] }
const typo = { red: [255, 0, 0], gren: 1 } satisfies Record<string, string | number[]>

declare const r: Route
const s1: never = r
const s2: never = o.k
const s3: never = c.k
const s4: never = palette.red
palette2.red.map((v) => v)
`),
        code('text', 'Real compiler output. Line 7: satisfies caught the wrong value type. Lines 11 to 13: o.k widened to string, c.k stayed "x", palette.red stayed number[]. Line 14: the annotated version lost that.', r`
t1.ts(7,34): error TS2322: Type 'number' is not assignable to type 'string | number[]'.
t1.ts(10,7): error TS2322: Type 'Route' is not assignable to type 'never'.
  Type '"/"' is not assignable to type 'never'.
t1.ts(11,7): error TS2322: Type 'string' is not assignable to type 'never'.
t1.ts(12,7): error TS2322: Type '"x"' is not assignable to type 'never'.
t1.ts(13,7): error TS2322: Type 'number[]' is not assignable to type 'never'.
t1.ts(14,14): error TS2339: Property 'map' does not exist on type 'string | number[]'.
  Property 'map' does not exist on type 'string'.
t1.ts(14,19): error TS7006: Parameter 'v' implicitly has an 'any' type.
`),
        p("The probe trick (`const s: never = value`) is worth keeping. TypeScript has no print-the-type command outside the editor, but an assignment to `never` makes the compiler print the source type in the error, in any terminal or CI log. I use it constantly when a type is not what I expect."),
        p("Enums are the contested corner. A TypeScript `enum` is one of the few features that emits runtime code, an object with, for numeric enums, a reverse mapping. That means it is not just type syntax that a tool can strip. A const object plus a derived union gives the same dotted access and a union of string literals, with nothing generated. Compile the two side by side and look at the JavaScript."),
        code('typescript', 'The same file is compiled and its emitted JavaScript printed next. Then it is rechecked with erasableSyntaxOnly.', r`
export enum Color { Red, Green }
export const Status = { Active: 'active', Suspended: 'suspended' } as const
export type Status = (typeof Status)[keyof typeof Status]
export class P { constructor(public x: number) {} }
`),
        code('text', 'Real output. The enum emits an IIFE with a reverse mapping, the const object emits itself, and the parameter property (public x) emits assignments. The last two lines are tsc --erasableSyntaxOnly rejecting the enum and the parameter property.', r`
export var Color;
(function (Color) {
    Color[Color["Red"] = 0] = "Red";
    Color[Color["Green"] = 1] = "Green";
})(Color || (Color = {}));
export const Status = { Active: 'active', Suspended: 'suspended' };
export class P {
    x;
    constructor(x) {
        this.x = x;
    }
}

en.ts(1,13): error TS1294: This syntax is not allowed when 'erasableSyntaxOnly' is enabled.
en.ts(4,30): error TS1294: This syntax is not allowed when 'erasableSyntaxOnly' is enabled.
`),
        callout('practice', 'In practice: Node strips types, but only erasable ones', "Node.js added built-in type stripping in v22.6.0 and enabled it by default in v22.18.0. The Node documentation says it only removes inline types, so enums, namespaces with runtime code and parameter properties fail unless you pass --experimental-transform-types. TypeScript added the erasableSyntaxOnly option (5.8) so tsc flags those up front. The Node 20 used in this guide's labs has no type stripping, so the labs compile with tsc and run the emitted JavaScript. My default is a const object plus a derived union, and I keep a real enum only where the codebase already uses one or where I want two enums with equal values to stay incompatible."),
      ],
    },
    {
      id: 'generics-inference',
      title: 'Generics: linking types, inference, constraints and defaults',
      blocks: [
        p("A generic is a type-level parameter. `first<T>(xs: T[]): T` says the result has whatever type the array's elements have. That link between input and output is the point; `any` cannot express it. A **generic function** gets its type arguments from the call, by inference: `first([1, 2])` infers `T = number`. A **generic type** such as `ApiResponse<T>` is a template you instantiate yourself, and its parameters can have **defaults** so `ApiResponse` alone means `ApiResponse<unknown>`."),
        p("You add a **constraint** with `extends` when the body needs something T may not have. `K extends keyof T` says K must be a real key of T, which lets `T[K]` (an indexed access type) be the exact property type. Without the constraint, the compiler only lets you use what every type has, and indexing is not one of those things. One smell to watch: a type parameter that appears only once in a signature is not linking anything, and a plain type is clearer."),
        code('typescript', 'pluck is the unconstrained first attempt, getProp the corrected helper. The probes show what inference picks.', r`
function first<T>(xs: T[]): T { return xs[0] }
const a = first([1, 2, 3])
const b = first(['a', 1])
const sa: never = a
const sb: never = b
function pluck<T, K>(items: T[], key: K) { return items.map((item) => item[key]) }
function getProp<T, K extends keyof T>(obj: T, key: K): T[K] { return obj[key] }
const user = { id: 'u1', age: 3 }
const g1: never = getProp(user, 'id')
getProp(user, 'nope')
function widen<T>(xs: T[], fallback: T): T { return fallback }
const w: never = widen(['a'], 'b')
`),
        code('text', 'Real compiler output. b is the union of the element types. pluck fails because K is unconstrained. getProp returns string (the type of user.id), and the bad key error lists the real keys.', r`
t2.ts(4,7): error TS2322: Type 'number' is not assignable to type 'never'.
t2.ts(5,7): error TS2322: Type 'string | number' is not assignable to type 'never'.
  Type 'string' is not assignable to type 'never'.
t2.ts(6,71): error TS2536: Type 'K' cannot be used to index type 'T'.
t2.ts(9,7): error TS2322: Type 'string' is not assignable to type 'never'.
t2.ts(10,15): error TS2345: Argument of type '"nope"' is not assignable to parameter of type '"age" | "id"'.
t2.ts(12,7): error TS2322: Type 'string' is not assignable to type 'never'.
`),
        p("Inference works by collecting **candidates** for each type parameter from the arguments, then picking the best one. Where several arguments mention the same T, they all contribute, and the result is usually their union or the widest common type. That is how `first(['a', 1])` becomes `string | number`. It is also how a default value silently widens a generic: `widen(['a'], 'b')` happens to stay `string`, but if the fallback were a number, the fallback would drag T to `string | number` and the call would compile. When you want a position to be checked against T without contributing to it, TypeScript 5.4 added `NoInfer<T>`. The 5.4 release notes use a traffic-light function where the default colour must be one of the listed colours."),
        code('typescript', 'create2 lets the fallback widen T. create stops the fallback from contributing.', r`
function create2<T>(items: T[], dflt: T): T { return dflt }
const w: never = create2(['a', 'b'], 1)

function create<T>(items: T[], dflt: NoInfer<T>): T { return dflt }
create(['a', 'b'], 'c')
create(['a', 'b'], 1)
`),
        code('text', 'Real compiler output (TypeScript 7.0.2). Both versions reject the number: with a string[] array, the first candidate fixes T as string.', r`
g2.ts(2,7): error TS2322: Type 'string' is not assignable to type 'never'.
g2.ts(2,38): error TS2345: Argument of type 'number' is not assignable to parameter of type 'string'.
g2.ts(6,20): error TS2345: Argument of type 'number' is not assignable to parameter of type 'string'.
`),
        p("That result is worth sitting with: in this call the number did not widen T, because the array argument fixed it as `string` first. A default value only widens T when its type is compatible with the candidates, as with the string literal unions in the TypeScript 5.4 release notes, where an unrelated colour would be silently accepted without NoInfer. So do not assume a mismatched default always widens or always fails; put the exact call you care about through the probe. NoInfer is the tool that makes the answer independent of the other arguments."),
        callout('example', 'Worked example: constraint, then return type', "Goal: a typed property accessor. Step 1: function getProp(obj: T, key: K) fails to compile body obj[key] if K is unconstrained (TS2536 above). Step 2: constrain K extends keyof T. For user = { id: string, age: number }, keyof T is the union 'id' | 'age', so the error message lists exactly those two strings. Step 3: return T[K]. With key 'id', K is the literal 'id', and T['id'] is string, which the probe confirmed. If you had returned T[keyof T], every call would return string | number and callers would have to narrow."),
      ],
    },
    {
      id: 'utility-types',
      title: 'keyof, typeof, indexed access and the utility types',
      blocks: [
        p("Three operators underlie nearly every type-level helper. `keyof T` is the union of T's known property names. `typeof value` (in a type position) is the type of a value you already have, which is how you derive a type from a runtime object or function. Indexed access `T['email']` is the type of one property; with a union key it is the union of those property types. Once you have these, the standard utility types are short compositions of them."),
        p("The ones I use constantly: `Partial<T>` makes every property optional, `Required<T>` removes the optional markers, `Pick<T, K>` and `Omit<T, K>` select or drop keys, `Record<K, V>` builds a lookup table, `NonNullable<T>` drops `null` and `undefined`, `ReturnType<F>` and `Parameters<F>` reuse a function signature you do not own, and `Awaited<T>` unwraps a promise. The practical rule is to derive from the model so the copies cannot drift: a PATCH body is `Partial<Pick<User, 'name' | 'email'>>`, not a hand-written type that someone forgets to update."),
        p("I prefer `Pick` to `Omit` for write payloads. With `Pick`, the editable fields are listed, so a new sensitive column added to `User` does not leak into the patch type. With `Omit`, anything new is writable by default."),
        code('typescript', 'Each probe assigns a derived value to never so the compiler prints its type.', r`
interface User { id: string; name: string; email: string; createdAt: Date }
type U2 = { id: number; name: string; email?: string }
type Patch = Partial<Pick<User, 'name' | 'email'>>
type A = Required<Pick<U2, 'id' | 'email'>>
async function fetchUser(id: string): Promise<User> { throw new Error('x') }
type Loaded = Awaited<ReturnType<typeof fetchUser>>

declare const a: A
const e1: never = a.email
const e2: never = {} as Loaded
const bad: Patch = { name: 'a', id: 'nope' }
`),
        code('text', 'Real compiler output. Line 9: after Required, email is a plain string (no undefined). Line 10: Loaded is User. Line 11: the id key is rejected by the excess property check, because Patch only has the two picked keys.', r`
u3.ts(9,7): error TS2322: Type 'string' is not assignable to type 'never'.
u3.ts(10,7): error TS2322: Type 'User' is not assignable to type 'never'.
u3.ts(11,33): error TS2353: Object literal may only specify known properties, and 'id' does not exist in type 'Partial<Pick<User, "email" | "name">>'.
`),
                p("None of this validates anything at runtime. `UserPatch` stops the compiler from letting you write `patch.id`, but a client can still send an `id` in the JSON body, and your handler has to ignore or reject it. Types are the contract you write against; the validator at the boundary (a later section) is what enforces it."),
        callout('practice', 'In practice: the standard library is the reference implementation', "The built-in utility types are ordinary type aliases in TypeScript's lib files, defined with exactly the operators in this section; for example Pick is a mapped type over K extends keyof T. The TypeScript handbook's Creating Types from Types chapter lists generics, keyof, typeof, indexed access, conditional, mapped and template literal types as the toolbox they are all built from. When you wonder how a utility works, go to its definition in your editor and read it."),
      ],
    },
    {
      id: 'mapped-conditional',
      title: 'Mapped, conditional and template literal types',
      blocks: [
        p("These three are the type-level programming features. A **mapped type** loops over keys: it builds a new object type from the keys of an old one, and the minus-question-mark and plus-readonly modifiers remove or add optionality and readonly. An `as` clause renames or filters keys. A **conditional type** is an if on types: `T extends U ? X : Y`. Inside the check, `infer R` introduces a type variable that the compiler fills in, which is how `ReturnType` is written. A **template literal type** builds string types the way a template string builds strings, and it distributes over unions."),
        p("The catch that every newcomer hits is **distribution**. When the checked type in a conditional is a naked type parameter and you pass a union, the conditional runs once per member and the results are unioned. `ToArray<string | number>` is `string[] | number[]`, not `(string | number)[]`. Wrapping both sides in a tuple, `[T] extends [U]`, turns distribution off. The handbook's conditional-types page documents exactly this. Distribution also has a corner case worth memorising: a distributive conditional over `never` yields `never` (an empty union has no members to map over), whereas the tuple-wrapped one sees `never` as a single type."),
        code('typescript', 'Each declare const takes the type of a helper applied to an input, then a probe assigns it to never to print the result.', tpl(r`
type MyReturn<T> = T extends (...args: any[]) => infer R ? R : never
type Getters<T> = { [K in keyof T as §get$⟦Capitalize<string & K>}§]: () => T[K] }
type ToArray<T> = T extends unknown ? T[] : never
type ToArrayNoDist<T> = [T] extends [unknown] ? T[] : never
type Handler = §on$⟦Capitalize<'click' | 'focus'>}§

declare const v1: MyReturn<() => number>
declare const v2: Getters<{ name: string; age: number }>
declare const v3: ToArray<string | number>
declare const v4: ToArrayNoDist<string | number>
declare const v5: Handler
declare const v6: ToArray<never>
declare const v7: ToArrayNoDist<never>
const e1: never = v1
const e2: never = v2.getName
const e3: never = v2.getAge
const e4: never = v3
const e5: never = v4
const e6: never = v5
const e7: never = v6
const e8: never = v7
`)),
        code('text', 'Real compiler output. Lines 14 to 19 are v1, the two Getters keys, the two ToArray variants and Handler. Line 20 (v6) produced no error at all, because ToArray<never> is never, which is assignable to never. Line 21 shows the tuple-wrapped version gives never[] instead.', r`
mc3.ts(14,7): error TS2322: Type 'number' is not assignable to type 'never'.
mc3.ts(15,7): error TS2322: Type '() => string' is not assignable to type 'never'.
mc3.ts(16,7): error TS2322: Type '() => number' is not assignable to type 'never'.
mc3.ts(17,7): error TS2322: Type 'string[] | number[]' is not assignable to type 'never'.
  Type 'string[]' is not assignable to type 'never'.
mc3.ts(18,7): error TS2322: Type '(string | number)[]' is not assignable to type 'never'.
mc3.ts(19,7): error TS2322: Type '"onClick" | "onFocus"' is not assignable to type 'never'.
  Type '"onClick"' is not assignable to type 'never'.
mc3.ts(21,7): error TS2322: Type 'never[]' is not assignable to type 'never'.
`),
        callout('example', 'Worked example: reading Getters line by line', "Input { name: string; age: number }. keyof T is 'name' | 'age'. The mapped type visits each key K. The as clause computes the new key: string & K narrows K to string (keys can also be number or symbol, and Capitalize only accepts strings), Capitalize turns 'name' into 'Name', and the template prefixes get, giving 'getName'. The value is () => T[K], so getName is () => string. The probes above confirm it: getName is () => string and getAge is () => number. Remove the string & and the compiler rejects the definition with 'Type K does not satisfy the constraint string', which Lab 2 reproduces."),
        p("A word of restraint. Type-level code is powerful and expensive to read. Error messages from deep conditional types are long, and heavy recursion slows the checker for everyone. I keep this machinery in a small library layer, write type-level tests for it (Lab 2), and keep application code on the built-in utilities. If you find yourself writing a recursive conditional in a request handler, step back and ask whether a runtime function and a simple return type would do."),
      ],
    },
    {
      id: 'functions-variance',
      title: 'Function types: variance, overloads and this',
      blocks: [
        p("**Variance** answers: if `Dog` is a subtype of `Animal`, what is the relationship between `Handler<Dog>` and `Handler<Animal>`. For function parameters the safe answer is **contravariant**: a function that accepts any `Animal` can be used where a function that accepts a `Dog` is expected (it will only ever receive dogs), but not the other way round (the dog handler might call `bark`, and the caller may pass a plain animal). With `strictFunctionTypes` on (part of `strict`) TypeScript checks function-typed properties this way. Return types are **covariant**: a function returning a `Dog` can stand in for one returning an `Animal`."),
        p("There is a deliberate hole. Members declared with **method syntax** (`method(a: Dog): void`) are exempt from the strict check and stay bivariant, because otherwise common patterns such as `Array<Dog>` assigned to `Array<Animal>` would fail. The result is unsound but practical, and it surprises people. The file below shows the contravariant rule, the same rule failing for a property, and the method-syntax exemption letting an unsafe assignment through. It also shows a generic `Box<T>` with both a getter and a setter accepting an unsafe assignment."),
        code('typescript', 'Lines 5 and 6 are the textbook pair. Lines 11 and 14 are accepted although they are unsound; line 15 fails for the same shape written as a property.', r`
class Animal { name = '' }
class Dog extends Animal { bark() {} }
let onAnimal: (a: Animal) => void = (a) => {}
let onDog: (d: Dog) => void = (d) => d.bark()
onDog = onAnimal
onAnimal = onDog

interface Box<T> { get(): T; set(v: T): void }
declare let dogs: Box<Dog>
declare let animals: Box<Animal>
animals = dogs

declare const dh: { method(a: Dog): void; prop: (a: Dog) => void }
const h1: { method(a: Animal): void } = dh
const h2: { prop: (a: Animal) => void } = dh
`),
        code('text', 'Real compiler output. Only line 6 and line 15 fail. Line 11 (Box<Dog> to Box<Animal>) and line 14 (method syntax) pass, which is the bivariance exemption.', r`
v1.ts(6,1): error TS2322: Type '(d: Dog) => void' is not assignable to type '(a: Animal) => void'.
  Types of parameters 'd' and 'a' are incompatible.
    Property 'bark' is missing in type 'Animal' but required in type 'Dog'.
v1.ts(15,7): error TS2322: Type '{ method(a: Dog): void; prop: (a: Dog) => void; }' is not assignable to type '{ prop: (a: Animal) => void; }'.
  Types of property 'prop' are incompatible.
    Type '(a: Dog) => void' is not assignable to type '(a: Animal) => void'.
      Types of parameters 'a' and 'a' are incompatible.
        Property 'bark' is missing in type 'Animal' but required in type 'Dog'.
`),
        p("Two practical rules follow. When you declare callback types in your own API, write them as properties (`onChange: (v: T) => void`) if you want the strict check, and as methods only when you accept the looser rule. And when something with a generic parameter is mutable (a setter, an array you `push` into), treat the type as invariant in your head even where the compiler does not enforce it."),
        p("**Overloads** let one function name have several call signatures, so the return type can depend on the argument shape. Callers see only the overload signatures; the implementation signature is hidden and must be broad enough to cover them. Resolution is top to bottom and the first match wins, so put specific signatures first. The catch is that the compiler checks the implementation only loosely: it needs to be compatible with the overloads, not provably correct for each one. A union argument also cannot call a pair of overloads unless one of them accepts the union."),
        code('typescript', 'Three experiments: overload resolution, a union argument, and an implementation whose return type is any, so nothing is checked.', r`
function parse(x: string): number
function parse(x: number): string
function parse(x: string | number) {
  if (typeof x === 'string') return Number(x)
  return String(x)
}
const n: never = parse('42')
const s: never = parse(42)
declare const both: string | number
parse(both)

function pick(x: string): number
function pick(x: number): string
function pick(x: string | number): any { return 123 }
const t: string = pick(1)
console.log(typeof t)
`),
        code('text', 'Real compiler output for the first half (ov1.ts), then the real result of compiling and running the second half separately (ov2.ts; tsc reported nothing). The compiler is happy with pick, and t is typed string while holding a number.', r`
ov1.ts(7,7): error TS2322: Type 'number' is not assignable to type 'never'.
ov1.ts(8,7): error TS2322: Type 'string' is not assignable to type 'never'.
ov1.ts(10,7): error TS2769: No overload matches this call.
  The last overload gave the following error.
    Argument of type 'string | number' is not assignable to parameter of type 'number'.
      Type 'string' is not assignable to type 'number'.

$ node eo/ov2.js
number
`),
        p("Last, `this`. A method passed as a callback is detached from its object, and in JavaScript the receiver becomes whatever the caller supplies (the DOM element, `undefined` in strict code). The compiler stays silent by default because a method that declares no `this` parameter accepts any receiver. Declaring `incSafe(this: Counter)` makes the mistake visible at the point you call it unbound. The portable fixes are an arrow-function wrapper at the call site, `bind`, or declaring the member as an arrow-function property."),
        code('typescript', 'The detached call to inc type-checks. The detached call to incSafe is reported when it is called without a receiver.', r`
class Counter {
  count = 0
  inc() { this.count++ }
  incSafe(this: Counter) { this.count++ }
}
const counter = new Counter()
const f = counter.inc
const g = counter.incSafe
f()
g()
`),
        code('text', 'Real output. tsc reports only the incSafe call (line 10). Compiling anyway and running the emitted JavaScript shows what the silent f() call does: the receiver is undefined.', r`
th.ts(10,1): error TS2684: The 'this' context of type 'void' is not assignable to method's 'this' of type 'Counter'.

TypeError: Cannot read properties of undefined (reading 'count')
`),
        callout('practice', 'In practice: strictFunctionTypes and DefinitelyTyped', "The TypeScript 2.6 release notes introduce strictFunctionTypes and state that methods and constructors are excluded so that generic classes and interfaces such as Array<T> keep relating covariantly. The exemption is intentional. I would still not rely on it for your own callback types. If you model an event emitter, prefer property syntax for the handler type so a handler that needs a Dog cannot be registered for all Animals."),
      ],
    },
    {
      id: 'tsconfig-modules',
      title: 'tsconfig, module resolution and declaration files',
      blocks: [
        p("`tsconfig.json` is not a style file. It decides what the checker believes about your runtime. Three groups matter. **Strictness**: `strict`, plus `noUncheckedIndexedAccess` (indexing an array or a record returns `T | undefined`, matching reality) and `exactOptionalPropertyTypes` (an optional property may be absent but not explicitly `undefined`). **Module settings**: `module` and `moduleResolution` say how imports are found and what is emitted. **Emit hygiene**: `isolatedModules` and `verbatimModuleSyntax` align the checker with single-file transpilers such as esbuild, SWC and Babel, which cannot see other files' types."),
        p("The recommendation that has held up: start with `strict` and add `noUncheckedIndexedAccess` immediately (the tsconfig reference lists it as a separate option, not part of `strict`, and adopting it on day one is nearly free compared with retrofitting it). Choose resolution by who consumes the output: `bundler` for apps built by Vite, webpack or Next; `NodeNext` for code that Node itself will load. The 7.0.2 compiler's own `tsc --init` writes a starter file; its relevant lines are shown below."),
        code('bash', 'Run in an empty directory. tsc --init writes tsconfig.json; the grep keeps only the options that are set. Output is from TypeScript 7.0.2.', r`
mkdir -p /tmp/ts-init && cd /tmp/ts-init
npx tsc --init
grep -vE '^\s*(//|/\*)' tsconfig.json | grep -v '^\s*$'
`),
        code('json', 'Real output (trimmed to the lines that matter). The starter turns on strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, verbatimModuleSyntax and isolatedModules, and uses module nodenext.', r`
{
  "compilerOptions": {
    "module": "nodenext",
    "target": "esnext",
    "types": [],
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "strict": true,
    "jsx": "react-jsx",
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "noUncheckedSideEffectImports": true,
    "moduleDetection": "force",
    "skipLibCheck": true
  }
}
`),
        p("Two things in that output bite on upgrade. `\"types\": []` means no ambient `@types/*` packages are loaded unless you list them (add `\"types\": [\"node\"]` for Node globals). And when `tsconfig.json` exists, running `tsc somefile.ts` with files on the command line refuses to run (error TS5112 in 7.0.2) unless you pass `--ignoreConfig`. Both are the compiler removing implicit behaviour, which is the right direction but costs a surprised afternoon."),
        p("The effect of `noUncheckedIndexedAccess` is easy to see. Without the flag, `xs[5]` on a `number[]` is typed `number` and `Map.get` already returns `V | undefined`. With the flag, array and record indexing join the club."),
        code('typescript', 'Compile it twice: with strict only, then adding --noUncheckedIndexedAccess.', r`
const xs: number[] = [1, 2, 3]
const x = xs[5]
x.toFixed()
const rec: Record<string, number> = {}
rec.nope.toFixed()
declare function readToken(): string | undefined
let token = readToken()
if (token) { setTimeout(() => console.log(token.length), 0) }
token = undefined
const users = new Map<string, { name: string }>()
function greet(id: string) { const u = users.get(id); return 'Hi ' + u.name }
`),
        code('text', 'Real compiler output. Strict only: the closure over a reassigned let (line 8) and Map.get (line 11) fail. With the flag: array and record indexing fail too (lines 3 and 5).', r`
$ tsc --strict ...
t9.ts(8,43): error TS18048: 'token' is possibly 'undefined'.
t9.ts(11,70): error TS18048: 'u' is possibly 'undefined'.

$ tsc --strict --noUncheckedIndexedAccess ...
t9.ts(3,1): error TS18048: 'x' is possibly 'undefined'.
t9.ts(5,1): error TS18048: 'rec.nope' is possibly 'undefined'.
t9.ts(8,43): error TS18048: 'token' is possibly 'undefined'.
t9.ts(11,70): error TS18048: 'u' is possibly 'undefined'.
`),
        p("**Declaration files** are how types reach untyped JavaScript. If a package has no types, TypeScript says so (TS7016 in the lab below) and suggests two moves: install `@types/<name>` from DefinitelyTyped if it exists, or write a declaration. I write a small `declare module 'x' { ... }` that types only the functions I use, in a folder covered by `include`. A bare `declare module 'x';` makes everything `any`, so treat it as a temporary stub. **Module augmentation** extends an existing module's types by re-opening its interfaces, which works because interfaces merge. That is how you add `user` to an Express `Request`: import from the package so your file is a module, `declare module` the package that owns the interface, and re-open it. Mark the property optional unless middleware guarantees it."),
        p("Run the fake legacy package, the stub and an augmentation in one project. The package is a four-line JavaScript file placed in node_modules by the lab itself, so there is no real third-party code involved."),
        code('typescript', 'src/useaug.ts: the augmented property is optional, so using it without a check is an error. Compare the declaration stub in types/legacy-lib.d.ts further down.', r`
// src/aug.ts
export interface Request { url: string }
export declare function handle(r: Request): void

// src/useaug.ts
import { handle, type Request } from './aug'
declare module './aug' {
  interface Request {
    user?: { id: string; role: 'admin' | 'member' }
  }
}
export function run(r: Request) {
  handle(r)
  return r.user.role
}

// types/legacy-lib.d.ts
declare module 'legacy-lib' {
  export function slug(input: string): string
}
`),
        code('text', 'Real compiler output. The first block is before the stub exists (TS7016 for the untyped package); the second is the augmented Request, whose optional user is possibly undefined.', r`
src/app.tsx(2,22): error TS7016: Could not find a declaration file for module 'legacy-lib'. '.../node_modules/legacy-lib/index.js' implicitly has an 'any' type.
  Try 'npm i --save-dev @types/legacy-lib' if it exists or add a new declaration (.d.ts) file containing 'declare module 'legacy-lib';'

src/useaug.ts(9,10): error TS18048: 'r.user' is possibly 'undefined'.
`),
        callout('practice', 'In practice: skipLibCheck and what it hides', "Most projects set skipLibCheck: true so a broken .d.ts inside node_modules does not stop the build, and the tsc --init output above does too. The trade is that errors inside declaration files are no longer reported, including your own .d.ts files. If you author a library, check your declarations with skipLibCheck off in CI."),
      ],
    },
    {
      id: 'boundaries',
      title: 'Where types stop being true: JSON, casts, React props and API clients',
      blocks: [
        p("Everything so far lives inside the compiler. The failures that reach production happen at the edges, where data enters from outside: `JSON.parse`, `fetch`, `req.body`, environment variables, a database row, `localStorage`. Those return `any` or `unknown`, and a cast like `as User` converts them to a trusted type without checking one byte. The compiler is correct to accept it; you told it to."),
        p("The fix has one shape: **validate at the boundary and derive the static type from the validator**. With Zod, you write the schema once, get the type with `z.infer`, and `safeParse` returns a discriminated result (the pattern from the narrowing section). After a successful parse the value really is that type. The code below parses the same body twice: once with a cast, once with a schema."),
        code('typescript', 'The body has fullName where the interface says name. The cast path compiles and crashes later. The schema path reports the exact field.', r`
import { z } from 'zod'

interface User { id: number; name: string }
const UserSchema = z.object({ id: z.number(), name: z.string() })
type UserFromSchema = z.infer<typeof UserSchema>

const body = '{ "id": 1, "fullName": "Ada" }'

const castUser = JSON.parse(body) as User
try {
  console.log(castUser.name.toUpperCase())
} catch (e) {
  console.log('cast path:', (e as Error).message)
}

const result = UserSchema.safeParse(JSON.parse(body))
if (result.success) {
  const user: UserFromSchema = result.data
  console.log(user.name.toUpperCase())
} else {
  console.log('schema path:', z.prettifyError(result.error))
}
`),
        code('text', 'Real output (Zod 4.6.7, compiled with tsc and run with node 20). tsc reported no errors for the cast.', r`
cast path: Cannot read properties of undefined (reading 'toUpperCase')
schema path: ✖ Invalid input: expected string, received undefined
  → at name
`),
        p("**React props and hooks** are ordinary generics applied to a framework. For a wrapper component, extend the native element's props with `ComponentProps<'button'>` so callers get `onClick`, `disabled` and `aria-*` without redeclaring them, and add only your own props. Skip `React.FC` unless the codebase mandates it: a plain function with typed props infers better. For state, inference needs the whole type visible in the initial value, so `useState(null)` is typed as null-only and the setter rejects a user; write `useState<User | null>(null)`. For a hook that returns a tuple, annotate the return or use `as const`, otherwise the consumer sees an array of a union."),
        code('tsx', 'The file as first written has three errors: the untyped import, the useState(null) setter, and a variant outside the union. The fixed file is shown in the lab afterwards.', r`
import { useState, type ComponentProps } from 'react'
import { slug } from 'legacy-lib'

type ButtonProps = ComponentProps<'button'> & { variant?: 'primary' | 'ghost' }

export function Button({ variant = 'primary', ...rest }: ButtonProps) {
  return <button data-variant={variant} {...rest} />
}

export function Profile() {
  const [user, setUser] = useState(null)
  setUser({ id: 1, name: 'ada' })
  return <Button variant="loud" onClick={() => slug('A B')}>{String(user)}</Button>
}
`),
        code('text', 'Real compiler output (React 19 types). TS7016 is the untyped package from the previous section; fixing it with the stub, typing the state and using "ghost" gives a clean run.', r`
src/app.tsx(2,22): error TS7016: Could not find a declaration file for module 'legacy-lib'. ...
src/app.tsx(12,13): error TS2353: Object literal may only specify known properties, and 'id' does not exist in type '(prevState: null) => null'.
src/app.tsx(13,18): error TS2322: Type '"loud"' is not assignable to type '"ghost" | "primary" | undefined'.
`),
        p("**Typed clients** are the same boundary at team scale. The frontend and backend each hand-write a copy of the response types and the copies drift. Three fixes exist. Generate types from a contract: FastAPI already publishes OpenAPI, so run `openapi-typescript` against it and import the generated `paths` and `components`. Share Zod schemas from a package that both an Express service and the React app import, in an all-TypeScript monorepo. Or infer end to end with a tool like tRPC when you own both sides. My pick follows the stack: generation for a Python backend, shared schemas for a TypeScript one. Whichever you pick, regenerate in CI and fail the build on a diff, so a renamed field becomes a failing check instead of an `undefined` in the UI."),
        code('bash', 'The two CI steps that turn drift into a failure. Not run in this guide: it needs a running FastAPI service or an exported openapi.json.', r`
npx openapi-typescript ./openapi.json -o src/api/schema.d.ts
git diff --exit-code src/api/schema.d.ts
npx tsc --noEmit
`),
        callout('warning', 'Generated types are still a claim', "openapi-typescript describes the contract at build time. A stale client talking to a newer server, or a server that violates its own schema, still sends data that does not match. Keep a runtime parse on responses where a wrong value is expensive (payments, permissions), and do renames in two releases: add the new field, migrate the client, then remove the old one. A schema-diff tool such as oasdiff can flag breaking changes on the backend pull request itself."),
      ],
    },
    {
      id: 'modern-features',
      title: 'Recent TypeScript features that remove boilerplate',
      blocks: [
        p("A short list, each tied to a problem it removes. All version numbers below are from the TypeScript release notes; the behaviour shown was run on 7.0.2."),
        ul([
          "**Inferred type predicates (5.5).** `arr.filter((x) => x !== null)` now narrows to the non-null element type, where you used to write `x is T` by hand. It is an if-and-only-if rule, so `filter(Boolean)` or a truthiness check on numbers does not narrow, because 0 is falsy yet still a number.",
          "**NoInfer (5.4).** Stops a position from contributing to inference, as seen in the generics section.",
          "**const type parameters (5.0).** `function routes<const T extends readonly string[]>(paths: T)` infers literal tuples without the caller writing `as const`.",
          "**Narrowing preserved in closures (5.4).** After the last assignment to a variable, closures created later keep the narrowed type.",
          "**verbatimModuleSyntax (5.0) and erasableSyntaxOnly (5.8).** Predictable emit for single-file transpilers, and code that Node can strip types from.",
        ]),
        code('typescript', 'The filter result, the const type parameter, and the Boolean limitation.', r`
const raw: (string | null)[] = ['a', null, 'b']
const clean = raw.filter((x) => x !== null)
const e0: never = clean
function routes<const T extends readonly string[]>(paths: T): T { return paths }
const r = routes(['/users', '/orders'])
const e1: never = r
function g(arr: (string | null)[]) { return arr.filter(Boolean) }
const gg: never = g([])
`),
        code('text', 'Real compiler output. clean is string[] (inferred predicate). r keeps the literal tuple. filter(Boolean) still returns (string | null)[].', r`
m1.ts(3,7): error TS2322: Type 'string[]' is not assignable to type 'never'.
m1.ts(6,7): error TS2322: Type 'readonly ["/users", "/orders"]' is not assignable to type 'never'.
m1.ts(8,7): error TS2322: Type '(string | null)[]' is not assignable to type 'never'.
`),
        p("Two last items on circular types and recursion. A type alias that refers to itself directly with nothing in between is rejected (`type Loop = Loop | string` gives TS2456), but recursion through an object property or array is fine, which is how JSON is modelled: `type Json = string | number | boolean | null | Json[] | { [k: string]: Json }`. And when a compiler error is a wall of text from a deep conditional type, the usual fix is to give an intermediate type a name, which gives the checker a place to stop and gives you a place to hover."),
        code('text', 'Real compiler output for a file with Tree, Json and Loop aliases: only Loop is rejected; the Tree and Json aliases recurse through an object or array and compile.', r`
lp.ts(3,6): error TS2456: Type alias 'Loop' circularly references itself.
`),
      ],
    },
    {
      id: 'lab-1-fail-then-pass',
      title: 'Lab 1: Make tsc fail, read the chain, then catch the bugs it misses',
      blocks: [
        callout('practice', 'Lab 1 at a glance', 'Time: 25 minutes. Prerequisites: Node 20 or newer and npm. Everything happens in a throwaway directory. Real output below is from TypeScript 7.0.2; the rootDir setting is required by this version when tsc emits files.'),
        p("Goal: see that a green `tsc` is not the same as correct code. One file contains two bugs the compiler reports and three it does not. You will fix the loud ones, run the program and watch it give wrong answers, then use `satisfies`, an explicit `null` check and `assertNever` to turn the silent bugs into compile errors."),
        ol([
          "Create the directory, install TypeScript and Node types, and write the tsconfig below.",
          "Create src/orders.ts with the content shown, then run npx tsc --noEmit and read the first error from the last indented line upward.",
          "Fix the two reported errors (parse the quantity, guard the index) and run npx tsc --noEmit again. It passes.",
          "Compile and run the program with npx tsc && node dist/orders.js. Compare the four lines of output with what the code was supposed to do.",
          "Apply the three hardening edits: satisfies Options on the options object, note !== null in label, assertNever in the default branch of describe. Run npx tsc --noEmit and read the two new errors.",
          "Fix the typo timeuot to timeout and add the missing cancelled case. Recompile and rerun.",
        ]),
        code('bash', 'Setup in a throwaway directory.', r`
mkdir -p /tmp/ts-lab1/src && cd /tmp/ts-lab1
npm init -y && npm pkg set type=module
npm i -D typescript@7.0.2 @types/node
`),
        code('json', 'tsconfig.json. rootDir and outDir are set because TypeScript 7.0.2 asks for an explicit rootDir when it emits (error TS5011 otherwise).', r`
{
  "compilerOptions": {
    "target": "es2022",
    "module": "nodenext",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "rootDir": "src",
    "outDir": "dist",
    "types": ["node"],
    "skipLibCheck": true
  },
  "include": ["src"]
}
`),
        code('typescript', 'src/orders.ts as first written. Line 13 passes a form value (qty is a string). The options object has a typo. The label function treats an empty string as missing. The switch has a quiet default.', tpl(r`
interface OrderItem { sku: string; qty: number }
interface Order { id: number; items: OrderItem[] }

type Event =
  | { type: 'created'; order: Order }
  | { type: 'shipped'; carrier: string }
  | { type: 'cancelled'; reason: string }

export function total(order: Order): number {
  return order.items.reduce((n, item) => n + item.qty, 0)
}

const form = { id: 7, items: [{ sku: 'a-1', qty: '3' }] }
console.log(total(form))

interface Options { retries: number; timeout?: number }
export function connect(opts: Options): number {
  if (opts.timeout === undefined) return 5000
  return opts.timeout
}
const opts = { retries: 3, timeuot: 1000 }
console.log(connect(opts))

export function label(note: string | null): string {
  if (note) return §note ($⟦note.length} chars)§
  return 'no note'
}
console.log(label(''))

export function describe(e: Event): string {
  switch (e.type) {
    case 'created': return §order $⟦e.order.id}§
    case 'shipped': return §shipped via $⟦e.carrier}§
    default: return 'unknown'
  }
}

const first = [1, 2, 3][5]
console.log(first.toFixed(1))
console.log(describe({ type: 'cancelled', reason: 'late' }))
`)),
        code('text', 'Real output of npx tsc --noEmit. Read the last line first: qty is a string where a number is required. The second error comes from noUncheckedIndexedAccess. Nothing is reported for the typo, the empty string or the quiet default.', r`
src/orders.ts(14,19): error TS2345: Argument of type '{ id: number; items: { sku: string; qty: string; }[]; }' is not assignable to parameter of type 'Order'.
  Types of property 'items' are incompatible.
    Type '{ sku: string; qty: string; }[]' is not assignable to type 'OrderItem[]'.
      Type '{ sku: string; qty: string; }' is not assignable to type 'OrderItem'.
        Types of property 'qty' are incompatible.
          Type 'string' is not assignable to type 'number'.
src/orders.ts(39,13): error TS18048: 'first' is possibly 'undefined'.
`),
        p("Step 3 edits: change `qty: '3'` to `qty: Number('3')` and guard the last `first` line: `if (first !== undefined) console.log(first.toFixed(1))`. `tsc` now passes. That is the moment to be suspicious, so run the program."),
        code('text', 'Real output of npx tsc && node dist/orders.js. Four lines, three wrong: the caller asked for timeout 1000 but got 5000; the empty note says no note; the cancelled event prints unknown.', r`
3
5000
no note
unknown
`),
        p("Each silent bug has a cause you can name. The typo survived because `opts` was a variable, so the excess property check never ran on the literal. The empty note survived because truthiness treats `''` as falsy. The cancelled event survived because a default branch that returns a string compiles whether or not it is exhaustive. Step 5 closes all three."),
        code('typescript', 'The three edits to src/orders.ts (step 5). The options literal now has satisfies, label compares with null, and the default branch calls the helper. The typo is left in place so you see the new error.', tpl(r`
const opts = { retries: 3, timeuot: 1000 } satisfies Options

export function label(note: string | null): string {
  if (note !== null) return §note ($⟦note.length} chars)§
  return 'no note'
}

function assertNever(x: never): never {
  throw new Error(§unhandled: $⟦JSON.stringify(x)}§)
}

// in describe(), replace the default branch with:
//   default: return assertNever(e)
`)),
        code('text', 'Real output of npx tsc --noEmit after step 5 (the closing suggestion in the first message is shortened). The silent bugs are now loud.', r`
src/orders.ts(21,28): error TS2561: Object literal may only specify known properties, but 'timeuot' does not exist in type 'Options'. ...
src/orders.ts(38,33): error TS2345: Argument of type '{ type: "cancelled"; reason: string; }' is not assignable to parameter of type 'never'.
`),
        p("Step 6: rename `timeuot` to `timeout`, and add `case 'cancelled': return` followed by a template string reading `cancelled: ` and the reason, above the default branch. Then recompile and run."),
        code('text', 'Real output of npx tsc && node dist/orders.js after the fixes. Compare with the earlier four lines.', r`
3
1000
note (0 chars)
cancelled: late
`),
        callout('example', 'Break it on purpose: add a variant', "Add a fourth member to Event: | { type: 'refunded'; amount: number } directly under the cancelled member, then run npx tsc --noEmit. Symptom: one error at the assertNever(e) call. Real output: src/orders.ts(40,33): error TS2345: Argument of type '{ type: \"refunded\"; amount: number; }' is not assignable to parameter of type 'never'. Cause: in the default branch e has been narrowed to the one member the switch does not handle, and that cannot be passed as never. Fix: add the refunded case. Prevention: keep assertNever in every switch over a union; a default that returns a fallback would have hidden this entirely."),
        code('bash', 'Cleanup.', r`
cd / && rm -r /tmp/ts-lab1
`),
      ],
    },
    {
      id: 'lab-2-type-tests',
      title: 'Lab 2: Test the types themselves',
      blocks: [
        callout('practice', 'Lab 2 at a glance', 'Time: 25 minutes. Prerequisites: Node 20 or newer. You install typescript 7.0.2 and expect-type 1.4.0 (an assertion library for types) in a throwaway directory. All output below is real.'),
        p("Goal: write type-level tests for a small helper library, watch them pass, then break the library and the tests in three ways and see what each kind of failure looks like. A type test is a file that only needs to compile. A wrong type makes `tsc` fail, so your normal CI step runs the tests."),
        ol([
          "Create the directory, install typescript and expect-type, and write the tsconfig (types is empty and noEmit is on, so nothing is built).",
          "Create src/types.ts with the helpers and src/types.test-d.ts with the assertions. Run npx tsc. No output means every assertion holds and the bad key is rejected.",
          "Break it on purpose, part 1: change the Boxed expectation to a distributed union and read the error.",
          "Break it on purpose, part 2: loosen pick so it accepts any string key and watch @ts-expect-error complain that it is unused.",
          "Break it on purpose, part 3: remove string & from the Getters definition and read the constraint error.",
          "Restore the files and run npx tsc once more to confirm a clean exit.",
        ]),
        code('bash', 'Setup.', r`
mkdir -p /tmp/ts-lab2/src && cd /tmp/ts-lab2
npm init -y && npm pkg set type=module
npm i -D typescript@7.0.2 expect-type@1.4.0
`),
        code('json', 'tsconfig.json', r`
{
  "compilerOptions": {
    "target": "es2022",
    "module": "nodenext",
    "strict": true,
    "noEmit": true,
    "types": [],
    "skipLibCheck": true
  },
  "include": ["src"]
}
`),
        code('typescript', 'src/types.ts. Boxed is deliberately not distributive: it wraps the whole union in one object.', tpl(r`
export type Getters<T> = {
  [K in keyof T as §get$⟦Capitalize<string & K>}§]: () => T[K]
}

export type ElementOf<T> = T extends readonly (infer E)[] ? E : never
export type Boxed<T> = { value: T }

export function pick<T extends object, K extends keyof T>(obj: T, ...keys: K[]): Pick<T, K> {
  const out = {} as Pick<T, K>
  for (const k of keys) out[k] = obj[k]
  return out
}
`)),
        code('typescript', 'src/types.test-d.ts. The @ts-expect-error line asserts that a bad key must be rejected; it fails if the error ever goes away.', r`
import { expectTypeOf } from 'expect-type'
import { pick, type Boxed, type ElementOf, type Getters } from './types.js'

expectTypeOf<ElementOf<string[]>>().toEqualTypeOf<string>()
expectTypeOf<ElementOf<readonly [1, 2]>>().toEqualTypeOf<1 | 2>()
expectTypeOf<ElementOf<string>>().toEqualTypeOf<never>()
expectTypeOf<Getters<{ name: string }>>().toEqualTypeOf<{ getName: () => string }>()
expectTypeOf<Boxed<'a' | 'b'>>().toEqualTypeOf<{ value: 'a' | 'b' }>()
expectTypeOf(pick({ a: 1, b: 2 }, 'a')).toEqualTypeOf<{ a: number }>()

const user = { id: 'u1', age: 3 }
pick(user, 'id')
// @ts-expect-error 'nope' is not a key of user
pick(user, 'nope')
`),
        code('text', 'Real output of npx tsc: nothing is printed and the exit code is 0. Then, after step 3 (line 8 changed to toEqualTypeOf<{ value: "a" } | { value: "b" }>), the real output. expect-type reports a mismatch as an argument-count error on toEqualTypeOf, so go to the line and column it names.', r`
src/types.test-d.ts(8,34): error TS2554: Expected 1 arguments, but got 0.
`),
        p("That error message does not say 'types differ', but the position is precise: line 8 is the one assertion that is false. Boxed does not distribute, so `Boxed<'a' | 'b'>` is one object whose `value` is the union, not a union of two objects. Revert the line, then do the second break. Replace the `pick` function in `src/types.ts` with `export function pick<T extends object>(obj: T, ...keys: string[]): Partial<T> { return { ...obj } }` and run `tsc`."),
        code('text', 'Real output. Line 9 fails because the result type is now Partial of the whole object, and line 13 reports the directive as unused: pick now accepts any string, so the call that the test said must fail succeeds. This is why @ts-expect-error beats @ts-ignore in a test: it fails when a type gets looser.', r`
src/types.test-d.ts(9,55): error TS2741: Property 'b' is missing in type '{ a: number; }' but required in type '{ a: "Expected: number, Actual: undefined"; b: "Expected: never, Actual: number" | "Expected: never, Actual: undefined"; }'.
src/types.test-d.ts(13,1): error TS2578: Unused '@ts-expect-error' directive.
`),
        p("Third break: restore `pick`, then change `Capitalize<string & K>` to `Capitalize<K>` in `Getters`. This is a break in the definition itself, not in a test."),
        code('text', 'Real output. keyof T can be string, number or symbol and Capitalize accepts only strings, so the string & intersection in the original was doing real work.', r`
src/types.ts(2,37): error TS2344: Type 'K' does not satisfy the constraint 'string'.
  Type 'keyof T' is not assignable to type 'string'.
    Type 'string | number | symbol' is not assignable to type 'string'.
      Type 'number' is not assignable to type 'string'.
`),
        callout('practice', 'In practice: type tests in the same CI step', "The expect-type package used here sits among this repository's own Vitest dependencies, so Vitest-based projects already have it. The idea is the one used throughout the lab: a type assertion is a file the compiler must accept, so a plain tsc --noEmit step in CI runs your type tests and your application types together. Name the files *.test-d.ts and keep them out of the runtime build."),
        code('bash', 'Cleanup.', r`
cd / && rm -r /tmp/ts-lab2
`),
      ],
    },
    {
      id: 'lab-3-node-resolution',
      title: 'Lab 3: The compiler and Node disagree about an import',
      blocks: [
        callout('practice', 'Lab 3 at a glance', 'Time: 20 minutes. Prerequisites: Node 20 or newer. You compile the same two files under moduleResolution bundler and nodenext, run the output with node, and see why an import that looks fine fails at runtime. All output is real (TypeScript 7.0.2, Node 20); the absolute path in the Node error is shortened to ...'),
        p("Goal: reproduce the most common TypeScript-on-Node failure. Under a bundler, `import './routes'` works because the bundler adds the extension. Node's ESM loader does not. `module: nodenext` makes tsc enforce Node's rules, so the error moves from runtime to compile time."),
        ol([
          "Create the project with type module, install typescript and @types/node, and write tsconfig.json with module and moduleResolution set to nodenext and verbatimModuleSyntax on.",
          "Write src/routes.ts and src/server.ts with extensionless imports and run npx tsc. Read the TS2835 errors.",
          "Compile once more with the bundler settings overridden on the command line and run node dist/server.js. Read the ERR_MODULE_NOT_FOUND error. The compiler said yes; Node said no.",
          "Debug this: apply the fix tsc suggested (import './routes.js', even though the file on disk is routes.ts), recompile with the real tsconfig and run again.",
          "Change the type import to a plain import and read the verbatimModuleSyntax error.",
        ]),
        code('bash', 'Setup.', r`
mkdir -p /tmp/ts-lab3/src && cd /tmp/ts-lab3
npm init -y && npm pkg set type=module
npm i -D typescript@7.0.2 @types/node
`),
        code('json', 'tsconfig.json', r`
{
  "compilerOptions": {
    "target": "es2022",
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "verbatimModuleSyntax": true,
    "outDir": "dist",
    "rootDir": "src",
    "types": ["node"],
    "skipLibCheck": true
  },
  "include": ["src"]
}
`),
        code('typescript', 'src/routes.ts and src/server.ts. Both imports are extensionless, which is what an editor and a bundler accept.', r`
// src/routes.ts
export interface Route { path: string; handler: () => string }
export const routes: Route[] = [{ path: '/', handler: () => 'home' }]

// src/server.ts
import { routes } from './routes'
import type { Route } from './routes'

const table = new Map<string, Route>(routes.map((r) => [r.path, r]))
const home = table.get('/')
if (home) console.log(home.handler())
`),
        code('text', 'Real output of npx tsc. TS2835 names the file it wants (each message is shortened here; the full text ends with a suggestion of ./routes.js). The third error (implicit any on r) is a consequence: because the import failed to resolve, routes is not typed.', r`
src/server.ts(1,24): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. ...
src/server.ts(2,28): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. ...
src/server.ts(4,50): error TS7006: Parameter 'r' implicitly has an 'any' type.
`),
        code('bash', 'Compile with bundler-style settings to see what the runtime thinks (the command-line flags override tsconfig; verbatimModuleSyntax is switched off so the type import is elided).', r`
npx tsc --module esnext --moduleResolution bundler --verbatimModuleSyntax false
ls dist
node dist/server.js
`),
        code('text', 'Real output. tsc exited 0 and emitted both files. Node then fails because the emitted import still says ./routes with no extension. (Path shortened.)', r`
routes.js
server.js
node:internal/modules/esm/resolve:283
    throw new ERR_MODULE_NOT_FOUND(
          ^

Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../dist/routes' imported from .../dist/server.js
`),
        p("Symptom: the build is green and the process dies on start. Cause: with `bundler` resolution TypeScript assumes something else will resolve imports, and it never rewrites specifiers in the output. Fix: write the extension the runtime will see. In a `.ts` file that is `.js`, because TypeScript maps `./routes.js` to `routes.ts` when it type-checks and leaves the specifier alone when it emits."),
        code('bash', 'Apply the fix (macOS sed shown; on Linux use sed -i without the empty string), rebuild from scratch and run.', r`
sed -i '' "s#'./routes'#'./routes.js'#" src/server.ts
rm -r dist
npx tsc && node dist/server.js
`),
        code('text', 'Real output: tsc is silent and the program runs.', r`
home
`),
        p("One more check from the same configuration. `verbatimModuleSyntax` forbids importing a type without the `type` modifier, because a single-file transpiler cannot know whether `Route` is a type or a value. Remove `type` from the second import line and run `npx tsc`."),
        code('text', 'Real output.', r`
src/server.ts(2,10): error TS1484: 'Route' is a type and must be imported using a type-only import when 'verbatimModuleSyntax' is enabled.
`),
        callout('practice', 'In practice: pick the resolution by the consumer', "The Node documentation draws the line used in this lab: code that Node loads directly needs nodenext semantics with explicit extensions, while code that a bundler processes can use bundler resolution. Node itself (v22.6.0 and later, on by default from v22.18.0) strips types in place and does not read tsconfig paths, so a project that runs .ts files in Node must avoid path aliases and non-erasable syntax. Match tsconfig to the thing that will actually load the files."),
        code('bash', 'Cleanup.', r`
cd / && rm -r /tmp/ts-lab3
`),
      ],
    },
    {
      id: 'field-troubleshooting',
      title: 'Field troubleshooting: four failures you will meet',
      blocks: [
        p("These are the TypeScript failures that show up in real pull requests and incident channels. Each follows the same drill: reproduce with the exact compiler the project uses, read the deepest line of the error, reduce, then fix the cause instead of silencing the check. Where the first commands are shown, their outputs come from the labs in this guide."),
        callout('example', 'Scenario 1: CI is red with a wall of text, the editor is green', "Symptom: tsc fails in CI on a line the editor shows as fine. First three commands: npx tsc --version (compare with the version VS Code reports in the status bar; the editor may be using its bundled compiler rather than the workspace one), npx tsc --noEmit --pretty false (the exact text CI sees, which is easier to paste into a ticket), npx tsc --showConfig (the options after extends and defaults, so you can confirm strict, noUncheckedIndexedAccess and types are what you think). Read the deepest line of the chain: in Lab 1 it was 'Type string is not assignable to type number' for qty. Root causes seen most often: two different TypeScript versions, a duplicate copy of a package in the lockfile (run npm ls on the package; two copies produce identical-looking types that are different declarations), or a tsconfig include that leaves the file out of the editor's project. Fix: pin one TypeScript version in devDependencies and tell the editor to use it. Prevention: run tsc --noEmit as its own required CI job with the same flags as local development."),
        callout('example', 'Scenario 2: the value was checked, and the compiler still says it may be undefined', "Symptom: error TS18048 on a variable inside a callback, directly below an if that checks it. First three commands: npx tsc --noEmit --pretty false to get the error with its line and column, open the declaration to see whether it is const or let, and search the function for later assignments. The reproduction in the tsconfig section was: let token: string | undefined, an if (token) block with a setTimeout callback reading token.length, and a later token = undefined. Real output: error TS18048: 'token' is possibly 'undefined'. Root cause: the closure runs later, and because the variable is reassigned, the compiler cannot trust the earlier check. TypeScript 5.4 keeps narrowing in closures created after the last assignment, so a never-reassigned binding works. Fix: copy to a const (const t = token) inside the if and use t in the callback, or restructure so there is no later assignment. Do not reach for the non-null assertion: it moves the failure from compile time to a runtime TypeError. Prevention: enable the typescript-eslint no-non-null-assertion rule and keep let to a minimum."),
        callout('example', 'Scenario 3: the build passed, production threw a TypeError', "Symptom: Cannot read properties of undefined (reading 'toUpperCase') from a handler that has type User. First three commands: grep for as User or as unknown as in the file (casts are the usual culprit), log the raw JSON at the boundary with sensitive fields removed, and compare it with the interface. Real reproduction (boundaries section): the body contained fullName where the interface said name, and the cast path printed: Cannot read properties of undefined (reading 'toUpperCase'), while tsc reported nothing. Root cause: a type assertion on JSON.parse output or a response body. Fix: parse with a schema (the Zod safeParse path printed 'Invalid input: expected string, received undefined' at name) and derive the type from it. Prevention: forbid as on data from outside the process in code review, add a lint rule for unsafe any, and for internal services regenerate client types from the contract in CI and fail on a diff."),
        callout('example', 'Scenario 4: Cannot find module at startup, but tsc passed', "Symptom: the container starts and exits with ERR_MODULE_NOT_FOUND for ./routes. First three commands: node dist/server.js to see the exact specifier, grep -n \"from './\" dist/server.js to see what was emitted, and cat tsconfig.json to read module and moduleResolution. Lab 3 reproduced it: bundler resolution compiled fine and Node rejected the extensionless import. Root cause: the compiler and the runtime resolve differently, and the compiler never rewrites specifiers. Fix: set module and moduleResolution to nodenext and write .js extensions in relative imports (tsc then reports TS2835 for any you missed), or run the code through a bundler. Prevention: make the tsconfig describe the runtime that will load the output, and run the built output once in CI (node dist/server.js --help or a smoke test), not just tsc."),
        callout('warning', 'What this guide does not cover', "Compiler internals and performance tuning (project references, incremental builds), the full declaration-file language, decorators, and framework type libraries beyond React props and Zod."),
      ],
    },
  ],
  sources: [
    { title: 'TypeScript: TSConfig Reference', url: 'https://www.typescriptlang.org/tsconfig/', note: 'Opened. Source for the strict family, that strict is default since 6.0, and that noUncheckedIndexedAccess (4.1) and exactOptionalPropertyTypes (4.4) are separate options. The page was only partly read (first 100,000 characters).' },
    { title: 'TypeScript Handbook: Conditional Types', url: 'https://www.typescriptlang.org/docs/handbook/2/conditional-types.html', note: 'Opened. Distribution over unions, the square-bracket way to avoid it, and infer.' },
    { title: 'TypeScript Handbook: Creating Types from Types', url: 'https://www.typescriptlang.org/docs/handbook/2/types-from-types.html', note: 'Opened. The list of generics, keyof, typeof, indexed access, mapped, template literal and conditional types as the toolbox.' },
    { title: 'TypeScript 2.6 release notes (strictFunctionTypes)', url: 'https://www.typescriptlang.org/docs/handbook/release-notes/typescript-2-6.html', note: 'Opened. Contravariant parameter checking and the exemption for methods and constructors.' },
    { title: 'TypeScript 4.9 release notes (satisfies)', url: 'https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-9.html', note: 'Opened. The satisfies operator and the palette example.' },
    { title: 'TypeScript 5.0 release notes', url: 'https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-0.html', note: 'Opened. const type parameters and verbatimModuleSyntax.' },
    { title: 'TypeScript 5.4 release notes', url: 'https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-4.html', note: 'Opened. Narrowing preserved in closures after the last assignment, and NoInfer.' },
    { title: 'TypeScript 5.5 release notes', url: 'https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-5.html', note: 'Opened. Inferred type predicates, their if-and-only-if rule, and the filter(Boolean) limitation.' },
    { title: 'TypeScript 5.8 release notes', url: 'https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-8.html', note: 'Opened. erasableSyntaxOnly and the constructs it flags.' },
    { title: 'Node.js: Running TypeScript natively', url: 'https://nodejs.org/docs/latest-v22.x/api/typescript.html', note: 'Opened. Type stripping added in v22.6.0, default in v22.18.0, unsupported syntax (enums, runtime namespaces, parameter properties) and the transform-types flag.' },
    { title: 'Provenance of the compiler output', note: 'All compiler output and runtime output in this guide was produced locally with TypeScript 7.0.2, Node 20, Zod 4.6.7, expect-type 1.4.0 and @types/react 19 in throwaway directories. openapi-typescript, oasdiff, tRPC, tsd and typescript-eslint are described from their documented purpose and were not run.' },
  ],
}
