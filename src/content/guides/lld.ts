import type { Guide } from '../guide-schema'

const r = String.raw

export const guide: Guide = {
  slug: 'lld',
  intro: "This guide teaches low-level design as the discipline of making the next change cheap, and shows each idea running. You will learn how objects protect invariants, what SOLID is really asking, when composition beats inheritance, how strategy, factory and observer remove specific kinds of pain, how repositories and a hexagonal layout keep rules testable, how to model lifecycles as state machines, why check-then-act breaks under threads and where the truth must live across instances, and how classic problems (cache, rate limiter, scheduler, elevator, parking lot, seat booking) fall out of one modelling method. Every concept ends in Python you can run with real output, and four labs have you build and then break a cache, a limiter, a parking lot and a seat-booking store. It does not cover UML notation, every GoF pattern, or distributed system design; the sources point onward.",
  readingMinutes: 80,
  sections: [
    {
      id: "what-lld-is",
      title: "What low-level design is, and why it is about the cost of change",
      blocks: [
        {"type":"p","text":"High-level design decides which services and databases exist. **Low-level design** (LLD) decides what happens inside one of them: which classes, which functions, who owns which piece of state, and which parts are allowed to know about each other. You do it every time you write more than a script. The only question is whether you do it on purpose. A design that was never decided still exists, it just tends to be one large class that knows about the database, the mail server and the pricing rules at once."},
        {"type":"p","text":"The useful way to judge a design is not elegance. It is the **cost of the next change**. When the business adds a carrier, a discount rule or a payment provider, how many files do you open, how many tests break for reasons unrelated to the change, and can you run the affected logic on your laptop without a database and a mail server. A good design makes the likely changes cheap and the unlikely ones merely possible. A bad design makes every change a negotiation with the whole codebase."},
        {"type":"p","text":"Everything in this guide serves that one measure. Encapsulation keeps invariants in one place so a bug has one home. SOLID is a set of questions about where change will land. Patterns such as strategy and observer are named solutions for specific variation points. Repositories and hexagonal layouts keep slow, flaky things (databases, networks, clocks) at the edge so the rules in the middle test in milliseconds. State machines make lifecycles reviewable. Concurrency rules decide whether your tidy design survives two threads. Each section pairs the idea with code you can run, because design advice you cannot test is opinion."},
        {"type":"terms","items":[{"term":"Invariant","meaning":"A fact that must always be true of an object, such as \"balance is never negative\" or \"a ticket belongs to exactly one spot\". A class exists to guard its invariants."},{"term":"Coupling","meaning":"How much one piece of code needs to know about another in order to work. Low coupling means you can change or replace one side without touching the other."},{"term":"Cohesion","meaning":"How closely the things inside one class or module belong together. High cohesion means one reason to exist and one reason to change."},{"term":"Seam","meaning":"A place where behaviour can be swapped without editing the code around it, such as a constructor parameter that accepts any notifier. Tests and new features both enter through seams."},{"term":"Composition root","meaning":"The one place near program start where concrete classes are chosen and wired together. Everything else receives its collaborators."},{"term":"Speculative generality","meaning":"An abstraction built for a variation that has not happened. It costs indirection today for a benefit that may never arrive."}]},
        {"type":"p","text":"Start with the smallest possible demonstration. The class below does what a first draft usually does: it computes a price, applies a discount and sends an email, all in one method. Nothing here is wrong in the sense of being buggy. The problem shows the moment you try to test the discount rule."},
        { type: 'code', lang: 'python', caption: "before.py: pricing and email in one method. To test the 10 percent discount you must also talk to a mail server.", source: r`import smtplib


class Checkout:
    def place(self, items: list[tuple[int, int]], email: str) -> int:
        total = sum(price * qty for price, qty in items)
        if total > 10_000:
            total = total * 90 // 100
        with smtplib.SMTP("localhost", 2525) as smtp:
            smtp.sendmail("shop@example.com", email, f"Total: {total}")
        return total


print(Checkout().place([(6_000, 2)], "ada@example.com"))` },
        { type: 'code', lang: 'bash', caption: "Run it. Nothing listens on port 2525, so the pricing logic cannot even be reached by a test.", source: r`python3 before.py 2>&1 | grep -E 'before.py|Error'` },
        { type: 'code', lang: 'text', caption: "Real output (Python 3.12.2). The discount arithmetic is fine; the design makes it unreachable without an SMTP server.", source: r`  File "before.py", line 14, in <module>
  File "before.py", line 9, in place
ConnectionRefusedError: [Errno 61] Connection refused` },
        {"type":"p","text":"The fix is not a framework. Split the pure rule from the side effect, and let the caller hand in the thing that sends. The price rule becomes a plain function. The mail server becomes a narrow interface (`Notifier`) with one method, owned by the code that needs it. A fake that records messages takes the place of the real sender in tests. That is the whole pattern behind most of this guide: **pure rules in the middle, effects behind interfaces at the edge**."},
        { type: 'code', lang: 'python', caption: "after.py: the same behaviour split into a pure function, a one-method interface and an injected collaborator.", source: r`from typing import Protocol


class Notifier(Protocol):
    def send(self, to: str, body: str) -> None: ...


def order_total(items: list[tuple[int, int]]) -> int:
    total = sum(price * qty for price, qty in items)
    return total * 90 // 100 if total > 10_000 else total


class Checkout:
    def __init__(self, notifier: Notifier):
        self._notifier = notifier

    def place(self, items: list[tuple[int, int]], email: str) -> int:
        total = order_total(items)
        self._notifier.send(email, f"Total: {total}")
        return total


class FakeNotifier:
    def __init__(self):
        self.sent: list[tuple[str, str]] = []

    def send(self, to: str, body: str) -> None:
        self.sent.append((to, body))


fake = FakeNotifier()
print(Checkout(fake).place([(6_000, 2)], "ada@example.com"), fake.sent)
print(order_total([(10_000, 1)]), order_total([(10_001, 1)]))` },
        { type: 'code', lang: 'bash', caption: "Run it. No network, no mocks of third-party libraries, no sleeping.", source: r`python3 after.py` },
        { type: 'code', lang: 'text', caption: "Real output. Line 1 shows the order total after the discount and the message the fake recorded. Line 2 shows the boundary: exactly 10000 is not discounted, 10001 is.", source: r`10800 [('ada@example.com', 'Total: 10800')]
10000 9000` },
        {"type":"p","text":"Two things happened beyond testability. The discount rule now has a name and a home, so the next person who changes it knows where to look. And the boundary test (10000 versus 10001) is cheap enough that you will actually write it. Design pays off mostly through tests you now find easy to write."},
        {"type":"callout","tone":"example","title":"Worked example: the discount boundary","text":"The rule is total above 10,000 gets 10 percent off, computed in integer cents as total * 90 // 100. For one item at 6,000 and quantity 2 the total is 12,000, and 12,000 * 90 // 100 = 1,080,000 // 100 = 10,800. The output above shows 10800. At exactly 10,000 the condition total > 10,000 is false, so the price stays 10,000; at 10,001 it becomes 10,001 * 90 // 100 = 900,090 // 100 = 9,000 (integer division drops the remainder). That drop is a rounding decision. Write it down in a test, because finance will ask later."},
      ],
    },
    {
      id: "objects-invariants",
      title: "Objects that protect their invariants: entities, value objects and enums",
      blocks: [
        {"type":"p","text":"An object is useful when it makes illegal states hard to build. If any code can set `account.balance = -50`, then every function that touches an account must defend itself, and sooner or later one forgets. If the only way to change the balance is `withdraw()`, which checks the rule, the rule lives in one place. This is **encapsulation** in its practical meaning: not hiding fields for style, but forcing every change through a door that checks the invariant."},
        {"type":"p","text":"Two kinds of object cover most domain models. A **value object** is defined entirely by its contents: two Money objects holding 500 cents are the same thing, and you never mutate one, you make a new one. Make them immutable (`frozen=True` on a dataclass), validate in the constructor, and they become safe to share across threads and to use as dictionary keys. An **entity** has an identity that outlives its state. Account a1 is still account a1 after its balance changes, so equality is by id, and its state changes only through methods that guard the invariants."},
        {"type":"p","text":"Primitive obsession is the failure this prevents. A function taking `amount: int` and `currency: str` accepts the nonsense pair (-5, 'bananas'). A `Money` type that rejects negative amounts and refuses to add USD to EUR moves that checking to the one place that can do it properly. Use an `Enum` for any closed set (sizes, statuses, currencies) so a typo becomes an error at import time instead of a silent wrong branch at 3 a.m."},
        { type: 'code', lang: 'python', caption: "values.py: Money is an immutable value object, Account is an entity that guards its invariant, errors are domain exceptions rather than HTTP codes.", source: r`from dataclasses import dataclass, FrozenInstanceError
from enum import Enum


class Currency(Enum):
    USD = "USD"
    EUR = "EUR"


@dataclass(frozen=True)
class Money:
    cents: int
    currency: Currency = Currency.USD

    def __post_init__(self):
        if self.cents < 0:
            raise ValueError("money cannot be negative")

    def plus(self, other: "Money") -> "Money":
        if other.currency is not self.currency:
            raise ValueError("currency mismatch")
        return Money(self.cents + other.cents, self.currency)


class InsufficientFunds(Exception):
    pass


class Account:
    def __init__(self, account_id: str, balance: Money):
        self.id = account_id
        self._balance = balance

    @property
    def balance(self) -> Money:
        return self._balance

    def withdraw(self, amount: Money) -> None:
        if amount.cents > self._balance.cents:
            raise InsufficientFunds(f"{self.id}: have {self._balance.cents}, need {amount.cents}")
        self._balance = Money(self._balance.cents - amount.cents, self._balance.currency)

    def __eq__(self, other):
        return isinstance(other, Account) and other.id == self.id

    def __hash__(self):
        return hash(self.id)


print("value equality:", Money(500) == Money(500))
try:
    Money(500).cents = 1
except FrozenInstanceError as e:
    print("frozen:", type(e).__name__)
for bad in (lambda: Money(-1), lambda: Money(5).plus(Money(5, Currency.EUR))):
    try:
        bad()
    except ValueError as e:
        print("rejected:", e)

a, b = Account("a1", Money(100)), Account("a1", Money(999))
print("entity equality by id:", a == b, len({a, b}))
try:
    a.withdraw(Money(150))
except InsufficientFunds as e:
    print("domain error:", e)
a.withdraw(Money(40))
print("balance now:", a.balance)` },
        { type: 'code', lang: 'bash', caption: "Run it.", source: r`python3 values.py` },
        { type: 'code', lang: 'text', caption: "Real output. Value equality, frozen assignment rejected, invalid values refused at construction, entity equality by id, and a domain error with context.", source: r`value equality: True
frozen: FrozenInstanceError
rejected: money cannot be negative
rejected: currency mismatch
entity equality by id: True 1
domain error: a1: have 100, need 150
balance now: Money(cents=60, currency=<Currency.USD: 'USD'>)` },
        {"type":"p","text":"Notice the exception. `InsufficientFunds` says what went wrong in domain language and carries the numbers. It does not know about HTTP. Whether it becomes a 409 response, a CLI message or a retry is a decision for the outer layer, and section 6 shows why that boundary matters. Notice too that `Money` keeps integer cents. Floating point money drifts, and the same lesson returns in the rate limiter lab with time."},
        {"type":"callout","tone":"warning","title":"Mutable defaults and shared state","text":"A frozen value object cannot be changed by anyone holding a reference, which is why you can hand it to ten threads without copying. A mutable list inside an entity is different: returning `self._items` directly lets callers change your state behind your back. Return a copy or a tuple, as the Frozen class does in the next section."},
      ],
    },
    {
      id: "solid",
      title: "SOLID as five questions about change",
      blocks: [
        {"type":"p","text":"SOLID is five principles collected by Robert C. Martin. Recited as rules they produce interfaces for everything and ten-file features. Used as questions about where change will land, they are some of the best design heuristics we have. Take each as a question you ask of a class, and a symptom that tells you the answer is no."},
        {"type":"table","caption":"The five principles as review questions.","head":["Principle","Question to ask","Symptom when violated"],"rows":[["Single responsibility","How many different reasons could force this class to change (pricing rules, email layout, storage format).","A change to the invoice PDF layout breaks the tax tests."],["Open/closed","When the variation I know is coming arrives (new carrier, new discount), do I add code or edit a growing conditional.","Every new case edits the same 60-line if/elif and its tests."],["Liskov substitution","Can a subtype stand in for its base type in every place the base type is accepted, without the caller noticing.","A subclass raises \"not supported\" from an inherited method."],["Interface segregation","Does each client depend only on the methods it actually calls.","A read-only report needs a fake with twelve methods, eleven of them unused."],["Dependency inversion","Does the high-level rule own the interface, with the slow detail (database, SDK) implementing it.","Business logic imports the Postgres driver and cannot run without it."]]},
        {"type":"p","text":"**Single responsibility** is the one people misread as 'one method per class'. The test is reasons to change, not size. A small class that mixes tax rules with email wording has two reasons. A larger class that does one cohesive thing, such as the parking lot's enter and leave operations, has one. **Open/closed** is about the variation points you can name today. Payment providers, shipping carriers and discount rules really do grow. A function with three stable branches does not need to be open to anything. Section 5 shows the strategy pattern as the usual way to get open/closed."},
        {"type":"p","text":"**Liskov substitution** is the principle most worth running to ground, because violations compile and pass type checks yet crash in production. The rule is behavioural: a subtype must honour the base type's contract. If callers of `MutableList` legitimately expect `add()` to work, a `ReadOnlyList` that inherits from it and raises on `add()` is a lie. The code below makes the crash concrete."},
        { type: 'code', lang: 'python', caption: "lsp.py: ReadOnlyList claims to be a MutableList but refuses the one thing a MutableList is for.", source: r`class MutableList:
    def __init__(self):
        self._items = []

    def add(self, x):
        self._items.append(x)

    def items(self):
        return list(self._items)


class ReadOnlyList(MutableList):
    def add(self, x):
        raise TypeError("read-only list")


def import_rows(target: MutableList, rows):
    for r in rows:
        target.add(r)


ok = MutableList()
import_rows(ok, [1, 2])
print("mutable:", ok.items())
try:
    import_rows(ReadOnlyList(), [1, 2])
except TypeError as e:
    print("LSP broken, caller crashed:", e)` },
        { type: 'code', lang: 'bash', caption: "Run it.", source: r`python3 lsp.py` },
        { type: 'code', lang: 'text', caption: "Real output. The base class works; the subtype crashes a caller that did nothing wrong.", source: r`mutable: [1, 2]
LSP broken, caller crashed: read-only list` },
        {"type":"p","text":"The cure is **interface segregation**: stop saying a read-only thing is a kind of writable thing. Define a narrow `Reader` and a narrow `Writer`, let each class implement the methods it really has, and let each consumer ask for only what it uses. In Python, `typing.Protocol` expresses this structurally: any class with a matching method satisfies the protocol, with no inheritance and no import of the interface by the implementer. That is also **dependency inversion** in miniature: the consumer owns the shape it needs. A type checker then does the verification at edit time. Here mypy 2.5.0 catches passing a read-only object where a writer is required."},
        { type: 'code', lang: 'python', caption: "segregated.py: two one-method protocols. Frozen has only items(); Buffer adds add(). fill() asks for a Writer, total() asks for a Reader.", source: r`from typing import Protocol


class Reader(Protocol):
    def items(self) -> list[int]: ...


class Writer(Protocol):
    def add(self, x: int) -> None: ...


class Frozen:
    def __init__(self, xs: list[int]):
        self._xs = list(xs)

    def items(self) -> list[int]:
        return list(self._xs)


class Buffer(Frozen):
    def add(self, x: int) -> None:
        self._xs.append(x)


def total(r: Reader) -> int:
    return sum(r.items())


def fill(w: Writer, xs: list[int]) -> None:
    for x in xs:
        w.add(x)


b = Buffer([1, 2])
fill(b, [3])
print(total(b), total(Frozen([5, 5])))
fill(Frozen([1]), [4])` },
        { type: 'code', lang: 'bash', caption: "Type-check it with mypy, then run it to see what the same mistake does without the checker.", source: r`python3 -m venv .venv && .venv/bin/pip install mypy
.venv/bin/mypy segregated.py
python3 segregated.py 2>&1 | tail -n 2` },
        { type: 'code', lang: 'text', caption: "Real output. mypy rejects the last line before it ever runs; running it anyway gives an AttributeError at the call site.", source: r`segregated.py:37: error: Argument 1 to "fill" has incompatible type "Frozen"; expected "Writer"  [arg-type]
Found 1 error in 1 file (checked 1 source file)` },
        { type: 'code', lang: 'text', caption: "Real output of the plain run (the first two print lines are omitted by tail).", source: r`    ^^^^^
AttributeError: 'Frozen' object has no attribute 'add'` },
        {"type":"p","text":"**Dependency inversion** gets confused with dependency injection. Inversion is about who owns the interface: the domain defines `PaymentGateway`, and the Stripe adapter implements it, so source-code dependencies point toward the domain. Injection is just one way to supply the implementation, usually through a constructor. You can inject without inverting (inject a concrete Stripe client) and the design stays coupled."},
        {"type":"callout","tone":"note","title":"When not to apply SOLID","text":"Do not add an interface for a pure function, or for a class with one stable implementation and no test that needs a fake. Wait for the second implementation or the first test that hurts. Refactoring to a seam is cheap in a typed language, and extracting too early gives you two files to read for one idea. The measure remains the cost of the next change."},
      ],
    },
    {
      id: "composition",
      title: "Composition over inheritance: fragile base classes and decorators",
      blocks: [
        {"type":"p","text":"Inheritance couples a subclass to the **implementation** of its parent, not just its interface. The parent's methods call each other, and the subclass overrides some of them, so it changes behaviour in ways the parent author never promised. This is the **fragile base class problem**. A change to how the parent works internally can break every subclass, and a subclass can break because of something the parent never documented."},
        {"type":"p","text":"The classic demonstration is a collection that counts additions. `add_all` in the parent is implemented by calling `add` in a loop. The subclass overrides both to count, and every item gets counted twice. Wrapping instead of inheriting removes the coupling: the wrapper owns a Bag, counts in one place and delegates."},
        { type: 'code', lang: 'python', caption: "composition.py (first half): the inherited counter and the wrapper counter side by side, then a stack of decorators around one Sender interface.", source: r`from typing import Protocol


class Bag:
    def __init__(self):
        self.items = []

    def add(self, x):
        self.items.append(x)

    def add_all(self, xs):
        for x in xs:
            self.add(x)


class CountingBagInherited(Bag):
    def __init__(self):
        super().__init__()
        self.added = 0

    def add(self, x):
        self.added += 1
        super().add(x)

    def add_all(self, xs):
        self.added += len(xs)
        super().add_all(xs)


class CountingBag:
    def __init__(self):
        self._bag = Bag()
        self.added = 0

    def add(self, x):
        self.added += 1
        self._bag.add(x)

    def add_all(self, xs):
        for x in xs:
            self.add(x)


for cls in (CountingBagInherited, CountingBag):
    one, many = cls(), cls()
    for x in "abc":
        one.add(x)
    many.add_all("abc")
    print(f"{cls.__name__:22} add x3 -> {one.added}, add_all of 3 -> {many.added}")


class Sender(Protocol):
    def send(self, to: str, body: str) -> None: ...


class FlakySender:
    def __init__(self, failures: int):
        self.failures = failures
        self.calls = 0

    def send(self, to: str, body: str) -> None:
        self.calls += 1
        if self.calls <= self.failures:
            raise ConnectionError(f"attempt {self.calls} failed")


class Logging:
    def __init__(self, inner: Sender, log: list[str]):
        self._inner, self._log = inner, log

    def send(self, to: str, body: str) -> None:
        try:
            self._inner.send(to, body)
            self._log.append("ok")
        except Exception as e:
            self._log.append(f"error: {e}")
            raise


class Retrying:
    def __init__(self, inner: Sender, attempts: int):
        self._inner, self._attempts = inner, attempts

    def send(self, to: str, body: str) -> None:
        last: Exception | None = None
        for _ in range(self._attempts):
            try:
                return self._inner.send(to, body)
            except Exception as e:
                last = e
        assert last is not None
        raise last


for attempts in (3, 2):
    log: list[str] = []
    flaky = FlakySender(failures=2)
    stack = Retrying(Logging(flaky, log), attempts)
    try:
        stack.send("ada", "hi")
        outcome = "delivered"
    except ConnectionError as e:
        outcome = f"gave up ({e})"
    print(f"attempts={attempts}: {outcome}; log={log}")` },
        { type: 'code', lang: 'bash', caption: "Run it.", source: r`python3 composition.py` },
        { type: 'code', lang: 'text', caption: "Real output. The inherited version reports 6 for three items added with add_all, the wrapper reports 3. The last two lines run the decorator stack: with three attempts the third send succeeds, with two it gives up, and the logging layer records every attempt either way.", source: r`CountingBagInherited   add x3 -> 3, add_all of 3 -> 6
CountingBag            add x3 -> 3, add_all of 3 -> 3
attempts=3: delivered; log=['error: attempt 1 failed', 'error: attempt 2 failed', 'ok']
attempts=2: gave up (attempt 2 failed); log=['error: attempt 1 failed', 'error: attempt 2 failed']` },
        {"type":"p","text":"The second half of that script is the pattern that replaces subclass explosion. Suppose you have email and SMS senders and want retries, logging and rate limiting. With inheritance you write `RetryingEmailSender`, `LoggingRetryingEmailSender`, `RateLimitedSmsSender`: N channels times M behaviours. With a **decorator**, each behaviour is one small class that implements the same interface as the thing it wraps and delegates to it. You assemble the stack at the composition root, `Retrying(Logging(SmsSender()))`, and reorder or drop layers per environment without touching a class. Order matters: retry outside logging records each attempt, logging outside retry records only the final result."},
        {"type":"p","text":"Each layer is testable on its own against a fake. The `FlakySender` in the script fails twice and then succeeds, which lets you prove the retry rule without sleeping or a network. The cost is more small objects and slightly longer stack traces when debugging, which is a fair price."},
        {"type":"callout","tone":"note","title":"When inheritance is the right call","text":"Use inheritance when a framework documents a base class designed for extension and your type is a genuine, fully substitutable specialisation (a custom exception, a framework view class, a test case). Do not use it merely to share a few helper methods; a function or a collaborator gives the reuse without the coupling."},
      ],
    },
    {
      id: "patterns",
      title: "Strategy, factory and observer: three patterns that earn their keep",
      blocks: [
        {"type":"p","text":"A design pattern is a named answer to a recurring variation problem. Learn them as answers, not as vocabulary: first feel the problem, then see the pattern remove it. Three cover most day-to-day work."},
        {"type":"p","text":"**Strategy** replaces a growing conditional with one small class per rule behind a narrow interface. A shipping function with a 60-line if/elif over carriers becomes a `ShippingStrategy` with a `cost()` method, and adding a carrier is a new class plus one registration. That is open/closed in practice. **Factory** (here a registry dictionary) is the separate concern of choosing which strategy to build from a config key. Keep selection apart from use, and make selection fail loudly: an unknown key must raise, because a silent fallback to a default price is a billing bug that nobody sees until a customer complains."},
        {"type":"p","text":"**Observer** lets a publisher announce an event without knowing who listens: order placed, then receipt, analytics and stock reactions subscribe. It decouples, and it has four classic failure modes. A handler that throws can stop the rest or fail the publisher. A handler that unsubscribes itself during dispatch shifts the list under the loop and skips the next listener. Synchronous handlers add latency to the caller. Long-lived publishers holding short-lived listeners leak memory (the lapsed listener problem). The script below shows the first two and the fix for each."},
        { type: 'code', lang: 'python', caption: "patterns.py: a registry that fails loudly versus a quiet default, and a naive emitter versus one that iterates a snapshot and isolates handler failures.", source: r`from typing import Callable, Protocol


class ShippingStrategy(Protocol):
    def cost(self, weight_kg: float) -> int: ...


class FlatRate:
    def cost(self, weight_kg: float) -> int:
        return 500


class ByWeight:
    def cost(self, weight_kg: float) -> int:
        return int(300 + 120 * weight_kg)


REGISTRY: dict[str, type[ShippingStrategy]] = {"flat": FlatRate, "weight": ByWeight}


def make_strategy_quiet(name: str) -> ShippingStrategy:
    return REGISTRY.get(name, FlatRate)()


def make_strategy(name: str) -> ShippingStrategy:
    try:
        return REGISTRY[name]()
    except KeyError:
        raise ValueError(f"unknown shipping strategy: {name!r}; known: {sorted(REGISTRY)}") from None


print("typo, quiet default :", make_strategy_quiet("wieght").cost(10.0))
print("typo, loud registry :", end=" ")
try:
    make_strategy("wieght")
except ValueError as e:
    print(e)
print("correct             :", make_strategy("weight").cost(10.0))


class NaiveEmitter:
    def __init__(self):
        self.handlers: list[Callable[[str], None]] = []

    def on(self, h):
        self.handlers.append(h)

    def off(self, h):
        self.handlers.remove(h)

    def emit(self, e):
        for h in self.handlers:
            h(e)


class SafeEmitter(NaiveEmitter):
    def emit(self, e):
        for h in list(self.handlers):
            try:
                h(e)
            except Exception as err:
                print("  handler failed:", err)


def demo(emitter):
    seen = []

    def once(e):
        seen.append("once")
        emitter.off(once)

    emitter.on(once)
    emitter.on(lambda e: seen.append("analytics"))
    emitter.on(lambda e: seen.append("receipt"))
    emitter.emit("order.placed")
    return seen


print("naive :", demo(NaiveEmitter()))
print("safe  :", demo(SafeEmitter()))

bus = SafeEmitter()
bus.on(lambda e: 1 / 0)
got = []
bus.on(lambda e: got.append(e))
bus.emit("order.placed")
print("second handler still ran:", got)` },
        { type: 'code', lang: 'bash', caption: "Run it.", source: r`python3 patterns.py` },
        { type: 'code', lang: 'text', caption: "Real output. The typo \"wieght\" silently bills 500 through the quiet default, and raises with the known keys through the registry. In the naive emitter the one-shot listener removes itself and the analytics handler is skipped; the snapshot version runs all three; a failing handler no longer stops the next one.", source: r`typo, quiet default : 500
typo, loud registry : unknown shipping strategy: 'wieght'; known: ['flat', 'weight']
correct             : 1500
naive : ['once', 'receipt']
safe  : ['once', 'analytics', 'receipt']
  handler failed: division by zero
second handler still ran: ['order.placed']` },
        {"type":"callout","tone":"practice","title":"What Node.js does","text":"The Node.js events documentation states that all listeners attached at the time of emitting are called in order, and that removeListener calls made while an emit is in progress do not remove them from that emit. That is the snapshot rule from the script above, written into a widely used library. The same page says listeners run synchronously, which is why a slow listener slows the code that called emit."},
        {"type":"callout","tone":"warning","title":"Observers are not durable","text":"An in-process observer dies with the process. If the receipt email must go out even when the service crashes right after the order commits, write an outbox row in the same transaction as the order and let a relay publish it to a queue consumed idempotently. Stock reservation belongs inside the transaction, not behind an observer."},
        {"type":"callout","tone":"note","title":"A conditional can be the right design","text":"Three tax regions that have not changed in five years are a short, tested conditional. Extract a strategy when a fourth region arrives or a rule becomes hard to test, not before."},
      ],
    },
    {
      id: "repository-hexagonal",
      title: "Repositories, dependency injection and the hexagonal layout",
      blocks: [
        {"type":"p","text":"A **repository** is an interface, owned by the domain or service layer, that stores and loads domain objects: `get(id)`, `save(account)`, `find_overdue(before)`. It speaks in entities, not rows. The Postgres version is an adapter that maps rows to entities. For tests you write a tiny in-memory fake. The service receives the repository through its constructor, which is **dependency injection**, and the concrete choice is made once, in the composition root near the program's entry point. Not in a service locator and not in a global."},
        {"type":"p","text":"Stretch that idea across a whole service and you get the **hexagonal** (ports and adapters) or clean layout. The rule is that source-code dependencies point inward. The domain imports nothing from the web framework, the ORM or the cloud SDK. An application layer of use cases orchestrates the domain and declares **ports**, the interfaces for what it needs. Adapters sit outside: inbound ones (HTTP routes, CLI) call use cases, outbound ones (database, queue) implement ports. What you buy is that rules and use cases run as plain unit tests, and swapping SQS for Kafka touches one adapter."},
        { type: 'code', lang: 'text', caption: "One workable layout, and the one used for the code below.", source: r`hex/
  domain/        entities, value objects, domain errors (no framework or IO imports)
  app/           use cases and ports (Protocols)
  adapters/      memory.py now; later db/ and api/ (FastAPI routes, SQLAlchemy repos)
  check_imports.py   fails the build if an inner layer imports an outer one
  test_withdraw.py` },
        { type: 'code', lang: 'python', caption: "domain/account.py: an entity with a rule and a domain error, no imports beyond the standard library.", source: r`from dataclasses import dataclass


class InsufficientFunds(Exception):
    pass


@dataclass
class Account:
    id: str
    balance: int

    def withdraw(self, amount: int) -> None:
        if amount > self.balance:
            raise InsufficientFunds(f"{self.id}: balance {self.balance}, requested {amount}")
        self.balance -= amount` },
        { type: 'code', lang: 'python', caption: "app/withdraw.py: the use case and the port it needs.", source: r`from typing import Protocol

from domain.account import Account


class AccountRepository(Protocol):
    def get(self, account_id: str) -> Account: ...
    def save(self, account: Account) -> None: ...


class Withdraw:
    def __init__(self, accounts: AccountRepository):
        self._accounts = accounts

    def execute(self, account_id: str, amount: int) -> Account:
        account = self._accounts.get(account_id)
        account.withdraw(amount)
        self._accounts.save(account)
        return account` },
        { type: 'code', lang: 'python', caption: "adapters/memory.py: an in-memory fake that behaves like the real repository (it copies on read and write, as a database would).", source: r`from domain.account import Account


class InMemoryAccounts:
    def __init__(self, rows: dict[str, Account]):
        self.rows = rows
        self.saves = 0

    def get(self, account_id: str) -> Account:
        a = self.rows[account_id]
        return Account(a.id, a.balance)

    def save(self, account: Account) -> None:
        self.saves += 1
        self.rows[account.id] = Account(account.id, account.balance)` },
        { type: 'code', lang: 'python', caption: "test_withdraw.py: tests of orchestration with no database, including the rule that a failed withdrawal saves nothing.", source: r`import unittest

from adapters.memory import InMemoryAccounts
from app.withdraw import Withdraw
from domain.account import Account, InsufficientFunds


class WithdrawTest(unittest.TestCase):
    def test_success_saves_new_balance(self):
        repo = InMemoryAccounts({"a1": Account("a1", 100)})
        Withdraw(repo).execute("a1", 30)
        self.assertEqual(repo.rows["a1"].balance, 70)

    def test_failure_saves_nothing(self):
        repo = InMemoryAccounts({"a1": Account("a1", 50)})
        with self.assertRaises(InsufficientFunds):
            Withdraw(repo).execute("a1", 80)
        self.assertEqual((repo.rows["a1"].balance, repo.saves), (50, 0))


if __name__ == "__main__":
    unittest.main()` },
        { type: 'code', lang: 'bash', caption: "Run the tests from the hex directory.", source: r`python3 -m unittest -v` },
        { type: 'code', lang: 'text', caption: "Real output.", source: r`test_failure_saves_nothing (test_withdraw.WithdrawTest.test_failure_saves_nothing) ... ok
test_success_saves_new_balance (test_withdraw.WithdrawTest.test_success_saves_new_balance) ... ok

----------------------------------------------------------------------
Ran 2 tests in 0.000s

OK` },
        {"type":"p","text":"A layout rule that nobody checks decays. The 25-line script below walks the syntax tree of every file in `domain/` and `app/` and fails if an inner layer imports an outer one or an IO library. Teams use import-linter or lint rules for the same job. Here it passes, then fails after someone adds a SQLAlchemy import to the entity."},
        { type: 'code', lang: 'python', caption: "check_imports.py: the dependency rule as an executable check.", source: r`import ast
import pathlib
import sys

IO_MODULES = {"sqlite3", "socket", "http", "urllib", "smtplib", "subprocess", "requests", "fastapi", "sqlalchemy", "boto3"}
INNER_MAY_NOT_IMPORT = {"domain": {"app", "adapters"} | IO_MODULES, "app": {"adapters"} | IO_MODULES}

bad = []
for layer, banned in INNER_MAY_NOT_IMPORT.items():
    for path in pathlib.Path(layer).rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text())):
            names = []
            if isinstance(node, ast.Import):
                names = [a.name for a in node.names]
            elif isinstance(node, ast.ImportFrom) and node.module:
                names = [node.module]
            for name in names:
                if name.split(".")[0] in banned:
                    bad.append(f"{path}:{node.lineno} imports {name}")
print("\n".join(bad) or "layering ok")
sys.exit(1 if bad else 0)` },
        { type: 'code', lang: 'bash', caption: "Run it clean, then add a forbidden import to the domain and run it again.", source: r`python3 check_imports.py
sed -i.bak '1i from sqlalchemy import Column' domain/account.py
python3 check_imports.py; echo "exit=$?"
mv domain/account.py.bak domain/account.py` },
        { type: 'code', lang: 'text', caption: "Real output of the failing run: the domain file and line are named and the exit code is 1, so CI would fail the build.", source: r`domain/account.py:1 imports sqlalchemy
exit=1` },
        {"type":"p","text":"One classic injection bug looks like dependency injection and is not. A constructor default such as `repo=PostgresInvoices(URL)` is evaluated once, when the function is defined, which is import time. Importing the module opens the connection, and every service shares one instance."},
        { type: 'code', lang: 'python', caption: "default_arg.py: a constructor that looks injectable.", source: r`class PostgresInvoices:
    def __init__(self, url: str):
        print(f"  opening connection to {url}")
        self.url = url


class InvoiceService:
    def __init__(self, repo=PostgresInvoices("postgres://prod/invoices")):
        self._repo = repo


print("module imported; building two services")
a, b = InvoiceService(), InvoiceService()
print("same repo shared:", a._repo is b._repo)` },
        { type: 'code', lang: 'bash', caption: "Run it and read the order of the lines.", source: r`python3 default_arg.py` },
        { type: 'code', lang: 'text', caption: "Real output. The connection opens before the first print, so merely importing the module has the side effect, and both services share the same repository.", source: r`  opening connection to postgres://prod/invoices
module imported; building two services
same repo shared: True` },
        {"type":"callout","tone":"practice","title":"The source of the idea","text":"Alistair Cockburn, who named the pattern, states its intent as letting an application be driven equally by users, programs, automated tests or batch scripts, and be developed and tested in isolation from its eventual runtime devices and databases. He defines a port as a purposeful conversation and an adapter as the piece that converts the port's API to the signals a specific device needs. A test double that stands in for the database is, in his own examples, an adapter like any other."},
        {"type":"callout","tone":"note","title":"Cost and scale","text":"More files, and mapping between API models, domain entities and rows. For a CRUD endpoint with no real rules, skip the repository. Add layers as the domain logic becomes non-trivial, and keep the import check from day one because it is cheap."},
      ],
    },
    {
      id: "state-machines",
      title: "State machines for orders and vending machines",
      blocks: [
        {"type":"p","text":"Anything with a lifecycle is a state machine whether or not you draw it: an order that is placed, paid, shipped, delivered, cancelled or refunded; a ticket; a connection. The design question is where the transition rules live. Scatter them across handlers (`if order.status == 'paid'` in six places) and the lifecycle exists only in the readers' heads. Put them in one **transition table**, a map from each state to the set of states it may move to, with one guarded `transition()` function. Ten lines then describe the whole lifecycle, and a test can assert the table."},
        {"type":"p","text":"Use the **State pattern**, one class per state, only when behaviour differs by state and not just legality. A vending machine is the textbook case: inserting a coin, pressing select and cancelling each do different things in the idle and has-money states. For an order, only legality varies, so a class per state is ceremony."},
        {"type":"p","text":"Two production details separate toy machines from real ones. First, concurrency: two requests can try to move the same order. Make the transition a conditional write, `UPDATE ... SET status = 'shipped' WHERE id = ? AND status = 'paid'`, and treat zero changed rows as a lost race. Second, webhooks are delivered more than once. Receiving 'paid' for an order that is already paid must be a no-op that returns success. An error makes the provider retry forever."},
        { type: 'code', lang: 'python', caption: "orders.py: transition table, guarded transition, idempotent repeat, conditional update against SQLite in memory.", source: r`import sqlite3

ALLOWED = {
    "placed": {"paid", "cancelled"},
    "paid": {"shipped", "refunded"},
    "shipped": {"delivered"},
    "delivered": set(),
    "cancelled": set(),
    "refunded": set(),
}


class IllegalTransition(Exception):
    pass


def transition(db: sqlite3.Connection, order_id: int, new: str) -> str:
    (current,) = db.execute("SELECT status FROM orders WHERE id = ?", (order_id,)).fetchone()
    if new == current:
        return "noop"
    if new not in ALLOWED[current]:
        raise IllegalTransition(f"{current} -> {new}")
    cur = db.execute("UPDATE orders SET status = ? WHERE id = ? AND status = ?", (new, order_id, current))
    return "applied" if cur.rowcount == 1 else "lost race"


db = sqlite3.connect(":memory:", isolation_level=None)
db.execute("CREATE TABLE orders (id INTEGER PRIMARY KEY, status TEXT)")
db.execute("INSERT INTO orders VALUES (1, 'placed')")

print("paid       ->", transition(db, 1, "paid"))
print("paid again ->", transition(db, 1, "paid"), "(duplicate webhook)")
print("shipped    ->", transition(db, 1, "shipped"))
for bad in ("placed", "refunded"):
    try:
        transition(db, 1, bad)
    except IllegalTransition as e:
        print("illegal    ->", e)
print("delivered  ->", transition(db, 1, "delivered"))
try:
    transition(db, 1, "refunded")
except IllegalTransition as e:
    print("terminal   ->", e)

# a stale writer: it read 'shipped' earlier, someone else already moved the row on
cur = db.execute("UPDATE orders SET status = 'cancelled' WHERE id = 1 AND status = 'placed'")
print("stale conditional update, rows changed:", cur.rowcount)` },
        { type: 'code', lang: 'bash', caption: "Run it.", source: r`python3 orders.py` },
        { type: 'code', lang: 'text', caption: "Real output. The duplicate paid event is a no-op, illegal moves raise a domain error naming both states, terminal states raise the same error instead of a KeyError, and a stale conditional update changes zero rows.", source: r`paid       -> applied
paid again -> noop (duplicate webhook)
shipped    -> applied
illegal    -> shipped -> placed
illegal    -> shipped -> refunded
delivered  -> applied
terminal   -> delivered -> refunded
stale conditional update, rows changed: 0` },
        { type: 'code', lang: 'python', caption: "vending.py: the State pattern, where each state decides what insert, select and cancel mean.", source: r`class VendingMachine:
    def __init__(self, price: int):
        self.price = price
        self.credit = 0
        self.state: State = Idle()

    def insert(self, cents: int) -> str:
        return self.state.insert(self, cents)

    def select(self) -> str:
        return self.state.select(self)

    def cancel(self) -> str:
        return self.state.cancel(self)


class State:
    def insert(self, m: VendingMachine, cents: int) -> str:
        raise NotImplementedError

    def select(self, m: VendingMachine) -> str:
        raise NotImplementedError

    def cancel(self, m: VendingMachine) -> str:
        raise NotImplementedError


class Idle(State):
    def insert(self, m, cents):
        m.credit += cents
        m.state = HasMoney()
        return f"credit {m.credit}"

    def select(self, m):
        return "insert money first"

    def cancel(self, m):
        return "nothing to cancel"


class HasMoney(State):
    def insert(self, m, cents):
        m.credit += cents
        return f"credit {m.credit}"

    def select(self, m):
        if m.credit < m.price:
            return f"need {m.price - m.credit} more"
        change = m.credit - m.price
        m.credit = 0
        m.state = Idle()
        return f"dispensed, change {change}"

    def cancel(self, m):
        refund, m.credit = m.credit, 0
        m.state = Idle()
        return f"refunded {refund}"


m = VendingMachine(price=150)
for action in (m.select, lambda: m.insert(100), m.select, lambda: m.insert(100), m.select, m.cancel):
    print(f"{type(m.state).__name__:9}", action())` },
        { type: 'code', lang: 'bash', caption: "Run it.", source: r`python3 vending.py` },
        { type: 'code', lang: 'text', caption: "Real output. The first column is the state before the action. Selecting with too little credit stays in HasMoney; the successful select returns to Idle and computes change as 200 - 150 = 50.", source: r`Idle      insert money first
Idle      credit 100
HasMoney  need 50 more
HasMoney  credit 200
HasMoney  dispensed, change 50
Idle      nothing to cancel` },
        {"type":"callout","tone":"example","title":"Worked example: why the table lists terminal states","text":"A table written as {placed, paid, shipped} without the terminal states looks complete. Then transition() on a delivered order does ALLOWED[order.status] and raises KeyError, which surfaces as a 500 instead of a clean domain error. Listing delivered, cancelled and refunded with empty sets makes every illegal move the same error. In the script above the move delivered to refunded raises IllegalTransition for exactly this reason."},
      ],
    },
    {
      id: "concurrency",
      title: "Shared mutable state: check-then-act, locks and where the truth lives",
      blocks: [
        {"type":"p","text":"Design for concurrency in this order of preference. First avoid shared mutable state. Then share only immutable data (frozen value objects, stateless strategies). Then confine mutation to one owner, such as a single thread draining a queue. Only then lock. Locks work, but each one is a place a later change can deadlock or forget."},
        {"type":"p","text":"The bug you will actually meet is **check-then-act**: read the stock, decide there is enough, decrement. If another thread runs between the read and the write, both pass the check and you oversell. A lock fixes it only if the check and the update sit in the same critical section. A lock around the read and a separate lock around the write is the same bug with extra steps. The script forces the bad interleaving deterministically with a barrier, so the output does not depend on luck."},
        { type: 'code', lang: 'python', caption: "race.py: a racy inventory whose two threads meet at a barrier between the check and the write, a correct locked inventory, and a 5000-thread run.", source: r`import threading


class RacyInventory:
    def __init__(self, stock: int, barrier: threading.Barrier | None = None):
        self.stock = stock
        self._barrier = barrier

    def reserve(self, qty: int) -> bool:
        available = self.stock
        if available < qty:
            return False
        if self._barrier:
            self._barrier.wait()
        self.stock = available - qty
        return True


class LockedInventory:
    def __init__(self, stock: int):
        self.stock = stock
        self._lock = threading.Lock()

    def reserve(self, qty: int) -> bool:
        with self._lock:
            if self.stock < qty:
                return False
            self.stock -= qty
            return True


def hammer(inv, workers: int) -> list[bool]:
    results: list[bool] = []
    threads = [threading.Thread(target=lambda: results.append(inv.reserve(1))) for _ in range(workers)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return results


racy = RacyInventory(stock=1, barrier=threading.Barrier(2))
won = hammer(racy, workers=2)
print(f"racy:   stock=1, reservations granted={sum(won)}, stock left={racy.stock}")

locked = LockedInventory(stock=1)
won = hammer(locked, workers=2)
print(f"locked: stock=1, reservations granted={sum(won)}, stock left={locked.stock}")

big = LockedInventory(stock=1000)
won = hammer(big, workers=5000)
print(f"locked: stock=1000, 5000 threads, granted={sum(won)}, stock left={big.stock}")` },
        { type: 'code', lang: 'bash', caption: "Run it.", source: r`python3 race.py` },
        { type: 'code', lang: 'text', caption: "Real output. With stock 1, the racy version grants 2 reservations and leaves stock at 0; the locked version grants 1. The third line is the stress test you should always write: many threads, then assert the invariant.", source: r`racy:   stock=1, reservations granted=2, stock left=0
locked: stock=1, reservations granted=1, stock left=0
locked: stock=1000, 5000 threads, granted=1000, stock left=0` },
        {"type":"p","text":"Python's global interpreter lock does not rescue you. It serialises bytecode, but a thread switch can happen between bytecodes, and `counter.n += 1` on an attribute is a load, an add and a store. The disassembly makes the window visible."},
        { type: 'code', lang: 'python', caption: "bytecode.py: what += compiles to.", source: r`import dis
import sys


class Counter:
    n = 0


def bump(c: Counter) -> None:
    c.n += 1


print(sys.version.split()[0])
dis.dis(bump)` },
        { type: 'code', lang: 'bash', caption: "Run it.", source: r`python3 bytecode.py` },
        { type: 'code', lang: 'text', caption: "Real output on CPython 3.12.2. LOAD_ATTR, BINARY_OP and STORE_ATTR are separate instructions, so another thread can run between the read and the write. Instruction numbering differs between Python versions.", source: r`3.12.2
  9           0 RESUME                   0

 10           2 LOAD_FAST                0 (c)
              4 COPY                     1
              6 LOAD_ATTR                0 (n)
             26 LOAD_CONST               1 (1)
             28 BINARY_OP               13 (+=)
             32 SWAP                     2
             34 STORE_ATTR               0 (n)
             44 RETURN_CONST             0 (None)` },
        { type: 'code', lang: 'python', caption: "lost_update.py: eight threads, 100,000 increments each, with the switch interval set very small.", source: r`import sys
import threading

sys.setswitchinterval(1e-6)


class Counter:
    n = 0


def work(c: Counter, times: int) -> None:
    for _ in range(times):
        c.n += 1


c = Counter()
threads = [threading.Thread(target=work, args=(c, 100_000)) for _ in range(8)]
for t in threads:
    t.start()
for t in threads:
    t.join()
print("expected 800000, got", c.n)` },
        { type: 'code', lang: 'bash', caption: "Run it a few times.", source: r`for i in 1 2 3; do python3 lost_update.py; done` },
        { type: 'code', lang: 'text', caption: "Real output on CPython 3.12.2: no lost updates appeared in three runs, which does not make the code safe. CPython only checks for a thread switch at certain instructions, so this window is rare on this version. Other versions, builds and platforms behave differently, and free-threaded builds make explicit locking more important, not less.", source: r`expected 800000, got 800000
expected 800000, got 800000
expected 800000, got 800000` },
        {"type":"callout","tone":"warning","title":"Absence of a failure is not evidence","text":"A race you cannot reproduce still exists. Do not accept 'it passed' for concurrent code unless the test forces the interleaving, as the barrier does, or hammers the invariant at a scale where the window is hit."},
        {"type":"p","text":"Everything above protects one process. A web service runs many instances, each with its own memory, so an in-process lock protects nothing across them. The source of truth must then be the database, and the invariant must be enforced by one atomic statement. Seat booking is the clean example. Selecting a seat is a conditional update: `UPDATE seats SET status='held', held_by=?, held_until=? WHERE show_id=? AND seat_id=? AND (status='free' OR held_until < now)`. Check the affected row count. One means the seat is yours, zero means someone got there first. There is no read followed by a write, so there is nothing to interleave. Expiry is lazy, built into the predicate, so a stale hold is simply claimable and no cron job has to release seats. Lab 4 builds this."},
        {"type":"callout","tone":"example","title":"Worked example: holding several seats","text":"Two users each want seats A1 and A3. User one takes A1 then A3, user two takes A3 then A1: each holds one and waits for the other, which is a deadlock, or in a non-blocking design each leaves the other half-held. The fix is a canonical order plus all-or-nothing. Sort the seat ids, hold them inside one transaction, and roll back if any fails. With the order A1, A3 for both users, whoever gets A1 first proceeds and the other fails cleanly on A1."},
      ],
    },
    {
      id: "dispatch",
      title: "Dispatch and scheduling: heaps, condition variables, SCAN and a single writer",
      blocks: [
        {"type":"p","text":"A **job scheduler** that runs a callable at a future time is a min-heap keyed by run time. The soonest job is always at the top, and inserting costs O(log n). A dispatcher thread should not poll. It waits on a **condition variable** with a timeout equal to the time until the top job is due, and a producer that adds an earlier job notifies the condition so the dispatcher recomputes. Due jobs go to a bounded worker pool, not run inline, otherwise one slow job delays everything behind it."},
        {"type":"p","text":"Three details decide whether it survives production. Heap entries need a **tiebreaker**, because two jobs with the same timestamp make the tuple comparison fall through to comparing the callables, which are not orderable. A monotonically increasing sequence number also gives first-in, first-out among equal times. Cancellation should be **lazy**: mark the job cancelled and skip it when popped, since removing from the middle of a heap is O(n). Recurring jobs should be rescheduled from the scheduled time, not the completion time, or they drift."},
        { type: 'code', lang: 'python', caption: "tiebreak.py: the TypeError, the sequence-number fix, and the ceiling of an exponential backoff capped at 60 seconds.", source: r`import heapq
import itertools

heap: list = []
heapq.heappush(heap, (10.0, lambda: "first"))
try:
    heapq.heappush(heap, (10.0, lambda: "second"))
except TypeError as e:
    print("without tiebreaker:", e)

heap, seq = [], itertools.count()
for name in ("first", "second", "third"):
    heapq.heappush(heap, (10.0, next(seq), name))
print("with sequence number:", [heapq.heappop(heap)[2] for _ in range(3)])


def backoff(attempt: int, base: float = 1.0, cap: float = 60.0) -> float:
    return min(cap, base * 2**attempt)


print("backoff ceilings:", [backoff(n) for n in range(8)])` },
        { type: 'code', lang: 'bash', caption: "Run it.", source: r`python3 tiebreak.py` },
        { type: 'code', lang: 'text', caption: "Real output. Without a tiebreaker the second push raises TypeError. With the counter, equal times pop in insertion order. The backoff ceilings are base * 2^attempt capped at 60: 1, 2, 4, 8, 16, 32, then 60 because 64 exceeds the cap. In production add random jitter below each ceiling so a fleet of retrying clients does not synchronise.", source: r`without tiebreaker: '<' not supported between instances of 'function' and 'function'
with sequence number: ['first', 'second', 'third']
backoff ceilings: [1.0, 2.0, 4.0, 8.0, 16.0, 32.0, 60.0, 60.0]` },
        { type: 'code', lang: 'python', caption: "scheduler.py: heap, condition variable, thread pool, lazy cancellation.", source: r`import heapq
import itertools
import threading
import time
from concurrent.futures import ThreadPoolExecutor


class Scheduler:
    def __init__(self, pool, clock=time.monotonic):
        self._heap: list = []
        self._seq = itertools.count()
        self._cv = threading.Condition()
        self._pool = pool
        self._clock = clock
        self._stopped = False
        self._cancelled: set[int] = set()

    def schedule(self, run_at: float, fn) -> int:
        with self._cv:
            job_id = next(self._seq)
            heapq.heappush(self._heap, (run_at, job_id, fn))
            self._cv.notify()
            return job_id

    def cancel(self, job_id: int) -> None:
        with self._cv:
            self._cancelled.add(job_id)

    def stop(self) -> None:
        with self._cv:
            self._stopped = True
            self._cv.notify()

    def run(self) -> None:
        with self._cv:
            while not self._stopped:
                if not self._heap:
                    self._cv.wait()
                    continue
                run_at, job_id, fn = self._heap[0]
                delay = run_at - self._clock()
                if delay > 0:
                    self._cv.wait(timeout=delay)
                    continue
                heapq.heappop(self._heap)
                if job_id in self._cancelled:
                    continue
                self._pool.submit(fn)


if __name__ == "__main__":
    ran: list[str] = []
    pool = ThreadPoolExecutor(max_workers=2)
    s = Scheduler(pool)
    t = threading.Thread(target=s.run)
    t.start()

    now = time.monotonic()
    s.schedule(now + 0.30, lambda: ran.append("c (+0.30s)"))
    s.schedule(now + 0.10, lambda: ran.append("a (+0.10s)"))
    doomed = s.schedule(now + 0.15, lambda: ran.append("cancelled job"))
    s.schedule(now + 0.20, lambda: ran.append("b1 (+0.20s)"))
    s.schedule(now + 0.20, lambda: ran.append("b2 (+0.20s)"))
    s.cancel(doomed)

    time.sleep(0.5)
    s.stop()
    t.join()
    pool.shutdown()
    print(ran)` },
        { type: 'code', lang: 'bash', caption: "Run it. Jobs are inserted out of order, one earlier job is added while the dispatcher sleeps, and one is cancelled.", source: r`python3 scheduler.py` },
        { type: 'code', lang: 'text', caption: "Real output. Execution order follows due time, not insertion order, the two jobs due at the same instant keep their insertion order, and the cancelled job never runs. Timings are real-clock sleeps of 0.1 to 0.3 seconds; on a heavily loaded machine adjacent jobs could in principle swap.", source: r`['a (+0.10s)', 'b1 (+0.20s)', 'b2 (+0.20s)', 'c (+0.30s)']` },
        {"type":"callout","tone":"practice","title":"The standard library documents the same trick","text":"The Python heapq documentation lists exactly these problems for priority queues: tuple comparison breaks when priorities tie and tasks are not comparable, and removing a pending task would break the heap invariant. Its recipe stores [priority, count, task] with an entry counter as tie-breaker and removes by marking the entry as removed and skipping it on pop. The scheduler above is that recipe plus a condition variable."},
        {"type":"p","text":"If the scheduler persists jobs, assume **at-least-once** execution. The process can die after the job ran and before it was marked done, so on restart it runs again. Exactly-once side effects are not achievable across a crash; exactly-once effect is, through idempotency: an idempotency key derived from the job id and scheduled time, with a unique constraint on the outcome. To let several scheduler instances share a table, claim rows with a lease (a locked_until timestamp) and `FOR UPDATE SKIP LOCKED`. If a worker dies the lease expires and another picks the job up."},
        { type: 'code', lang: 'text', caption: "Claim up to ten due jobs with a 30-second lease. Not run against a database in this guide; check it on a local Postgres before relying on it.", source: r`UPDATE jobs
SET locked_until = now() + interval '30 seconds', attempts = attempts + 1
WHERE id IN (
  SELECT id FROM jobs
  WHERE run_at <= now() AND status = 'pending'
    AND (locked_until IS NULL OR locked_until < now())
  ORDER BY run_at
  LIMIT 10
  FOR UPDATE SKIP LOCKED
)
RETURNING id, payload;` },
        {"type":"callout","tone":"practice","title":"What PostgreSQL says about SKIP LOCKED","text":"The PostgreSQL SELECT documentation says that with SKIP LOCKED any selected rows that cannot be immediately locked are skipped, that this gives an inconsistent view of the data and is not suitable for general-purpose work, but can be used to avoid lock contention with multiple consumers accessing a queue-like table. That is exactly the scheduler claim use case, and also the warning: do not use it for reports."},
        {"type":"p","text":"An **elevator bank** adds two ideas. Inside each car the stop order should follow **SCAN**, the elevator algorithm from disk scheduling: keep moving in the current direction serving stops, reverse only when none remain ahead. Nearest-first looks efficient and starves far floors, because new requests near the car keep winning. The simulation below puts a stop on floor 20, then adds one stop just behind the car at every tick."},
        { type: 'code', lang: 'python', caption: "elevator.py: nearest-first versus SCAN under an adversarial stream of requests.", source: r`def nearest_first(floor: int, stops: set[int], direction: int) -> int | None:
    return min(stops, key=lambda f: abs(f - floor)) if stops else None


def scan(floor: int, stops: set[int], direction: int) -> int | None:
    ahead = [f for f in stops if (f - floor) * direction > 0]
    pool = ahead or list(stops)
    return min(pool, key=lambda f: abs(f - floor)) if pool else None


def simulate(policy, start: int = 5, far: int = 20, ticks: int = 30) -> tuple[int, list[int]]:
    floor, direction, stops, trail = start, 1, {far}, []
    for t in range(ticks):
        if floor > 0:
            stops.add(floor - 1)
        target = policy(floor, stops, direction)
        if target is None:
            break
        if target != floor:
            direction = 1 if target > floor else -1
            floor += direction
        stops.discard(floor)
        trail.append(floor)
        if far not in stops:
            return t + 1, trail
    return -1, trail


for name, policy in (("nearest-first", nearest_first), ("scan", scan)):
    ticks, trail = simulate(policy)
    verdict = f"reached floor 20 after {ticks} ticks" if ticks > 0 else "never reached floor 20 in 30 ticks"
    print(f"{name:14} {verdict}; last floors {trail[-6:]}")` },
        { type: 'code', lang: 'bash', caption: "Run it.", source: r`python3 elevator.py` },
        { type: 'code', lang: 'text', caption: "Real output. Nearest-first shuttles between floors 0 and 1 forever and never reaches floor 20. SCAN keeps its direction and arrives in 15 ticks: it starts at 5, and 20 - 5 = 15 floors at one floor per tick.", source: r`nearest-first  never reached floor 20 in 30 ticks; last floors [0, 1, 0, 1, 0, 1]
scan           reached floor 20 after 15 ticks; last floors [15, 16, 17, 18, 19, 20]` },
        {"type":"p","text":"The second idea is **single-writer confinement**. A hall call compares several cars, so locking each car separately needs a lock order to avoid deadlock. Instead, any thread submits events to a queue, and one controller thread owns all mutable car state and applies events and clock ticks one at a time. Transitions are sequential, easy to reason about and easy to replay in a test. Throughput is not the constraint in this domain, correctness is. Choose partitioned locks when units of work are independent and heavy, for example one lock per parking floor or per rate-limit bucket."},
        { type: 'code', lang: 'python', caption: "bank.py: cars as small state machines, a cost function for dispatch, and a controller loop fed by a thread-safe queue.", source: r`import queue
import threading


class Car:
    def __init__(self, name: str, floor: int = 0):
        self.name, self.floor, self.direction = name, floor, 0
        self.stops: set[int] = set()

    def cost(self, floor: int, direction: int) -> int:
        distance = abs(self.floor - floor)
        if self.direction == 0 or ((floor - self.floor) * self.direction > 0 and direction == self.direction):
            return distance
        return distance + 20

    def step(self) -> None:
        if self.floor in self.stops:
            self.stops.discard(self.floor)
            return
        if not self.stops:
            self.direction = 0
            return
        ahead = [f for f in self.stops if (f - self.floor) * (self.direction or 1) > 0]
        if not ahead:
            self.direction = -(self.direction or 1)
        elif self.direction == 0:
            self.direction = 1
        self.floor += self.direction


class Controller:
    def __init__(self, cars):
        self.events: queue.Queue = queue.Queue()
        self.cars = cars
        self.log: list[str] = []

    def submit(self, event) -> None:
        self.events.put(event)

    def run(self) -> None:
        while True:
            event = self.events.get()
            if event is None:
                return
            floor, direction = event
            car = min(self.cars, key=lambda c: c.cost(floor, direction))
            car.stops.add(floor)
            self.log.append(f"call({floor},{'up' if direction > 0 else 'down'}) -> {car.name}")
            for c in self.cars:
                c.step()


cars = [Car("A", 0), Car("B", 10), Car("C", 19)]
ctl = Controller(cars)
runner = threading.Thread(target=ctl.run)
runner.start()
for call in [(8, 1), (3, -1), (18, -1)]:
    ctl.submit(call)
ctl.submit(None)
runner.join()
print("\n".join(ctl.log))
print({c.name: c.floor for c in cars})` },
        { type: 'code', lang: 'bash', caption: "Run it.", source: r`python3 bank.py` },
        { type: 'code', lang: 'text', caption: "Real output. Three hall calls are assigned by cost: the nearest idle car wins, and a car heading the wrong way pays a 20-point penalty.", source: r`call(8,up) -> B
call(3,down) -> A
call(18,down) -> C
{'A': 2, 'B': 8, 'C': 18}` },
      ],
    },
    {
      id: "modelling-classics",
      title: "Modelling a classic problem: parking lot, library, cache and rate limiter",
      blocks: [
        {"type":"p","text":"LLD rounds and real tickets share a method. Clarify scope before drawing anything: which vehicle types, whether spots are reserved, how fees work, whether two gates act at once. Then list the nouns, and decide for each whether it is an entity, a value object or just a field. Then find the **variation points** (allocation of spots, pricing, fines) and give each a strategy interface. Then find the shared mutable state and decide who owns it and how it is protected. Last, keep IO out: inject the clock, put persistence behind a repository."},
        {"type":"p","text":"Model by behaviour, not by label. A parking lot does not need Car, Truck and Bike subclasses if they only differ by size. A `Vehicle` with a size is enough, and subclasses would add a place for bugs. Money is integer cents with an explicit rounding rule. A ticket is immutable. Find-and-occupy for a spot is one critical section, otherwise two gates take the same spot. Lab 3 builds this."},
        {"type":"p","text":"A library system has the same shape with different nouns. A **book** is a title; a **copy** is the physical item with a barcode, and only copies are lent. A **loan** ties a copy to a member with a due date. The fine rule is a strategy, because libraries really do change it."},
        { type: 'code', lang: 'python', caption: "library.py: books versus copies, an immutable loan, and a fine policy behind an interface.", source: r`from dataclasses import dataclass
from datetime import date, timedelta
from typing import Protocol


@dataclass(frozen=True)
class Book:
    isbn: str
    title: str


@dataclass(frozen=True)
class Copy:
    barcode: str
    book: Book


@dataclass(frozen=True)
class Loan:
    copy: Copy
    member_id: str
    due: date


class FinePolicy(Protocol):
    def fine_cents(self, due: date, returned: date) -> int: ...


class PerDayFine:
    def __init__(self, cents_per_day: int, cap_cents: int):
        self._per_day, self._cap = cents_per_day, cap_cents

    def fine_cents(self, due: date, returned: date) -> int:
        late_days = max((returned - due).days, 0)
        return min(late_days * self._per_day, self._cap)


class Library:
    LOAN_DAYS = 21

    def __init__(self, copies: list[Copy], fines: FinePolicy):
        self._available = {c.barcode: c for c in copies}
        self._loans: dict[str, Loan] = {}
        self._fines = fines

    def lend(self, barcode: str, member_id: str, today: date) -> Loan:
        copy = self._available.pop(barcode)
        loan = Loan(copy, member_id, today + timedelta(days=self.LOAN_DAYS))
        self._loans[barcode] = loan
        return loan

    def give_back(self, barcode: str, today: date) -> int:
        loan = self._loans.pop(barcode)
        self._available[barcode] = loan.copy
        return self._fines.fine_cents(loan.due, today)


dune = Book("978-0-441-17271-9", "Dune")
lib = Library([Copy("C1", dune), Copy("C2", dune)], PerDayFine(cents_per_day=25, cap_cents=1000))
loan = lib.lend("C1", "m42", date(2026, 3, 1))
print("due:", loan.due)
print("returned on time :", lib.give_back("C1", date(2026, 3, 22)))
lib.lend("C1", "m42", date(2026, 3, 1))
print("returned 10 late :", lib.give_back("C1", date(2026, 4, 1)))
lib.lend("C1", "m42", date(2026, 3, 1))
print("returned 400 late:", lib.give_back("C1", date(2027, 4, 26)))` },
        { type: 'code', lang: 'bash', caption: "Run it.", source: r`python3 library.py` },
        { type: 'code', lang: 'text', caption: "Real output. Due date is 21 days after 2026-03-01, which is 2026-03-22. Returned 10 days late at 25 cents a day is 250, and a return 400 days late hits the 1000 cap (400 * 25 = 10,000 before the cap).", source: r`due: 2026-03-22
returned on time : 0
returned 10 late : 250
returned 400 late: 1000` },
        {"type":"p","text":"The two data-structure problems follow the same method. A **cache** with a capacity, per-key expiry and least-recently-used eviction needs O(1) get and put, which means a hash map plus a recency order. Python's `OrderedDict` is exactly that: `move_to_end()` on access and `popitem(last=False)` to evict the oldest. Expiry is **lazy**: check the deadline on read, which costs nothing for keys nobody reads. Pair it with preferring expired entries when evicting, so dead keys do not push out live ones. A **rate limiter** uses a token bucket: each key has a balance and a last-refill time, refilled lazily on each call as min(capacity, tokens + elapsed * rate), spending one token per request. It permits bursts up to capacity while holding the average rate."},
        {"type":"table","caption":"Rate-limiting algorithms compared.","head":["Algorithm","State per key","Behaviour","Weakness"],"rows":[["Token bucket","tokens and last time","Bursts up to capacity, steady average rate","Two numbers to tune"],["Fixed window counter","one integer per window","Simple, atomic increment","A client can send a full quota at the end of one window and again at the start of the next"],["Sliding window log","timestamp of every request","Exact","Memory grows with request count"],["Sliding window counter","two integers","Cheap approximation of the log","Approximate near window edges"]]},
        {"type":"callout","tone":"practice","title":"What Stripe runs","text":"Stripe's engineering post on rate limiters describes four: a request rate limiter, a concurrent requests limiter, a fleet usage load shedder and a worker utilization load shedder. For the request rate limiter it uses the token bucket algorithm with the state in Redis. Notice the same split this guide teaches: a small algorithm class, a policy for what to protect, and a shared store once there is more than one process."},
        {"type":"callout","tone":"example","title":"Worked example: refill arithmetic","text":"A bucket has capacity 100 and refills 100 tokens per 60 seconds, so rate = 100 / 60 = 1.667 tokens per second. A client drains it to 0, goes idle for 90 seconds and returns. Uncapped, it would hold 0 + 90 * 1.667 = 150 tokens and could burst 150 requests. Capped, it holds min(100, 150) = 100. Retry-after for an empty bucket is (1 - tokens) / rate, so with 0.4 tokens left it is 0.6 / 1.667 = 0.36 seconds. Across 20 instances, per-process buckets give the client up to 20 * 100 = 2,000 in a burst, which is why the state must move to a shared store with an atomic read-modify-write, such as a Lua script in Redis, and why you must decide whether to fail open or closed when that store is down."},
      ],
    },
    {
      id: "lab-1-ttl-cache",
      title: "Lab 1: An LRU cache with TTL and an injected clock",
      blocks: [
        {"type":"callout","tone":"practice","title":"Lab 1 at a glance","text":"About 25 minutes. Needs Python 3.12 and a terminal; standard library only. Labs 1 to 4 were executed on CPython 3.12.2 with the files exactly as printed here, and the outputs shown are from those runs. Timings in test summaries are machine dependent."},
        {"type":"p","text":"Goal: build the bounded cache from the previous section and prove it with tests that never sleep. You will see tests pass, then change one condition in the cache and watch a specific test name fail."},
        {"type":"list","ordered":true,"items":["Create a directory: `mkdir -p ~/lld-labs/lab1 && cd ~/lld-labs/lab1`.","Save the cache below as `ttl_cache.py`. Read the eviction order in `_evict_one`: expired entries go first, then the least recently used.","Save the tests as `test_ttl_cache.py`. The FakeClock is the seam: the tests move time by assigning to it.","Run `python3 -m unittest -v` and confirm all six tests pass.","Do the break-it step below."]},
        { type: 'code', lang: 'python', caption: "ttl_cache.py: OrderedDict for recency, absolute expiry per entry, one lock around every operation including get, because get reorders.", source: r`import threading
import time
from collections import OrderedDict
from typing import Callable, Hashable


class TTLCache:
    def __init__(self, capacity: int, clock: Callable[[], float] = time.monotonic):
        if capacity < 1:
            raise ValueError("capacity must be at least 1")
        self._capacity = capacity
        self._clock = clock
        self._data: OrderedDict[Hashable, tuple[object, float]] = OrderedDict()
        self._lock = threading.Lock()

    def get(self, key: Hashable) -> object | None:
        with self._lock:
            item = self._data.get(key)
            if item is None:
                return None
            value, expires_at = item
            if self._clock() >= expires_at:
                del self._data[key]
                return None
            self._data.move_to_end(key)
            return value

    def put(self, key: Hashable, value: object, ttl: float) -> None:
        if ttl <= 0:
            raise ValueError("ttl must be positive")
        with self._lock:
            if key not in self._data and len(self._data) >= self._capacity:
                self._evict_one()
            self._data[key] = (value, self._clock() + ttl)
            self._data.move_to_end(key)

    def _evict_one(self) -> None:
        now = self._clock()
        for key, (_, expires_at) in self._data.items():
            if now >= expires_at:
                del self._data[key]
                return
        self._data.popitem(last=False)

    def __len__(self) -> int:
        with self._lock:
            return len(self._data)` },
        { type: 'code', lang: 'python', caption: "test_ttl_cache.py: eviction order, overwrite at capacity, exact expiry boundary, expired-first eviction, invalid TTL, and a thread hammer.", source: r`import threading
import unittest

from ttl_cache import TTLCache


class FakeClock:
    def __init__(self):
        self.now = 0.0

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


class TTLCacheTest(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()
        self.cache = TTLCache(capacity=2, clock=self.clock)

    def test_least_recently_used_is_evicted(self):
        self.cache.put("a", 1, ttl=60)
        self.cache.put("b", 2, ttl=60)
        self.cache.get("a")
        self.cache.put("c", 3, ttl=60)
        self.assertIsNone(self.cache.get("b"))
        self.assertEqual(self.cache.get("a"), 1)
        self.assertEqual(self.cache.get("c"), 3)

    def test_overwrite_at_capacity_evicts_nobody(self):
        self.cache.put("a", 1, ttl=60)
        self.cache.put("b", 2, ttl=60)
        self.cache.put("b", 99, ttl=60)
        self.assertEqual(self.cache.get("a"), 1)
        self.assertEqual(self.cache.get("b"), 99)

    def test_entry_expires_exactly_at_deadline(self):
        self.cache.put("a", 1, ttl=10)
        self.clock.advance(9.999)
        self.assertEqual(self.cache.get("a"), 1)
        self.clock.advance(0.001)
        self.assertIsNone(self.cache.get("a"))

    def test_expired_entry_is_evicted_before_a_live_one(self):
        self.cache.put("old", 1, ttl=5)
        self.cache.put("live", 2, ttl=100)
        self.cache.get("old")
        self.clock.advance(10)
        self.cache.put("new", 3, ttl=100)
        self.assertEqual(self.cache.get("live"), 2)
        self.assertEqual(len(self.cache), 2)

    def test_invalid_ttl_is_rejected(self):
        with self.assertRaises(ValueError):
            self.cache.put("a", 1, ttl=0)

    def test_concurrent_use_never_exceeds_capacity(self):
        cache = TTLCache(capacity=50, clock=self.clock)

        def worker(offset: int) -> None:
            for i in range(2_000):
                cache.put((offset, i % 200), i, ttl=60)
                cache.get((offset, (i * 7) % 200))

        threads = [threading.Thread(target=worker, args=(n,)) for n in range(8)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertLessEqual(len(cache), 50)


if __name__ == "__main__":
    unittest.main()` },
        { type: 'code', lang: 'bash', caption: "Run the suite.", source: r`python3 -m unittest -v` },
        { type: 'code', lang: 'text', caption: "Real output, trimmed. Six tests, no sleeping, well under a second.", source: r`test_concurrent_use_never_exceeds_capacity (test_ttl_cache.TTLCacheTest.test_concurrent_use_never_exceeds_capacity) ... ok
test_entry_expires_exactly_at_deadline (test_ttl_cache.TTLCacheTest.test_entry_expires_exactly_at_deadline) ... ok
test_expired_entry_is_evicted_before_a_live_one (test_ttl_cache.TTLCacheTest.test_expired_entry_is_evicted_before_a_live_one) ... ok
test_invalid_ttl_is_rejected (test_ttl_cache.TTLCacheTest.test_invalid_ttl_is_rejected) ... ok
test_least_recently_used_is_evicted (test_ttl_cache.TTLCacheTest.test_least_recently_used_is_evicted) ... ok
test_overwrite_at_capacity_evicts_nobody (test_ttl_cache.TTLCacheTest.test_overwrite_at_capacity_evicts_nobody) ... ok

----------------------------------------------------------------------
Ran 6 tests in 0.209s

OK` },
        {"type":"callout","tone":"warning","title":"Break it on purpose","text":"In ttl_cache.py change the capacity check in put from `if key not in self._data and len(self._data) >= self._capacity:` to `if len(self._data) >= self._capacity:`. This is the update-at-capacity bug: overwriting an existing key now evicts someone as if the cache were growing. Rerun the tests and read the failure."},
        { type: 'code', lang: 'bash', caption: "Apply the change and rerun.", source: r`sed -i.bak 's/if key not in self._data and len(self._data) >= self._capacity:/if len(self._data) >= self._capacity:/' ttl_cache.py
python3 -m unittest 2>&1 | grep -v '^  File'` },
        { type: 'code', lang: 'text', caption: "Real output. The failing test name states the rule that broke. Walk from symptom to cause: key \"a\" disappeared after \"b\" was overwritten, so something evicted while the size did not grow, so the eviction condition is missing the key-exists check. An earlier version of this test overwrote \"a\" and still passed, because evicting the oldest entry happened to evict \"a\" itself. A test must overwrite the newest key to prove the rule.", source: r`.....F
======================================================================
FAIL: test_overwrite_at_capacity_evicts_nobody (test_ttl_cache.TTLCacheTest.test_overwrite_at_capacity_evicts_nobody)
----------------------------------------------------------------------
Traceback (most recent call last):
    self.assertEqual(self.cache.get("a"), 1)
AssertionError: None != 1

----------------------------------------------------------------------
Ran 6 tests in 0.177s

FAILED (failures=1)` },
        { type: 'code', lang: 'bash', caption: "Restore the file and confirm green again.", source: r`mv ttl_cache.py.bak ttl_cache.py && python3 -m unittest 2>&1 | tail -n 3` },
        {"type":"p","text":"Extend it if you have time: add a `sweep()` method that deletes up to N expired entries, call it from `put`, and write the test first. Lazy expiry alone lets never-read dead keys occupy capacity until eviction reaches them."},
        { type: 'code', lang: 'bash', caption: "Cleanup.", source: r`cd ~ && rm -r ~/lld-labs/lab1` },
      ],
    },
    {
      id: "lab-2-rate-limiter",
      title: "Lab 2: A token bucket with retry-after, and a float-time trap",
      blocks: [
        {"type":"callout","tone":"practice","title":"Lab 2 at a glance","text":"About 25 minutes. Python 3.12, standard library only. The lab ends with a bug that comes from floating point time, which is the kind of bug a fake clock exposes and a real clock hides."},
        {"type":"p","text":"Goal: implement a per-key token bucket that returns how long a rejected client should wait, then test burst, steady rate, idle cap, key independence and thread safety with a fake clock. You will break the idle cap on purpose, then meet a second failure caused by float arithmetic."},
        {"type":"list","ordered":true,"items":["Create `~/lld-labs/lab2` and cd into it.","Save `rate_limiter.py`. `try_acquire` returns 0.0 when allowed, otherwise the seconds until one token exists.","Save `test_rate_limiter.py` and run `python3 -m unittest -v`.","Remove the `min(self._capacity, ...)` cap and rerun.","Run `drift.py` and explain the number it prints."]},
        { type: 'code', lang: 'python', caption: "rate_limiter.py: lazy refill capped at capacity, a lock per bucket, a separate lock for the bucket map.", source: r`import threading
import time
from typing import Callable


class TokenBucket:
    def __init__(self, capacity: float, per_second: float, clock: Callable[[], float] = time.monotonic):
        self._capacity = capacity
        self._rate = per_second
        self._clock = clock
        self._tokens = capacity
        self._last = clock()
        self._lock = threading.Lock()

    def try_acquire(self) -> float:
        """Return 0.0 if allowed, otherwise the seconds to wait before one token exists."""
        with self._lock:
            now = self._clock()
            self._tokens = min(self._capacity, self._tokens + (now - self._last) * self._rate)
            self._last = now
            if self._tokens >= 1:
                self._tokens -= 1
                return 0.0
            return (1 - self._tokens) / self._rate


class RateLimiter:
    def __init__(self, capacity: float, per_second: float, clock: Callable[[], float] = time.monotonic):
        self._make = lambda: TokenBucket(capacity, per_second, clock)
        self._buckets: dict[str, TokenBucket] = {}
        self._lock = threading.Lock()

    def check(self, key: str) -> float:
        with self._lock:
            bucket = self._buckets.setdefault(key, self._make())
        return bucket.try_acquire()` },
        { type: 'code', lang: 'python', caption: "test_rate_limiter.py: the fake clock starts at 1000.0 and steps in exact binary fractions (0.25).", source: r`import threading
import unittest

from rate_limiter import RateLimiter, TokenBucket


class FakeClock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


class RateLimiterTest(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()

    def test_burst_up_to_capacity_then_reject(self):
        bucket = TokenBucket(capacity=5, per_second=1, clock=self.clock)
        self.assertEqual([bucket.try_acquire() for _ in range(5)], [0.0] * 5)
        self.assertGreater(bucket.try_acquire(), 0)

    def test_retry_after_is_time_to_next_token(self):
        bucket = TokenBucket(capacity=1, per_second=2, clock=self.clock)
        bucket.try_acquire()
        self.assertAlmostEqual(bucket.try_acquire(), 0.5)

    def test_refill_after_idle_is_capped_at_capacity(self):
        bucket = TokenBucket(capacity=3, per_second=1, clock=self.clock)
        for _ in range(3):
            bucket.try_acquire()
        self.clock.now += 3600
        allowed = sum(1 for _ in range(10) if bucket.try_acquire() == 0.0)
        self.assertEqual(allowed, 3)

    def test_steady_rate(self):
        bucket = TokenBucket(capacity=1, per_second=2, clock=self.clock)
        allowed = 0
        for _ in range(100):
            self.clock.now += 0.25
            allowed += bucket.try_acquire() == 0.0
        self.assertEqual(allowed, 50)

    def test_keys_are_independent(self):
        limiter = RateLimiter(capacity=1, per_second=1, clock=self.clock)
        self.assertEqual(limiter.check("a"), 0.0)
        self.assertGreater(limiter.check("a"), 0)
        self.assertEqual(limiter.check("b"), 0.0)

    def test_threads_cannot_overdraw(self):
        bucket = TokenBucket(capacity=100, per_second=1, clock=self.clock)
        granted: list[bool] = []

        def worker():
            for _ in range(50):
                granted.append(bucket.try_acquire() == 0.0)

        threads = [threading.Thread(target=worker) for _ in range(8)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual((len(granted), sum(granted)), (400, 100))


if __name__ == "__main__":
    unittest.main()` },
        { type: 'code', lang: 'bash', caption: "Run the suite.", source: r`python3 -m unittest -v` },
        { type: 'code', lang: 'text', caption: "Real output, trimmed. The last test runs 8 threads of 50 attempts at a frozen clock: 400 attempts, exactly 100 granted.", source: r`test_burst_up_to_capacity_then_reject (test_rate_limiter.RateLimiterTest.test_burst_up_to_capacity_then_reject) ... ok
test_keys_are_independent (test_rate_limiter.RateLimiterTest.test_keys_are_independent) ... ok
test_refill_after_idle_is_capped_at_capacity (test_rate_limiter.RateLimiterTest.test_refill_after_idle_is_capped_at_capacity) ... ok
test_retry_after_is_time_to_next_token (test_rate_limiter.RateLimiterTest.test_retry_after_is_time_to_next_token) ... ok
test_steady_rate (test_rate_limiter.RateLimiterTest.test_steady_rate) ... ok
test_threads_cannot_overdraw (test_rate_limiter.RateLimiterTest.test_threads_cannot_overdraw) ... ok

----------------------------------------------------------------------
Ran 6 tests in 0.006s

OK` },
        {"type":"callout","tone":"warning","title":"Break it on purpose","text":"Delete the min(...) so the refill line reads self._tokens = self._tokens + (now - self._last) * self._rate. Idle time now accumulates unlimited tokens, so a client that was quiet for an hour gets an unbounded burst."},
        { type: 'code', lang: 'bash', caption: "Apply the change and rerun.", source: r`sed -i.bak 's/self._tokens = min(self._capacity, self._tokens + (now - self._last) \* self._rate)/self._tokens = self._tokens + (now - self._last) * self._rate/' rate_limiter.py
python3 -m unittest 2>&1 | grep -v '^  File'` },
        { type: 'code', lang: 'text', caption: "Real output. Ten attempts succeeded where three were allowed. Restore with mv rate_limiter.py.bak rate_limiter.py.", source: r`..F.F.
======================================================================
FAIL: test_refill_after_idle_is_capped_at_capacity (test_rate_limiter.RateLimiterTest.test_refill_after_idle_is_capped_at_capacity)
----------------------------------------------------------------------
Traceback (most recent call last):
    self.assertEqual(allowed, 3)
AssertionError: 10 != 3

======================================================================
FAIL: test_steady_rate (test_rate_limiter.RateLimiterTest.test_steady_rate)
----------------------------------------------------------------------` },
        {"type":"p","text":"Now the debug-this step. The first version of this lab's steady-rate test used a step of 0.05 seconds at 10 tokens per second, which should allow exactly 50 of 100 attempts. It allowed far fewer. The script below reproduces the logic outside the test."},
        { type: 'code', lang: 'python', caption: "drift.py: the same refill arithmetic with a 0.05 step.", source: r`tokens, now, last = 1.0, 1000.0, 1000.0
allowed = 0
for _ in range(100):
    now += 0.05
    tokens = min(1.0, tokens + (now - last) * 10)
    last = now
    if tokens >= 1:
        tokens -= 1
        allowed += 1
print("allowed:", allowed)
print("1000.05 - 1000.0 =", repr(1000.05 - 1000.0))` },
        { type: 'code', lang: 'bash', caption: "Run it.", source: r`python3 drift.py` },
        { type: 'code', lang: 'text', caption: "Real output. 34 granted instead of 50. The clock is 1000.05 and the previous value 1000.0, and their difference is 0.04999999999995..., not 0.05. After a refill the token count is just under 1 and the check tokens >= 1 fails, so the request is rejected a tick late.", source: r`allowed: 34
1000.05 - 1000.0 = 0.049999999999954525` },
        {"type":"callout","tone":"example","title":"Worked example: why the fix works","text":"Clock values near 1000 carry about 1e-13 of rounding error, and the error compounds across ticks. Two fixes: use a step that is an exact binary fraction in tests (0.25 and 2 tokens per second give exactly 0.5 tokens per tick, so every other attempt passes, 50 of 100), or in production compare against a small epsilon or keep time in integer nanoseconds. A monotonic clock reports seconds as floats; storing integer microseconds avoids the problem altogether."},
        { type: 'code', lang: 'bash', caption: "Cleanup.", source: r`cd ~ && rm -r ~/lld-labs/lab2` },
      ],
    },
    {
      id: "lab-3-parking-lot",
      title: "Lab 3: A parking lot with strategies, immutable tickets and two gates",
      blocks: [
        {"type":"callout","tone":"practice","title":"Lab 3 at a glance","text":"About 30 minutes. Python 3.12, standard library only. You build the model from the modelling section and test it, including a concurrent test where twenty gates race for one spot."},
        {"type":"p","text":"Goal: a parking lot where spot allocation and pricing are strategies, the ticket is immutable, money is integer cents, and find-and-occupy is atomic. You will break the billing rule and read a failure that names the exact input."},
        {"type":"list","ordered":true,"items":["Create `~/lld-labs/lab3` and cd into it.","Save `parking.py`. Find the two strategy interfaces (`SpotAllocator`, `PricingPolicy`) and the single lock in `ParkingLot`.","Save `test_parking.py` and run the suite.","Change the ceiling division in `HourlyRate` to floor division and rerun.","Restore it and add a weekend pricing policy by writing a new class, without editing `ParkingLot`."]},
        { type: 'code', lang: 'python', caption: "parking.py: frozen Spot and Ticket, an IntEnum for sizes so comparisons work, best-fit allocation, ceiling-division billing.", source: r`import threading
from dataclasses import dataclass
from enum import IntEnum
from typing import Callable, Protocol


class Size(IntEnum):
    SMALL = 1
    MEDIUM = 2
    LARGE = 3


@dataclass(frozen=True)
class Spot:
    id: str
    floor: int
    size: Size


@dataclass(frozen=True)
class Ticket:
    id: int
    spot: Spot
    plate: str
    entered_at: float


class SpotAllocator(Protocol):
    def pick(self, free: list[Spot], vehicle: Size) -> Spot | None: ...


class PricingPolicy(Protocol):
    def fee_cents(self, entered_at: float, exited_at: float, size: Size) -> int: ...


class LowestFloorBestFit:
    def pick(self, free: list[Spot], vehicle: Size) -> Spot | None:
        fits = [s for s in free if s.size >= vehicle]
        return min(fits, key=lambda s: (s.floor, s.size, s.id), default=None)


class HourlyRate:
    def __init__(self, cents_by_size: dict[Size, int]):
        self._rates = cents_by_size

    def fee_cents(self, entered_at: float, exited_at: float, size: Size) -> int:
        minutes = int((exited_at - entered_at) / 60)
        hours = -(-minutes // 60)
        return max(hours, 1) * self._rates[size]


class LotFull(Exception):
    pass


class ParkingLot:
    def __init__(self, spots: list[Spot], allocator: SpotAllocator, pricing: PricingPolicy, clock: Callable[[], float]):
        self._free = {s.id: s for s in spots}
        self._allocator, self._pricing, self._clock = allocator, pricing, clock
        self._tickets: dict[int, Ticket] = {}
        self._next_id = 1
        self._lock = threading.Lock()

    def enter(self, plate: str, vehicle: Size) -> Ticket:
        with self._lock:
            spot = self._allocator.pick(list(self._free.values()), vehicle)
            if spot is None:
                raise LotFull(f"no spot for size {vehicle.name}")
            del self._free[spot.id]
            ticket = Ticket(self._next_id, spot, plate, self._clock())
            self._next_id += 1
            self._tickets[ticket.id] = ticket
            return ticket

    def leave(self, ticket_id: int) -> int:
        with self._lock:
            ticket = self._tickets.pop(ticket_id)
            self._free[ticket.spot.id] = ticket.spot
            return self._pricing.fee_cents(ticket.entered_at, self._clock(), ticket.spot.size)

    def free_count(self) -> int:
        with self._lock:
            return len(self._free)` },
        { type: 'code', lang: 'python', caption: "test_parking.py: allocation, rejection, the billing table, reuse, and the 20-thread race.", source: r`import threading
import unittest

from parking import HourlyRate, LotFull, LowestFloorBestFit, ParkingLot, Size, Spot


class FakeClock:
    def __init__(self):
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


SPOTS = [
    Spot("0-S1", 0, Size.SMALL),
    Spot("0-L1", 0, Size.LARGE),
    Spot("1-M1", 1, Size.MEDIUM),
]
RATES = HourlyRate({Size.SMALL: 100, Size.MEDIUM: 200, Size.LARGE: 400})


class ParkingTest(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()
        self.lot = ParkingLot(list(SPOTS), LowestFloorBestFit(), RATES, self.clock)

    def test_best_fit_prefers_the_smallest_spot_that_fits(self):
        self.assertEqual(self.lot.enter("CAR-1", Size.SMALL).spot.id, "0-S1")
        self.assertEqual(self.lot.enter("CAR-2", Size.SMALL).spot.id, "0-L1")

    def test_large_vehicle_never_gets_a_small_spot(self):
        self.lot.enter("TRK-1", Size.LARGE)
        with self.assertRaises(LotFull):
            self.lot.enter("TRK-2", Size.LARGE)

    def test_any_started_hour_is_billed_in_full(self):
        for minutes, expected in [(1, 100), (60, 100), (61, 200), (119, 200), (120, 200), (121, 300)]:
            lot = ParkingLot(list(SPOTS), LowestFloorBestFit(), RATES, self.clock)
            self.clock.now = 0.0
            ticket = lot.enter("CAR", Size.SMALL)
            self.clock.now = minutes * 60
            self.assertEqual(lot.leave(ticket.id), expected, f"{minutes} minutes")

    def test_spot_is_reusable_after_leaving(self):
        ticket = self.lot.enter("CAR-1", Size.LARGE)
        self.lot.leave(ticket.id)
        self.assertEqual(self.lot.free_count(), 3)

    def test_two_gates_cannot_take_the_same_spot(self):
        lot = ParkingLot([Spot("0-M1", 0, Size.MEDIUM)], LowestFloorBestFit(), RATES, self.clock)
        outcomes: list[str] = []

        def gate(plate: str):
            try:
                outcomes.append(lot.enter(plate, Size.MEDIUM).spot.id)
            except LotFull:
                outcomes.append("full")

        threads = [threading.Thread(target=gate, args=(f"CAR-{i}",)) for i in range(20)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(sorted(outcomes), ["0-M1"] + ["full"] * 19)


if __name__ == "__main__":
    unittest.main()` },
        { type: 'code', lang: 'bash', caption: "Run the suite.", source: r`python3 -m unittest -v` },
        { type: 'code', lang: 'text', caption: "Real output, trimmed.", source: r`test_any_started_hour_is_billed_in_full (test_parking.ParkingTest.test_any_started_hour_is_billed_in_full) ... ok
test_best_fit_prefers_the_smallest_spot_that_fits (test_parking.ParkingTest.test_best_fit_prefers_the_smallest_spot_that_fits) ... ok
test_large_vehicle_never_gets_a_small_spot (test_parking.ParkingTest.test_large_vehicle_never_gets_a_small_spot) ... ok
test_spot_is_reusable_after_leaving (test_parking.ParkingTest.test_spot_is_reusable_after_leaving) ... ok
test_two_gates_cannot_take_the_same_spot (test_parking.ParkingTest.test_two_gates_cannot_take_the_same_spot) ... ok

----------------------------------------------------------------------
Ran 5 tests in 0.007s

OK` },
        {"type":"callout","tone":"warning","title":"Break it on purpose","text":"In HourlyRate.fee_cents replace hours = -(-minutes // 60) with hours = minutes // 60. Floor division drops the partial hour, so 61 minutes bills as one hour."},
        { type: 'code', lang: 'bash', caption: "Apply the change and rerun.", source: r`sed -i.bak 's|hours = -(-minutes // 60)|hours = minutes // 60|' parking.py
python3 -m unittest 2>&1 | grep -v '^  File'` },
        { type: 'code', lang: 'text', caption: "Real output. The message includes the minutes value from the loop, so the failing input is named. Restore with mv parking.py.bak parking.py.", source: r`F....
======================================================================
FAIL: test_any_started_hour_is_billed_in_full (test_parking.ParkingTest.test_any_started_hour_is_billed_in_full)
----------------------------------------------------------------------
Traceback (most recent call last):
    self.assertEqual(lot.leave(ticket.id), expected, f"{minutes} minutes")
AssertionError: 100 != 200 : 61 minutes

----------------------------------------------------------------------
Ran 5 tests in 0.010s` },
        {"type":"callout","tone":"example","title":"Worked example: the billing table","text":"Hourly rate for SMALL is 100 cents. Billing rounds up started hours: 1 minute is ceil(1/60) = 1 hour, 100 cents; 60 minutes is exactly 1 hour, 100; 61 minutes is ceil(61/60) = 2 hours, 200; 119 minutes is 2 hours, 200; 120 minutes is 2 hours, 200; 121 minutes is 3 hours, 300. The test table encodes these six rows, which sit on both sides of each boundary. Python has no integer ceiling operator; -(-m // 60) negates, floor-divides, and negates back."},
        {"type":"p","text":"The concurrency test matters more than it looks. Remove the `with self._lock:` in `enter` and the allocator can hand the same spot to two threads. With CPython 3.12 the window is small enough that the test may still pass, so the honest check is to read the critical section, not to trust a green run. If you want to force it, add a `time.sleep(0.001)` between picking the spot and deleting it from `_free` and the test will fail every run."},
        { type: 'code', lang: 'bash', caption: "Cleanup.", source: r`cd ~ && rm -r ~/lld-labs/lab3` },
      ],
    },
    {
      id: "lab-4-seat-booking",
      title: "Lab 4: Seat booking with one conditional UPDATE",
      blocks: [
        {"type":"callout","tone":"practice","title":"Lab 4 at a glance","text":"About 30 minutes. Python 3.12 with its bundled SQLite, no installs. SQLite stands in for a shared database: each thread opens its own connection to a file, so the only thing protecting the invariant is the SQL."},
        {"type":"p","text":"Goal: prove the no-double-booking invariant lives in the statement, not in application code. You will implement hold, confirm and an all-or-nothing multi-seat hold, then remove the guard and watch twenty buyers all win the same seat."},
        {"type":"list","ordered":true,"items":["Create `~/lld-labs/lab4` and cd into it.","Save `seats.py`. Read `hold`: one UPDATE, a WHERE clause that allows only free or expired seats, and a check of the affected row count.","Save `test_seats.py` and run the suite.","Remove the status guard from the WHERE clause and rerun.","Restore the guard."]},
        { type: 'code', lang: 'python', caption: "seats.py: hold, confirm and hold_many. Time is injected, expiry is part of the predicate, multi-seat holds sort ids inside BEGIN IMMEDIATE.", source: r`import sqlite3
import time
from typing import Callable

SCHEMA = """
CREATE TABLE IF NOT EXISTS seats (
    show_id   INTEGER NOT NULL,
    seat_id   TEXT    NOT NULL,
    status    TEXT    NOT NULL DEFAULT 'free',
    held_by   TEXT,
    held_until REAL,
    PRIMARY KEY (show_id, seat_id)
)
"""

HOLD_SECONDS = 300


def connect(path: str) -> sqlite3.Connection:
    db = sqlite3.connect(path, timeout=10, isolation_level=None)
    db.execute("PRAGMA journal_mode=WAL")
    return db


def create_show(db: sqlite3.Connection, show_id: int, seats: list[str]) -> None:
    db.execute(SCHEMA)
    db.executemany("INSERT INTO seats (show_id, seat_id) VALUES (?, ?)", [(show_id, s) for s in seats])


def hold(db: sqlite3.Connection, show_id: int, seat_id: str, user: str, now: Callable[[], float] = time.time) -> bool:
    t = now()
    cur = db.execute(
        "UPDATE seats SET status = 'held', held_by = ?, held_until = ? "
        "WHERE show_id = ? AND seat_id = ? AND (status = 'free' OR (status = 'held' AND held_until < ?))",
        (user, t + HOLD_SECONDS, show_id, seat_id, t),
    )
    return cur.rowcount == 1


def confirm(db: sqlite3.Connection, show_id: int, seat_id: str, user: str, now: Callable[[], float] = time.time) -> bool:
    cur = db.execute(
        "UPDATE seats SET status = 'booked', held_until = NULL "
        "WHERE show_id = ? AND seat_id = ? AND status = 'held' AND held_by = ? AND held_until >= ?",
        (show_id, seat_id, user, now()),
    )
    return cur.rowcount == 1


def hold_many(db: sqlite3.Connection, show_id: int, seat_ids: list[str], user: str, now: Callable[[], float] = time.time) -> bool:
    db.execute("BEGIN IMMEDIATE")
    try:
        for seat in sorted(seat_ids):
            if not hold(db, show_id, seat, user, now):
                db.execute("ROLLBACK")
                return False
        db.execute("COMMIT")
        return True
    except Exception:
        db.execute("ROLLBACK")
        raise` },
        { type: 'code', lang: 'python', caption: "test_seats.py: double hold, expired takeover, late confirm, second confirm, all-or-nothing, and twenty threads each with its own connection.", source: r`import os
import tempfile
import threading
import unittest

import seats


class SeatsTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.dir.name, "shows.db")
        self.db = seats.connect(self.path)
        seats.create_show(self.db, 1, ["A1", "A2", "A3"])
        self.t = 1_000.0

    def tearDown(self):
        self.db.close()
        self.dir.cleanup()

    def now(self):
        return self.t

    def test_second_hold_on_same_seat_fails(self):
        self.assertTrue(seats.hold(self.db, 1, "A1", "ada", self.now))
        self.assertFalse(seats.hold(self.db, 1, "A1", "bob", self.now))

    def test_expired_hold_can_be_taken_over(self):
        seats.hold(self.db, 1, "A1", "ada", self.now)
        self.t += seats.HOLD_SECONDS + 1
        self.assertTrue(seats.hold(self.db, 1, "A1", "bob", self.now))

    def test_late_confirm_is_rejected(self):
        seats.hold(self.db, 1, "A1", "ada", self.now)
        self.t += seats.HOLD_SECONDS + 1
        seats.hold(self.db, 1, "A1", "bob", self.now)
        self.assertFalse(seats.confirm(self.db, 1, "A1", "ada", self.now))
        self.assertTrue(seats.confirm(self.db, 1, "A1", "bob", self.now))

    def test_second_confirm_changes_nothing(self):
        seats.hold(self.db, 1, "A2", "ada", self.now)
        self.assertTrue(seats.confirm(self.db, 1, "A2", "ada", self.now))
        self.assertFalse(seats.confirm(self.db, 1, "A2", "ada", self.now))

    def test_multi_seat_hold_is_all_or_nothing(self):
        seats.hold(self.db, 1, "A3", "bob", self.now)
        self.assertFalse(seats.hold_many(self.db, 1, ["A1", "A3"], "ada", self.now))
        self.assertTrue(seats.hold(self.db, 1, "A1", "carol", self.now))

    def test_twenty_buyers_one_seat_one_winner(self):
        winners: list[str] = []

        def buyer(name: str):
            db = seats.connect(self.path)
            if seats.hold(db, 1, "A2", name, self.now):
                winners.append(name)
            db.close()

        threads = [threading.Thread(target=buyer, args=(f"user{i}",)) for i in range(20)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(len(winners), 1, winners)


if __name__ == "__main__":
    unittest.main()` },
        { type: 'code', lang: 'bash', caption: "Run the suite.", source: r`python3 -m unittest -v` },
        { type: 'code', lang: 'text', caption: "Real output, trimmed. The Python sqlite3 documentation says Cursor.rowcount gives the number of modified rows for UPDATE statements, which is what hold relies on.", source: r`test_expired_hold_can_be_taken_over (test_seats.SeatsTest.test_expired_hold_can_be_taken_over) ... ok
test_late_confirm_is_rejected (test_seats.SeatsTest.test_late_confirm_is_rejected) ... ok
test_multi_seat_hold_is_all_or_nothing (test_seats.SeatsTest.test_multi_seat_hold_is_all_or_nothing) ... ok
test_second_confirm_changes_nothing (test_seats.SeatsTest.test_second_confirm_changes_nothing) ... ok
test_second_hold_on_same_seat_fails (test_seats.SeatsTest.test_second_hold_on_same_seat_fails) ... ok
test_twenty_buyers_one_seat_one_winner (test_seats.SeatsTest.test_twenty_buyers_one_seat_one_winner) ... ok

----------------------------------------------------------------------
Ran 6 tests in 0.053s

OK` },
        {"type":"callout","tone":"warning","title":"Break it on purpose","text":"In hold, delete the condition AND (status = 'free' OR (status = 'held' AND held_until < ?)) and its time parameter, so the UPDATE matches the seat whatever its state. rowcount is now always 1 and the last writer wins."},
        { type: 'code', lang: 'bash', caption: "Edit seats.py so the statement reads WHERE show_id = ? AND seat_id = ? with parameters (user, t + HOLD_SECONDS, show_id, seat_id), then rerun.", source: r`python3 -m unittest 2>&1 | grep -v '^  File' | grep -E 'FAIL:|Assertion|Ran|FAILED'` },
        { type: 'code', lang: 'text', caption: "Real output (long lines cut). Three tests fail, including the 20-buyer test where all twenty report success: the symptom of an unguarded write is that every caller is told yes. Restore your edit afterwards.", source: r`FAIL: test_multi_seat_hold_is_all_or_nothing (test_seats.SeatsTest.test_multi_seat_hold_is_all_or_nothing)
AssertionError: True is not false
FAIL: test_second_hold_on_same_seat_fails (test_seats.SeatsTest.test_second_hold_on_same_seat_fails)
AssertionError: True is not false
FAIL: test_twenty_buyers_one_seat_one_winner (test_seats.SeatsTest.test_twenty_buyers_one_seat_one_winner)
AssertionError: 20 != 1 : ['user0', 'user2', 'user4', 'user6', 'user9', 'user12', 'user18', 'user11', 'user5', 'user17', 'user10', 'user14', ...
Ran 6 tests in 0.124s
FAILED (failures=3)` },
        {"type":"callout","tone":"example","title":"Worked example: the late payment","text":"A user holds a seat at t = 1000 with a 300-second hold, so held_until = 1300. They pay at t = 1360. By then another user took the seat at t = 1301 (the predicate held_until < 1301 is true) and now holds it until 1601. Confirm requires status = held AND held_by = ada AND held_until >= 1360. held_by is bob, so zero rows change, and the application must refund and offer other seats. In production, confirm by payment id so a redelivered webhook is a no-op."},
        { type: 'code', lang: 'bash', caption: "Cleanup.", source: r`cd ~ && rm -r ~/lld-labs/lab4` },
      ],
    },
    {
      id: "field-troubleshooting",
      title: "Field troubleshooting: five design failures and how to find them",
      blocks: [
        {"type":"p","text":"These are the failures that design flaws produce in production, with the first things to check. Commands are generic because the shapes repeat across codebases. Outputs are described, not quoted, unless they came from the labs above."},
        {"type":"callout","tone":"example","title":"Scenario 1: a counter reads double","text":"Symptom: a metrics wrapper subclass reports twice the real number of additions, but only when callers use the bulk method. First commands: grep -n 'def add' and 'def add_all' in both the parent and the subclass; then a three-line script that calls add_all with 3 items and prints the counter; then read the parent's add_all. You should see that the parent's add_all calls self.add, which dispatches to the subclass override. Root cause: fragile base class, the subclass relies on an undocumented implementation detail. Fix: wrap the collaborator and count in one place, as the CountingBag in the composition section. Prevention: prefer composition for adding behaviour, and test the bulk and single paths separately."},
        {"type":"callout","tone":"example","title":"Scenario 2: one listener silently never fires","text":"Symptom: a one-shot listener works, but the handler registered after it sometimes does nothing. First commands: add a log line at the start of emit with the handler count; log inside each handler; grep for off( or removeListener calls inside handlers. You should see the count drop mid-dispatch and the skipped handler never logging. Root cause: iterating the live list while a handler removed itself, which shifts later elements. Fix: iterate over a copy, as SafeEmitter does and as Node.js documents for emit. Prevention: a test that unsubscribes a listener from inside a handler and asserts all others still run."},
        {"type":"callout","tone":"example","title":"Scenario 3: stock goes negative under load, once in a while","text":"Symptom: reservations exceed stock a few times a day. First commands: grep for the read and the write of the stock field and note whether they share a lock scope; run the stress test with 5000 threads; check how many app instances run. You should see the read and write in separate critical sections, or a lock that is per process while there are several processes. Root cause: check-then-act split across lock scopes, or state held in memory with more than one instance. Fix: one critical section for the in-process case, one conditional UPDATE with a row-count check when the database is the truth. Prevention: the stress test in CI asserting the invariant, and a rule that shared state is not kept in process memory."},
        {"type":"callout","tone":"example","title":"Scenario 4: scheduler crashes with TypeError in heapq","text":"Symptom: scheduling a job raises a TypeError saying '<' is not supported between instances, but only sometimes. First commands: read the traceback to the heappush call; print the heap entries' first elements and look for equal timestamps; check whether entries are tuples ending in a callable. You should see two jobs with the same run time. Root cause: tuple comparison falls through to the callable. Fix: insert a sequence number as the second tuple element, per the heapq documentation recipe. Prevention: a test that schedules two jobs at the same instant."},
        {"type":"callout","tone":"example","title":"Scenario 5: customers are billed the default price after a config typo","text":"Symptom: some orders get the flat rate though the config names another strategy. First commands: grep the factory for .get( with a second argument; list the registry keys; diff the config value against them. You should see a key that differs by a letter, as in the 'wieght' example. Root cause: a quiet default hides the unknown key. Fix: index the registry and raise a ValueError listing the known keys. Prevention: validate all configured strategy names against the registry at startup so the service refuses to boot."},
      ],
    },
  ],
  sources: [
      {
          "title": "Python docs: heapq, priority queue implementation notes",
          "url": "https://docs.python.org/3/library/heapq.html",
          "note": "Opened. Source for the entry-counter tie-breaker and mark-as-removed cancellation recipe."
      },
      {
          "title": "Node.js docs: events",
          "url": "https://nodejs.org/api/events.html",
          "note": "Opened (first 100,000 characters). Source for listeners called in order, synchronously, and for removeListener during emit not affecting the emit in progress."
      },
      {
          "title": "Stripe Engineering: Scaling your API with rate limiters",
          "url": "https://stripe.com/blog/rate-limiters",
          "note": "Opened. Source for the four limiter types and the token bucket with Redis for the request rate limiter."
      },
      {
          "title": "Alistair Cockburn: Hexagonal architecture",
          "url": "https://alistair.cockburn.us/hexagonal-architecture/",
          "note": "Opened. Source for the intent, and the definitions of port and adapter."
      },
      {
          "title": "PostgreSQL docs: SELECT, the locking clause",
          "url": "https://www.postgresql.org/docs/current/sql-select.html",
          "note": "Opened. Source for SKIP LOCKED semantics and its queue-like table use case. The lease query in this guide was not executed against a database."
      },
      {
          "title": "Python docs: collections.OrderedDict",
          "url": "https://docs.python.org/3/library/collections.html",
          "note": "Opened. Source for move_to_end, popitem(last=False) and the LRU recipes."
      },
      {
          "title": "Python docs: sqlite3",
          "url": "https://docs.python.org/3/library/sqlite3.html",
          "note": "Opened (first 100,000 characters). Source for Cursor.rowcount on UPDATE and the connect timeout and isolation_level parameters."
      },
      {
          "title": "Design Patterns: Elements of Reusable Object-Oriented Software (Gamma, Helm, Johnson, Vlissides)",
          "note": "Book, not opened for this guide. Original catalogue of strategy, observer, decorator and state; consult it for the full pattern forms."
      },
      {
          "title": "Robert C. Martin, Agile Software Development: Principles, Patterns, and Practices",
          "note": "Book, not opened for this guide. Origin of the SOLID collection; the principle statements here are paraphrased from general knowledge."
      }
  ],
}
