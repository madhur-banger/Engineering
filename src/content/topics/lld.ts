import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'lld',
  number: 26,
  title: 'Low-level design',
  tier: 'Tier 6 · Interview craft',
  emoji: '🧱',
  blurb: 'SOLID, patterns, hexagonal, classic LLD problems.',
  chains: [
    // ───────────────────────── A. SOLID with judgment ─────────────────────────
    {
      id: 'lld-solid',
      title: 'SOLID without the cargo cult',
      level: 'warmup',
      setup:
        "You're in a design round at a mid-size product company. The interviewer has seen candidates recite SOLID and wants to know whether you can apply it with judgment.",
      steps: [
        {
          id: 'lld-solid-1',
          kind: 'open',
          interviewer:
            "Our codebase has an interface for every class, most with exactly one implementation, and people say it's because of SOLID. How do you decide where SOLID actually earns its keep and where it's over-engineering?",
          modelAnswer:
            "I treat SOLID as a set of questions about change, not rules. Single responsibility: does this class have more than one reason to change, like pricing rules and email formatting living together? Open/closed: is there a variation point that really changes, such as payment providers or discount rules, where I'd rather add a class than edit a growing if/elif chain? Dependency inversion matters most at boundaries I want to swap or fake: the database, the clock, the network.\n\nWhat I don't do is add an interface for a pure function or a class with one stable implementation and no test seam. That's speculative generality, and it makes people jump through two files to read one line. My rule is to wait for the second implementation or the first painful test, then extract the abstraction. Refactoring to a seam is cheap in a typed language.\n\nSo the recommendation: invert dependencies at IO boundaries and real variation points, keep everything else concrete, and judge a design by how many files a typical change touches and how easily the business logic runs in a unit test without a database.",
          keyPoints: [
            'Frames SOLID as questions about reasons to change',
            'Applies dependency inversion at IO boundaries and real variation points',
            'Names speculative generality as the over-engineering failure mode',
            'Waits for a second implementation or a testing need before extracting',
            'Judges design by cost of typical changes and testability',
          ],
          code: {
            lang: 'typescript',
            caption: 'Invert only the boundary the domain needs to fake.',
            source:
              "// The domain owns this interface; Stripe is an adapter detail.\nexport interface PaymentGateway {\n  charge(orderId: string, cents: number): Promise<{ ok: boolean; reference: string }>\n}\n\nexport class CheckoutService {\n  constructor(private readonly gateway: PaymentGateway) {}\n\n  async checkout(orderId: string, cents: number) {\n    if (cents <= 0) throw new Error('nothing to charge')\n    return this.gateway.charge(orderId, cents)\n  }\n}",
          },
        },
        {
          id: 'lld-solid-2',
          kind: 'mcq',
          bridge: "That's a sensible stance. Let me check you can spot a violation when you see one.",
          interviewer:
            'A teammate makes ReadOnlyList extend MutableList and has add() raise an exception. Callers that accept a MutableList now crash. Which principle is broken?',
          options: [
            {
              text: 'Single responsibility',
              why: 'SRP is about a class having several reasons to change. Nothing here mixes responsibilities; the problem is substitutability.',
            },
            {
              text: 'Liskov substitution',
              why: 'A subtype must honour the contract of its base type. Code written against MutableList legitimately expects add() to work, so the subclass cannot stand in for it.',
            },
            {
              text: 'Open/closed',
              why: 'Open/closed is about extending behaviour without editing existing code. The extension itself is the problem here, not the need to modify callers.',
            },
            {
              text: 'Interface segregation',
              why: 'ISP is related, since the fix is separate read and write interfaces, but the principle actually violated by the subclass is Liskov substitution.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'lld-solid-3',
          kind: 'oneword',
          bridge: 'Right. The fix there is splitting the interface, which leads to the D in SOLID.',
          interviewer:
            "Which principle says high-level policy should depend on abstractions that it owns, rather than on concrete low-level details like a specific database driver? Give me the name.",
          accepted: ['dependency inversion', 'dependency inversion principle', 'DIP'],
          explanation:
            'Dependency inversion flips the usual source-code dependency: instead of the domain importing the database module, the domain defines the interface and the infrastructure implements it. Do not confuse it with dependency injection, which is just one technique for supplying the implementation.',
        },
        {
          id: 'lld-solid-4',
          kind: 'code-fill',
          bridge: 'Good. Show me what a narrow, consumer-owned abstraction looks like in Python.',
          interviewer: 'Complete the structural interface so any object with a matching send method can be passed in, with no inheritance required.',
          lang: 'python',
          template:
            'from typing import ___\n\nclass Notifier(___):\n    def send(self, user_id: str, text: str) -> None: ...\n\ndef alert_oncall(notifier: Notifier, text: str) -> None:\n    notifier.send("oncall", text)',
          blanks: [['Protocol'], ['Protocol']],
          explanation:
            'typing.Protocol gives structural typing: any class with a compatible send method satisfies Notifier, so the consumer defines the narrow contract it needs and implementers do not have to import or inherit from it.',
        },
      ],
      takeaway:
        'Apply SOLID where change actually happens: invert at IO boundaries and real variation points, keep the rest concrete, and let the second implementation or the first painful test justify an abstraction.',
    },

    // ───────────────────────── B. Composition over inheritance ─────────────────────────
    {
      id: 'lld-composition',
      title: 'Composition over inheritance',
      level: 'warmup',
      setup:
        'The interviewer is reviewing a notifications module that has grown a deep class hierarchy.',
      steps: [
        {
          id: 'lld-composition-1',
          kind: 'open',
          interviewer:
            'We have EmailSender, RetryingEmailSender, LoggingRetryingEmailSender, and now someone wants a rate-limited SMS version of all of those. Why is this hierarchy a problem and how would you restructure it?',
          modelAnswer:
            "This is the classic subclass explosion. Every cross-cutting behaviour, retry, logging, rate limiting, multiplies with every channel, so you get N times M classes, and the behaviour is fixed at compile time with tight coupling to the parent's internals.\n\nI'd define a small `Sender` interface with one method, then implement each channel as a plain class and each behaviour as a wrapper that takes a Sender and implements Sender. That's the decorator pattern, a form of composition. At the composition root I assemble the stack, for example retry around logging around SMS, and I can reorder or drop layers per environment or per customer without touching a class.\n\nThe trade-off is more small objects and a bit of indirection when debugging a stack. Inheritance is still fine for a genuine is-a relationship where the subtype is fully substitutable and the base class was designed for extension. But for sharing behaviour, I default to composition, because it keeps each piece independently testable: I can test the retry wrapper against a fake sender that fails twice.",
          keyPoints: [
            'Identifies N x M subclass explosion',
            'Uses a narrow interface plus wrappers (decorator)',
            'Assembles behaviour at the composition root, runtime-configurable',
            'Notes inheritance is still valid for true is-a, substitutable types',
            'Tests wrappers in isolation with fakes',
          ],
          code: {
            lang: 'typescript',
            caption: 'Behaviours as wrappers around one interface.',
            source:
              "interface Sender {\n  send(to: string, body: string): Promise<void>\n}\n\nclass Retrying implements Sender {\n  constructor(private inner: Sender, private attempts: number) {}\n\n  async send(to: string, body: string) {\n    let last: unknown\n    for (let i = 0; i < this.attempts; i++) {\n      try {\n        return await this.inner.send(to, body)\n      } catch (e) {\n        last = e\n      }\n    }\n    throw last\n  }\n}\n\nconst sender: Sender = new Retrying(new Logging(new SmsSender()), 3)",
          },
        },
        {
          id: 'lld-composition-2',
          kind: 'code-bug',
          bridge: 'Fine. The other classic reason to avoid inheritance is fragility. Find the bug in this counting collection.',
          interviewer:
            'This subclass is meant to count how many items were ever added. Adding three items one by one gives 3, but add_all with three items reports 6. Click the line that causes it.',
          code: {
            lang: 'python',
            source:
              'class Bag:\n    def __init__(self):\n        self.items = []\n\n    def add(self, x):\n        self.items.append(x)\n\n    def add_all(self, xs):\n        for x in xs:\n            self.add(x)\n\n\nclass CountingBag(Bag):\n    def __init__(self):\n        super().__init__()\n        self.added = 0\n\n    def add(self, x):\n        self.added += 1\n        super().add(x)\n\n    def add_all(self, xs):\n        self.added += len(xs)\n        super().add_all(xs)',
          },
          bugLines: [23],
          explanation:
            'The base add_all is implemented by calling self.add, which dispatches to the overridden add and counts each item a second time. The subclass depends on an undocumented implementation detail of its parent, the fragile base class problem. Wrapping a Bag instead of subclassing it, and counting only in the wrapper, removes the coupling.',
          fixedSource:
            'class CountingBag:\n    def __init__(self):\n        self._bag = Bag()\n        self.added = 0\n\n    def add(self, x):\n        self.added += 1\n        self._bag.add(x)\n\n    def add_all(self, xs):\n        for x in xs:\n            self.add(x)',
        },
        {
          id: 'lld-composition-3',
          kind: 'mcq',
          bridge: "Exactly, that's the fragile base class. So is inheritance ever the right call?",
          interviewer: 'Which situation is the strongest case for using inheritance?',
          options: [
            {
              text: 'Two classes share a few helper methods and you want to avoid copying them',
              why: 'Reusing code alone is a weak reason. A shared helper function or a composed collaborator gives the reuse without tying the types together.',
            },
            {
              text: 'A framework documents a base class designed for extension, and your type is a true, fully substitutable specialisation',
              why: 'Designed-for-extension base classes with a stable, documented contract, plus genuine is-a substitutability, are where inheritance is safe and idiomatic.',
            },
            {
              text: 'You want to change behaviour at runtime based on configuration',
              why: 'Inheritance fixes behaviour at class definition. Runtime variation is what strategy and decorator composition are for.',
            },
            {
              text: 'You want to mix several unrelated behaviours into one class',
              why: 'Stacking behaviours through inheritance leads to deep hierarchies or multiple-inheritance diamonds. Composition scales much better here.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'lld-composition-4',
          kind: 'oneword',
          bridge: 'Agreed. One naming check before we move on.',
          interviewer:
            'What is the name of the pattern where an object wraps another object that has the same interface, adding behaviour before or after delegating to it?',
          accepted: ['decorator', 'decorator pattern'],
          explanation:
            'The decorator wraps a component implementing the same interface and delegates to it, adding behaviour such as retries, logging, caching or metrics. It is how you layer cross-cutting concerns without subclassing.',
        },
      ],
      takeaway:
        'Share behaviour by wrapping and delegating to a narrow interface rather than by subclassing; reserve inheritance for documented, genuinely substitutable extension points.',
    },

    // ───────────────────────── C. Strategy and factory ─────────────────────────
    {
      id: 'lld-strategy-factory',
      title: 'Strategy and factory',
      level: 'core',
      setup:
        "You're asked to clean up a checkout service whose shipping-cost function has grown into a long conditional.",
      steps: [
        {
          id: 'lld-strategy-factory-1',
          kind: 'open',
          interviewer:
            'Our shipping cost function is a 60-line if/elif over carrier and service level, and every new carrier means editing it. How would you restructure it, and where does the creation of the right object happen?',
          modelAnswer:
            "I'd use the strategy pattern: define a small `ShippingStrategy` interface with a `cost(order)` method, and one class per pricing rule such as flat rate, weight-based, and a carrier API adapter. The checkout code depends only on the interface, so adding a carrier is a new class and one registration, not an edit to a shared conditional. That's open/closed in practice, and each strategy is unit-testable on its own.\n\nSelection is a separate concern, and I'd put it in a factory or registry: a dict from a config key like `'flat'` to a constructor, built at startup. The important detail is to fail loudly on an unknown key, because silently falling back to a default price is a nasty production bug.\n\nTrade-offs: for three stable branches that never change, a plain function with an if is simpler and I'd leave it. I'd also keep strategies stateless, or immutable, so one instance can be shared across threads. I'd measure success by whether adding the next carrier touches one new file and its tests.",
          keyPoints: [
            'Defines a narrow strategy interface, one class per rule',
            'Separates selection (factory/registry) from use',
            'Fails loudly on unknown keys',
            'Admits a plain conditional is fine when variation is small and stable',
            'Keeps strategies stateless so they can be shared safely',
          ],
          code: {
            lang: 'python',
            caption: 'Strategies plus a registry that fails loudly.',
            source:
              'from typing import Protocol\n\nclass ShippingStrategy(Protocol):\n    def cost(self, weight_kg: float) -> int: ...\n\nclass FlatRate:\n    def cost(self, weight_kg: float) -> int:\n        return 500\n\nclass ByWeight:\n    def cost(self, weight_kg: float) -> int:\n        return int(300 + 120 * weight_kg)\n\n_REGISTRY: dict[str, type[ShippingStrategy]] = {"flat": FlatRate, "weight": ByWeight}\n\ndef make_strategy(name: str) -> ShippingStrategy:\n    try:\n        return _REGISTRY[name]()\n    except KeyError:\n        raise ValueError(f"unknown shipping strategy: {name}") from None',
          },
        },
        {
          id: 'lld-strategy-factory-2',
          kind: 'code-fill',
          bridge: 'Good. Let me see you write the registry piece yourself.',
          interviewer: 'Fill in the factory so unknown names raise instead of defaulting, and the right class is instantiated.',
          lang: 'python',
          template:
            'REGISTRY = {"flat": FlatRate, "weight": ByWeight}\n\ndef make_strategy(name: str):\n    cls = REGISTRY.___(name)\n    if cls is ___:\n        raise ValueError(f"unknown strategy: {name}")\n    return ___()',
          blanks: [['get'], ['None'], ['cls']],
          explanation:
            'dict.get returns None for a missing key, which we then turn into an explicit error. The class is looked up once and instantiated with cls(). Raising here surfaces config typos at startup or request time instead of billing the wrong amount.',
        },
        {
          id: 'lld-strategy-factory-3',
          kind: 'code-bug',
          bridge: 'Now the version someone actually wrote in our repo. What is wrong?',
          interviewer: 'A customer was charged a flat 500 for a heavy parcel after a config typo said "wieght". Click the line responsible.',
          code: {
            lang: 'python',
            source:
              'REGISTRY = {"flat": FlatRate, "weight": ByWeight}\n\ndef make_strategy(name: str) -> ShippingStrategy:\n    return REGISTRY.get(name, FlatRate)()',
          },
          bugLines: [4],
          explanation:
            'The default in dict.get silently maps any unknown name to FlatRate, hiding the misconfiguration and producing wrong prices. Prefer indexing with a clear error, or validate the config against the registry keys at startup.',
          fixedSource:
            'def make_strategy(name: str) -> ShippingStrategy:\n    try:\n        return REGISTRY[name]()\n    except KeyError:\n        raise ValueError(f"unknown strategy: {name}") from None',
        },
        {
          id: 'lld-strategy-factory-4',
          kind: 'mcq',
          bridge: 'Good catch. Last one: judgment about when to reach for the pattern at all.',
          interviewer:
            'A function has three branches for three tax regions. The rules have not changed in five years and nobody has asked for a fourth. What do you do?',
          options: [
            {
              text: 'Introduce a TaxStrategy interface and a factory now, to be ready for more regions',
              why: 'This is speculative generality. You pay indirection and extra files today for a variation that may never arrive.',
            },
            {
              text: 'Leave the small, tested conditional and extract a strategy only when a fourth region or a hard-to-test rule appears',
              why: 'Patterns should be pulled in by pain. A short, stable, tested conditional is the simplest correct design, and extracting later is cheap.',
            },
            {
              text: 'Move the branches into a database table of if-conditions interpreted at runtime',
              why: 'A homemade rules engine is far more complex than three branches and is harder to test and debug than code.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Strategy isolates a varying rule behind a narrow interface, a registry selects it and must fail loudly on unknown keys, and a short stable conditional does not deserve a pattern.',
    },

    // ───────────────────────── D. Observer ─────────────────────────
    {
      id: 'lld-observer',
      title: 'Observer and event emitters',
      level: 'core',
      setup: 'The interviewer wants an in-process event mechanism for an order service so that email, analytics and inventory can react to order placement.',
      steps: [
        {
          id: 'lld-observer-1',
          kind: 'open',
          interviewer:
            'When an order is placed, we need to send a receipt, update analytics and reserve stock. How do you design that with the observer pattern, and what can go wrong when listeners multiply?',
          modelAnswer:
            "I'd have the order service own a small event bus with typed events: `subscribe(eventType, handler)` returns an unsubscribe function, and `publish(event)` calls the handlers. The service publishes `OrderPlaced` and doesn't know who listens, which keeps it decoupled from email and analytics.\n\nThe failure modes are what I'd focus on. First, isolation: one handler throwing must not stop the others or fail the order, so I wrap each call and log or route errors. Second, mutation during dispatch: if a handler unsubscribes itself, iterating a live list skips the next listener, so I iterate over a snapshot. Third, synchronous handlers run in the caller's request path, so a slow analytics call adds latency. Fourth, leaks: a long-lived bus holding short-lived listeners that never unsubscribe, the lapsed listener problem.\n\nAnd a design limit: in-process observers have no durability. If the receipt must be sent even if the process dies, I want an outbox and a queue, not an event emitter. Stock reservation is part of the transaction and shouldn't be an observer at all.",
          keyPoints: [
            'Typed events, subscribe returns an unsubscribe handle',
            'Isolates handler failures from each other and from the publisher',
            'Iterates over a snapshot to survive mutation during dispatch',
            'Warns about sync handlers in the request path and listener leaks',
            'Knows in-process observers are not durable; critical work needs an outbox/queue',
          ],
          code: {
            lang: 'typescript',
            caption: 'A small, safer event bus.',
            source:
              "type Handler<E> = (event: E) => void\n\nexport class EventBus<E> {\n  private handlers: Handler<E>[] = []\n\n  subscribe(h: Handler<E>): () => void {\n    this.handlers.push(h)\n    return () => {\n      this.handlers = this.handlers.filter((x) => x !== h)\n    }\n  }\n\n  publish(event: E): void {\n    for (const h of [...this.handlers]) {\n      try {\n        h(event)\n      } catch (err) {\n        console.error('handler failed', err)\n      }\n    }\n  }\n}",
          },
        },
        {
          id: 'lld-observer-2',
          kind: 'code-bug',
          bridge: 'You mentioned dispatch-time mutation. Spot it here.',
          interviewer:
            'A one-shot listener removes itself after firing, and since then the listener registered right after it sometimes never runs. Which line is the problem?',
          code: {
            lang: 'typescript',
            source:
              "class Emitter {\n  private handlers: Array<(e: string) => void> = []\n\n  on(h: (e: string) => void) {\n    this.handlers.push(h)\n  }\n\n  off(h: (e: string) => void) {\n    const i = this.handlers.indexOf(h)\n    if (i >= 0) this.handlers.splice(i, 1)\n  }\n\n  emit(e: string) {\n    for (const h of this.handlers) h(e)\n  }\n}",
          },
          bugLines: [14],
          explanation:
            'Iterating the live array while a handler calls off() splices it, shifting later elements left, so the iterator skips the next handler. Iterate over a copy: for (const h of [...this.handlers]) h(e).',
          fixedSource:
            '  emit(e: string) {\n    for (const h of [...this.handlers]) h(e)\n  }',
        },
        {
          id: 'lld-observer-3',
          kind: 'oneword',
          bridge: 'Right. And the memory problem?',
          interviewer:
            'What is the name of the memory leak where a long-lived subject keeps references to short-lived listeners that were registered but never unsubscribed?',
          accepted: ['lapsed listener', 'lapsed listener problem'],
          explanation:
            'The lapsed listener problem keeps listeners, and everything they capture, reachable through the subject. Fixes include returning unsubscribe handles, tying subscriptions to a lifecycle such as a component unmount, or holding weak references.',
        },
        {
          id: 'lld-observer-4',
          kind: 'mcq',
          bridge: 'Good. Finally, the durability question.',
          interviewer:
            'The receipt email must be sent exactly once per order even if the service crashes right after the order commits. Which design fits?',
          options: [
            {
              text: 'An in-process observer that sends the email right after the commit',
              why: 'If the process dies between the commit and the send, the event is lost forever. In-process observers have no durability.',
            },
            {
              text: 'Write an outbox row in the same transaction as the order, and have a relay publish it to a queue consumed idempotently',
              why: 'The outbox makes the event durable atomically with the order, and an idempotent consumer tolerates redelivery, giving effectively-once behaviour.',
            },
            {
              text: 'Send the email before committing the order',
              why: 'If the commit then fails, the customer gets a receipt for an order that does not exist.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Observers decouple publisher from reactions, but dispatch needs failure isolation and a snapshot, listeners need an unsubscribe path, and anything that must survive a crash belongs in an outbox, not an emitter.',
    },

    // ───────────────────────── E. Repository and DI ─────────────────────────
    {
      id: 'lld-repo-di',
      title: 'Repository pattern and dependency injection',
      level: 'core',
      setup:
        'You are asked to make an invoicing service testable without a database after a test suite that takes 12 minutes because everything hits Postgres.',
      steps: [
        {
          id: 'lld-repo-di-1',
          kind: 'open',
          interviewer:
            'Business logic for invoices currently builds SQL inline and constructs its own database connection. How would you restructure it so the logic can be unit-tested with no database and no network?',
          modelAnswer:
            "I'd put the persistence behind a repository interface owned by the domain or service layer: `InvoiceRepository` with `get(id)` and `save(invoice)`, speaking in domain objects, not rows. The service receives it through its constructor, which is dependency injection. The Postgres implementation lives in an adapter that maps rows to entities; for tests I write a tiny in-memory fake backed by a dict.\n\nThen the unit tests for things like 'applies late fee after 30 days' build a service with the fake repository and a fixed clock and run in milliseconds, with no mocks of SQL. I keep a smaller set of integration tests that run the real adapter against a real Postgres, ideally in a container, to prove the mapping and the queries.\n\nWiring happens in one composition root at application startup, not in a service locator and not with global singletons. Trade-offs: a repository is an extra layer, and leaky ones that expose query builders defeat the purpose, so I keep methods intention-revealing like `find_overdue(before)`. For a simple CRUD app a repository may be overkill, but it earns its place where the domain logic is non-trivial.",
          keyPoints: [
            'Interface owned by the domain/service, speaking domain objects',
            'Constructor injection, wired in one composition root',
            'In-memory fake plus injected clock for fast unit tests',
            'Keeps a few integration tests for the real adapter',
            'Avoids leaky repositories and global singletons',
          ],
          code: {
            lang: 'python',
            caption: 'Service with an injected repository and clock, tested against a fake.',
            source:
              'from dataclasses import dataclass\nfrom datetime import datetime, timedelta\nfrom typing import Callable, Protocol\n\n@dataclass\nclass Invoice:\n    id: str\n    amount: int\n    due: datetime\n    late_fee: int = 0\n\nclass InvoiceRepository(Protocol):\n    def get(self, invoice_id: str) -> Invoice: ...\n    def save(self, invoice: Invoice) -> None: ...\n\nclass InvoiceService:\n    def __init__(self, repo: InvoiceRepository, clock: Callable[[], datetime]):\n        self._repo = repo\n        self._clock = clock\n\n    def apply_late_fee(self, invoice_id: str) -> Invoice:\n        inv = self._repo.get(invoice_id)\n        if self._clock() - inv.due > timedelta(days=30):\n            inv.late_fee = inv.amount // 10\n            self._repo.save(inv)\n        return inv\n\nclass InMemoryInvoices:\n    def __init__(self):\n        self.rows: dict[str, Invoice] = {}\n    def get(self, invoice_id: str) -> Invoice:\n        return self.rows[invoice_id]\n    def save(self, invoice: Invoice) -> None:\n        self.rows[invoice.id] = invoice',
          },
        },
        {
          id: 'lld-repo-di-2',
          kind: 'code-fill',
          bridge: 'Good. Show me the TypeScript version of the wiring.',
          interviewer: 'Complete the constructor injection and the test setup. The fake is named InMemoryInvoiceRepository.',
          lang: 'typescript',
          template:
            'interface InvoiceRepository {\n  save(invoice: Invoice): Promise<void>\n}\n\nclass InvoiceService {\n  constructor(private readonly repo: ___) {}\n}\n\nconst service = new InvoiceService(new ___())',
          blanks: [['InvoiceRepository'], ['InMemoryInvoiceRepository']],
          explanation:
            'The service depends on the InvoiceRepository interface, never on a concrete class, so the test passes the in-memory fake and production passes the Postgres adapter, with the choice made at the composition root.',
        },
        {
          id: 'lld-repo-di-3',
          kind: 'code-bug',
          bridge: 'Now spot what a well-meaning teammate did.',
          interviewer:
            'The service accepts a repository, so it looks injectable, yet importing the module opens a database connection and tests share state. Which line is wrong?',
          code: {
            lang: 'python',
            source:
              'class InvoiceService:\n    def __init__(self, repo=PostgresInvoiceRepository(DATABASE_URL)):\n        self._repo = repo\n\n    def total_due(self, customer_id):\n        return sum(i.amount for i in self._repo.list_for(customer_id))',
          },
          bugLines: [2],
          explanation:
            'A default argument is evaluated once at function definition time, which is import time. That opens a real connection on import and makes one shared repository instance the default for every service. Make the parameter required, or use None and construct in the composition root.',
          fixedSource:
            'class InvoiceService:\n    def __init__(self, repo: InvoiceRepository):\n        self._repo = repo',
        },
        {
          id: 'lld-repo-di-4',
          kind: 'mcq',
          bridge: 'Right. And where does all this get assembled?',
          interviewer: 'Where should concrete implementations be chosen and wired together?',
          options: [
            {
              text: 'Inside each service, which constructs its own dependencies with new',
              why: 'That hard-codes the choice into the service and defeats testing and swapping.',
            },
            {
              text: 'In a global service locator that every class calls to look things up',
              why: 'A locator hides dependencies, makes them implicit and order-dependent, and is hard to fake per test.',
            },
            {
              text: 'In a single composition root near the application entry point, which passes dependencies explicitly',
              why: 'One place that knows all the concrete types keeps everything else decoupled, and explicit constructor parameters make dependencies visible.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'Hide persistence behind a domain-owned repository interface, inject it and a clock through constructors, and wire concrete classes in one composition root so business logic tests run with no database.',
    },

    // ───────────────────────── F. Hexagonal architecture ─────────────────────────
    {
      id: 'lld-hexagonal',
      title: 'Layered and hexagonal architecture',
      level: 'core',
      setup: "The interviewer is looking at your refactored project: API, service, repository and domain layers.",
      steps: [
        {
          id: 'lld-hexagonal-1',
          kind: 'open',
          interviewer:
            'Explain how you would lay out a FastAPI service in clean or hexagonal style. What depends on what, and what are you buying for the extra ceremony?',
          modelAnswer:
            "The core idea is the dependency rule: source-code dependencies point inward. The domain, entities and business rules, imports nothing from FastAPI, SQLAlchemy or boto3. Around it sits an application layer of use cases or services that orchestrates the domain and defines ports, interfaces for what it needs, like a repository or a payment gateway. On the outside are adapters: inbound ones such as FastAPI routes that translate HTTP into a use case call, and outbound ones such as a Postgres repository that implements a port.\n\nWhat I buy is testability and replaceability. Domain rules run as plain unit tests; use cases run against in-memory fakes; I only need a real database for adapter tests. Framework upgrades or swapping SQS for Kafka touch an adapter, not the rules.\n\nCosts: more files, mapping between API models, domain entities and rows, and a risk of ceremony in a CRUD service. I'd start with clear folders (`domain`, `app`, `adapters`) and keep the rule enforceable, for example with an import-linter check in CI, rather than building every layer on day one. Transactions are controlled by the use case through a unit-of-work port, not by routes.",
          keyPoints: [
            'States the dependency rule: dependencies point inward to the domain',
            'Distinguishes ports (interfaces) from inbound and outbound adapters',
            'Benefit: unit tests without framework, IO or database',
            'Names the costs: mapping and ceremony, scale to the complexity',
            'Enforces the rule mechanically; use cases own transactions',
          ],
          code: {
            lang: 'text',
            caption: 'One workable layout.',
            source:
              'src/\n  domain/          entities, value objects, domain errors (no framework imports)\n  app/             use cases, ports (Protocols), unit-of-work\n  adapters/\n    api/           FastAPI routers, request/response models, error mapping\n    db/            SQLAlchemy repositories implementing the ports\n    queue/         SQS publisher implementing the EventPublisher port\n  main.py          composition root: builds adapters, injects into use cases',
          },
        },
        {
          id: 'lld-hexagonal-2',
          kind: 'oneword',
          bridge: 'You used the terminology, so let me check it precisely.',
          interviewer:
            'In hexagonal architecture, what is the name for the interface the application defines to describe something it needs from the outside world, such as persistence or messaging?',
          accepted: ['port', 'ports', 'outbound port'],
          explanation:
            'A port is the interface owned by the application core. Adapters plug into ports: inbound adapters (HTTP, CLI) drive the core, and outbound adapters (database, queue) implement the ports the core calls.',
        },
        {
          id: 'lld-hexagonal-3',
          kind: 'code-bug',
          bridge: 'Good. Now find where this domain model breaks the dependency rule.',
          interviewer: 'This Account entity works, but unit-testing it requires the web framework installed and ties business rules to HTTP. Which line is the problem?',
          code: {
            lang: 'python',
            source:
              'from fastapi import HTTPException\n\nclass Account:\n    def __init__(self, balance: int):\n        self.balance = balance\n\n    def withdraw(self, amount: int) -> None:\n        if amount > self.balance:\n            raise HTTPException(status_code=409, detail="insufficient funds")\n        self.balance -= amount',
          },
          bugLines: [1, 9],
          explanation:
            'The domain now depends on the web framework and encodes an HTTP status code. Raise a domain exception such as InsufficientFunds and let the inbound API adapter map it to a 409, so the same rule works from a CLI, a worker or a test.',
          fixedSource:
            'class InsufficientFunds(Exception):\n    pass\n\nclass Account:\n    def withdraw(self, amount: int) -> None:\n        if amount > self.balance:\n            raise InsufficientFunds()\n        self.balance -= amount',
        },
        {
          id: 'lld-hexagonal-4',
          kind: 'open',
          bridge: 'Exactly. Now defend the testing strategy that falls out of this layout.',
          interviewer:
            'You have domain, use cases and adapters. What would your test pyramid look like, and what would you refuse to mock?',
          modelAnswer:
            "At the bottom, many fast unit tests of domain entities and value objects, with no fakes at all because they are pure logic. Above that, use-case tests using in-memory fakes for the ports and a fixed clock; these cover the orchestration, such as 'withdraw fails and nothing is saved'. Then a modest layer of adapter integration tests: the Postgres repository against a real Postgres in a container, and the FastAPI routes through a test client with the use case faked or real, to prove serialization, status codes and error mapping. At the top, a few end-to-end smoke tests.\n\nWhat I refuse to do is mock the database driver or ORM session in the use-case tests. Those mocks assert on call sequences, so they pass while the SQL is wrong and break on harmless refactors. A fake that behaves like the port is a better double. I also avoid mocking the thing under test's own collaborators in the domain, since pure functions need none.\n\nThe measure of success is that the bulk of the suite runs in seconds with no network, and that when a bug escapes, I can say which layer's test should have caught it.",
          keyPoints: [
            'Many fast domain tests with no doubles',
            'Use-case tests with in-memory fakes and a fixed clock',
            'Adapter tests against real infrastructure in containers',
            'Avoids mocking ORM sessions and driver calls',
            'Measures by suite speed and which layer should catch a bug',
          ],
          code: {
            lang: 'python',
            caption: 'A use-case test with no database.',
            source:
              'def test_withdraw_failure_saves_nothing():\n    repo = InMemoryAccounts({"a1": Account(balance=50)})\n    use_case = Withdraw(repo)\n\n    with pytest.raises(InsufficientFunds):\n        use_case.execute("a1", 80)\n\n    assert repo.get("a1").balance == 50',
          },
        },
      ],
      takeaway:
        'Dependencies point inward: the domain knows nothing of frameworks, use cases define ports, adapters implement them, and the payoff is a test pyramid where most logic runs with no database and no network.',
    },

    // ───────────────────────── G. Concurrency in design ─────────────────────────
    {
      id: 'lld-concurrency',
      title: 'Thread safety and shared mutable state',
      level: 'deep',
      setup:
        'Your in-memory inventory component is going to be called from multiple threads in a web server. The interviewer probes how you keep it correct.',
      steps: [
        {
          id: 'lld-concurrency-1',
          kind: 'open',
          interviewer:
            'Design an inventory reservation component used by many request threads at once. How do you make it thread-safe, and which techniques do you prefer to plain locking?',
          modelAnswer:
            "My preference order is: avoid shared mutable state, then make shared data immutable, then confine mutation to one owner, and only then lock. Immutable value objects and stateless strategies are safe to share freely. Where state must be mutated, I either confine it to a single thread or actor with a queue in front, or protect it with a lock.\n\nFor reservation the real hazard is check-then-act: reading the stock, deciding there is enough, then decrementing. If the read and the write are not in one critical section, two threads both pass the check and oversell. So the check and the update sit under the same lock, and I keep the critical section small and never call out to unknown code or do IO while holding it. With several locks I fix an acquisition order to avoid deadlock, or use one coarser lock until profiling shows contention.\n\nOn a multi-process deployment none of this matters, since each process has its own memory, so the source of truth must be the database, with an atomic `UPDATE ... WHERE stock >= :qty` or optimistic versioning. I'd verify with a stress test that hammers reserve from many threads and asserts stock never goes negative.",
          keyPoints: [
            'Prefers immutability, confinement, then locks',
            'Identifies check-then-act as the core race',
            'Keeps critical sections small, no IO under the lock, consistent lock ordering',
            'Recognises per-process memory is not shared across instances; database is the authority',
            'Verifies with a concurrent stress test',
          ],
          code: {
            lang: 'python',
            caption: 'Check and update inside one critical section.',
            source:
              'import threading\n\nclass Inventory:\n    def __init__(self, stock: dict[str, int]):\n        self._stock = dict(stock)\n        self._lock = threading.Lock()\n\n    def reserve(self, sku: str, qty: int) -> bool:\n        with self._lock:\n            if self._stock.get(sku, 0) < qty:\n                return False\n            self._stock[sku] -= qty\n            return True',
          },
        },
        {
          id: 'lld-concurrency-2',
          kind: 'code-bug',
          bridge: 'Good. A teammate wrote their own version. What is wrong with it?',
          interviewer: 'It uses a lock, and yet under load stock occasionally goes negative. Click the line where the race lives.',
          code: {
            lang: 'python',
            source:
              'class Inventory:\n    def reserve(self, sku, qty):\n        with self._lock:\n            available = self._stock.get(sku, 0)\n        if available >= qty:\n            with self._lock:\n                self._stock[sku] = available - qty\n            return True\n        return False',
          },
          bugLines: [5],
          explanation:
            'The lock is released between reading the stock and writing it, so two threads can both read 10, both pass the check, and both write the stale value. The check and the update must be one atomic section, and the update should use the current value rather than the stale local copy.',
          fixedSource:
            'def reserve(self, sku, qty):\n    with self._lock:\n        if self._stock.get(sku, 0) < qty:\n            return False\n        self._stock[sku] -= qty\n        return True',
        },
        {
          id: 'lld-concurrency-3',
          kind: 'mcq',
          bridge: 'Right. Many people assume the language protects them here.',
          interviewer: 'In CPython, does the global interpreter lock make `counter += 1` safe when many threads run it on a shared integer attribute?',
          options: [
            {
              text: 'Yes, the GIL makes every statement atomic',
              why: 'The GIL serialises bytecode execution but can switch threads between bytecodes. The read-modify-write in += is several bytecodes.',
            },
            {
              text: 'No, it is a read, add and store sequence, and a thread switch in between loses updates',
              why: 'Augmented assignment is not atomic. Two threads can read the same value and both write value + 1, losing an increment. Use a lock or an atomic structure.',
            },
            {
              text: 'Yes, but only in Python 3.12 and later',
              why: 'No Python version makes += on a shared attribute atomic; the language semantics are unchanged, and free-threaded builds make explicit locking even more important.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'lld-concurrency-4',
          kind: 'code-fill',
          bridge: 'So we need the lock. Write it.',
          interviewer: 'Complete a thread-safe counter.',
          lang: 'python',
          template:
            'import threading\n\nclass Counter:\n    def __init__(self):\n        self._lock = threading.___()\n        self._n = 0\n\n    def incr(self) -> int:\n        with self.___:\n            self._n += 1\n            return self._n',
          blanks: [['Lock', 'RLock'], ['_lock']],
          explanation:
            'threading.Lock provides mutual exclusion, and using it as a context manager guarantees release even on exceptions. RLock also works but is only needed when the same thread must re-enter the lock.',
        },
      ],
      takeaway:
        'Prefer immutability and confinement over locks; where you do lock, put check and act in one small critical section, and remember that per-process locks do not protect state shared across instances.',
    },

    // ───────────────────────── H. LRU/TTL KV store ─────────────────────────
    {
      id: 'lld-lru-ttl',
      title: 'In-memory key-value store with TTL and LRU',
      level: 'core',
      setup: 'A classic whiteboard problem: build a bounded in-memory cache with expiry.',
      steps: [
        {
          id: 'lld-lru-ttl-1',
          kind: 'open',
          interviewer:
            'Design an in-memory key-value store with a maximum capacity, per-key TTL and least-recently-used eviction. Walk me through data structures, expiry and testing.',
          modelAnswer:
            "For O(1) get and put I need a hash map plus an ordering structure. The textbook answer is a dict pointing into a doubly linked list, with the most recent at the head; in Python an `OrderedDict` does exactly that, with `move_to_end` on access and `popitem(last=False)` to evict the oldest. Each entry stores the value and an absolute expiry time.\n\nFor TTL I'd use lazy expiration: on `get`, if the entry is expired I delete it and return a miss. That costs nothing for keys nobody reads, so I add a bounded periodic sweep, or purge some expired entries on writes, so dead keys don't occupy capacity forever. An alternative is a min-heap of expiry times, which gives exact eviction order at the cost of extra bookkeeping on updates.\n\nTwo things I'd call out. First, inject the clock, a callable returning a monotonic time, so tests can advance time without sleeping. Second, thread safety: get mutates recency order, so even reads need the lock. Edge cases: updating an existing key at full capacity must not evict anyone, and a TTL of zero or negative should be rejected or treated as immediately expired. I'd test eviction order, expiry boundaries and concurrent access.",
          keyPoints: [
            'Hash map plus recency ordering for O(1) get/put (OrderedDict or linked list)',
            'Lazy expiry on read plus a bounded sweep or heap',
            'Injects a monotonic clock so tests do not sleep',
            'Notes get mutates order so reads also need locking',
            'Handles update-at-capacity and invalid TTL edge cases',
          ],
          code: {
            lang: 'python',
            caption: 'LRU + TTL with an injected clock.',
            source:
              'import threading\nimport time\nfrom collections import OrderedDict\nfrom typing import Callable, Optional\n\nclass TTLCache:\n    def __init__(self, capacity: int, clock: Callable[[], float] = time.monotonic):\n        self._capacity = capacity\n        self._clock = clock\n        self._data: OrderedDict[str, tuple[object, float]] = OrderedDict()\n        self._lock = threading.Lock()\n\n    def get(self, key: str) -> Optional[object]:\n        with self._lock:\n            item = self._data.get(key)\n            if item is None:\n                return None\n            value, expires_at = item\n            if self._clock() >= expires_at:\n                del self._data[key]\n                return None\n            self._data.move_to_end(key)\n            return value\n\n    def put(self, key: str, value: object, ttl: float) -> None:\n        with self._lock:\n            if key in self._data:\n                self._data.move_to_end(key)\n            elif len(self._data) >= self._capacity:\n                self._data.popitem(last=False)\n            self._data[key] = (value, self._clock() + ttl)',
          },
        },
        {
          id: 'lld-lru-ttl-2',
          kind: 'code-fill',
          bridge: 'Good. Fill in the core LRU operations.',
          interviewer: 'Complete get and eviction using OrderedDict.',
          lang: 'python',
          template:
            'def get(self, key):\n    if key not in self._d:\n        return None\n    self._d.___(key)\n    return self._d[key]\n\ndef _evict(self):\n    self._d.popitem(last=___)',
          blanks: [['move_to_end'], ['False']],
          explanation:
            'move_to_end marks the key as most recently used, and popitem(last=False) removes the oldest entry at the front, which is the least recently used one.',
        },
        {
          id: 'lld-lru-ttl-3',
          kind: 'code-bug',
          bridge: 'Now find the capacity bug in this put.',
          interviewer: 'With capacity 2 holding a and b, calling put("a", 99) loses b. Which line is wrong?',
          code: {
            lang: 'python',
            source:
              'def put(self, key, value):\n    if len(self._d) >= self.capacity:\n        self._d.popitem(last=False)\n    self._d[key] = value\n    self._d.move_to_end(key)',
          },
          bugLines: [2],
          explanation:
            'The capacity check ignores whether the key already exists. Overwriting an existing key does not grow the cache, so evicting is wrong and drops an unrelated entry. Check "key not in self._d" before evicting.',
          fixedSource:
            'def put(self, key, value):\n    if key not in self._d and len(self._d) >= self.capacity:\n        self._d.popitem(last=False)\n    self._d[key] = value\n    self._d.move_to_end(key)',
        },
        {
          id: 'lld-lru-ttl-4',
          kind: 'oneword',
          bridge: 'Good. Last question on expiry strategy.',
          interviewer:
            'What do we call the approach of removing an expired entry only when it is next accessed, rather than with a background timer or thread?',
          accepted: ['lazy expiration', 'lazy expiry', 'lazy deletion', 'lazy eviction', 'lazy'],
          explanation:
            'Lazy expiration checks the deadline on access, so it needs no extra thread and costs nothing for untouched keys. Its weakness is that never-read expired keys keep occupying memory, which is why it is usually paired with a periodic sweep.',
        },
      ],
      takeaway:
        'A hash map plus recency order gives O(1) LRU; combine lazy expiry with a bounded sweep, inject the clock, lock reads too, and watch the update-at-capacity edge case.',
    },

    // ───────────────────────── I. Rate limiter ─────────────────────────
    {
      id: 'lld-rate-limiter',
      title: 'Designing a rate limiter',
      level: 'deep',
      setup: 'The interviewer asks for a per-client rate limiter, first as a class, then as a distributed component.',
      steps: [
        {
          id: 'lld-rate-limiter-1',
          kind: 'open',
          interviewer:
            'Design a rate limiter class that allows a client at most 100 requests per minute but tolerates short bursts. Which algorithm, what is the interface, and how do you test it?',
          modelAnswer:
            "I'd use a token bucket. Each client key has a bucket with a capacity, say 100 tokens, refilled continuously at a steady rate, 100 per 60 seconds. A request consumes one token and is rejected if none remain. It allows bursts up to capacity while enforcing the average rate, and the state per key is tiny: a token count and a last-refill timestamp, with refill computed lazily on each call instead of by a timer.\n\nInterface: `allow(key) -> bool`, maybe returning retry-after seconds so the API can send a 429 with a `Retry-After` header. Keep the algorithm behind an interface so a sliding window or fixed window can be swapped in. Fixed windows are the simplest but allow up to roughly double the limit across a window boundary; sliding window log is exact but costs memory per request; sliding window counter approximates it cheaply.\n\nImplementation details: inject a monotonic clock so tests can step time, cap the refilled tokens at capacity, guard each bucket with a lock, and evict idle keys so the map doesn't grow forever. I'd test burst, steady rate, refill after idle and the cap.",
          keyPoints: [
            'Token bucket: capacity, refill rate, lazy refill from timestamps',
            'Compares fixed window (boundary burst) with sliding window',
            'Returns retry-after information for 429 responses',
            'Injected monotonic clock, cap at capacity, per-bucket lock',
            'Evicts idle keys and tests burst, steady state and refill',
          ],
          code: {
            lang: 'python',
            caption: 'Token bucket with lazy refill.',
            source:
              'import threading\nimport time\n\nclass TokenBucket:\n    def __init__(self, capacity: float, per_second: float, clock=time.monotonic):\n        self._capacity = capacity\n        self._rate = per_second\n        self._clock = clock\n        self._tokens = capacity\n        self._last = clock()\n        self._lock = threading.Lock()\n\n    def allow(self) -> bool:\n        with self._lock:\n            now = self._clock()\n            self._tokens = min(self._capacity, self._tokens + (now - self._last) * self._rate)\n            self._last = now\n            if self._tokens >= 1:\n                self._tokens -= 1\n                return True\n            return False',
          },
        },
        {
          id: 'lld-rate-limiter-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a version from a code review. What is wrong?',
          interviewer: 'After a client goes idle for an hour and returns, it fires thousands of requests in a burst that all succeed. Click the line.',
          code: {
            lang: 'python',
            source:
              'def allow(self) -> bool:\n    now = self._clock()\n    self._tokens += (now - self._last) * self._rate\n    self._last = now\n    if self._tokens >= 1:\n        self._tokens -= 1\n        return True\n    return False',
          },
          bugLines: [3],
          explanation:
            'The refill is never capped at the bucket capacity, so idle time accumulates unlimited tokens and the burst allowance becomes unbounded. Use min(capacity, tokens + elapsed * rate).',
          fixedSource:
            '    self._tokens = min(self._capacity, self._tokens + (now - self._last) * self._rate)',
        },
        {
          id: 'lld-rate-limiter-3',
          kind: 'mcq',
          bridge: 'Right. Now compare the alternatives.',
          interviewer: 'A fixed-window counter allows 100 requests per calendar minute. What is its known weakness?',
          options: [
            {
              text: 'It cannot be implemented without a lock',
              why: 'It can be implemented with an atomic increment, which is part of why it is popular. Locking is not the issue.',
            },
            {
              text: 'A client can send a full quota at the end of one window and another full quota at the start of the next, nearly doubling the rate in a short span',
              why: 'The counter resets at the boundary, so bursts straddling it pass. Sliding windows or token buckets smooth this out.',
            },
            {
              text: 'It uses memory proportional to the number of requests',
              why: 'That describes the sliding window log. A fixed-window counter stores one integer per key and window.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'lld-rate-limiter-4',
          kind: 'open',
          bridge: 'Now scale it. Our API runs on twenty instances behind a load balancer.',
          interviewer:
            'In-process buckets would give each instance its own allowance. How do you enforce one limit across instances, and what happens when the limiter store is down?',
          modelAnswer:
            "I'd move the state to a shared store like Redis and make the read-modify-write atomic, because two instances doing get, compute, set would race and over-admit. A Lua script runs atomically on the Redis server: it loads the tokens and timestamp for the key, refills, decrements if allowed, writes back with an expiry, and returns the decision. One round trip, no races. I'd pass the current time in, or use the server's time, to avoid skew between application hosts.\n\nTrade-offs: every request now pays a network hop, so I'd keep a tight timeout, and for very high rates I could allow a small local budget per instance and sync periodically, accepting approximate limits. Hot keys can overload one Redis shard, so keys are partitioned by client and I'd watch per-shard load.\n\nFailure policy is a product decision. For protecting a backend, fail closed is safe but turns a Redis blip into an outage; for most user-facing APIs I'd fail open with a local fallback limiter and an alert, since losing limits briefly is better than rejecting everyone. I'd measure the added latency at p99, rejection rate, and limiter errors.",
          keyPoints: [
            'Shared store with an atomic read-modify-write (Lua script or equivalent)',
            'Handles clock skew by using one time source',
            'Mentions latency cost and local-budget approximation for high rates',
            'Explicit fail-open versus fail-closed decision with a fallback',
            'Measures p99 added latency, rejection rate and limiter errors',
          ],
          code: {
            lang: 'text',
            caption: 'Redis Lua token bucket (KEYS[1] = bucket key, ARGV = capacity, rate per second, now in seconds).',
            source:
              "local cap = tonumber(ARGV[1])\nlocal rate = tonumber(ARGV[2])\nlocal now = tonumber(ARGV[3])\nlocal tokens = tonumber(redis.call('HGET', KEYS[1], 't') or cap)\nlocal ts = tonumber(redis.call('HGET', KEYS[1], 'ts') or now)\ntokens = math.min(cap, tokens + (now - ts) * rate)\nlocal ok = 0\nif tokens >= 1 then\n  tokens = tokens - 1\n  ok = 1\nend\nredis.call('HSET', KEYS[1], 't', tokens, 'ts', now)\nredis.call('EXPIRE', KEYS[1], 3600)\nreturn ok",
          },
        },
      ],
      takeaway:
        'A token bucket with lazy refill, a capped balance and an injected clock covers one process; across instances the read-modify-write must be atomic in a shared store, with a deliberate fail-open or fail-closed policy.',
    },

    // ───────────────────────── J. Parking lot ─────────────────────────
    {
      id: 'lld-parking-lot',
      title: 'Parking lot and library system modelling',
      level: 'core',
      setup: 'The interviewer picks the classic "design a parking lot" prompt and cares more about your modelling choices than about covering every feature.',
      steps: [
        {
          id: 'lld-parking-lot-1',
          kind: 'open',
          interviewer:
            'Design a parking lot with multiple floors, different spot sizes, entry and exit gates, tickets and hourly fees. Start with your clarifying questions and key classes, and tell me where you would use patterns.',
          modelAnswer:
            "I'd first clarify scope: vehicle types, whether spots are reserved, how fees are calculated, payment at exit or entry, and whether concurrency across multiple gates matters. Then the nouns: `ParkingLot` with floors, each with `Spot`s that have a size and an occupied flag; a `Vehicle` with a size, not a class per vehicle type, since they don't behave differently; a `Ticket` recording spot, vehicle and entry time.\n\nVariation points get strategies. Spot allocation is a `SpotAllocator` interface, nearest-to-entrance first, lowest floor first, or best-fit by size. Pricing is a `PricingPolicy` with `fee(entry, exit, size)`, so weekend or flat-rate rules slot in without touching the lot. Keep money as integer cents and bill by rounding partial hours up.\n\nConcurrency: two gates can pick the same spot, so find-and-occupy must be atomic under a lock per floor, or one lock for the lot until contention proves otherwise. The ticket should be immutable. I'd also keep the domain free of IO: the clock is injected, and persistence sits behind a repository.\n\nThe same shape works for a library system: books versus copies, members, loans with due dates, and a fine policy as a strategy.",
          keyPoints: [
            'Asks clarifying questions before modelling',
            'Models vehicles by size, not by subclass',
            'Strategies for spot allocation and pricing',
            'Makes find-and-occupy atomic; immutable ticket; injected clock',
            'Money in integer cents with explicit rounding rules',
          ],
          code: {
            lang: 'typescript',
            caption: 'Core types and the two strategy seams.',
            source:
              "type Size = 'small' | 'medium' | 'large'\n\ninterface Spot {\n  id: string\n  floor: number\n  size: Size\n}\n\ninterface Ticket {\n  readonly id: string\n  readonly spotId: string\n  readonly plate: string\n  readonly enteredAt: number\n}\n\ninterface SpotAllocator {\n  pick(free: Spot[], vehicleSize: Size): Spot | undefined\n}\n\ninterface PricingPolicy {\n  feeCents(enteredAt: number, exitedAt: number, size: Size): number\n}",
          },
        },
        {
          id: 'lld-parking-lot-2',
          kind: 'mcq',
          bridge: 'Fine. One modelling judgment call.',
          interviewer: 'Where should the logic that computes the parking fee live?',
          options: [
            {
              text: 'Inside the Vehicle subclasses: Car.fee(), Truck.fee(), Bike.fee()',
              why: 'Fees depend on rules like time and size, not on vehicle type identity, and changing prices would mean editing domain entities. It also couples vehicles to billing.',
            },
            {
              text: 'In an injected PricingPolicy that takes entry time, exit time and size',
              why: 'A pricing strategy isolates the rule that changes most, is testable with fixed times, and can be swapped per lot or per promotion.',
            },
            {
              text: 'In the gate hardware controller at the exit',
              why: 'The controller is an inbound adapter. Putting business rules there makes them untestable without hardware and duplicates them across gates.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'lld-parking-lot-3',
          kind: 'code-fill',
          bridge: 'Good. Make the model safe to pass around.',
          interviewer: 'Complete the Python types: an enum for sizes and an immutable ticket.',
          lang: 'python',
          template:
            'from dataclasses import dataclass\nfrom enum import ___\n\nclass SpotSize(___):\n    SMALL = 1\n    MEDIUM = 2\n    LARGE = 3\n\n@dataclass(___=True)\nclass Ticket:\n    id: str\n    spot_id: str\n    entered_at: float',
          blanks: [['Enum', 'IntEnum'], ['Enum', 'IntEnum'], ['frozen']],
          explanation:
            'An Enum (or IntEnum, if you want to compare sizes) replaces magic strings, and frozen=True makes the ticket immutable and hashable, so it can be shared across threads without defensive copies.',
        },
        {
          id: 'lld-parking-lot-4',
          kind: 'code-bug',
          bridge: 'Last, billing. Spot the rounding issue.',
          interviewer: 'The lot policy says any started hour is billed in full. A customer who parked for 61 minutes was billed for one hour. Which line is wrong?',
          code: {
            lang: 'python',
            source:
              'def fee_cents(entered_at: float, exited_at: float, hourly_cents: int) -> int:\n    minutes = int((exited_at - entered_at) / 60)\n    hours = minutes // 60\n    return max(hours, 1) * hourly_cents',
          },
          bugLines: [3],
          explanation:
            'Floor division drops the partial hour, so 61 minutes bills as 1 hour and 119 minutes as 1 hour. Use ceiling division, such as -(-minutes // 60) or math.ceil(minutes / 60), and keep money in integer cents.',
          fixedSource:
            'def fee_cents(entered_at: float, exited_at: float, hourly_cents: int) -> int:\n    minutes = int((exited_at - entered_at) / 60)\n    hours = -(-minutes // 60)\n    return max(hours, 1) * hourly_cents',
        },
      ],
      takeaway:
        'In LLD rounds, clarify scope, model by behaviour rather than by type labels, put allocation and pricing behind strategies, make find-and-occupy atomic, and keep money in integers.',
    },

    // ───────────────────────── K. Elevator ─────────────────────────
    {
      id: 'lld-elevator',
      title: 'Elevator system design',
      level: 'deep',
      setup: 'A harder LLD prompt: the interviewer wants a state machine and a scheduling policy, not a list of classes.',
      steps: [
        {
          id: 'lld-elevator-1',
          kind: 'open',
          interviewer:
            'Design the control software for a bank of three elevators in a 20-floor building. How do you model elevator state, assign hall calls to cars, and handle simultaneous button presses?',
          modelAnswer:
            "I'd separate three concerns. First, the `Elevator` as a small state machine: idle, moving up, moving down, doors open, with a direction and a set of pending stops. A `step()` method advances one tick, which makes it deterministic and testable without real time.\n\nSecond, dispatch. Hall calls, floor plus direction, go to a `Dispatcher` that picks a car through a strategy, say the nearest car already heading that way or idle, scored by estimated time. Inside a car, the stop order follows SCAN, the elevator algorithm: keep going in the current direction serving stops, then reverse when none remain ahead. Simple nearest-first would flip direction and can starve far floors.\n\nThird, concurrency. Buttons are pressed from many threads or devices, but I don't want locks all over the elevators. I'd push every request onto a thread-safe queue and let a single controller loop own all mutable state, processing requests and ticks in order. That's confinement, a single-writer design, and it removes races by construction.\n\nI'd add failure handling: out-of-service cars, weight limits, door timeouts, and an emergency stop state. Tests would drive step() with scripted requests and assert on the order of floors visited.",
          keyPoints: [
            'Models each car as an explicit state machine with a tick-based step()',
            'Separates dispatch strategy from per-car stop ordering',
            'Uses SCAN-style direction-aware ordering, not nearest-first',
            'Single-writer controller loop fed by a thread-safe queue',
            'Covers out-of-service, door and safety states; deterministic tests',
          ],
          code: {
            lang: 'typescript',
            caption: 'State machine core and the single-writer queue.',
            source:
              "type Direction = 'up' | 'down' | 'idle'\n\nclass Elevator {\n  floor = 0\n  direction: Direction = 'idle'\n  private stops = new Set<number>()\n\n  addStop(floor: number) {\n    this.stops.add(floor)\n  }\n\n  step() {\n    if (this.stops.delete(this.floor)) return\n    if (this.stops.size === 0) {\n      this.direction = 'idle'\n      return\n    }\n    const ahead = [...this.stops].filter((f) =>\n      this.direction === 'down' ? f < this.floor : f > this.floor,\n    )\n    if (ahead.length === 0) this.direction = this.direction === 'down' ? 'up' : 'down'\n    this.floor += this.direction === 'down' ? -1 : 1\n  }\n}",
          },
        },
        {
          id: 'lld-elevator-2',
          kind: 'oneword',
          bridge: 'Good. Name the ordering policy you used inside a car.',
          interviewer:
            'Which disk-scheduling-derived algorithm keeps moving in one direction serving requests until none remain ahead, and then reverses?',
          accepted: ['scan', 'elevator algorithm', 'look', 'scan algorithm'],
          explanation:
            'SCAN, also called the elevator algorithm (LOOK reverses at the last request rather than the end of the shaft). It avoids the starvation that pure nearest-first scheduling can cause.',
        },
        {
          id: 'lld-elevator-3',
          kind: 'code-bug',
          bridge: 'Now a quick review of someone else\'s next-stop logic.',
          interviewer: 'Riders on high floors complain the car keeps zig-zagging near the lobby and rarely reaches them. Which line is the culprit?',
          code: {
            lang: 'python',
            source:
              'def next_stop(self):\n    if not self.stops:\n        return None\n    return min(self.stops, key=lambda f: abs(f - self.floor))',
          },
          bugLines: [4],
          explanation:
            'Always picking the nearest stop ignores direction. New requests near the car keep winning, so the car reverses mid-trip and far requests can starve. Prefer the nearest stop in the current direction, and reverse only when none remain ahead.',
          fixedSource:
            'def next_stop(self):\n    ahead = [f for f in self.stops if (f - self.floor) * self.direction > 0]\n    pool = ahead or list(self.stops)\n    return min(pool, key=lambda f: abs(f - self.floor), default=None)',
        },
        {
          id: 'lld-elevator-4',
          kind: 'open',
          bridge: 'You said single-writer. Defend it against a lock-based design.',
          interviewer:
            'Why a single controller loop with a queue rather than a lock on each elevator? When would you choose the other way?',
          modelAnswer:
            "With per-elevator locks, a hall call touches several cars at once, because dispatch compares them. That means taking multiple locks, so I need a global lock order or I risk deadlock, and reading consistent state across cars gets awkward. A single controller thread owning all state avoids that: requests are enqueued by any thread, and the loop applies them one at a time, so state transitions are sequential and easy to reason about and to replay in tests.\n\nThe cost is a single thread as a bottleneck and a queue to monitor, but this domain is tiny: dozens of events per second at most, so throughput isn't the constraint, correctness is. The queue also gives a natural place to log every event, which helps debugging and recovery.\n\nI'd choose finer-grained locking when each unit of work is independent and heavy, for example a parking lot where floors operate independently and each lock covers one floor, or a rate limiter with a lock per bucket. The rule of thumb: confine mutation to one owner when operations span multiple objects, and use locks when operations are naturally partitioned. In both cases I'd keep handlers short and never block the loop on IO.",
          keyPoints: [
            'Cross-elevator dispatch needs multi-lock ordering, risking deadlock',
            'Single writer makes transitions sequential and replayable',
            'Throughput is not the constraint in this domain',
            'Knows when partitioned locks fit better (independent units)',
            'Keeps the loop non-blocking: no IO in handlers',
          ],
          code: {
            lang: 'python',
            caption: 'Single-writer controller loop.',
            source:
              'import queue\n\nclass Controller:\n    def __init__(self, cars, dispatcher):\n        self._events = queue.Queue()\n        self._cars = cars\n        self._dispatcher = dispatcher\n\n    def submit(self, event) -> None:\n        self._events.put(event)\n\n    def run(self) -> None:\n        while True:\n            event = self._events.get()\n            if event is None:\n                break\n            self._dispatcher.handle(event, self._cars)\n            for car in self._cars:\n                car.step()',
          },
        },
      ],
      takeaway:
        'Model each car as a deterministic state machine, separate dispatch from per-car ordering with SCAN, and use a single-writer loop when operations span several objects.',
    },

    // ───────────────────────── L. Job scheduler ─────────────────────────
    {
      id: 'lld-scheduler',
      title: 'Designing a job scheduler',
      level: 'deep',
      setup: 'The interviewer asks for an in-process scheduler that runs tasks at a given time, with cancellation and retries.',
      steps: [
        {
          id: 'lld-scheduler-1',
          kind: 'open',
          interviewer:
            'Design a job scheduler library: schedule a callable at a future time, support recurring jobs, cancellation and retries with backoff. What are the core structures and how does the worker wait efficiently?',
          modelAnswer:
            "The core is a min-heap keyed by next run time, so the soonest job is always at the top in O(log n) per insert. A dispatcher thread sleeps until the earliest job is due. Instead of polling, it waits on a condition variable with a timeout equal to the time until the top job; if a new job with an earlier time is pushed, the producer notifies the condition and the dispatcher recomputes. That gives precise wakeups with no busy loop.\n\nWhen a job is due, the dispatcher hands it to a bounded worker pool rather than running it inline, otherwise one slow job delays everything behind it. Recurring jobs are re-pushed with the next time computed from the scheduled time, not from the completion time, to avoid drift. Cancellation can be lazy: mark the job cancelled and skip it when popped, which avoids an O(n) heap removal. Retries re-enqueue with exponential backoff and jitter, up to a limit.\n\nHeap entries need a tiebreaker such as a monotonically increasing sequence number, since two jobs can share a timestamp. For durability I would persist jobs and treat execution as at-least-once, so handlers must be idempotent. I'd inject the clock for tests.",
          keyPoints: [
            'Min-heap by run time with a sequence-number tiebreaker',
            'Condition variable with timeout, notified on earlier insert',
            'Hands work to a bounded pool; does not run jobs inline',
            'Lazy cancellation and drift-free recurrence',
            'Retries with backoff and jitter; at-least-once means idempotent handlers',
          ],
          code: {
            lang: 'python',
            caption: 'Dispatcher loop with condition-variable wait.',
            source:
              'import heapq\nimport itertools\nimport threading\nimport time\n\nclass Scheduler:\n    def __init__(self, pool, clock=time.monotonic):\n        self._heap = []\n        self._seq = itertools.count()\n        self._cv = threading.Condition()\n        self._pool = pool\n        self._clock = clock\n        self._stopped = False\n\n    def schedule(self, run_at: float, fn) -> None:\n        with self._cv:\n            heapq.heappush(self._heap, (run_at, next(self._seq), fn))\n            self._cv.notify()\n\n    def run(self) -> None:\n        with self._cv:\n            while not self._stopped:\n                if not self._heap:\n                    self._cv.wait()\n                    continue\n                run_at, _, fn = self._heap[0]\n                delay = run_at - self._clock()\n                if delay > 0:\n                    self._cv.wait(timeout=delay)\n                    continue\n                heapq.heappop(self._heap)\n                self._pool.submit(fn)',
          },
        },
        {
          id: 'lld-scheduler-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a version someone wrote. It works in demos and crashes in production.',
          interviewer: 'Occasionally scheduling a job crashes with a TypeError from the heap. Which line causes it?',
          code: {
            lang: 'python',
            source:
              'import heapq\n\nclass Scheduler:\n    def __init__(self):\n        self._heap = []\n\n    def schedule(self, run_at, job):\n        heapq.heappush(self._heap, (run_at, job))',
          },
          bugLines: [8],
          explanation:
            'When two jobs have the same run_at, the tuple comparison falls through to comparing the job objects, and callables or job instances are not orderable, raising TypeError. Add a monotonically increasing sequence number as a tiebreaker: (run_at, next(self._seq), job). It also gives FIFO order among equal times.',
          fixedSource:
            'heapq.heappush(self._heap, (run_at, next(self._seq), job))',
        },
        {
          id: 'lld-scheduler-3',
          kind: 'code-fill',
          bridge: 'Right. Now the waiting part.',
          interviewer: 'Fill in the dispatcher wait so it sleeps until the next job is due, but wakes early when a new job is scheduled.',
          lang: 'python',
          template:
            'with self._cv:\n    delay = self._heap[0][0] - self._clock()\n    if delay > 0:\n        self._cv.___(timeout=delay)\n\ndef schedule(self, run_at, fn):\n    with self._cv:\n        heapq.heappush(self._heap, (run_at, next(self._seq), fn))\n        self._cv.___()',
          blanks: [['wait'], ['notify', 'notify_all']],
          explanation:
            'Condition.wait(timeout) releases the lock and sleeps until notified or the timeout elapses; notify from schedule() wakes the dispatcher so it can recompute the delay when an earlier job arrives.',
        },
        {
          id: 'lld-scheduler-4',
          kind: 'open',
          bridge: 'Now production concerns. The process can crash in the middle of a job.',
          interviewer:
            'If the scheduler persists jobs to a database and the process dies right after a job runs but before it is marked done, what happens, and how do you design for it?',
          modelAnswer:
            "On restart the job looks unfinished, so it runs again. That is at-least-once delivery, and it is the realistic guarantee; exactly-once execution isn't achievable for side effects across a crash, only exactly-once effect through idempotency. So the design rule is that every job handler must be idempotent: use an idempotency key derived from the job id and scheduled time, and have the effect itself check or upsert on that key, for example with a unique constraint on the outcome row.\n\nFor the bookkeeping I'd claim jobs with a lease: a row with a `locked_until` timestamp, claimed via `UPDATE ... WHERE locked_until < now() RETURNING`, usually with `FOR UPDATE SKIP LOCKED` so several scheduler instances don't fight. If a worker dies, the lease expires and another worker picks the job up. Long jobs renew the lease with heartbeats.\n\nI'd also add a retry cap with backoff, a dead-letter state for poison jobs, and metrics: scheduling lag between due time and start time, run duration, retry counts and dead-letter size. The trade-off against a heavier system like a workflow engine is simplicity versus features, and I would only build this myself if the needs stay small.",
          keyPoints: [
            'Names at-least-once delivery and why exactly-once is not available',
            'Idempotency keys and unique constraints for handlers',
            'Lease-based claiming with expiry, SKIP LOCKED, heartbeats',
            'Retry cap, backoff and a dead-letter state',
            'Metrics: scheduling lag, duration, retries, dead-letter size',
          ],
          code: {
            lang: 'sql',
            caption: 'Claim due jobs with a lease.',
            source:
              "UPDATE jobs\nSET locked_until = now() + interval '30 seconds', attempts = attempts + 1\nWHERE id IN (\n  SELECT id FROM jobs\n  WHERE run_at <= now()\n    AND status = 'pending'\n    AND (locked_until IS NULL OR locked_until < now())\n  ORDER BY run_at\n  LIMIT 10\n  FOR UPDATE SKIP LOCKED\n)\nRETURNING id, payload;",
          },
        },
      ],
      takeaway:
        'A scheduler is a min-heap with a tiebreaker, a condition-variable wait and a worker pool; once persisted, assume at-least-once execution and make handlers idempotent with leased claims.',
    },
    {
      id: 'lld-seat-booking',
      title: 'Seat booking without double-selling',
      level: 'deep',
      setup: 'The interviewer picks a ticketing prompt, the movie-seat version of the inventory problem, and asks where the correctness really lives.',
      steps: [
        {
          id: 'lld-seat-booking-1',
          kind: 'open',
          interviewer:
            'Design seat selection for a ticketing app. Thousands of users open the same show, and two of them must never end up with the same seat. How do you model holds, payment and expiry, and where do you enforce the invariant?',
          modelAnswer:
            "I'd model a show's seats as rows with a status: free, held or booked. Selection is a two-step flow. First a hold, which reserves the seat for a short window, say five to ten minutes, while the user pays. Then a confirm after payment succeeds. A hold has an owner and a `held_until` timestamp.\n\nThe invariant lives in the database, not in application locks, because I run many instances and an in-process lock protects nothing. The hold is one conditional statement: `UPDATE seats SET status='held', held_by=:user, held_until=now()+interval '5 minutes' WHERE show_id=:s AND seat_id=:x AND (status='free' OR held_until < now())`, and I check the affected row count. One means I got it, zero means someone else did. No read-then-write.\n\nExpiry is lazy through that predicate, so an expired hold is simply claimable and I don't depend on a cron to release seats. A sweeper only tidies up and emits metrics. For several seats I do it in one transaction, ordered by seat id, all or nothing, so two users picking overlapping sets cannot deadlock.\n\nConfirm is also conditional: only if the seat is still held by this user. If the payment lands after the hold expired and someone else took it, I refund and tell the user. Confirm must be idempotent, keyed by the payment id, because webhooks are redelivered.",
          keyPoints: [
            'Hold then confirm, with an owner and an expiry',
            'Invariant enforced by one conditional UPDATE and a row count check',
            'In-process locks fail across instances',
            'Lazy expiry in the predicate; multi-seat holds are ordered and atomic',
            'Confirm is conditional and idempotent; late payment leads to a refund',
          ],
          code: {
            lang: 'sql',
            source:
              "UPDATE seats\nSET status = 'held', held_by = :user, held_until = now() + interval '5 minutes'\nWHERE show_id = :show AND seat_id = :seat\n  AND (status = 'free' OR held_until < now());\n-- affected rows = 1 means the hold is yours",
          },
        },
        {
          id: 'lld-seat-booking-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the hold function from a first implementation, which sold the same seat twice on launch day.',
          interviewer: 'Which line allows two users to hold the same seat?',
          code: {
            lang: 'python',
            source:
              "def hold(db, show, seat, user):\n    cur = db.execute(\"UPDATE seats SET status='held', held_by=%s WHERE show_id=%s AND seat_id=%s\", (user, show, seat))\n    return cur.rowcount == 1",
          },
          bugLines: [2],
          explanation:
            "The UPDATE has no guard on the current status, so it matches the row whether or not it is free, rowcount is always 1 and the last writer wins. Add AND (status = 'free' OR held_until < now()) so only one concurrent statement can succeed.",
          fixedSource:
            "def hold(db, show, seat, user):\n    cur = db.execute(\"UPDATE seats SET status='held', held_by=%s, held_until=now() + interval '5 minutes' WHERE show_id=%s AND seat_id=%s AND (status='free' OR held_until < now())\", (user, show, seat))\n    return cur.rowcount == 1",
        },
        {
          id: 'lld-seat-booking-3',
          kind: 'mcq',
          bridge: 'Right. Now the failure that support will actually hear about.',
          interviewer: 'A user pays at minute six, after the five-minute hold expired and another user already holds the seat. What should confirm do?',
          options: [
            { text: 'Mark the seat booked for the paying user anyway, since they paid.', why: 'That steals the seat from the current holder and breaks the one-owner invariant.' },
            { text: 'Reject the confirm because the hold is no longer theirs, refund the payment and tell the user, ideally after offering similar seats.', why: 'Correct. The conditional confirm fails, and the money side is compensated. Extending holds while a payment is in flight reduces how often this happens.' },
            { text: 'Ignore the payment and wait for a manual review.', why: 'This leaves money taken with nothing delivered, and will not scale on a busy launch day.' },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: 'Put the no-double-booking invariant in one conditional write, hold with expiry, confirm idempotently, and compensate when payment arrives late.',
    },

    {
      id: 'lld-state-machine',
      title: 'State machines for orders and vending machines',
      level: 'core',
      setup: 'The interviewer asks you to model an order lifecycle, then compares it to the classic vending machine.',
      steps: [
        {
          id: 'lld-state-machine-1',
          kind: 'open',
          interviewer:
            'Model an order that moves through placed, paid, shipped, delivered, cancelled and refunded. Where do the transition rules live, and when would you use the State pattern instead of a transition table?',
          modelAnswer:
            "I keep the rules in one place that is easy to read. For an order I use an explicit transition table: a map from the current status to the set of statuses it may move to, and a single `transition(order, new_status)` function that raises a domain error for anything else. Terminal states like delivered have an empty set. That makes the whole lifecycle reviewable in ten lines, and tests can assert the table directly.\n\nI reach for the State pattern, a class per state, when behaviour differs by state, not only legality. A vending machine is the classic: inserting a coin, pressing select or cancelling do different things in the idle, has-money and dispensing states, so each state class implements those methods and the machine delegates. For an order, only legality differs, so a class per state would be ceremony.\n\nTwo production details. Transitions must be safe under concurrency, so I persist with a conditional update, `UPDATE orders SET status='shipped' WHERE id=:id AND status='paid'`, and treat zero rows as a lost race. And transitions driven by webhooks must be idempotent: receiving 'paid' for an order that is already paid is a no-op that returns success, not an error, otherwise the provider retries forever. Side effects like emails happen after the commit, via an outbox.",
          keyPoints: [
            'Transition table plus one guarded transition function',
            'State pattern when behaviour, not just legality, varies per state',
            'Conditional update guards against concurrent transitions',
            'Idempotent handling of repeated webhook events',
            'Side effects after commit, via an outbox',
          ],
          code: {
            lang: 'python',
            source:
              'ALLOWED = {\n    "placed": {"paid", "cancelled"},\n    "paid": {"shipped", "refunded"},\n    "shipped": {"delivered"},\n    "delivered": set(),\n    "cancelled": set(),\n    "refunded": set(),\n}\n\n\ndef transition(order, new):\n    if new == order.status:\n        return order\n    if new not in ALLOWED[order.status]:\n        raise IllegalTransition(order.status, new)\n    order.status = new\n    return order',
          },
        },
        {
          id: 'lld-state-machine-2',
          kind: 'code-bug',
          bridge: 'Good. Someone shortened the table and left a hole. Find it.',
          interviewer: 'Calling transition on a delivered order crashes with a KeyError instead of a clear domain error. Which line is the problem?',
          code: {
            lang: 'python',
            source:
              'ALLOWED = {"placed": {"paid", "cancelled"}, "paid": {"shipped", "refunded"}, "shipped": {"delivered"}}\n\n\ndef transition(order, new):\n    if new not in ALLOWED[order.status]:\n        raise IllegalTransition(order.status, new)\n    order.status = new',
          },
          bugLines: [5],
          explanation:
            'Terminal states are missing from the table, so indexing with the current status raises KeyError. List them with empty sets, or use ALLOWED.get(order.status, set()), so every illegal move becomes the same domain error.',
          fixedSource:
            'ALLOWED = {"placed": {"paid", "cancelled"}, "paid": {"shipped", "refunded"}, "shipped": {"delivered"}}\n\n\ndef transition(order, new):\n    if new not in ALLOWED.get(order.status, set()):\n        raise IllegalTransition(order.status, new)\n    order.status = new',
        },
        {
          id: 'lld-state-machine-3',
          kind: 'mcq',
          bridge: 'Right. Now an operational question about events.',
          interviewer: 'The payment provider sends the "paid" webhook twice for the same order. What should the handler do the second time?',
          options: [
            { text: 'Raise IllegalTransition and return a 500, since paid to paid is not allowed.', why: 'A 500 makes the provider retry, filling logs with errors for a harmless duplicate.' },
            { text: 'Treat it as a no-op and return success, ideally keyed by the provider event id.', why: 'Correct. Duplicate delivery is normal for webhooks, so handlers must be idempotent.' },
            { text: 'Process it again, which charges the customer twice.', why: 'The webhook reports a payment, it does not create one, but reprocessing could still duplicate side effects like emails or stock decrements.' },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: 'Keep lifecycle rules in one table, use the State pattern only when behaviour varies, and make transitions concurrency-safe and idempotent.',
    },
  ],
}
