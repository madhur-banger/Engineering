import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'astrix-frontend-ui',
  number: 53,
  title: 'AstriX 5: Frontend UI, forms and resilience',
  tier: 'Projects',
  emoji: '🧩',
  blurb: 'Components, forms, error boundaries and the Vite build.',
  chains: [
    {
      id: 'fu-stack',
      title: 'The stack and why shadcn',
      level: 'warmup',
      setup: 'The interviewer has the AstriX client open: Vite 6, React 18, Tailwind 3, shadcn/ui, react-hook-form, zod. They start with why you chose it.',
      steps: [
        {
          id: 'fu-stack-1',
          kind: 'open',
          interviewer: 'Walk me through the frontend stack of AstriX and why you picked it.',
          modelAnswer:
            "The client is a Vite 6 and React 18 single-page app in TypeScript. For UI I use Tailwind 3 with shadcn/ui, which sits on Radix primitives. Forms are react-hook-form with zod, tables are TanStack Table. I picked Radix because the hard part of a component library is behaviour and accessibility: focus traps, keyboard navigation, ARIA state. Radix gives me that headless, and Tailwind gives me styling with no runtime.\n\nIt ships as static files on S3 behind CloudFront, which suits an authenticated dashboard where server rendering would mostly render skeletons anyway.\n\nIf pushed: it is not finished. Dark mode tokens exist with no toggle, and render errors only reach console.error. I would rather say that myself.",
          keyPoints: [
            'Vite 6, React 18, TS, Tailwind 3, shadcn/ui on Radix, RHF plus zod, TanStack Table',
            'Radix supplies behaviour and a11y; Tailwind supplies style without a runtime',
            'Static SPA on S3 and CloudFront fits an authenticated dashboard',
            'Name the gaps yourself: dark mode scaffold only, no error telemetry',
          ],
        },
        {
          id: 'fu-stack-2',
          kind: 'mcq',
          bridge: 'You said shadcn. A lot of people think it is a library you install. Which statement is right?',
          interviewer: 'What is shadcn/ui in your repo, technically?',
          options: [
            { text: 'An npm package that you import components from', why: 'There is no shadcn package in package.json. The CLI writes source files into your repo instead.' },
            { text: 'Source code copied into src/components/ui that wraps Radix with Tailwind classes', why: 'Correct. You own the files, can edit them, and also own their upgrades and bugs.' },
            { text: 'A runtime theming engine that reads components.json', why: 'components.json is read only by the CLI when it generates files. At runtime nothing reads it.' },
            { text: 'A CSS-in-JS layer built on styled-components', why: 'It uses Tailwind utility classes, with no CSS-in-JS runtime.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'fu-stack-3',
          kind: 'open',
          bridge: 'Copying code in means owning it. What has that cost you concretely?',
          interviewer: 'What does owning the shadcn source cost you? Give me a real example from the repo.',
          modelAnswer:
            "Bug ownership. In form.tsx there is a null check, if not fieldContext, in useFormField that can never fire, because the context is created with an empty object as its default, which is truthy. That is an upstream quirk I inherited. In use-toast.ts the subscribe effect depends on the state array, so it re-subscribes on every change; it works, it is just wasteful.\n\nWith a packaged library an upgrade would fix those. Here I fix them by hand, and I also edited Dialog and Badge myself, so a regenerate would clobber my changes.\n\nIf pushed: I would still choose it, because the alternative, MUI or Chakra, brings a theming runtime I would have to fight.",
          keyPoints: [
            'Dead if-not-fieldContext check in useFormField (context defaults to an empty object)',
            'use-toast effect re-subscribes on every state change',
            'Local edits (Dialog overlay, Badge variants) mean regenerating would overwrite them',
            'Trade-off: ownership versus fighting a library theming system',
          ],
        },
        {
          id: 'fu-stack-4',
          kind: 'oneword',
          bridge: 'Last warm-up. The primitives are headless. Which library gives you the behaviour?',
          interviewer: 'Which library provides the focus trap, roving tabindex and ARIA state underneath the shadcn dialogs and menus?',
          accepted: ['radix', 'radix ui', 'radix primitives'],
          explanation: 'Radix UI primitives are headless components that implement behaviour and accessibility; shadcn adds Tailwind styling on top.',
        },
      ],
      takeaway: 'Own the stack story in three sentences, and state the gaps before the interviewer finds them.',
    },
    {
      id: 'fu-tokens-dark',
      title: 'Theming and the dark mode that is not there',
      level: 'core',
      setup: 'You mention a design-token layer. The interviewer asks to see dark mode.',
      steps: [
        {
          id: 'fu-tokens-dark-1',
          kind: 'open',
          interviewer: 'How does theming work in AstriX, and is dark mode supported?',
          modelAnswer:
            "Theming is CSS variables. In index.css the root block defines bare HSL triplets like background 0 0% 100%, and tailwind.config maps names such as primary to hsl of var primary. Components use bg-primary and never carry a literal colour. A dark block redefines the same variables and darkMode class tells Tailwind to apply dark variants under that class.\n\nThat is the design. The honest status is that dark mode is not shipped: nothing in the client ever adds the dark class, so about nineteen files of dark utilities are inert.\n\nIf pushed: the header is bg-white, the table skeleton uses bg-white and gray-50, and badges use fixed pastel pairs, so just flipping a class would look wrong.",
          keyPoints: [
            'Tokens are bare HSL triplets wrapped by hsl(var(--x)) in the Tailwind config',
            'A .dark block exists and darkMode is class, but nothing sets the class',
            'Raw colours (bg-white, gray-50, badge pairs) would break a dark theme',
            '[confirm: whether you ever planned a toggle or just kept the shadcn scaffold]',
          ],
        },
        {
          id: 'fu-tokens-dark-2',
          kind: 'open',
          bridge: 'So if I asked you to ship it tomorrow, what is the work?',
          interviewer: 'What would it take to ship dark mode properly, including avoiding a flash of the wrong theme?',
          modelAnswer:
            "Three pieces. A small provider that toggles the dark class on the document element, persists the choice in localStorage and falls back to prefers-color-scheme. A blocking inline script in the head that sets the class before first paint, because React mounts after CSS has already painted, so React alone would flash. And an audit replacing raw colours with tokens, plus checking contrast of the dark palette, since the dark destructive token is quite dark for text.\n\nIf pushed: a strict CSP would then need a nonce or hash for that inline script, so I would plan that together with the CSP work.",
          keyPoints: [
            'Provider toggling the class on documentElement, persisted, with prefers-color-scheme fallback',
            'Inline head script prevents a flash of the wrong theme; CSP needs a nonce or hash',
            'Replace raw colours with tokens; recheck contrast in dark',
          ],
        },
        {
          id: 'fu-tokens-dark-3',
          kind: 'mcq',
          bridge: 'One detail on the variables. Why are they stored without the hsl wrapper?',
          interviewer: 'Why does index.css store 0 0% 100% rather than hsl(0 0% 100%)?',
          options: [
            { text: 'It is shorter and has no other effect', why: 'It is not cosmetic. A full colour value would prevent Tailwind from adding an alpha channel.' },
            { text: 'Channel-only values let Tailwind compose them, so a modifier like bg-primary/90 works', why: 'Correct. Tailwind v3 docs say to define variables as just the colour channels if you want opacity modifiers to work.' },
            { text: 'Browsers cannot parse hsl inside a custom property', why: 'Custom properties can hold any tokens, including full hsl values.' },
            { text: 'It makes the variables inheritable', why: 'Custom properties inherit by default regardless of their value.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'fu-tokens-dark-4',
          kind: 'open',
          bridge: 'And Tailwind 4?',
          interviewer: 'Would this scheme survive a migration to Tailwind 4?',
          modelAnswer:
            "Mostly, but the mechanism moves. Tailwind 4 is configured in CSS with an at-theme block, drops the tailwind base, components and utilities directives in favour of an import, and relies on modern CSS like color-mix for opacity. Its browser floor is Safari 16.4, Chrome 111 and Firefox 128. This repo is on 3.4, and I would treat the migration as a scheduled project with the upgrade tool on a branch, not an opportunistic change. If we needed older browsers the docs say to stay on 3.4.",
          keyPoints: [
            'CSS-first @theme config; @import replaces the @tailwind directives',
            'Relies on color-mix and @property; newer browser floor',
            'Run the upgrade tool on a branch; stay on 3.4 for old browsers',
          ],
        },
      ],
      takeaway: 'Describe the token mechanism, admit dark mode is scaffold only, and be able to list the ship steps.',
    },
    {
      id: 'fu-cn',
      title: 'cn(), specificity and the bang overrides',
      level: 'warmup',
      setup: 'The interviewer spots !h-[48px] on an input and asks about class merging.',
      steps: [
        {
          id: 'fu-cn-1',
          kind: 'open',
          interviewer: 'What does the cn helper do and why does it matter?',
          modelAnswer:
            "cn is twMerge of clsx. clsx flattens conditional inputs into one string, and tailwind-merge removes conflicting Tailwind utilities so the last one wins. It matters because Tailwind utilities are single-class selectors with equal specificity, so px-4 and px-2 tie and the browser picks whichever rule appears later in the generated stylesheet, not the later class in the attribute. Without merging, a className prop could not reliably override a component's defaults. Every primitive passes className last into cn.\n\nIf pushed: that is also why my bang overrides like !h-[48px] are unnecessary, because twMerge would already replace h-9.",
          keyPoints: [
            'clsx flattens conditionals; twMerge resolves conflicting utilities',
            'Equal specificity means stylesheet order decides, not attribute order',
            'className goes last so call sites can override defaults',
          ],
        },
        {
          id: 'fu-cn-2',
          kind: 'code-fill',
          bridge: 'Show me you know the helper.',
          interviewer: 'Fill in the blanks of the helper.',
          lang: 'typescript',
          template: `import { clsx, type ClassValue } from "clsx";
import { ___ } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return ___(clsx(inputs));
}`,
          blanks: [['twMerge'], ['twMerge']],
          explanation: 'cn is twMerge(clsx(inputs)). clsx builds a class string from conditionals; twMerge then drops the losing duplicate utility.',
        },
        {
          id: 'fu-cn-3',
          kind: 'open',
          bridge: 'You said the bangs are a smell. Defend that. What is wrong with important?',
          interviewer: 'What is actually wrong with sprinkling ! overrides across the app?',
          modelAnswer:
            "The bang emits important, which jumps to a higher tier of the cascade. It works, but now the only thing that can beat that utility is another important one, so overrides compound. It also hides the real override mechanism, which is cn and twMerge. In AstriX it is used widely, bang capitalize, bang shadow-none, bang bg-transparent, mostly to beat a primitive's baked-in class that merge could already resolve.\n\nI would expose a proper size or variant on the primitive, like a large Input, and keep the bang for third-party CSS I cannot control, such as emoji-mart styles.",
          keyPoints: [
            'Important can only be beaten by more important; overrides compound',
            'It bypasses twMerge, the intended override path',
            'Better: expose variants or sizes on the primitive',
            'Reserve bang for third-party CSS',
          ],
        },
        {
          id: 'fu-cn-4',
          kind: 'mcq',
          bridge: 'Quick specificity check to finish.',
          interviewer: 'Why does hover:bg-accent beat a plain bg-primary on the same element, regardless of order?',
          options: [
            { text: 'Tailwind sorts variants last, always', why: 'Order helps, but the deeper reason is specificity. Variants are also heavier selectors.' },
            { text: 'The :hover pseudo-class adds to a class selector, so (0,2,0) beats (0,1,0)', why: 'Correct. A class is one point, a pseudo-class is another.' },
            { text: 'It uses an ID selector internally', why: 'Tailwind generates class selectors, not IDs.' },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: 'Equal specificity means order decides; cn removes the loser so you never rely on stylesheet order.',
    },
    {
      id: 'fu-cva-slot',
      title: 'Button variants and asChild',
      level: 'core',
      setup: 'The interviewer opens button.tsx.',
      steps: [
        {
          id: 'fu-cva-slot-1',
          kind: 'open',
          interviewer: 'Explain how the Button component is built and what asChild does.',
          modelAnswer:
            "Button uses class-variance-authority. I define variant and size maps with default variants, and cva returns a class string for the chosen combination. The prop type comes from VariantProps of that function, so a bogus variant is a compile error. cn merges the result with any className.\n\nasChild swaps the rendered element for Radix Slot. So Button asChild around a Link renders a real anchor with button styling and merged props and ref. That matters for semantics: navigation stays an anchor, so middle-click and open in new tab work, instead of a button that calls navigate.\n\nIf pushed: Slot expects exactly one valid child element.",
          keyPoints: [
            'cva gives typed variants; VariantProps derives the prop type',
            'asChild renders Slot: child element with button styling, merged props and ref',
            'Keeps navigation a real anchor (a11y, middle-click)',
          ],
        },
        {
          id: 'fu-cva-slot-2',
          kind: 'code-bug',
          bridge: 'Here is a version someone wrote on my team. Find the problem.',
          interviewer: 'This Button renders the link with the wrong semantics. Which line is wrong?',
          code: {
            lang: 'tsx',
            source: `function GoHome() {
  return (
    <Button onClick={() => navigate("/")}>
      Home
    </Button>
  );
}`,
          },
          bugLines: [3],
          explanation: 'A navigation implemented as a button with an onClick loses anchor semantics: no href, no middle-click, no open in a new tab, and screen readers announce a button. Use Button asChild wrapping a Link so the rendered element is an anchor.',
          fixedSource: `function GoHome() {
  return (
    <Button asChild>
      <Link to="/">Home</Link>
    </Button>
  );
}`,
        },
        {
          id: 'fu-cva-slot-3',
          kind: 'open',
          bridge: 'On focus: the button uses a ring. Is that accessible enough?',
          interviewer: 'The button removes the outline and shows a one-pixel ring. Is that fine for accessibility?',
          modelAnswer:
            "Mostly. It uses focus-visible, so keyboard users get a ring and mouse users do not, and outline-none is only acceptable because the ring replaces it. The ring colour is near-black on white, so contrast is fine. The weak part is thickness: one pixel is thin. WCAG 2.2 has a focus appearance criterion, 2.4.13, but that is level AAA and asks for a two pixel perimeter with a three to one contrast change, so I would not call one pixel a failure at AA. I would make it two pixels because it is cheap.",
          keyPoints: [
            'focus-visible shows for keyboard, not mouse',
            'outline-none is safe only because a ring replaces it',
            '2.4.13 Focus Appearance is AAA, 2px perimeter; one pixel is thin but not an AA failure',
          ],
        },
      ],
      takeaway: 'cva for typed variants, Slot for polymorphism without wrapper divs, and focus-visible rings.',
    },
    {
      id: 'fu-form-flow',
      title: 'Forms end to end',
      level: 'core',
      setup: 'You are asked to trace the sign-in form from keystroke to navigation.',
      steps: [
        {
          id: 'fu-form-flow-1',
          kind: 'open',
          interviewer: 'Walk me through how your forms work end to end, using sign-in.',
          modelAnswer:
            "I define a zod schema, pass it through zodResolver to useForm, and render fields with the shadcn Form components. Form is just react-hook-form's provider and FormField wraps Controller. handleSubmit runs the resolver, and only valid, parsed values reach my handler, so the trim transform has already been applied. The handler fires a React Query mutation, guarded with if isPending return, and reports the outcome with a toast. On success I store the token and navigate to a sanitised return URL or the workspace home.\n\nValidation on the client is user experience. The server validates again and is the authority.\n\nIf pushed: sign-in only requires a non-empty password, on purpose.",
          keyPoints: [
            'zod schema, zodResolver, useForm, shadcn Form wrappers',
            'handleSubmit passes parsed values (trim applied)',
            'Mutation with isPending guard and toast on error',
            'Client validation is UX; server is the authority',
          ],
        },
        {
          id: 'fu-form-flow-2',
          kind: 'open',
          bridge: 'Why would you not apply the password rules on sign-in?',
          interviewer: 'Why does sign-in accept any non-empty password instead of the full password schema?',
          modelAnswer:
            "Complexity rules belong where a password is created: sign-up, reset and change. Applying them at login would advertise the policy to an attacker and, worse, lock out accounts created under an older, weaker policy. At login I only need to know there is something to send, and the server decides whether it is correct.",
          keyPoints: [
            'Policy applies at creation, not login',
            'Leaking policy helps attackers; older accounts would be locked out',
          ],
        },
        {
          id: 'fu-form-flow-3',
          kind: 'mcq',
          bridge: 'Next, your submit guard.',
          interviewer: 'The code uses the mutation isPending for double-submit protection instead of formState.isSubmitting. Why?',
          options: [
            { text: 'isSubmitting does not exist in react-hook-form', why: 'It exists. The reason is timing, not availability.' },
            { text: 'onSubmit is synchronous and returns before the request settles, so isSubmitting would flip back to false immediately', why: 'Correct. The mutation flag tracks the real in-flight request.' },
            { text: 'isPending is faster to read', why: 'Speed is not the reason.' },
            { text: 'isSubmitting only works with uncontrolled inputs', why: 'It is unrelated to controlled versus uncontrolled.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'fu-form-flow-4',
          kind: 'open',
          bridge: 'And if the server says the email is already registered, where does that message go?',
          interviewer: 'Where do server-side field errors end up?',
          modelAnswer:
            "Honestly, in a toast. I found no form.setError call anywhere, so a server error is not attached to the field. That is a weakness for accessibility: a screen-reader user hears a toast rather than an error tied to the input. I would map known server error codes to fields with setError, and keep the toast for errors that are not field-specific.\n\nIf pushed: react-hook-form does focus the first invalid field on a failed client-side submit, but that does not cover server errors.",
          keyPoints: [
            'No setError usage; server errors surface as toasts',
            'Hurts a11y: error not tied to the input',
            'Map known codes to fields; keep toast for the rest',
          ],
        },
      ],
      takeaway: 'Schema, resolver, guarded mutation, toast; and be candid that field-level server errors are not mapped.',
    },
    {
      id: 'fu-zod4',
      title: 'Zod 4 and version awareness',
      level: 'core',
      setup: 'The interviewer notices zod ^4 and asks about upgrades.',
      steps: [
        {
          id: 'fu-zod4-1',
          kind: 'open',
          interviewer: 'Your client is on zod 4. What changed that you actually had to know about?',
          modelAnswer:
            "The visible one in my code is the error parameter. In create-task I write z.date with error set to a message, where zod 3 used required_error and invalid_type_error. If I carried the old option names over they would be silently ignored and I would get default messages. Zod 4 also promotes top-level formats like z.email, so the chained email on a string still works but is the older style. I keep my upgrades deliberate and read the changelog, since resolvers and zod majors must stay compatible.",
          keyPoints: [
            'error param replaces required_error and invalid_type_error',
            'Old option names are silently ignored, so you get default messages',
            'z.email() is the newer top-level form; chained .email() is older style',
            '[confirm: whether you migrated from zod 3 or started on 4]',
          ],
        },
        {
          id: 'fu-zod4-2',
          kind: 'code-bug',
          bridge: 'Here is the pattern from an older tutorial. Why does the message never show?',
          interviewer: 'This schema is copied from a zod 3 tutorial. Which line carries the problem on zod 4?',
          code: {
            lang: 'typescript',
            source: `const formSchema = z.object({
  title: z.string().trim().min(1, { message: "Title is required" }),
  dueDate: z.date({ required_error: "A due date is required." }),
});`,
          },
          bugLines: [3],
          explanation: 'required_error is a zod 3 option. On zod 4 the customisation parameter is error, so this message would be ignored and the default shown. Use z.date({ error: "A due date is required." }).',
          fixedSource: `const formSchema = z.object({
  title: z.string().trim().min(1, { message: "Title is required" }),
  dueDate: z.date({ error: "A due date is required." }),
});`,
        },
        {
          id: 'fu-zod4-3',
          kind: 'open',
          bridge: 'On trim: where is the trimmed value visible?',
          interviewer: 'The schema calls trim on the email. Where does the trimmed value show up?',
          modelAnswer:
            "Trim is a transform, so it affects the parsed output, not what is displayed in the input. handleSubmit passes the parsed values to onSubmit, so a pasted email with spaces on either side is sent trimmed even though the input still shows the spaces. That is why I validate with the resolver and use its parsed values, rather than reading raw state.",
          keyPoints: [
            'Transform changes parsed output, not the input display',
            'handleSubmit hands parsed values to the handler',
          ],
        },
      ],
      takeaway: 'Know the zod 4 error parameter and that stale option names fail silently.',
    },
    {
      id: 'fu-refine',
      title: 'Cross-field validation with refine',
      level: 'core',
      setup: 'Change-password has a confirm field. The interviewer asks how it is validated.',
      steps: [
        {
          id: 'fu-refine-1',
          kind: 'open',
          interviewer: 'How do you validate that the confirmation matches the new password?',
          modelAnswer:
            "A field-level validator cannot see its siblings, so I use a schema-level refine on the object that compares newPassword and confirmNewPassword. The important detail is the path option, set to the confirm field. Without it the error attaches to the object root and the message component under the confirm input never renders it. On success I call form.reset so no password lingers in component state.\n\nIf pushed: the source guide I started from claimed refine is skipped whenever a field fails. The zod docs say only non-continuable issues, like a wrong type, block refinements; min and regex failures are continuable, so I test that behaviour instead of reciting it.",
          keyPoints: [
            'Schema-level refine sees all fields; field validators do not',
            'path targets the confirm field so FormMessage shows it',
            'form.reset clears secrets after success',
            'Zod 4: only non-continuable issues skip refinements',
          ],
        },
        {
          id: 'fu-refine-2',
          kind: 'code-bug',
          bridge: 'This version shows no error under the confirm box. Why?',
          interviewer: 'The mismatch is detected but nothing shows under the confirm field. Which line is wrong?',
          code: {
            lang: 'typescript',
            source: `const schema = z
  .object({ newPassword: passwordSchema, confirmNewPassword: z.string() })
  .refine((d) => d.newPassword === d.confirmNewPassword, {
    message: "Passwords do not match",
  });`,
          },
          bugLines: [3],
          explanation: 'Without a path option the issue is reported at the object root, so FormMessage for confirmNewPassword never receives it. Add path: ["confirmNewPassword"] to the refine options.',
          fixedSource: `const schema = z
  .object({ newPassword: passwordSchema, confirmNewPassword: z.string() })
  .refine((d) => d.newPassword === d.confirmNewPassword, {
    message: "Passwords do not match",
    path: ["confirmNewPassword"],
  });`,
        },
        {
          id: 'fu-refine-3',
          kind: 'open',
          bridge: 'Fine. Reset-password does something extra after success. Why?',
          interviewer: 'After a successful password reset you clear local auth and navigate with replace. Explain both.',
          modelAnswer:
            "The backend invalidates every session on a successful reset, so the client's in-memory token is already dead. I call clearAuth on the Zustand store, reading it imperatively with getState since I am inside a callback, so the UI cannot keep acting as logged in. Then navigate to sign-in with replace true, which removes the reset page from history. That page has a single-use token in the URL, and I do not want the back button to bring it back.",
          keyPoints: [
            'Backend revokes all sessions; client clears its in-memory auth',
            'getState reads the Zustand store outside React',
            'replace removes the token-bearing URL from history',
          ],
        },
      ],
      takeaway: 'Use refine with a path for cross-field rules, and clear secrets and history after sensitive flows.',
    },
    {
      id: 'fu-password-drift',
      title: 'One password policy, three copies',
      level: 'deep',
      setup: 'The interviewer reads password.ts and the backend validation side by side.',
      steps: [
        {
          id: 'fu-password-drift-1',
          kind: 'open',
          interviewer: 'I see the same five password rules in more than one place. Is that a problem?',
          modelAnswer:
            "Yes, it is drift risk. In the client, passwordRequirements drives the live checklist and passwordSchema drives validation, and nothing derives one from the other. The backend has a third copy of the same five rules. If someone adds a rule in one place and forgets another, the checklist and the validator disagree, or the client accepts what the server rejects.\n\nThe server copy is correct to exist, since the server is the authority. The client duplication is the avoidable part. I would derive both client structures from one array, and in a monorepo share a validation package, at the cost of coupling both builds to compatible zod majors.",
          keyPoints: [
            'Checklist and schema are not derived from one another',
            'Backend has a third copy (authority, so it should exist)',
            'Single rules array client-side; shared package in a monorepo',
            'Cost: coupled zod majors',
          ],
        },
        {
          id: 'fu-password-drift-2',
          kind: 'code-fill',
          bridge: 'Sketch the single source of truth.',
          interviewer: 'Fill in the shared rules array so that both the schema and the checklist can use it.',
          lang: 'typescript',
          template: `export const passwordRules = [
  { label: "At least 8 characters", test: (s: string) => s.length >= 8, message: "Password must be at least 8 characters" },
  { label: "One uppercase letter", test: (s: string) => /[A-Z]/.test(s), message: "Needs an uppercase letter" },
];

export const passwordSchema = z.string().___((value, ctx) => {
  for (const rule of passwordRules) {
    if (!rule.___(value)) ctx.addIssue({ code: "custom", message: rule.message });
  }
});`,
          blanks: [['superRefine'], ['test']],
          explanation: 'superRefine lets one schema add several issues, one per failing rule, and the same array maps to the checklist rows. The test function on each rule is shared between both consumers. Check the exact addIssue shape against your zod 4 version.',
        },
        {
          id: 'fu-password-drift-3',
          kind: 'open',
          bridge: 'The checklist itself. Is it accessible?',
          interviewer: 'Walk me through the accessibility of the password checklist.',
          modelAnswer:
            "Good parts: status is conveyed by icon, colour and text, not colour alone. Gaps: it is not a live region, so a screen-reader user typing gets no feedback until they navigate to it; the rows are not marked up as a list; and green-600 text on white is about 3.3 to 1, which fails 4.5 for small text. I computed that from the Tailwind palette hex values, not from the running app. Making the container a polite live region and darkening the green to green-700 would fix most of it.",
          keyPoints: [
            'Icon plus colour plus text: not colour-only',
            'Not a live region, not a list',
            'green-600 on white is about 3.3:1 (palette calculation, not measured in-app)',
          ],
        },
      ],
      takeaway: 'Duplication between client and server is deliberate; duplication within the client is a bug waiting to happen.',
    },
    {
      id: 'fu-form-a11y',
      title: 'The Form wrapper and accessibility',
      level: 'core',
      setup: 'The interviewer asks how screen readers know which error belongs to which field.',
      steps: [
        {
          id: 'fu-form-a11y-1',
          kind: 'open',
          interviewer: 'How does the Form wrapper make your forms accessible?',
          modelAnswer:
            "components/ui/form.tsx does the wiring. FormItem makes an id with React's useId. FormLabel sets htmlFor to the derived id, so the label names the input and clicking it focuses the field. FormControl uses Radix Slot to inject id, aria-invalid and aria-describedby into the single child, so the Input or SelectTrigger gets them without a wrapper element. aria-describedby points at the message id when there is an error, and FormMessage renders the zod text with that id. A screen reader reads the field, that it is invalid, and the message.\n\nIf pushed: it is one 179-line file, so it is easy to audit.",
          keyPoints: [
            'useId, htmlFor, Slot injecting id, aria-invalid, aria-describedby',
            'FormMessage text referenced by aria-describedby',
            'No wrapper DOM added',
          ],
        },
        {
          id: 'fu-form-a11y-2',
          kind: 'open',
          bridge: 'What does it not do?',
          interviewer: 'What is missing from that setup?',
          modelAnswer:
            "FormMessage has no role, so when a submit fails the messages appear in the DOM but are not announced proactively. Users only hear one when they focus its field, which RHF helps with by focusing the first invalid field. Status messages are WCAG 4.1.3 at level AA, and its techniques suggest role alert for errors. So I would add role alert to FormMessage or a focused error summary, being careful not to make everything assertive, because the same guidance warns against chatty alerts. Also aria-describedby always lists a description id even when none exists, which is harmless noise.",
          keyPoints: [
            'No role on FormMessage; not announced proactively',
            '4.1.3 AA; role alert technique; avoid over-assertive alerts',
            'aria-describedby may reference a missing description id',
          ],
        },
        {
          id: 'fu-form-a11y-3',
          kind: 'oneword',
          bridge: 'Quick naming check.',
          interviewer: 'Which Radix helper merges props, refs and handlers onto a single child, so FormControl needs no wrapper element?',
          accepted: ['slot', 'radix slot'],
          explanation: 'Radix Slot is the mechanism behind asChild: it clones its single child and merges props, refs and event handlers.',
        },
        {
          id: 'fu-form-a11y-4',
          kind: 'mcq',
          bridge: 'Last, the order of accessible name sources.',
          interviewer: 'An input has a placeholder and a label with htmlFor. Which one provides its accessible name?',
          options: [
            { text: 'The placeholder', why: 'Placeholder is the lowest-priority fallback.' },
            { text: 'The label', why: 'Correct. A native label outranks content, title and placeholder in the accessible-name computation.' },
            { text: 'Whichever appears first in the DOM', why: 'DOM order is not how names are computed.' },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: 'The wrapper gives names and relationships; announcements are the missing piece.',
    },
    {
      id: 'fu-open-redirect',
      title: 'The returnUrl open redirect',
      level: 'core',
      setup: 'Sign-in accepts a returnUrl query parameter.',
      steps: [
        {
          id: 'fu-open-redirect-1',
          kind: 'open',
          interviewer: 'Sign-in reads a returnUrl from the query string. What is the risk and how did you handle it?',
          modelAnswer:
            "The query string is attacker-controlled, so passing it straight to navigate would make sign-in an open redirect: a phishing link could send a user to my login and then onto an evil site. getSafeReturnUrl decodes it in a try and catch, requires it to start with a single slash, which blocks protocol-relative double-slash URLs, and also rejects a leading slash-backslash because some browsers normalise that to a double slash. Absolute URLs and javascript URLs do not start with a slash, so they return null and the user lands on their workspace home.\n\nIf pushed: it has unit tests.",
          keyPoints: [
            'Attacker-controlled input to navigate is an open redirect',
            'Single leading slash required; double slash and slash-backslash rejected',
            'Absolute and javascript: URLs rejected; fall back to home',
          ],
        },
        {
          id: 'fu-open-redirect-2',
          kind: 'code-bug',
          bridge: 'A teammate simplified it. Find the hole.',
          interviewer: 'Which line makes this guard bypassable?',
          code: {
            lang: 'typescript',
            source: `export const safeReturn = (url: string | null): string | null => {
  if (!url) return null;
  if (url.startsWith("/")) return url;
  return null;
};`,
          },
          bugLines: [3],
          explanation: 'startsWith("/") also accepts "//evil.com", a protocol-relative URL that the browser treats as another origin. The check must require a slash that is not followed by another slash, and also reject a backslash variant.',
          fixedSource: `const SAFE = /^\\/(?!\\/)/;
export const safeReturn = (url: string | null): string | null => {
  if (!url) return null;
  if (SAFE.test(url) && !url.startsWith("/\\\\")) return url;
  return null;
};`,
        },
        {
          id: 'fu-open-redirect-3',
          kind: 'open',
          bridge: 'Why decode first? And is a regex the best tool?',
          interviewer: 'Why decode before testing, and is a regex the right tool?',
          modelAnswer:
            "I validate the string that will actually be navigated to. If I tested the encoded form, percent-2F percent-2F evil.com would pass the check and become a double slash after decoding. A regex is fine and easy to test. The alternative is constructing a URL against window.location.origin and comparing origins, which is also acceptable. Either way I test it against a payload list.",
          keyPoints: [
            'Decode first so the validated string equals the navigated string',
            'Alternative: new URL with origin comparison',
            'Test with a payload list',
          ],
        },
      ],
      takeaway: 'Treat every URL parameter as hostile, and validate the decoded form.',
    },
    {
      id: 'fu-error-boundary',
      title: 'Error boundaries and the keyed reset',
      level: 'core',
      setup: 'Three ErrorBoundary placements in the app.',
      steps: [
        {
          id: 'fu-error-boundary-1',
          kind: 'open',
          interviewer: 'Explain your error boundary strategy.',
          modelAnswer:
            "There are three boundaries. App.tsx wraps the whole route tree as a last resort. AppLayout and BaseLayout each wrap their Outlet with key set to the pathname. The key matters: when it changes React remounts the boundary, which resets its hasError state. So if a page crashes, the fallback replaces only the content area, the header and sidebar stay interactive, and navigating anywhere recovers automatically. getDerivedStateFromError flips the flag during render and componentDidCatch logs.\n\nIf pushed: the real gap is that componentDidCatch only calls console.error, so a crash on a user's machine is invisible to me.",
          keyPoints: [
            'Outer boundary plus two keyed boundaries around Outlet',
            'Changing the key remounts the boundary and clears hasError',
            'Shell stays alive; navigation is recovery',
            'Gap: console.error only, no telemetry',
          ],
        },
        {
          id: 'fu-error-boundary-2',
          kind: 'mcq',
          bridge: 'Which of these would your boundary not catch?',
          interviewer: 'Which failure does an error boundary NOT catch?',
          options: [
            { text: 'A component throwing during render', why: 'This is the main case boundaries exist for.' },
            { text: 'An error thrown inside an onClick handler', why: 'Correct. React docs list event handlers as not caught; use try and catch or a mutation onError.' },
            { text: 'A lazy chunk that fails to load', why: 'React.lazy rejects during render, so a boundary does catch it.' },
            { text: 'An error in a constructor of a descendant', why: 'Constructors and lifecycles of descendants are covered.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'fu-error-boundary-3',
          kind: 'open',
          bridge: 'You wrote a class. Is there really no hook?',
          interviewer: 'Why is it a class component, and would you adopt a library?',
          modelAnswer:
            "React only exposes getDerivedStateFromError and componentDidCatch on class components. The React docs say there is no hook equivalent and suggest either one reusable class or the react-error-boundary package. I would probably adopt the package for resetKeys, onReset and a way to push async errors into a boundary, but it is a new dependency, so I would ask before adding it.",
          keyPoints: [
            'No hook equivalent in the React docs',
            'react-error-boundary offers resetKeys and onReset',
            'New dependency needs a decision',
          ],
        },
        {
          id: 'fu-error-boundary-4',
          kind: 'open',
          bridge: 'And the fallback itself?',
          interviewer: 'Your fallback calls window.location.reload. Is that the right recovery?',
          modelAnswer:
            "It is heavy-handed but it guarantees clean state; it drops in-memory auth, then the refresh cookie flow re-authenticates. For transient errors I would prefer a soft retry that resets boundary state first and offer reload as a second option. And I would report the error and component stack to a service, tagged with the release, before showing any fallback.",
          keyPoints: [
            'Reload guarantees clean state but is heavy',
            'Soft reset first, reload second',
            'Report error and componentStack with a release tag',
          ],
        },
      ],
      takeaway: 'Layered, keyed boundaries confine the blast radius; observability is what is missing.',
    },
    {
      id: 'fu-silent-query',
      title: 'Debug: the table that says No results',
      level: 'core',
      setup: 'A user reports an empty task table. Support says the workspace definitely has tasks.',
      steps: [
        {
          id: 'fu-silent-query-1',
          kind: 'open',
          interviewer: 'Debug: a user says the task table shows No results but they have tasks. How do you investigate?',
          modelAnswer:
            "I start with evidence. Open the network panel and look at the tasks request. If it is a 401, 403 or 500, this is a known gap: the table reads data and isLoading but never isError, and it falls back to an empty list, so a failure looks like an empty workspace. Next I check the URL, because filters live in query params and a stale keyword or status from an old link filters everything out. Third, the page index: the page number is local state that is not reset when filters change, so I can be on page 3 of a one-page result.\n\nIf pushed: all three need a test, not just a fix.",
          keyPoints: [
            'Network panel first: status of the tasks request',
            'Failed query renders as empty because isError is never read',
            'Stale URL filters; page not reset on filter change',
            'Test each cause',
          ],
        },
        {
          id: 'fu-silent-query-2',
          kind: 'code-bug',
          bridge: 'Here is the pattern from the table. Point at the line that hides the failure.',
          interviewer: 'Which line turns a failed request into the empty state?',
          code: {
            lang: 'tsx',
            source: `const { data, isLoading } = useQuery({
  queryKey: ["all-tasks", workspaceId, filters],
  queryFn: () => getAllTasksQueryFn({ workspaceId, ...filters }),
});
const tasks = data.tasks || [];
return isLoading ? <TableSkeleton /> : <DataTable data={tasks} />;`,
          },
          bugLines: [1],
          explanation: 'The hook destructures only data and isLoading. Without isError and refetch, a failed request falls through to an empty array and the empty state. Read isError, render an error panel with a Retry bound to refetch, and use data with optional access for the empty case. Note the original also dereferences data.tasks, which throws before data exists, so guard that too.',
          fixedSource: `const { data, isLoading, isError, refetch } = useQuery({
  queryKey: ["all-tasks", workspaceId, filters],
  queryFn: () => getAllTasksQueryFn({ workspaceId, ...filters }),
});
if (isError) return <ErrorPanel onRetry={refetch} />;
return isLoading ? <TableSkeleton /> : <DataTable data={data.tasks} />;`,
        },
        {
          id: 'fu-silent-query-3',
          kind: 'open',
          bridge: 'You would fix it once. How do you stop it coming back in every component?',
          interviewer: 'How do you prevent this class of bug across the app?',
          modelAnswer:
            "A shared QueryState component that takes the query result and renders three distinct states: loading, error with a Retry, and empty. Consumers stop hand-rolling the ternary. Then one test per consumer asserting the error UI when the query rejects, and a review checklist item for isError. It is about an afternoon of work and removes the whole silent-failure class, so it is the best value fix in the UI layer.",
          keyPoints: [
            'Shared wrapper rendering loading, error with retry, empty',
            'A test per consumer on a rejected query',
            'Review checklist for isError',
          ],
        },
        {
          id: 'fu-silent-query-4',
          kind: 'open',
          bridge: 'Why does this only affect queries and not mutations?',
          interviewer: 'Mutations show errors but queries do not. Why the asymmetry?',
          modelAnswer:
            "Mutations are user actions with an onError callback I wrote on each call site that toasts the message. Queries run on render, so no one wrote an equivalent handler; I just destructured the happy-path fields. It is an inconsistency of habit, not design. Boundaries will not catch it either, since query errors are not thrown unless throwOnError is set.",
          keyPoints: [
            'Mutations have explicit onError toasts',
            'Queries had no handler written; happy-path destructuring',
            'Boundaries do not see query errors unless throwOnError is set',
          ],
        },
      ],
      takeaway: 'A failure rendered as empty data looks like correct behaviour; make loading, error and empty three states.',
    },
    {
      id: 'fu-suspense',
      title: 'Suspense, lazy routes and failed chunks',
      level: 'deep',
      setup: 'Sixteen pages are lazy, with one Suspense boundary.',
      steps: [
        {
          id: 'fu-suspense-1',
          kind: 'open',
          interviewer: 'How do React.lazy and Suspense split your routes, and what does the user experience?',
          modelAnswer:
            "Each page is declared as lazy of a dynamic import, sixteen of them. Rollup treats each import as a split point and emits a hashed chunk, extracting shared modules automatically. The first time a route renders, React calls the loader, the component suspends, and the nearest Suspense shows DashboardSkeleton. Revisits are instant because the result is cached.\n\nThe weakness is that there is a single Suspense above the Routes, so any first navigation replaces the entire screen, sidebar included, with the skeleton. A Suspense inside each layout around the Outlet would keep the shell mounted.",
          keyPoints: [
            'Dynamic import is the split point; hashed chunks',
            'Suspense shows DashboardSkeleton on first visit',
            'One boundary replaces the whole shell; move one into each layout',
          ],
        },
        {
          id: 'fu-suspense-2',
          kind: 'open',
          bridge: 'What if the chunk never arrives?',
          interviewer: 'What happens when a lazy chunk fails to load?',
          modelAnswer:
            "The lazy promise rejects, which throws during render and lands in the nearest error boundary, giving the Something went wrong screen. It can happen on a flaky network or after a deploy if old hashed files were deleted. Order matters: error boundary outside, Suspense inside, so a chunk failure is caught while the loading UI stays local. Reload fetches the fresh index.html and recovers.",
          keyPoints: [
            'Rejected lazy import throws in render; boundary catches it',
            'Causes: flaky network, deleted old chunks',
            'ErrorBoundary outside Suspense',
          ],
        },
        {
          id: 'fu-suspense-3',
          kind: 'code-fill',
          bridge: 'There is a Vite event for this. Fill it in.',
          interviewer: 'Complete the handler that reloads once when a dynamic import fails.',
          lang: 'typescript',
          template: `window.addEventListener("___", (event) => {
  event.___();
  window.location.reload();
});`,
          blanks: [['vite:preloadError'], ['preventDefault']],
          explanation: 'Vite emits vite:preloadError when a dynamic import fails. Calling preventDefault stops the error from being thrown, and the documented example reloads the page. In practice guard it so it reloads only once, to avoid a loop.',
        },
        {
          id: 'fu-suspense-4',
          kind: 'open',
          bridge: 'Would you prefetch routes?',
          interviewer: 'Every first navigation pays a network round trip. How would you reduce that?',
          modelAnswer:
            "Call the same dynamic import on hover or idle of nav links, or add link rel prefetch. Rollup dedupes the module, so I am just warming the cache, and since hashed files are immutable it fits the caching model. I would measure first: for ten-row tables the chunk is small and the skeleton is acceptable, so I would not add complexity without evidence.",
          keyPoints: [
            'Prefetch via the same import on hover or idle',
            'Hashed immutable files suit prefetch',
            'Measure before adding',
          ],
        },
      ],
      takeaway: 'Lazy routes need a boundary outside and a local Suspense inside, plus a plan for chunk failure.',
    },
    {
      id: 'fu-strict-verify',
      title: 'Debug: verify-email succeeded but showed failure',
      level: 'deep',
      setup: 'In development, the verify-email page sometimes flips from success to failure.',
      steps: [
        {
          id: 'fu-strict-verify-1',
          kind: 'open',
          interviewer: 'Debug: in dev, a user verifies their email but the page ends on failure. The email is verified in the database. What is going on?',
          modelAnswer:
            "That smells like StrictMode. In development React mounts the component, runs its effects, simulates an unmount and mounts again, to expose non-idempotent effects. My effect posts a single-use token, so it runs twice. The first call consumes the token and succeeds; the second fails with already used, and the UI ends on failure even though the verification worked.\n\nI would confirm with the network panel: two identical POSTs. The fix is a hasRun ref that makes the second pass return early, so exactly one request is sent.\n\nIf pushed: a sturdier fix is a server that treats an already-verified token as success.",
          keyPoints: [
            'StrictMode double-invokes effects in dev',
            'Single-use token consumed by the first call',
            'Evidence: two POSTs in the network panel',
            'useRef guard; idempotent server is the stronger fix',
          ],
        },
        {
          id: 'fu-strict-verify-2',
          kind: 'code-bug',
          bridge: 'Here is a version using state instead. Why does it still fire twice?',
          interviewer: 'Which line fails to protect against the double effect?',
          code: {
            lang: 'tsx',
            source: `const [hasRun, setHasRun] = useState(false);
useEffect(() => {
  if (hasRun) return;
  setHasRun(true);
  mutate({ token });
}, []);`,
          },
          bugLines: [1],
          explanation: 'State set inside an effect is not visible to the second pass in the same simulated remount: both passes see the initial value, so both call mutate. A ref holds a mutable value that persists across the simulated unmount and remount, so use useRef(false) and set ref.current.',
          fixedSource: `const hasRun = useRef(false);
useEffect(() => {
  if (hasRun.current) return;
  hasRun.current = true;
  mutate({ token });
}, []);`,
        },
        {
          id: 'fu-strict-verify-3',
          kind: 'open',
          bridge: 'Why not abort the first request in cleanup?',
          interviewer: 'Why not cancel the first request in an effect cleanup instead?',
          modelAnswer:
            "Because aborting on the client does not undo what the server already did. The token would already be consumed if the request reached it. Cancellation is the right tool for reads. For a single-use write, the guard and server-side idempotency are the real answers.",
          keyPoints: [
            'Client abort cannot undo a server-side write',
            'Cancellation suits reads; use a guard and idempotency for single-use writes',
          ],
        },
      ],
      takeaway: 'Effects must be idempotent or guarded; a ref survives the StrictMode remount, state does not help.',
    },
    {
      id: 'fu-table-sort',
      title: 'Debug: sorting that lies on a paginated table',
      level: 'deep',
      setup: 'A user says sorting by due date shows the wrong earliest task.',
      steps: [
        {
          id: 'fu-table-sort-1',
          kind: 'open',
          interviewer: 'Debug: a user sorts tasks by due date and the earliest one is not on top. They have 47 tasks. What do you check?',
          modelAnswer:
            "I check where sorting happens. In table.tsx pagination is manual, but I did not set manualSorting, so getSortedRowModel sorts only the ten rows the server returned. With 47 tasks and a page size of ten, that is five pages, and the earliest due date can be on page four. The column looks ordered, so the user trusts it. The fix is manualSorting true and sending sort and order to the API so the server orders all 47 before slicing.\n\nIf pushed: I would add a test that sorting changes the query key.",
          keyPoints: [
            'manualPagination without manualSorting sorts only the current page',
            '47 tasks, size 10: five pages; earliest can be on another page',
            'manualSorting plus sort and order params to the API',
          ],
        },
        {
          id: 'fu-table-sort-2',
          kind: 'code-bug',
          bridge: 'Show me in the config.',
          interviewer: 'Which line is missing something so that sorting is server-driven?',
          code: {
            lang: 'tsx',
            source: `const table = useReactTable({
  data,
  columns,
  manualPagination: true,
  state: { sorting, pagination: { pageIndex: pageNumber - 1, pageSize } },
  onSortingChange: setSorting,
  getCoreRowModel: getCoreRowModel(),
  getSortedRowModel: getSortedRowModel(),
});`,
          },
          bugLines: [4],
          explanation: 'manualPagination is on but manualSorting is not, so the table still sorts client-side on the current page. Add manualSorting: true, remove getSortedRowModel, and put sorting in the query key and request.',
          fixedSource: `const table = useReactTable({
  data,
  columns,
  manualPagination: true,
  manualSorting: true,
  state: { sorting, pagination: { pageIndex: pageNumber - 1, pageSize } },
  onSortingChange: setSorting,
  getCoreRowModel: getCoreRowModel(),
});`,
        },
        {
          id: 'fu-table-sort-3',
          kind: 'open',
          bridge: 'There is a typing field too. What does it do to your backend?',
          interviewer: 'The search box updates filters on every keystroke. Consequences, and your fix?',
          modelAnswer:
            "It changes the query key each time, so every character fires a request, which costs backend load and can hurt INP. I would keep local input state and debounce the URL update by about three hundred milliseconds, or use the limit option nuqs offers. And I would reset the page to one whenever a filter changes, since the page number is local state today.",
          keyPoints: [
            'One request per keystroke',
            'Debounce about 300 ms; nuqs can limit URL updates',
            'Reset page to 1 on filter change',
          ],
        },
        {
          id: 'fu-table-sort-4',
          kind: 'open',
          bridge: 'Why put filters in the URL at all?',
          interviewer: 'Why are filters in the URL instead of component state?',
          modelAnswer:
            "Shareable links, refresh safety and back-button support. The cost is that the URL is user-editable, so the parsers validate enums, and multi-value filters are comma-joined, which would break on a value containing a comma. That is safe here because values are enum codes or ids. It also means a stale link can silently filter everything, which is why showing active filters matters.",
          keyPoints: [
            'Shareable, refresh-safe, back-button friendly',
            'URL is editable: validate with enum parsers',
            'Comma join is safe only for enum codes or ids',
          ],
        },
      ],
      takeaway: 'Server pagination means server sorting and filtering; otherwise the table lies.',
    },
    {
      id: 'fu-toast',
      title: 'The toast store',
      level: 'core',
      setup: 'The interviewer reads use-toast.ts.',
      steps: [
        {
          id: 'fu-toast-1',
          kind: 'open',
          interviewer: 'Explain how the toast system works and why it is built that way.',
          modelAnswer:
            "It is the shadcn port of react-hot-toast: a reducer plus a store that lives outside React. memoryState and a listeners array are module-level, dispatch runs the reducer and notifies every subscriber, and toast is a plain exported function. A Toaster rendered once subscribes through useToast and renders Radix Toast. The point is that I can call toast from anywhere, including mutation callbacks and code that runs after navigation, with no hook or context.\n\nIf pushed: the limit is three visible toasts, so a burst of errors drops older messages.",
          keyPoints: [
            'Module-level state plus listeners; reducer',
            'toast() callable anywhere; Toaster subscribes once',
            'TOAST_LIMIT 3 drops older messages',
          ],
        },
        {
          id: 'fu-toast-2',
          kind: 'mcq',
          bridge: 'Two constants. What do they control?',
          interviewer: 'TOAST_REMOVE_DELAY is 5000. What does that number control?',
          options: [
            { text: 'How long the toast stays visible', why: 'Visible duration comes from Radix default (also 5000 by coincidence); the code passes no duration.' },
            { text: 'The delay between dismissal and removal from the array, to let the exit animation finish', why: 'Correct. It is a separate concept from display duration.' },
            { text: 'The debounce between two toasts', why: 'There is no debounce or queue.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'fu-toast-3',
          kind: 'code-bug',
          bridge: 'Spot the wasteful part of the hook.',
          interviewer: 'Which line makes the hook re-subscribe on every state change?',
          code: {
            lang: 'tsx',
            source: `function useToast() {
  const [state, setState] = React.useState<State>(memoryState);
  React.useEffect(() => {
    listeners.push(setState);
    return () => {
      const i = listeners.indexOf(setState);
      if (i > -1) listeners.splice(i, 1);
    };
  }, [state]);
  return state;
}`,
          },
          bugLines: [9],
          explanation: 'The dependency array contains state, so the effect cleans up and subscribes again after every update. It is idempotent so it works, but an empty array is enough because setState is stable. useSyncExternalStore is the idiomatic React 18 replacement.',
          fixedSource: `function useToast() {
  const [state, setState] = React.useState<State>(memoryState);
  React.useEffect(() => {
    listeners.push(setState);
    return () => {
      const i = listeners.indexOf(setState);
      if (i > -1) listeners.splice(i, 1);
    };
  }, []);
  return state;
}`,
        },
        {
          id: 'fu-toast-4',
          kind: 'open',
          bridge: 'Would the modern hook be better?',
          interviewer: 'Would you rewrite it with useSyncExternalStore?',
          modelAnswer:
            "Yes. It takes subscribe and getSnapshot, and React docs say it also keeps every component on screen consistent when the store changes during a transition, which a hand-rolled subscription does not guarantee. The catch is that getSnapshot must return the same reference until the data changes, so I would keep memoryState immutable, which the reducer already does. It is a small, safe change, but I would not do it unprompted in an unrelated PR.",
          keyPoints: [
            'subscribe plus getSnapshot; consistency under concurrent rendering',
            'getSnapshot must return a stable reference',
            'Propose as a separate change',
          ],
        },
      ],
      takeaway: 'A module store gives a global imperative API; useSyncExternalStore is the modern form.',
    },
    {
      id: 'fu-dialog-focus',
      title: 'Debug: focus lost after a dialog closes',
      level: 'deep',
      setup: 'A keyboard-only user reports losing their place after editing a task.',
      steps: [
        {
          id: 'fu-dialog-focus-1',
          kind: 'open',
          interviewer: 'Debug: a keyboard user opens the row menu, picks Edit, presses Escape, and focus jumps to the top of the page. Why?',
          modelAnswer:
            "Radix dialogs return focus to their trigger on close. Here the dialog opens from a dropdown menu item, and the menu unmounts when it closes, so the trigger no longer exists and there is nothing to focus; the browser falls back to body. I would reproduce it with the keyboard alone and check document.activeElement in the console after closing. Fixes: keep the dialog's trigger mounted, or return focus explicitly to the row's action button in onCloseAutoFocus.\n\nIf pushed: automated tests rarely catch this, a five-minute keyboard pass does.",
          keyPoints: [
            'Radix returns focus to the trigger; here the trigger unmounted',
            'Evidence: document.activeElement is body',
            'Keep trigger mounted or focus explicitly in onCloseAutoFocus',
          ],
        },
        {
          id: 'fu-dialog-focus-2',
          kind: 'open',
          bridge: 'What does Radix give you for free in a dialog?',
          interviewer: 'What accessibility behaviour comes from Radix Dialog versus what you wrote?',
          modelAnswer:
            "From Radix: modal semantics, focus moved in and trapped while open, Escape to close with focus returned to the trigger, and the title and description announced. I wrote the styling, the sr-only Close label, and a structure change where Content sits inside an Overlay that is a grid and scroll container, so tall forms scroll inside it. The cost is that max-h-screen is 100vh, which on mobile is taller than the visible area, and a drag that starts in a form and ends on the overlay can dismiss it.",
          keyPoints: [
            'Radix: trap, Escape, focus return, title announced',
            'Mine: styling, sr-only Close, overlay as scroll container',
            'Trade-offs: 100vh versus dvh; drag-dismiss',
          ],
        },
        {
          id: 'fu-dialog-focus-3',
          kind: 'code-bug',
          bridge: 'The mobile sidebar is a dialog too. What is missing?',
          interviewer: 'Which part of this mobile sidebar leaves the dialog without an accessible name?',
          code: {
            lang: 'tsx',
            source: `<Sheet open={openMobile} onOpenChange={setOpenMobile}>
  <SheetContent side="left" className="w-[--sidebar-width] p-0">
    <div className="flex h-full w-full flex-col">{children}</div>
  </SheetContent>
</Sheet>`,
          },
          bugLines: [2],
          explanation: 'Sheet is a Radix Dialog underneath and SheetContent renders no title here. The Radix docs say Dialog.Title is the accessible title announced on open, and it can be visually hidden. Add a SheetTitle with the sr-only class (and a description or aria-describedby of undefined).',
          fixedSource: `<Sheet open={openMobile} onOpenChange={setOpenMobile}>
  <SheetContent side="left" className="w-[--sidebar-width] p-0">
    <SheetTitle className="sr-only">Navigation</SheetTitle>
    <div className="flex h-full w-full flex-col">{children}</div>
  </SheetContent>
</Sheet>`,
        },
      ],
      takeaway: 'Reproduce a11y bugs with the keyboard and check document.activeElement; Radix cannot restore focus to a removed node.',
    },
    {
      id: 'fu-a11y-honest',
      title: 'What accessibility work have you really done',
      level: 'core',
      setup: 'The interviewer asks for evidence, not claims.',
      steps: [
        {
          id: 'fu-a11y-honest-1',
          kind: 'open',
          interviewer: 'What accessibility work have you actually done, and what have you not?',
          modelAnswer:
            "The strong part is inherited and applied consistently: Radix primitives for dialogs, menus, selects, checkboxes and toasts. On top I added label association through useId and htmlFor, aria-invalid and aria-describedby through FormControl, sr-only text on icon buttons, aria-labels on checkboxes, role list on lists with removed bullets, focus-visible rings, autocomplete tokens, a document language and a main landmark.\n\nWhat I have not done: no jsx-a11y lint, no axe tests, no skip link, no route-change announcements or focus handling, a static document title, form errors not announced, and several colour pairs under AA.\n\nIf pushed: I would add the lint rule and one axe check per form first, they are cheap.",
          keyPoints: [
            'Radix behaviour plus form wiring, sr-only text, focus-visible, autocomplete',
            'Absent: lint, axe, skip link, route announcements, error announcements',
            'Cheap first step: jsx-a11y plus axe smoke tests',
          ],
        },
        {
          id: 'fu-a11y-honest-2',
          kind: 'open',
          bridge: 'You said colour pairs fail. How do you know?',
          interviewer: 'You claim some colours fail contrast. How do you know, and how sure are you?',
          modelAnswer:
            "I computed the WCAG ratio from Tailwind's default palette hex values: relative luminance with linearised channels, then the lighter plus 0.05 over the darker plus 0.05. Yellow-600 on yellow-100 comes out about 2.7 to 1, green-600 on white about 3.3, and the input border against white about 1.26, which fails the 3 to 1 non-text criterion. That is a palette calculation, not a measurement of the running app, so before reporting it I would confirm in the browser with a contrast tool. The status is still carried by an icon and a label, so the colour-only rule is satisfied even where contrast is not.",
          keyPoints: [
            'WCAG luminance formula applied to palette hex values',
            'About 2.7, 3.3 and 1.26 as computed numbers',
            'Palette calc, not in-app measurement; confirm with a tool',
            'Icon plus label avoids colour-only reliance',
          ],
        },
        {
          id: 'fu-a11y-honest-3',
          kind: 'oneword',
          bridge: 'Quick one on target size.',
          interviewer: 'Which WCAG 2.2 conformance level is the 24 by 24 CSS pixel target size minimum (2.5.8)?',
          accepted: ['aa', 'level aa'],
          explanation: 'SC 2.5.8 Target Size (Minimum) is level AA at 24 by 24 CSS pixels. The 44 pixel guidance belongs to the stricter 2.5.5.',
        },
        {
          id: 'fu-a11y-honest-4',
          kind: 'open',
          bridge: 'And single-page navigation?',
          interviewer: 'What accessibility problem is specific to a single-page app?',
          modelAnswer:
            "On a normal page load the browser resets focus and announces the new title. In an SPA, route changes do none of that, so a screen-reader user gets no cue that the page changed. The usual fix is to update the document title per route and move focus to the page heading with tabindex minus one after navigation, optionally with a polite live region. AstriX has a static title for every route and does not move focus, so that is a real gap.",
          keyPoints: [
            'No native new-page cue in an SPA',
            'Per-route title; focus the heading after navigation',
            'AstriX does neither',
          ],
        },
      ],
      takeaway: 'Claim only what you can point at; state numbers with how you derived them.',
    },
    {
      id: 'fu-vite-config',
      title: 'The Vite build and environment variables',
      level: 'warmup',
      setup: 'The interviewer opens vite.config.ts and sees no build key.',
      steps: [
        {
          id: 'fu-vite-config-1',
          kind: 'open',
          interviewer: 'Your vite config has no build section. What does the build actually do?',
          modelAnswer:
            "It uses Vite 6 defaults: Rollup bundles and code-splits, esbuild minifies, files get content hashes, and there are no sourcemaps by default, which the current docs confirm, plus a 500 kilobyte chunk warning. The browser target requires native ES modules. I only added the react plugin, an at alias, a test block, and an optional visualizer behind an environment variable. One caution: the current Vite docs describe newer defaults than the 6 line, so I check the version I run rather than the latest docs.\n\nIf pushed: tsc is only a type check, esbuild does transpilation.",
          keyPoints: [
            'Defaults: Rollup bundling, esbuild minify, hashed names, no sourcemaps',
            '500 kB chunk warning; native ESM target',
            'Docs for newer Vite differ; check the pinned version',
          ],
        },
        {
          id: 'fu-vite-config-2',
          kind: 'mcq',
          bridge: 'On environment variables.',
          interviewer: 'Which statement about VITE_API_BASE_URL is correct?',
          options: [
            { text: 'It is read at runtime from the server environment', why: 'Vite replaces it statically at build time, so it becomes a literal in the JS.' },
            { text: 'It is public once built, so it must not hold secrets', why: 'Correct. Vite docs say VITE_ variables are bundled into the source and should never hold sensitive data.' },
            { text: 'All environment variables are exposed to the client', why: 'Only variables with the VITE_ prefix are exposed.' },
            { text: 'Changing it needs only a CloudFront invalidation', why: 'It needs a rebuild and upload first, then an invalidation.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'fu-vite-config-3',
          kind: 'open',
          bridge: 'What does build-time config cost you?',
          interviewer: 'What are the consequences of baking the API URL at build time?',
          modelAnswer:
            "The artifact is environment-specific, so I cannot promote the same dist folder from dev to prod; changing the URL means a rebuild, an upload and an invalidation; and nothing secret may go in. In CI the value comes from SSM and the PR check uses a placeholder just to prove the build compiles. With one deployed environment build-time is fine. With several I would fetch a config.json at boot, served no-cache, for build once and promote many.",
          keyPoints: [
            'Environment-specific artifact; rebuild to change',
            'CI gets the value from SSM; PR check uses a placeholder',
            'Alternative: runtime config.json with no-cache',
          ],
        },
        {
          id: 'fu-vite-config-4',
          kind: 'open',
          bridge: 'And TypeScript in the build?',
          interviewer: 'The build script is tsc -b then vite build. Why both?',
          modelAnswer:
            "TypeScript is configured with noEmit, so it never produces JavaScript; it only checks types. Vite with esbuild does the transpiling one file at a time, which is why isolatedModules is on. Running tsc first means a type error fails the build before bundling, so the deploy job's build step is also a type gate. The solution-style config with two projects keeps DOM types out of the config file and Node types out of app code.",
          keyPoints: [
            'noEmit: tsc checks, esbuild transpiles',
            'isolatedModules because transpilation is per file',
            'Type errors fail the build',
          ],
        },
      ],
      takeaway: 'Defaults are fine; know what they are, and that VITE_ variables are public and baked in.',
    },
    {
      id: 'fu-bundle-emoji',
      title: 'Debug: why is the entry chunk about 1 MB',
      level: 'deep',
      setup: 'Lighthouse flags a huge first-load bundle on the landing page.',
      steps: [
        {
          id: 'fu-bundle-emoji-1',
          kind: 'open',
          interviewer: 'Debug: the unauthenticated landing page downloads a very large entry bundle even though all routes are lazy. How do you find out why?',
          modelAnswer:
            "I run build:analyze and open the visualizer to see what is inside the entry chunk. In my case I traced it by hand: routes/index imports AppLayout statically, AppLayout imports CreateProjectDialog statically, its form imports the emoji picker, and the picker imports the emoji-mart data JSON. Because AppLayout is not behind lazy, everything it imports lands in the entry chunk, so even a visitor to the landing page downloads the dataset used only after opening create project. The on-disk build I looked at was about 1.09 megabytes raw and about 295 kilobytes gzipped, but it predates my latest commits, so I treat those as illustrative.",
          keyPoints: [
            'Visualizer first; trace the static import chain',
            'AppLayout is not lazy, so its imports join the entry chunk',
            'Figures from a stale build: illustrative only',
          ],
        },
        {
          id: 'fu-bundle-emoji-2',
          kind: 'open',
          bridge: 'Tree-shaking should handle that, no?',
          interviewer: 'Does tree-shaking not remove unused emoji data?',
          modelAnswer:
            "No. Tree-shaking removes unused exports. The dataset is a value that is imported and used, so it is retained. Only splitting it with a dynamic import, or fetching it on demand, helps. emoji-mart accepts an async data option, so I could fetch the JSON as a static asset when the popover opens.",
          keyPoints: [
            'Tree-shaking drops unused exports, not used values',
            'Dynamic import or on-demand fetch',
            'emoji-mart accepts async data',
          ],
        },
        {
          id: 'fu-bundle-emoji-3',
          kind: 'code-fill',
          bridge: 'Write the fix.',
          interviewer: 'Complete the lazy import of the heavy dialog.',
          lang: 'tsx',
          template: `import { ___, Suspense } from "react";

const CreateProjectDialog = ___(
  () => import("@/components/workspace/project/create-project-dialog")
);`,
          blanks: [['lazy'], ['lazy']],
          explanation: 'React.lazy takes a function returning a dynamic import, so Rollup emits a separate chunk loaded the first time the dialog renders. Wrap the usage in Suspense. Note the component needs a default export for plain lazy.',
        },
        {
          id: 'fu-bundle-emoji-4',
          kind: 'open',
          bridge: 'Would manualChunks help first load?',
          interviewer: 'Would adding manualChunks for vendor code fix the first-load problem?',
          modelAnswer:
            "Not really. Vendor chunks improve long-term cache hit rate, since the vendor hash survives app-only deploys, but they do not reduce first-load bytes. Savings there come from not shipping unused code. I would verify with the visualizer before and after, because I would rather measure than guess.",
          keyPoints: [
            'manualChunks improves caching, not first-load size',
            'Measure with the visualizer before and after',
          ],
        },
      ],
      takeaway: 'Route-level lazy is not enough if a static import drags heavy code into the shell.',
    },
    {
      id: 'fu-cache',
      title: 'Cache-Control and the deploy order',
      level: 'core',
      setup: 'The interviewer reads the GitHub Actions sync step.',
      steps: [
        {
          id: 'fu-cache-1',
          kind: 'open',
          interviewer: 'Walk me through how the frontend is uploaded and cached.',
          modelAnswer:
            "Three syncs in a deliberate order. Hashed files under assets get a one year max-age with immutable, because the name changes whenever content changes. Other public files get an hour. HTML gets no-cache. HTML goes last. The first sync has no delete flag, so old chunks remain for tabs opened before the deploy. Then a CloudFront invalidation for everything. The bucket is private, read through origin access control, and the deploy role is assumed through OIDC.",
          keyPoints: [
            'assets: 1 year immutable; other files 1 hour; HTML no-cache',
            'HTML last; no delete on assets',
            'Invalidation afterwards; private bucket with OAC',
          ],
        },
        {
          id: 'fu-cache-2',
          kind: 'mcq',
          bridge: 'People misread one of those directives.',
          interviewer: 'What does Cache-Control: no-cache mean on index.html?',
          options: [
            { text: 'Do not store the response anywhere', why: 'That is no-store.' },
            { text: 'Store it, but revalidate with the origin before every reuse', why: 'Correct per MDN. A 304 keeps it cheap.' },
            { text: 'Cache it for a short default time', why: 'no-cache has no freshness lifetime by itself.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'fu-cache-3',
          kind: 'open',
          bridge: 'Order of upload: why does it matter?',
          interviewer: 'Why upload index.html last, and why never delete old assets?',
          modelAnswer:
            "If the HTML landed first, a visitor could get a page naming chunks not yet uploaded. The SPA fallback would answer the missing path with index.html and status 200, so the browser tries to run HTML as JavaScript and fails with a confusing error. Uploading assets first removes that window. Not deleting old assets keeps tabs opened before the deploy working when they lazy-load their old chunk names.\n\nIf pushed: the rollback workflow does use delete, which removes the newer chunks, so an open newer tab can break. I would revisit that.",
          keyPoints: [
            'HTML first would reference missing chunks',
            'Missing path answered with index.html 200 causes a MIME error',
            'Old assets keep stale tabs alive',
            'Rollback with --delete is a flaw',
          ],
        },
        {
          id: 'fu-cache-4',
          kind: 'open',
          bridge: 'Does the invalidation help the stale tabs?',
          interviewer: 'Does the CloudFront invalidation fix stale browser tabs?',
          modelAnswer:
            "No. Invalidation purges edge caches, not browser caches or the chunk names already in a tab's memory. That is exactly why index.html carries no-cache instead of relying on invalidation. Stale tabs are solved by versioned file names plus retained old files, and optionally detecting a new version and prompting a reload.",
          keyPoints: [
            'Invalidation purges edges only',
            'no-cache on HTML handles browsers',
            'Stale tabs: versioned names, retained files, optional version prompt',
          ],
        },
      ],
      takeaway: 'Immutable hashed assets, revalidated HTML uploaded last, old assets retained.',
    },
    {
      id: 'fu-spa-routing',
      title: 'Debug: deep links and missing assets behind CloudFront',
      level: 'deep',
      setup: 'After a deploy, refresh on a deep link works, but one user sees a weird script error.',
      steps: [
        {
          id: 'fu-spa-routing-1',
          kind: 'open',
          interviewer: 'Debug: refreshing /workspace/abc/tasks works, but one user has a blank screen and a syntax error mentioning a less-than sign. What happened?',
          modelAnswer:
            "That error is typical of HTML being executed as JavaScript. A script URL, probably a hashed chunk, did not exist in S3. Because the private bucket answers a missing key with 403, and I map 403 and 404 to index.html with status 200, CloudFront returned the HTML for that script path. The browser tried to parse a doctype as JavaScript. I would check the network panel: the failing asset request returns 200 with text/html. The cause is likely a stale tab after a deploy that removed the old chunk, or an upload order problem.",
          keyPoints: [
            'Less-than sign syntax error means HTML parsed as JS',
            'Missing asset plus 403/404-to-index.html 200 mapping',
            'Check status 200 with text/html in the network panel',
            'Likely stale tab or deleted chunk',
          ],
        },
        {
          id: 'fu-spa-routing-2',
          kind: 'open',
          bridge: 'Explain the routing mechanism that made that confusing.',
          interviewer: 'How do deep links work behind S3 and CloudFront in your setup?',
          modelAnswer:
            "S3 only holds objects, so a route like workspace slash abc slash tasks is not a key. I handle it twice. A CloudFront Function on viewer-request rewrites any URI without a dot to index.html, so React Router sees the original URL. As a safety net, the distribution maps 403 and 404 to index.html with a 200 and zero error caching. The cost is that real missing assets also get index.html with a 200 instead of a clean 404, and not-found pages never return a 404 status.",
          keyPoints: [
            'Function rewrites dotless URIs to index.html',
            '403 and 404 mapped to index.html with 200',
            'Cost: missing assets look like HTML; no real 404 status',
          ],
        },
        {
          id: 'fu-spa-routing-3',
          kind: 'code-bug',
          bridge: 'Here is the function. What is the latent coupling?',
          interviewer: 'Which line would break a SPA route that contains a dot, such as /workspace/v1.2/tasks?',
          code: {
            lang: 'typescript',
            source: `function handler(event) {
  var request = event.request;
  var uri = request.uri;
  if (uri.includes('.')) {
    return request;
  }
  request.uri = '/index.html';
  return request;
}`,
          },
          bugLines: [4],
          explanation: 'includes(".") treats any dotted path as a file, so a route with a dot skips the rewrite and the private bucket answers 403 (then the error mapping rescues it). Safer is to test the last path segment for a known asset extension.',
          fixedSource: `function handler(event) {
  var request = event.request;
  var uri = request.uri;
  if (/\\.(js|css|png|jpg|svg|ico|json|woff2)$/.test(uri)) {
    return request;
  }
  request.uri = '/index.html';
  return request;
}`,
        },
        {
          id: 'fu-spa-routing-4',
          kind: 'open',
          bridge: 'Why a Function and not Lambda@Edge?',
          interviewer: 'Why a CloudFront Function rather than Lambda@Edge for this?',
          modelAnswer:
            "A trivial string rewrite on viewer-request is exactly what CloudFront Functions are for: they run at the edge with very low latency and cost. Lambda@Edge is for heavier logic or origin-phase hooks. I would keep the error-response mapping as a safety net but accept that it masks missing assets, which is a debatable trade-off.",
          keyPoints: [
            'Functions suit small viewer-request rewrites',
            'Lambda@Edge for heavier logic',
            'Error mapping is a safety net with a cost',
          ],
        },
      ],
      takeaway: 'A 200 for everything makes missing assets look like HTML; read the status and content type.',
    },
    {
      id: 'fu-version-skew',
      title: 'Version skew between a stale tab and a new deploy',
      level: 'deep',
      setup: 'A long-lived tab meets a new release.',
      steps: [
        {
          id: 'fu-version-skew-1',
          kind: 'open',
          interviewer: 'How do you handle a tab from release N lazy-loading chunks after release N plus one is live?',
          modelAnswer:
            "Two things already mitigate it: hashed assets are uploaded without delete, so release N chunks still exist, and they are immutable cached. index.html is no-cache, so a refresh gets the new release. What is missing is awareness: the tab never learns that a new version exists, and API contract changes have to stay backward compatible for a window. To harden it I would handle the Vite preload error event with a single reload, publish a version.json and poll it for a new-version banner, and keep old assets longer than the longest session.\n\nIf pushed: a lifecycle rule scoped to assets older than N days bounds storage.",
          keyPoints: [
            'Retained assets plus no-cache HTML mitigate it',
            'Missing: version awareness; backend compatibility window',
            'Preload error handler, version.json banner, retention period',
          ],
        },
        {
          id: 'fu-version-skew-2',
          kind: 'mcq',
          bridge: 'Why is immutable safe?',
          interviewer: 'Why is immutable safe on hashed asset URLs?',
          options: [
            { text: 'Browsers never evict immutable files', why: 'Caches can still evict entries; immutable only removes revalidation.' },
            { text: 'A changed file always gets a new URL, so the content of a URL never changes', why: 'Correct. The content hash in the name guarantees it.' },
            { text: 'CloudFront invalidations also clear browser caches', why: 'Invalidations only purge edge caches.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'fu-version-skew-3',
          kind: 'open',
          bridge: 'What would you put on a dashboard for this?',
          interviewer: 'What would you measure to know whether skew is hurting users?',
          modelAnswer:
            "JavaScript error rate per release from boundary catches and unhandled rejections, tagged with the git SHA, paired with INP and LCP at the 75th percentile from real-user monitoring. A spike of chunk-load errors right after a deploy points to skew. None of that exists in AstriX today, because there is no telemetry, so step one is adding the SHA as a build variable and reporting boundary catches.",
          keyPoints: [
            'Error rate per release; chunk-load errors after deploys',
            'LCP and INP at p75 from RUM',
            'AstriX has none yet: add SHA and reporting first',
          ],
        },
      ],
      takeaway: 'Keep old assets, revalidate HTML, and add a way for the tab to notice a new release.',
    },
    {
      id: 'fu-timezone',
      title: 'Debug: the due date that moved by a day',
      level: 'deep',
      setup: 'A teammate in another timezone sees June 9 where the creator picked June 10.',
      steps: [
        {
          id: 'fu-timezone-1',
          kind: 'open',
          interviewer: 'Debug: a task due June 10 shows as June 9 for a colleague abroad. Where is the bug?',
          modelAnswer:
            "The form stores a Date from the calendar at local midnight and sends toISOString. A user in UTC plus five thirty picking June 10 sends 2025-06-09T18:30:00Z, because midnight minus five and a half hours is 18:30 the previous day in UTC. On read, date-fns format uses the viewer's local zone, so the creator sees June 10 again, but someone in UTC minus eight sees that instant as 10:30 on June 9. It is a date-only value modelled as a timestamp. I would ask the product owner whether due June 10 is a calendar day or an instant, then pick one representation end to end.",
          keyPoints: [
            'Local midnight to UTC ISO shifts the calendar day',
            'UTC+5:30: 00:00 minus 5h30 is 18:30 previous day UTC',
            'Date-only modelled as timestamp',
            'Decide semantics with the product owner',
          ],
        },
        {
          id: 'fu-timezone-2',
          kind: 'code-bug',
          bridge: 'Here is the submit mapping. Which line causes it?',
          interviewer: 'Which line is the root cause?',
          code: {
            lang: 'typescript',
            source: `const payload = {
  title: values.title,
  projectId: values.projectId,
  dueDate: values.dueDate.toISOString(),
};`,
          },
          bugLines: [4],
          explanation: 'toISOString converts the local-midnight Date to a UTC instant, which can land on the previous calendar day. If the due date is a calendar day, send a date-only string such as format(values.dueDate, "yyyy-MM-dd") and parse it back at local midnight for display.',
          fixedSource: `const payload = {
  title: values.title,
  projectId: values.projectId,
  dueDate: format(values.dueDate, "yyyy-MM-dd"),
};`,
        },
        {
          id: 'fu-timezone-3',
          kind: 'open',
          bridge: 'Would date-fns fix zones for you?',
          interviewer: 'Does date-fns solve the time zone part?',
          modelAnswer:
            "Not by itself. format uses the runtime's local zone, and explicit zones need a separate package such as date-fns-tz. The simplest consistent fix is date-only strings end to end, parsed with parseISO for display. The backend overdue calculation must agree with whichever semantics we pick, so I would check that with the API owner too.",
          keyPoints: [
            'format uses local zone',
            'Date-only strings end to end is simplest',
            'Backend overdue logic must agree',
          ],
        },
      ],
      takeaway: 'Decide whether a date is a day or an instant before choosing a wire format.',
    },
    {
      id: 'fu-vitals',
      title: 'Core Web Vitals and the SPA',
      level: 'core',
      setup: 'The interviewer asks about performance in a client-rendered app.',
      steps: [
        {
          id: 'fu-vitals-1',
          kind: 'open',
          interviewer: 'What are Core Web Vitals and how does AstriX fare?',
          modelAnswer:
            "Three metrics: LCP, good at 2.5 seconds or less; INP, good at 200 milliseconds or less; CLS, good at 0.1 or less, judged at the 75th percentile. AstriX is a pure client-rendered SPA, so nothing meaningful paints until JavaScript runs, and a heavy entry chunk plus a render-blocking font stylesheet hurt LCP. One real INP fix: the landing page orb used to be React state on every mousemove; now it writes transform to the node once per animation frame.\n\nIf pushed: I have no field data, since web-vitals or RUM is not installed.",
          keyPoints: [
            'LCP 2.5 s, INP 200 ms, CLS 0.1 at p75',
            'CSR delays first paint; heavy entry and font CSS hurt LCP',
            'rAF-based orb is an INP-aware fix',
            'No field data',
          ],
        },
        {
          id: 'fu-vitals-2',
          kind: 'oneword',
          bridge: 'Quick vocabulary.',
          interviewer: 'Which Core Web Vital replaced First Input Delay as the interactivity metric?',
          accepted: ['inp', 'interaction to next paint'],
          explanation: 'Interaction to Next Paint (INP) is the current interactivity metric, with a good threshold of 200 ms or less.',
        },
        {
          id: 'fu-vitals-3',
          kind: 'open',
          bridge: 'What would you do about the fonts?',
          interviewer: 'The Google Fonts stylesheet is a problem here. Why, and what is the trade-off of fixing it?',
          modelAnswer:
            "It is a render-blocking third-party stylesheet. Preconnect helps, and crossorigin is needed on the font host, but self-hosting a subset with font-display swap and matching fallback metrics removes the third party and reduces layout shift. The trade-off is that I ship and maintain the files, and I gain control and a simpler CSP. The fallback also matters: today a typo means the fallback is serif.",
          keyPoints: [
            'Render-blocking, cross-origin',
            'Self-host a subset with swap and fallback metrics',
            'Trade-off: maintenance versus control and CSP',
          ],
        },
        {
          id: 'fu-vitals-4',
          kind: 'open',
          bridge: 'Would SSR solve it?',
          interviewer: 'Would you move to Next.js or server rendering?',
          modelAnswer:
            "Not for the authenticated app. Nearly every screen depends on the logged-in user's data, so SSR would mostly render skeletons and then hydrate. A static SPA on S3 and CloudFront is cheap and has no servers to patch. For the marketing landing page I would prerender it, with a static generator or a separate site, if SEO mattered. I would revisit if the product gained public, content-heavy pages.",
          keyPoints: [
            'Auth dashboards gain little from SSR',
            'Static hosting is cheap and simple',
            'Prerender only the landing page if needed',
          ],
        },
      ],
      takeaway: 'Name the three vitals with thresholds, and be explicit that you have no field data.',
    },
    {
      id: 'fu-weakest',
      title: 'Weakest part and production-readiness',
      level: 'core',
      setup: 'The interview is winding down and the interviewer moves to closing curveball questions.',
      steps: [
        {
          id: 'fu-weakest-1',
          kind: 'open',
          interviewer: 'What is the weakest part of your frontend?',
          modelAnswer:
            "Resilience and observability. A render crash only logs to the console, failed queries look like empty data, there is no web-vitals or error telemetry, and there is a single Suspense boundary. Second, accessibility has good primitives but no verification. Third, small correctness leftovers: a CSS typo, hody for body, with a serif fallback; client-side sorting on a server-paginated table; inconsistent error text extraction; a sidebar cookie that is written but never read; a delete shortcut label with no handler; and a TeamSync string in the skeleton.\n\nIf pushed: my order of attack is error UI and reporting, then accessibility automation, then the bundle, then cleanups.",
          keyPoints: [
            'Silent query failures and no telemetry',
            'A11y unverified',
            'Small leftovers listed with evidence',
            'Prioritised order of fixes',
          ],
        },
        {
          id: 'fu-weakest-2',
          kind: 'open',
          bridge: 'So is it production ready?',
          interviewer: 'Convince me this UI is production ready.',
          modelAnswer:
            "I would not say ready without qualifiers, but I can show what I verified. Strict TypeScript blocks the build, ESLint has hooks rules, there are tests for auth pages, account cards, the error boundary, route guards and project forms. Security-sensitive UI is handled: open-redirect guard, double-submit guards, secrets cleared after success. The deploy gates on lint and test, uses OIDC and an approval environment, and has correct caching and upload order.\n\nWhat I would not claim: observable, accessible beyond Radix, fast with field data, resilient to read failures, or themed.",
          keyPoints: [
            'Verified: type gate, lint, tests, security paths, deploy design',
            'Not claimed: observability, a11y verification, field performance, dark mode',
            'Concentrated remaining work: measurement and error UX',
            '[confirm: test count and coverage before quoting]',
          ],
        },
        {
          id: 'fu-weakest-3',
          kind: 'open',
          bridge: 'What would break at one hundred times the data?',
          interviewer: 'What on the frontend breaks at 100 times the tasks and members?',
          modelAnswer:
            "The frontend scales out trivially, since it is static files; load moves to the API. What breaks are data-shape assumptions: client-side sort on one page gives wrong results, project and member dropdowns load everything and would produce huge selects, lists render everything without virtualisation, and search fires per keystroke. I would add server-side sorting, async comboboxes with server search using cmdk, which is already a dependency, debounced search, and virtualised long lists. I would not claim measured numbers for any of this.",
          keyPoints: [
            'Static hosting scales; the API takes the load',
            'Data-shape failures: sort, unbounded selects, unvirtualised lists',
            'Server search comboboxes, debounce, virtualisation',
          ],
        },
      ],
      takeaway: 'Lead with the honest list and an order of attack, with file references.',
    },
  ],
}
