import type { Guide } from '../guide-schema'

export const guide: Guide = {
  slug: 'astrix-frontend-ui',
  readingMinutes: 40,
  intro:
    "This chapter covers the presentation layer of the AstriX client: how screens are styled, how forms are validated, what happens when something throws, and how the bundle is built and served. " +
    "AstriX is a Jira-style project manager. The client is a Vite 6, React 18 and TypeScript single-page app, styled with Tailwind 3 and shadcn/ui on top of Radix primitives, with forms built from react-hook-form and zod, and it ships as static files on S3 behind CloudFront.\n\n" +
    "Routing, Zustand, TanStack Query and the axios refresh flow live in the previous chapter. Here the question is narrower: what does a user see and touch, and what keeps that surface working when the network, the server or your own code misbehaves.\n\n" +
    "The code snippets are real, with `path:line` references into the AstriX repo. Where the source guide and the code disagreed I re-read the code and say so. Where AstriX has a known weakness (and it has several) I name it plainly, because an honest account of what is missing is more useful to you, and more convincing in an interview, than a polished story.",
  sections: [
    {
      id: 'orientation',
      title: '1. Orientation: what exists, what does not',
      blocks: [
        {
          type: 'p',
          text:
            "Start with the map. A request for a page lands on CloudFront, which hands back `index.html`. The browser runs the entry module, React mounts, and from there a stack of layers decides what pixels appear. Each layer has one job, and knowing the jobs is what lets you debug the UI quickly.",
        },
        {
          type: 'code',
          lang: 'text',
          caption:
            'The layering of the client, outermost first. Notice that error boundaries appear three times and that Suspense appears only once, above every route.',
          source: `index.html            Google Fonts <link>, #root, module script
  src/main.tsx        StrictMode > QueryProvider > NuqsAdapter > App  (+ Toaster sibling)
    src/App.tsx       ErrorBoundary (outermost, no key)
      routes/index    BrowserRouter > Suspense(DashboardSkeleton) > Routes
        BaseLayout          ErrorBoundary key=pathname > Outlet     (public pages)
        AppLayout           AuthProvider > SidebarProvider
                              Header, EmailVerificationBanner
                              ErrorBoundary key=pathname > Outlet   (signed-in pages)
          feature components   components/workspace/*, components/account/*
          ui primitives        components/ui/*  (shadcn copies of Radix wrappers)
            Radix + Tailwind utilities + CSS variables (index.css)`,
        },
        {
          type: 'terms',
          items: [
            { term: 'SPA (single-page app)', meaning: 'One HTML file plus JavaScript that renders every screen in the browser. Navigation changes the URL with the History API instead of fetching a new document, so a refresh on a deep link needs server help (section 8).' },
            { term: 'Primitive', meaning: 'A small, reusable UI building block such as a button, dialog or select. In AstriX these live in `components/ui` and wrap Radix components.' },
            { term: 'Headless component', meaning: 'A component that ships behaviour and accessibility (focus handling, keyboard support, ARIA attributes) but no styling. Radix and TanStack Table are headless.' },
            { term: 'Design token', meaning: 'A named design value such as `--primary` that components reference instead of a raw colour. Changing the token changes every consumer.' },
            { term: 'Resolver', meaning: 'In react-hook-form, a function that takes the form values and returns parsed values plus errors, which lets any schema library (here zod) do the validating.' },
            { term: 'Error boundary', meaning: 'A React class component that catches errors thrown while rendering its children and renders a fallback instead of unmounting the whole app.' },
            { term: 'Content hash', meaning: 'A fingerprint of a file embedded in its name, such as `index-3fa91c.js`. A changed file gets a new name, so old URLs can be cached forever.' },
            { term: 'OAC (origin access control)', meaning: 'The CloudFront feature that signs requests to a private S3 bucket so that only your distribution can read it.' },
          ],
        },
        {
          type: 'p',
          text:
            "Equally important is what the client does not have, because interviewers probe the edges of a resume project. There is no kanban board or drag and drop: tasks appear in a paginated TanStack table and a recent-tasks list. There are no charts: analytics is three number cards. Dark mode is scaffolding only: a `.dark` token block and `darkMode: ['class']` exist, but nothing ever adds the `dark` class, so the `dark:` utilities in about 19 files are inert. There is no error reporting service, no accessibility linting or axe tests, no `manualChunks`, and no i18n.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Say the gaps first',
          text:
            "When you walk someone through your own project, list what is missing before they find it. 'Dark mode tokens exist but there is no toggle, and errors only reach console.error' is a two-sentence statement that signals you read your own code. The source guide for this chapter is built around that habit: every claim has a file and line, and every weak spot has a proposed fix.",
        },
      ],
    },
    {
      id: 'styling',
      title: '2. Styling: Tailwind, tokens and the cascade',
      blocks: [
        {
          type: 'p',
          text:
            "Tailwind generates one small CSS rule per utility class you use. It scans the files listed in `content` for strings that look like class names, with a plain tokenizer rather than a JavaScript parser, and emits only those rules. The AstriX stylesheet in the stale on-disk build was about 70 KB raw and 12.7 KB gzipped, and it does not grow with the number of components. The flip side is that a class assembled at runtime, like a template string building `bg-red-500` from a variable, is invisible to the scanner and produces nothing. AstriX avoids this by storing whole class strings in lookup maps.",
        },
        {
          type: 'p',
          text:
            "Colours never appear as literals in components. They go through CSS variables, which are declared as bare HSL triplets, and Tailwind's config wraps them in `hsl(var(--name))`.",
        },
        {
          type: 'code',
          lang: 'text',
          caption:
            'client/src/index.css (trimmed). Bare channel triplets, with no hsl() wrapper, are what let Tailwind add an alpha channel for modifiers such as bg-primary/90.',
          source: `@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 0 0% 3.9%;
    --primary: 0 0% 9%;
    --primary-foreground: 0 0% 98%;
    --destructive: 0 84.2% 60.2%;
    --border: 0 0% 89.8%;
    --radius: 0.5rem;
  }
  .dark {
    --background: 0 0% 3.9%;
    --foreground: 0 0% 98%;
    --primary: 0 0% 98%;
  }
}`,
        },
        {
          type: 'p',
          text:
            "Flipping the `dark` class on an ancestor would redefine those variables and every utility would follow with no JavaScript and no re-render, because it is the CSS cascade doing the work. That is the design. The reality is that nothing flips the class, and several components hard-code light colours (`bg-white` in the header, `bg-gray-50` in the table skeleton, fixed pastel badge pairs), so shipping dark mode would be a small project: a provider that toggles `document.documentElement.classList` and persists the choice, an inline script in `index.html` so the right theme paints before React mounts, and a pass replacing raw colours with tokens. Tailwind's own documentation says to define colour variables as just the channels if you want opacity modifiers to work, which is exactly this pattern.",
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'A one-letter typo that still works',
          text:
            "`client/src/index.css:6-10` declares `html, hody { height: 100%; font-family: 'DM Sans', serif !important; }`. The selector `hody` matches nothing, so `height: 100%` lands only on `html`. The font still works because `font-family` is inherited from `html`. The real damage is the fallback: it is `serif`, so if Google Fonts is blocked the entire app renders in a serif face. Fix the selector, use `sans-serif`, and drop the `!important`.",
        },
        {
          type: 'p',
          text:
            "The cascade decides which declaration wins when several target the same property: importance first, then cascade layers, then specificity, then source order. Specificity is a triple of (IDs, classes and pseudo-classes, elements). A Tailwind utility is a single class, so `px-4` and `px-2` both score (0,1,0) and the winner is whichever rule Tailwind emitted later in the stylesheet, not whichever class comes later in the `class` attribute. That is the reason for the most important helper in the design system.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption:
            'client/src/lib/utils.ts:1-6. clsx flattens conditional inputs into one string, then tailwind-merge deletes the losing utility so no stylesheet-order race exists.',
          source: `import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: why hover beats the base class and why cn exists',
          text:
            "A button has the classes `bg-primary hover:bg-primary/90`. `bg-primary` compiles to `.bg-primary` with specificity (0,1,0). `hover:bg-primary/90` compiles to `.hover\\:bg-primary\\/90:hover`, which is one class plus one pseudo-class, so (0,2,0). The hover rule wins on hover regardless of order, which is exactly what you want. Now pass `className='px-2'` to a button whose defaults include `px-4`. Both are (0,1,0). Without merging, the result depends on which of `.px-2` or `.px-4` Tailwind wrote later in the generated file, and the author of the call site cannot see that. With `cn('px-4', 'px-2')` the output is just `px-2`. The same logic explains why `!h-[48px]` on an auth input is unnecessary: `twMerge` would already let `h-[48px]` replace the primitive's `h-9`. The `!` emits `!important`, which can then only be beaten by another `!important`.",
        },
        {
          type: 'p',
          text:
            "Two layout facts are worth knowing because they cause real bugs here. First, `z-index` only compares elements inside the same stacking context, and `transform`, `opacity` below 1, `filter` and a positioned element with a `z-index` each create one. The header, dialog overlay and the skeleton loader are all `z-50`; they only stack correctly because Radix portals dialogs to the end of `document.body`, and later DOM order wins ties. Second, `position: sticky` stops working if an ancestor between it and the scrolling element has `overflow` other than `visible`, and `SidebarInset` uses `overflow-x-hidden`. If the sticky header misbehaves, check which element is actually the scroll container.",
        },
      ],
    },
    {
      id: 'primitives',
      title: '3. The primitive layer: Radix, variants and a toast store',
      blocks: [
        {
          type: 'p',
          text:
            "shadcn/ui is not an npm dependency. Its CLI copies source files into `src/components/ui`, and each file wraps a Radix primitive with Tailwind classes. Radix owns the hard part, which is behaviour and accessibility: focus trapping, roving tabindex, typeahead, ARIA state. Tailwind owns the look. You own the code, so you can edit it, and you also own its upgrades and its bugs. `components.json` is read only by the CLI when it generates a file; at runtime nothing reads it.",
        },
        {
          type: 'code',
          lang: 'tsx',
          caption:
            'client/src/components/ui/button.tsx:7-56 (trimmed). class-variance-authority gives a typed variant API, and Slot lets asChild render the child element with button styling.',
          source: `const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: { default: "bg-primary text-primary-foreground hover:bg-primary/90", destructive: "...", outline: "...", ghost: "..." },
      size: { default: "h-9 px-4 py-2", sm: "h-8 px-3 text-xs", lg: "h-10 px-8", icon: "h-9 w-9" },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
);

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  }
);`,
        },
        {
          type: 'p',
          text:
            "Three details matter. `variant='bogus'` is a compile error because the prop type comes from `VariantProps<typeof buttonVariants>`. `asChild` means `<Button asChild><Link to='/'>Home</Link></Button>` renders a real anchor with button styling, so middle-click and open-in-new-tab keep working. And the focus ring uses `:focus-visible`, so keyboard users get a ring but mouse users do not; `outline-none` is only acceptable because a ring replaces it. The ring is 1px, which satisfies the requirement that a focus indicator be visible but falls short of the 2px perimeter that WCAG 2.2's AAA criterion 2.4.13 describes.",
        },
        {
          type: 'p',
          text:
            "The dialog was edited away from stock shadcn. In stock code the overlay and content are siblings and the content is positioned with `left-1/2 top-1/2` and a translate. In AstriX the content is a child of the overlay, and the overlay is a `grid place-items-center overflow-y-auto` container, so a tall create-task form scrolls inside the overlay instead of overflowing the viewport. The trade-offs: `max-h-screen` is `100vh`, which on mobile is taller than the visible area when the URL bar is showing (`100dvh` is more accurate), and a drag that starts inside a form and ends on the overlay can dismiss the dialog. Radix still supplies the dialog behaviour for free. Its documentation lists focus trapping while open, Escape to close with focus returned to the trigger, and an announced `Dialog.Title`.",
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Two focus-and-name gaps in dialog-based components',
          text:
            "The mobile sidebar is a `Sheet`, which is a Radix Dialog underneath (`sheet.tsx:2`). `sidebar.tsx:196-211` renders no `SheetTitle`, and a dialog without a title has no accessible name. Add `<SheetTitle className='sr-only'>Navigation</SheetTitle>`. Separately, the edit-task dialog opens from a dropdown menu item whose trigger unmounts when the menu closes, so Radix has no element to return focus to and focus can fall to `body`. I did not confirm Radix's console warning text against its current docs, so test this with a keyboard rather than trusting the claim.",
        },
        {
          type: 'p',
          text:
            "The toast system is the shadcn port of react-hot-toast: a reducer plus a store that lives outside React, which is why `toast({...})` can be called from anywhere, including a mutation callback that fires after navigation.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption:
            'client/src/hooks/use-toast.ts (key parts). State lives at module scope; React components only subscribe. This is the hand-written form of what useSyncExternalStore does.',
          source: `const TOAST_LIMIT = 3;
const TOAST_REMOVE_DELAY = 5000;

const listeners: Array<(state: State) => void> = [];
let memoryState: State = { toasts: [] };

function dispatch(action: Action) {
  memoryState = reducer(memoryState, action);
  listeners.forEach((listener) => {
    listener(memoryState);
  });
}

function useToast() {
  const [state, setState] = React.useState<State>(memoryState);
  React.useEffect(() => {
    listeners.push(setState);
    return () => {
      const index = listeners.indexOf(setState);
      if (index > -1) listeners.splice(index, 1);
    };
  }, [state]);
  return { ...state, toast, dismiss: (toastId?: string) => dispatch({ type: "DISMISS_TOAST", toastId }) };
}`,
        },
        {
          type: 'p',
          text:
            "Limits to know. `TOAST_LIMIT = 3` means a fourth toast evicts the oldest, so a burst of errors loses messages. `TOAST_REMOVE_DELAY = 5000` is the gap between dismissal and removal from the array (time for the exit animation); how long a toast stays visible is Radix's own default duration, which happens to be the same number. The effect depends on `[state]`, so it re-subscribes on every change, which is correct but wasteful; `[]` would do. React's documentation describes `useSyncExternalStore` as the supported way to subscribe to an external mutable store, and it adds a consistency guarantee under concurrent rendering that a hand-rolled subscription lacks, so it would be the modern replacement.",
        },
      ],
    },
    {
      id: 'forms',
      title: '4. Forms: react-hook-form, zod and the accessibility glue',
      blocks: [
        {
          type: 'p',
          text:
            "Every form follows one recipe. A zod schema describes valid input. `zodResolver(schema)` is handed to `useForm`. The shadcn `Form` component is react-hook-form's `FormProvider`, `FormField` wraps a `Controller`, and `form.handleSubmit(onSubmit)` runs the resolver and only calls your handler with parsed, valid values. The handler fires a React Query mutation and reports the result with a toast. Validation here is user experience; the server validates the same payload again and is the authority, since anyone can send a request without your form.",
        },
        {
          type: 'code',
          lang: 'tsx',
          caption:
            'client/src/page/auth/Sign-in.tsx:42-103 (condensed). Note the trim transform, the deliberately weak password rule, the double-submit guard and the use of the mutation flag instead of formState.isSubmitting.',
          source: `const formSchema = z.object({
  email: z.string().trim().email("Invalid email address").min(1, "Email is required"),
  password: z.string().min(1, "Password is required"),
});
type FormValues = z.infer<typeof formSchema>;

const { mutate, isPending } = useMutation({ mutationFn: loginMutationFn });

const form = useForm<FormValues>({
  resolver: zodResolver(formSchema),
  defaultValues: { email: "", password: "" },
});

const onSubmit = (values: FormValues) => {
  if (isPending) return;
  mutate(values, {
    onSuccess: (data) => {
      setAuth(data.access_token, data.user);
      const safeReturnUrl = getSafeReturnUrl(returnUrl);
      navigate(safeReturnUrl || getWorkspaceHomePath(data.user.currentWorkspaceId));
    },
    onError: (error) => {
      toast({ title: "Error", description: getErrorMessage(error), variant: "destructive" });
    },
  });
};`,
        },
        {
          type: 'p',
          text:
            "Read the details. `.trim()` is a transform, so the value that reaches `onSubmit` is trimmed even though the input showed spaces. Sign-in does not reuse the password-complexity schema: complexity rules belong where a password is created, because enforcing them at login would advertise the policy to an attacker and lock out accounts created under an older, weaker rule. The `if (isPending) return` guard exists because pressing Enter can submit before React re-renders the button as disabled. And the code reads `isPending` from the mutation rather than react-hook-form's `isSubmitting`, because `onSubmit` returns synchronously while the request is still in flight, so `isSubmitting` would drop back to false immediately.",
        },
        {
          type: 'p',
          text:
            "By default react-hook-form validates on submit (`mode: 'onSubmit'`) and then re-validates on every change (`reValidateMode: 'onChange'`); after a failed submit it also moves focus to the first invalid field (`shouldFocusError: true`). I confirmed all three defaults in its `useForm` documentation. None of the AstriX forms override them, which means users see no noise until their first attempt.",
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Zod 4 versus Zod 3, and what I corrected from the source',
          text:
            "The client is on zod `^4.6.7`, which is why messages are written `z.date({ error: 'A due date is required.' })`; zod 3 used `required_error` and `invalid_type_error`. Zod 4 also promotes top-level formats such as `z.email()`, so the chained `.email()` still works but is the older style (check the zod changelog before you rely on a removal date). One claim in the source guide needs correcting. It says an object-level `refine` is skipped whenever a field already failed. The zod documentation says refinements are skipped only after non-continuable issues, such as a wrong type, and that failed checks like `.min()` or `.regex()` are continuable. So in the change-password form, 'password too short' and 'passwords do not match' can appear together when the confirm field is a string. Treat it as behaviour to test, not to recite.",
        },
        {
          type: 'p',
          text:
            "Cross-field rules need a schema-level `refine`, because a field validator cannot see its siblings. The `path` option is not decoration: without it the error attaches to the object root and the message component under the confirm field never renders it.",
        },
        {
          type: 'code',
          lang: 'tsx',
          caption:
            'client/src/components/account/change-password-card.tsx:23-32 and client/src/lib/password.ts. Two parallel structures describe the same password policy, and a third copy lives in the backend.',
          source: `const formSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: passwordSchema,
    confirmNewPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: "Passwords do not match",
    path: ["confirmNewPassword"],
  });

export const passwordRequirements = [
  { regex: /.{8,}/, label: "At least 8 characters" },
  { regex: /[A-Z]/, label: "One uppercase letter" },
  { regex: /[a-z]/, label: "One lowercase letter" },
  { regex: /[0-9]/, label: "One number" },
  { regex: /[^A-Za-z0-9]/, label: "One special character (!@#$%^&*)" },
];`,
        },
        {
          type: 'p',
          text:
            "`passwordRequirements` drives the live checklist and `passwordSchema` (a chain of `.min` and `.regex` calls with messages) drives validation. Nothing derives one from the other, so adding a rule to one and forgetting the other makes the checklist and the validator disagree. The backend has a third copy. The fix is one array of `{ test, label, message }` objects that the schema iterates with `superRefine` and the checklist maps over; in a monorepo, a shared validation package removes the third copy at the price of coupling both builds to compatible zod majors.",
        },
        {
          type: 'p',
          text:
            "The accessibility work of every form is concentrated in one 179-line file, `components/ui/form.tsx`. It gives each field item an id from React's `useId`, points the label's `htmlFor` at it, and uses Radix `Slot` to inject `id`, `aria-invalid` and `aria-describedby` into the single control you pass, with no wrapper element.",
        },
        {
          type: 'code',
          lang: 'tsx',
          caption:
            'client/src/components/ui/form.tsx:106-127 and 146-167 (trimmed). aria-describedby lists the message id only while an error exists. FormMessage has no role, so nothing is announced until the field is focused.',
          source: `const FormControl = React.forwardRef<React.ElementRef<typeof Slot>, React.ComponentPropsWithoutRef<typeof Slot>>(
  ({ ...props }, ref) => {
    const { error, formItemId, formDescriptionId, formMessageId } = useFormField();
    return (
      <Slot
        ref={ref}
        id={formItemId}
        aria-describedby={!error ? formDescriptionId : formDescriptionId + " " + formMessageId}
        aria-invalid={!!error}
        {...props}
      />
    );
  }
);

const FormMessage = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLParagraphElement>>(
  ({ className, children, ...props }, ref) => {
    const { error, formMessageId } = useFormField();
    const body = error ? String(error.message) : children;
    if (!body) return null;
    return <p ref={ref} id={formMessageId} className={cn("text-[0.8rem] font-medium text-destructive", className)} {...props}>{body}</p>;
  }
);`,
        },
        {
          type: 'p',
          text:
            "Accessible names follow a priority order: `aria-labelledby`, then `aria-label`, then a native `<label for>`, then element content, then `title` or `placeholder`. That is why `htmlFor` gives each input a real name and why a placeholder-only input is effectively unnamed. The status-message criterion (WCAG 4.1.3, level AA) asks that messages appearing without a focus change be exposed through a role or property; its techniques recommend `role='alert'` for error text. AstriX has no such role, and it surfaces server-side errors only as toasts (there is no `form.setError` call anywhere), so a screen-reader user hears a toast instead of an error attached to the field. Adding `role='alert'` to `FormMessage`, or a focused error summary after a failed submit, is the cheap fix, though the same criterion warns against making everything an assertive alert.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: a due date that moves by a day',
          text:
            "The create-task form stores `dueDate: z.date(...)` and sends `values.dueDate.toISOString()`. The calendar returns local midnight. A user in UTC+5:30 picks June 10: that instant is 00:00 on June 10 local, which is 00:00 minus 5 h 30 min = 18:30 on June 9 UTC, so the payload is `2025-06-09T18:30:00.000Z`. The same user sees June 10 on read-back because `format(date, 'PPP')` converts to local time again. A teammate in UTC-8 sees that instant as 10:30 on June 9 and reads 'June 9'. The bug class is a date-only value modelled as a timestamp. Decide whether 'due June 10' is a calendar day or an instant. If it is a calendar day, send `2025-06-10` and let the backend compare dates, not instants.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Open-redirect defence on returnUrl',
          text:
            "The sign-in page reads `returnUrl` from the query string, which an attacker controls. `getSafeReturnUrl` (`client/src/lib/helper.ts:20-42`) decodes it inside a try/catch, requires it to match `^\\/(?!\\/)` (starts with one slash, not two, which blocks protocol-relative `//evil.com`), and separately rejects a leading `/\\\\` because some browsers normalise a backslash into a slash. Absolute URLs and `javascript:` fail because they do not start with `/`. Decoding first matters: it validates the string that will actually be navigated to, so `%2F%2Fevil.com` cannot slip through. This is the standard shape of the fix, and it is tested.",
        },
      ],
    },
    {
      id: 'resilience',
      title: '5. Resilience: error boundaries, Suspense and silent failures',
      blocks: [
        {
          type: 'p',
          text:
            "A frontend can fail in at least six different ways, and each needs a different net. Render errors are caught by error boundaries. Network errors in queries and mutations are not (unless you opt in), so mutations report through a toast and queries should render an error state. Event-handler errors and rejected promises bypass boundaries entirely. A failed lazy chunk surfaces as a render error. A 401 is handled centrally by the axios interceptor, covered in the previous chapter. Validation errors are field-level. The first step in debugging is deciding which of the six you are looking at.",
        },
        {
          type: 'code',
          lang: 'tsx',
          caption:
            'client/src/components/error-boundary.tsx:13-43. A class component is still required: React has no hook for these two lifecycle methods.',
          source: `class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Unhandled error in component tree:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        this.props.fallback ?? (
          <div className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
            <h1 className="text-xl font-semibold">Something went wrong</h1>
            <Button onClick={() => window.location.reload()}>Reload</Button>
          </div>
        )
      );
    }
    return this.props.children;
  }
}`,
        },
        {
          type: 'p',
          text:
            "React's reference page says `getDerivedStateFromError` should be a pure function that returns the state for the fallback, and that `componentDidCatch` is where side effects such as logging go, receiving the component stack. It lists what boundaries do not catch: event handlers, server-side rendering, errors thrown in the boundary itself, and asynchronous code such as `setTimeout` callbacks, with the exception of errors thrown inside a function passed to `startTransition`. It also recommends the `react-error-boundary` package if you do not want to hand-write the class. One more production detail from the same page: in development a caught error also bubbles to `window.onerror`, while in production it does not, so a global handler will not see errors your boundary swallowed.",
        },
        {
          type: 'p',
          text:
            "AstriX places three boundaries. `App.tsx` wraps all routes as the outermost net. `AppLayout` and `BaseLayout` each wrap their `<Outlet />` with `key={pathname}`. The key is the clever part. React unmounts and remounts a component when its key changes, which resets the boundary's `hasError` state. A page crashes, the fallback replaces only the content area, the header and sidebar stay interactive, and clicking any sidebar link changes the key and clears the error. Navigation becomes recovery.",
        },
        {
          type: 'code',
          lang: 'text',
          caption:
            'The keyed-boundary recovery flow. The shell sits outside the keyed boundary, so it survives; the outer boundary in App.tsx fires only if the layout, AuthProvider or sidebar itself crashes.',
          source: `navigate to /workspace/x/tasks
  -> lazy chunk loads under Suspense
  -> TaskTable throws while rendering
  -> nearest boundary (key=/workspace/x/tasks): getDerivedStateFromError -> hasError = true
  -> componentDidCatch -> console.error only   (no telemetry)
  -> fallback: "Something went wrong" + Reload
user clicks sidebar link /workspace/x/members
  -> pathname changes -> key changes -> boundary remounts with hasError = false
  -> Members page renders normally`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'The most important resilience gap: failed queries look like empty data',
          text:
            "The `useQuery` call sites in `task-table.tsx`, `recent-tasks.tsx` and `workspace-analytics.tsx` read `data` and `isLoading` but never `isError`. If the tasks request fails permanently, the table falls back to an empty list and prints 'No results.' A failure is indistinguishable from a workspace with no tasks. I re-checked `task-table.tsx` and `recent-tasks.tsx` against the repo and the pattern is unchanged. The fix is a small shared component that renders loading, error with a Retry bound to `refetch`, and empty, plus one test per consumer asserting the error UI on a rejected query.",
        },
        {
          type: 'p',
          text:
            "Loading states have the same quality of detail. Lazy routes show `DashboardSkeleton` through a single `<Suspense>` above `<Routes>`, so any first navigation replaces the entire screen, sidebar included, with the skeleton. A Suspense boundary inside each layout around `<Outlet />` would keep the shell mounted. The skeleton text still says 'TeamSync...', left over from the tutorial project the app was forked from. The recent-tasks widget shows 'No Task created yet' while loading because an empty array is also what exists before data arrives. And the table shows a `TableSkeleton` shaped like the final rows, which is the right call because it limits layout shift.",
        },
        {
          type: 'p',
          text:
            "Double-action protection is more thorough. Every submit handler starts with `if (isPending) return`, buttons are disabled with an in-button spinner, and `ConfirmDialog` refuses to close while its mutation is in flight. `VerifyEmail` uses a `useRef` guard so the single-use verification token is not consumed twice by StrictMode's development double-invocation of effects; the second call would fail with 'already used' and flip a success screen to failure.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: what the hasRun ref prevents',
          text:
            "In development, StrictMode mounts a component, runs its effects, simulates an unmount, then mounts and runs the effects again. Without a guard the verify-email effect calls the mutation twice with the same token. Trace: call 1 consumes the token and the server answers 200. Call 2 arrives with the same token and the server answers an error. The mutation callbacks run in arrival order, so the UI sets `success`, then `failure`, and the user who did verify their email sees 'Verification failed'. With `hasRun.current` set on the first run, the second effect pass returns early, so exactly one request is sent. The guard works because a ref survives the simulated remount, whereas fresh local variables do not. A server that treated an already-verified token as success would be the sturdier long-term fix.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What teams do about boundaries in production',
          text:
            "The standard pattern is to send the boundary's caught error and `info.componentStack` to an error-reporting service, to tag events with the release id, and to pair that with a retry that resets the boundary instead of a full reload. The `react-error-boundary` package (named in React's own docs) adds `resetKeys` for this. AstriX does none of it yet: a render crash on a user's machine ends in `console.error`. Adding the git SHA as a `VITE_` build variable and tagging events with it is cheap, because the pipeline already controls the build environment.",
        },
      ],
    },
    {
      id: 'accessibility',
      title: '6. Accessibility: what is real and what is unverified',
      blocks: [
        {
          type: 'p',
          text:
            "WCAG is organised as four principles (Perceivable, Operable, Understandable, Robust) with levels A, AA and AAA, and AA is the usual target. The honest position for AstriX is that its strongest accessibility is inherited from Radix and applied consistently, and that nothing automated checks it.",
        },
        {
          type: 'table',
          caption: 'Accessibility evidence in the client, grouped by what proves it.',
          head: ['Area', 'Present in the code', 'Absent or weak'],
          rows: [
            ['Names and labels', '`htmlFor` and `useId` in form.tsx; `sr-only` text on icon buttons ("Open menu", pagination, dialog "Close"); `aria-label` on checkboxes and some icon buttons', 'Invite-link copy button has no accessible name; "Select row" is repeated for every row'],
            ['Semantics', '`<main>` via SidebarInset; `lang="en"`; native `<table>` elements; `role="list"` on lists', 'No `aria-sort` on sortable columns; no skip link'],
            ['Keyboard', 'Radix focus traps, menu arrow keys, select typeahead, Escape; Cmd or Ctrl+B sidebar toggle; `:focus-visible` rings', 'The advertised delete shortcut has no handler; focus is not moved on route change'],
            ['Feedback', 'Radix toasts are live regions; password rules shown with icon, colour and text', 'FormMessage has no role; the checklist is not a live region; query errors are silent'],
            ['Verification', 'Tests query by role and label, which doubles as a light check', 'No jsx-a11y lint, no axe tests, no contrast audit'],
          ],
        },
        {
          type: 'p',
          text:
            "Contrast is where my own numbers differ slightly from the source. I computed WCAG contrast ratios from Tailwind's default palette hex values rather than estimating. These are palette calculations, not measurements of the running app: yellow-600 on yellow-100 is 2.74:1, green-600 on green-100 is 3.00:1, orange-600 on orange-100 is 3.11:1, and green-600 on white (the password checklist) is 3.30:1. All fail the 4.5:1 AA threshold for small text. The muted foreground token on white is 4.74:1 and passes. The input border (`--border` at 89.8% lightness) against white is 1.26:1, which fails the 3:1 non-text contrast criterion for the control boundary, a very common shadcn default.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: computing a contrast ratio yourself',
          text:
            "Relative luminance is L = 0.2126 R + 0.7152 G + 0.0722 B, where each channel is first linearised: c/255, then c/12.92 if it is at most 0.03928, otherwise ((c + 0.055) / 1.055) raised to 2.4. White has L = 1. For border grey `#e5e5e5` each channel is 229, so c = 0.898, linearised 0.783, and L = 0.783. The ratio is (1 + 0.05) / (0.783 + 0.05) = 1.26. A control border needs 3:1, so it falls well short. For the green checklist text `#16a34a`, L is about 0.27, giving (1.05) / (0.27 + 0.05) = 3.3, short of 4.5. Run the arithmetic once by hand and you will never argue about 'looks fine to me'.",
        },
        {
          type: 'p',
          text:
            "Target sizes: icon buttons and `size='sm'` buttons are 32px tall. WCAG 2.2 success criterion 2.5.8 (Target Size Minimum, level AA) asks for 24 by 24 CSS pixels, which this meets; the stricter 44 by 44 guidance is criterion 2.5.5, which W3C describes as the stricter option. Status-by-colour is avoided on the task badges because an icon and a label carry the same information, satisfying use of colour (1.4.1), even though their contrast fails 1.4.3. Single-page apps add one gap that native pages do not have: when the route changes the browser does not announce a new page or move focus. The usual fix is to update `document.title` per route and move focus to the page heading (with `tabindex='-1'`) after navigation. AstriX has a static title for every route.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Cheap automated guardrails',
          text:
            "Teams commonly add `eslint-plugin-jsx-a11y` to catch missing labels and invalid ARIA at lint time, and an axe-based assertion in component tests for one smoke check per form. Both are inexpensive next to the cost of manual audits, and both catch regressions that primitives alone cannot. AstriX already queries elements by role and label in its Testing Library tests, so an axe check on each form would be a small step. Treat that as a proposal, not a claim about what the repo contains.",
        },
      ],
    },
    {
      id: 'build',
      title: '7. The build: Vite, TypeScript and what ends up in the bundle',
      blocks: [
        {
          type: 'p',
          text:
            "In development Vite serves your source as native ES modules, with esbuild pre-bundling dependencies once. In production it bundles with Rollup (Vite 6 era), tree-shakes, splits code at dynamic imports, minifies and writes content-hashed files. That split explains why some bugs only appear in a build. One version note: AstriX pins Vite `^6.0.5`. The current Vite documentation describes newer defaults (a `baseline-widely-available` target and a different bundler), so read the version you actually run. Everything below describes Vite 6 behaviour as used by the repo.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption:
            'client/vite.config.ts:1-31. There is no build key at all, so every build option is a default. defineConfig comes from vitest/config so the test block is typed.',
          source: `import path from "path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";

export default defineConfig({
  plugins: [
    react(),
    ...(process.env.ANALYZE
      ? [visualizer({ filename: "dist/stats.html", gzipSize: true, open: true })]
      : []),
  ],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  test: { environment: "jsdom", setupFiles: ["./src/test/setup.ts"], css: false },
});`,
        },
        {
          type: 'p',
          text:
            "What the defaults mean for the Vite 6 repo: minification by esbuild, no sourcemaps (current docs confirm `build.sourcemap` is `false` by default), a 500 kB chunk warning limit (also confirmed), and a browser target that requires native ESM and dynamic import. The alias `@` has to be kept in sync in three places: Vite, `tsconfig`, and `components.json`. The only performance investment is the optional visualizer, run with `npm run build:analyze`.",
        },
        {
          type: 'p',
          text:
            "TypeScript is type-check only. `noEmit: true` means `tsc` never produces JavaScript; esbuild transpiles one file at a time. That is why `isolatedModules` is mandatory, since a per-file transpiler cannot follow cross-file type information. The `build` script is `tsc -b && vite build`, so a type error fails the build before bundling starts, making the deploy's build step a type-check gate. A solution-style root with two project references keeps DOM types out of `vite.config.ts` and Node types out of app code.",
        },
        {
          type: 'p',
          text:
            "Environment variables are replaced statically at build time. `export const baseURL = import.meta.env.VITE_API_BASE_URL` becomes a literal string in the output. Vite's documentation states that only `VITE_`-prefixed variables reach client code and that they are bundled in, so they must never hold secrets. The consequences are practical: the artifact is environment-specific, you cannot promote the same `dist/` from a dev build to production, and changing the API URL means a rebuild, an upload and an invalidation. The alternative is runtime configuration, a `/config.json` fetched at boot with `no-cache`, which gives build-once-promote-many at the cost of one early request.",
        },
        {
          type: 'p',
          text:
            "Code splitting here is route-level only: sixteen pages are `React.lazy(() => import(...))`. Rollup turns each dynamic import into a chunk and extracts shared modules into common chunks. `lazy()` caches its promise result, so the import runs once. The stale on-disk build showed 31 files in `dist/assets`, with an entry chunk of 1,086,725 bytes raw (about 295 KB gzipped by my measurement), a page chunk like `landingPage` near 30 KB, and `task-table` near 144 KB. I did not rebuild, so treat those figures as illustrative.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: why the entry chunk is about 1 MB',
          text:
            "Follow the static import chain, because tree-shaking cannot help with it. `routes/index.tsx` imports `AppLayout` normally, not lazily. `app.layout.tsx` imports `CreateProjectDialog` normally. The dialog's form imports the emoji picker, and the picker imports `@emoji-mart/data`, a very large JSON object that is used as a value. An unused export can be shaken out; a value that is referenced cannot. So a visitor to the unauthenticated landing page downloads the emoji dataset used only after opening 'create project'. Back-of-envelope: gzip shrank the entry from 1,086,725 B to roughly 295 KB, a ratio of about 0.27. If the dataset is, say, 500 KB raw (I have not measured it), moving it behind a dynamic import would save around 135 KB gzipped on every first load. Confirm the real number with `build:analyze` before and after rather than trusting arithmetic.",
        },
        {
          type: 'code',
          lang: 'tsx',
          caption:
            'A proposed fix, not code in the repo: load the heavy dialog on demand. The Suspense fallback only appears the first time the dialog opens.',
          source: `import { lazy, Suspense } from "react";

const CreateProjectDialog = lazy(
  () => import("@/components/workspace/project/create-project-dialog")
);

export function ProjectDialogHost({ open }: { open: boolean }) {
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <CreateProjectDialog />
    </Suspense>
  );
}`,
        },
        {
          type: 'p',
          text:
            "`manualChunks` is not configured. Splitting React and Radix into vendor chunks would raise long-term cache hit rates (the vendor hash survives app-only changes) but does not reduce first-load bytes. Reducing first-load bytes comes from not shipping unused code, as above. Other cheap items, all verifiable: a 223 KB `vite.svg` favicon copied from the template, a render-blocking Google Fonts stylesheet (with `preconnect` hints that need `crossorigin` on the font origin), and a `build:analyze` script that already exists to guide those decisions.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Version skew and vite:preloadError',
          text:
            "The Vite build guide documents a `vite:preloadError` event fired when a dynamic import fails to load, notes that calling `event.preventDefault()` stops the error from being thrown, and shows a handler that reloads the page. It also warns that deployments which delete old assets break users on stale pages, and recommends `Cache-Control: no-cache` on the HTML. AstriX handles the second half (old assets are kept, HTML is `no-cache`) but not the first: no handler is registered, so a failed chunk falls to the error boundary. Registering a once-only reload on that event is a short, high-value addition.",
        },
        {
          type: 'p',
          text:
            "On measurement, Core Web Vitals are the standard vocabulary. web.dev lists three, all stable: Largest Contentful Paint (good at 2.5 s or less), Interaction to Next Paint (good at 200 ms or less) and Cumulative Layout Shift (good at 0.1 or less), assessed at the 75th percentile of page loads. For a client-rendered SPA nothing meaningful paints until JavaScript executes, so LCP is bound by the entry bundle and the font stylesheet. AstriX has one deliberate INP-aware optimisation: the landing-page orb writes `transform` straight to a DOM node once per animation frame rather than putting pointer position in React state. It has no field data at all, because `web-vitals` is not installed.",
        },
      ],
    },
    {
      id: 'serving',
      title: '8. Serving the build: S3, CloudFront and caching',
      blocks: [
        {
          type: 'code',
          lang: 'text',
          caption:
            'Topology. The API is deliberately not behind this distribution: the browser calls it directly, because caching a cookie-authenticated API at the edge risks serving one user a response meant for another.',
          source: `Browser --HTTPS--> CloudFront (OAC, SigV4) --> private S3 bucket
   viewer-request Function : extensionless URI -> /index.html
   custom error responses  : S3 403 and 404 -> /index.html with HTTP 200
   response headers policy : X-Frame-Options DENY, nosniff, Referrer-Policy,
                             HSTS (custom domain only), CSP (only if set)
API calls go straight to VITE_API_BASE_URL (the load balancer).`,
        },
        {
          type: 'p',
          text:
            "The bucket is never public. AWS's documentation recommends origin access control over the legacy origin access identity, and the bucket policy it shows has the same shape AstriX uses: the principal is the service `cloudfront.amazonaws.com`, the action is `s3:GetObject`, and a `StringEquals` condition on `AWS:SourceArn` pins access to one distribution. That condition is what stops another account's distribution from reading your bucket through the same service principal.",
        },
        {
          type: 'p',
          text:
            "The deploy job in `.github/workflows/deploy-frontend.yml` fetches the API URL from SSM Parameter Store, runs `npm run build` with `VITE_API_BASE_URL` set only for that step, and then uploads in three deliberate steps.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption:
            '.github/workflows/deploy-frontend.yml:105-125. Order is the point: hashed assets first and never deleted, other public files next, HTML last.',
          source: `- name: Sync to S3
  working-directory: client
  run: |
    aws s3 sync dist/assets s3://$S3_BUCKET/assets \\
      --cache-control "public, max-age=31536000, immutable"
    aws s3 sync dist/ s3://$S3_BUCKET/ \\
      --exclude "assets/*" --exclude "*.html" \\
      --cache-control "public, max-age=3600"
    aws s3 sync dist/ s3://$S3_BUCKET/ \\
      --exclude "*" --include "*.html" \\
      --cache-control "no-cache"

- name: Invalidate CloudFront
  run: |
    aws cloudfront create-invalidation \\
      --distribution-id "$DISTRIBUTION_ID" \\
      --paths "/*"`,
        },
        {
          type: 'table',
          caption: 'Cache policy per object class, with the reasoning. MDN describes the same hashed-assets plus no-cache-HTML pattern.',
          head: ['Object', 'Cache-Control', 'Why'],
          rows: [
            ['`assets/*` (content-hashed JS and CSS)', 'public, max-age=31536000, immutable', 'The name changes whenever the content changes, so one year is safe. `immutable` stops conditional revalidation even on a reload.'],
            ['Other public files (favicon, images)', 'public, max-age=3600', 'Names are not hashed, so cap staleness at one hour.'],
            ['`*.html`', 'no-cache', 'Store it, but revalidate before every reuse, so the entry point always names the newest hashes.'],
          ],
        },
        {
          type: 'p',
          text:
            "A common misreading: `no-cache` does not mean 'do not cache'. MDN states it means the response may be stored but must be validated with the origin before each reuse; `no-store` is the directive that forbids storing. For `index.html` that costs one conditional request per page load, answered with a 304 when nothing changed. A CloudFront invalidation purges edge caches but cannot reach browser caches, which is why the HTML carries `no-cache` rather than relying on invalidation alone.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: why index.html goes last',
          text:
            "Suppose release N+1 produces `index-bbb.js` and `Members-ddd.js`, replacing `index-aaa.js` and `Members-ccc.js`. Order A (HTML last, no delete): after step 1 the new assets exist alongside the old ones; HTML still points at `index-aaa.js`, which still exists, so every visitor gets a working page. After step 3 the HTML points at `index-bbb.js`, which already exists. A tab opened before the deploy that later lazy-loads `Members-ccc.js` still finds it. Order B (HTML first): for the seconds before the assets finish, a visitor receives HTML naming `index-bbb.js`, which is not in S3 yet. The SPA fallback answers that missing path with `index.html` and status 200, so the browser tries to execute HTML as JavaScript and fails with a confusing syntax or MIME error. Order A has no such window. The one flaw: the rollback workflow syncs with `--delete`, which removes the newer chunks, so a newer open tab can break on its next lazy import.",
        },
        {
          type: 'p',
          text:
            "Deep links need help because S3 holds objects, and `/workspace/abc/tasks` is not a key. AstriX handles it twice. A CloudFront Function on viewer-request rewrites any URI without a dot to `/index.html`; the safety net maps S3 403 and 404 to `/index.html` with a 200 and a zero error-caching TTL. The 403 mapping is needed because a private bucket answers a missing key with 403 when the caller lacks list permission. Two caveats are worth stating. A genuinely missing hashed asset also gets `index.html` with a 200, which shows up as a MIME error instead of a clean 404, and 'not found' is rendered client-side with an HTTP status of 200. And the function treats any dotted path as a file, so a future route containing a dot would skip the rewrite and fail.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption:
            'infra/modules/cloudfront_s3/main.tf:403-433, the CloudFront Function body (cloudfront-js-2.0). A rewrite this small is what Functions are for, rather than Lambda@Edge.',
          source: `function handler(event) {
  var request = event.request;
  var uri = request.uri;

  if (uri.includes('.')) {
    return request;
  }
  if (uri.endsWith('/') && uri !== '/') {
    request.uri = '/index.html';
    return request;
  }
  if (!uri.includes('.')) {
    request.uri = '/index.html';
  }
  return request;
}`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Security headers and a CSP you have not turned on',
          text:
            "The response-headers policy sets `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and a strict referrer policy; `X-XSS-Protection` is a legacy header that modern browsers ignore. HSTS is set only when a custom domain exists, and a Content-Security-Policy only if the Terraform variable is non-null, which defaults to `null`. I did not inspect environment value files, so assume no CSP is deployed. A future policy must allow the Google Fonts stylesheet and font origins, `style-src` for the inline `style` attributes the sidebar uses, and `connect-src` for the API origin. The usual rollout is a report-only policy first, then enforcement.",
        },
      ],
    },
    {
      id: 'tables-and-state',
      title: '9. The task table: server-driven, with one misleading corner',
      blocks: [
        {
          type: 'p',
          text:
            "TanStack Table is headless: it computes row models and state, and you render the markup with your own primitives. In AstriX the split is deliberate and mostly good. Pagination is server-driven (`manualPagination: true`, with page number and size in state and in the React Query key). Filters live in the URL through `nuqs`, so they survive refresh, can be shared as links and work with the back button. Column visibility and row selection are client state.",
        },
        {
          type: 'code',
          lang: 'tsx',
          caption:
            'client/src/components/workspace/task/table/table.tsx:68-87. manualPagination is set but manualSorting is not, so sorting runs on whatever page the server returned.',
          source: `const table = useReactTable({
  data,
  columns,
  manualPagination: true,
  state: {
    sorting, columnFilters, columnVisibility, rowSelection,
    pagination: { pageIndex: pageNumber - 1, pageSize },
  },
  onSortingChange: setSorting,
  onColumnFiltersChange: setColumnFilters,
  getCoreRowModel: getCoreRowModel(),
  getPaginationRowModel: getPaginationRowModel(),
  getSortedRowModel: getSortedRowModel(),
  getFilteredRowModel: getFilteredRowModel(),
  onColumnVisibilityChange: setColumnVisibility,
  onRowSelectionChange: setRowSelection,
});`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: sorting that lies',
          text:
            "A workspace has 47 tasks and the page size is 10, so there are 5 pages (ceil(47 / 10)). The server returns tasks 1 to 10 in its own default order. The user clicks 'sort by due date'. `getSortedRowModel` sorts only those 10 rows, so the column looks ordered, but the earliest due date among all 47 may be on page 4. The user concludes that nothing is due soon. The fix is `manualSorting: true` and sending `sort` and `order` to the API so the server orders all 47 before slicing. Two related roughness points: search calls `setFilters({ keyword })` on every keystroke, changing the query key and firing a request per character with no debounce, and the page number is local state that is not reset when filters change, so filtering from 47 tasks to 5 while on page 3 shows an empty page.",
        },
        {
          type: 'p',
          text:
            "Smaller items from the same file: `getColumns(projectId)` is called in the render body, creating a new columns array every render, where `useMemo` is the documented practice; the row-selection column is wired but nothing consumes the selection; and the 'select row' checkboxes share one label, so a screen reader hears identical names (a label including the task code would fix it). At 100 times the data the page-level picks break first: the project and member dropdowns load everything with no paging, which suggests an async combobox with server search (cmdk is already a dependency) and, for long lists, virtualisation.",
        },
      ],
    },
    {
      id: 'debugging',
      title: '10. How it fails: three debugging walk-throughs',
      blocks: [
        {
          type: 'p',
          text:
            "These are the kinds of reports a UI like this actually produces. In each case start from evidence, form a hypothesis, test it, then fix the root cause.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Report 1: "The task table is empty but I know I have tasks"',
          text:
            "Hypotheses in order of cost. First, open the network panel and look at the tasks request: a 401, 403 or 500 means this is the silent-failure gap, since the component never reads `isError`. Second, check the URL: a stale `keyword` or `status` query parameter from an old link filters everything out, and because filters live in the URL that state is visible there. Third, check the page: after narrowing a filter you can be on page 3 of a 1-page result. Root causes are respectively missing error UI, filter state the user cannot see, and a page index that is not reset. Fix all three and add a test per cause.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Report 2: "After the deploy, clicking Members shows Something went wrong"',
          text:
            "That is the signature of version skew. A tab opened before the deploy requests a hashed chunk name from the old release. Evidence to collect: the failed request in the network panel and its status. If the chunk was deleted (the rollback workflow's `--delete`, or a lifecycle rule), the lazy import rejects and the nearest boundary shows its fallback. If the status is 200 with an HTML body, the SPA fallback answered for a missing asset, and the console shows a MIME or syntax error. Short-term, Reload fixes it because it fetches the new `index.html`. Root fix: retain old assets for at least the longest plausible session, and handle `vite:preloadError` with a single reload.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Report 3: "The dialog closes and my keyboard focus is gone"',
          text:
            "Reproduce with the keyboard only: open a row menu, choose Edit, press Escape. Radix returns focus to the dialog's trigger, but here the trigger is a menu item that unmounted when the menu closed, so there is nothing to focus and the browser falls back to `body`. Evidence: `document.activeElement` in the console after closing. Fixes are to keep the dialog's trigger mounted, or to return focus explicitly to the row's action button in `onCloseAutoFocus`. It is a good example of a defect that automated tests rarely catch and a five-minute keyboard test does.",
        },
      ],
    },
    {
      id: 'checklist',
      title: '11. Checklist, common mistakes and the five things to keep',
      blocks: [
        {
          type: 'list',
          items: [
            'Every colour comes from a token. Search for raw `bg-white`, `text-gray-*` and `bg-[#...]` before shipping a theme.',
            'Every primitive accepts `className` last and merges with `cn`. Avoid `!` overrides unless the CSS comes from a third party.',
            'Every form: schema, resolver, `isPending` guard, disabled button, `autoComplete` tokens, field-level errors, and a plan for server errors that do not map to fields.',
            'Every query consumer renders loading, error with Retry, and empty as three different states.',
            'Boundaries keyed by route, reporting to a service, with a soft reset before a hard reload.',
            'The deploy order is assets, other files, HTML; old assets are retained; HTML is `no-cache`; hashed files are `immutable`.',
            'A bundle budget: run `build:analyze` on a schedule, and fail CI when the entry chunk grows past an agreed size.',
            'Automated accessibility: a lint rule and an axe smoke test per form, plus a keyboard-only pass on dialogs.',
          ],
        },
        {
          type: 'p',
          text:
            "Common mistakes, each seen in this repo: declaring a zod schema inside the component body (it works, but a new object is created every render, so hoist it); using `defaultValue` instead of `value={field.value}` on a Radix Select (so `form.reset()` leaves stale text); two copies of the same rule list that can drift; treating UI permission checks as security (they are convenience, the server is the authority); and trusting a stale build artefact as if it were current. The last one matters for this chapter: the bundle sizes quoted above come from an older build on disk, which is why the source guide labels them illustrative.",
        },
        {
          type: 'p',
          text:
            "If you only remember five things. First, validation on the client is user experience and the server is the authority. Second, a boundary keyed by pathname turns navigation into recovery and keeps the shell alive. Third, a failed query that renders as an empty list is the worst bug in this layer, because it looks like correct behaviour. Fourth, immutable hashed assets plus a `no-cache` HTML file uploaded last is the deployment pattern that makes lazy chunks safe. Fifth, say what is missing before anyone asks: dark mode, telemetry, accessibility automation and CSP are all honest gaps with known fixes.",
        },
      ],
    },
  ],
  sources: [
    { title: 'React: Component (error boundaries)', url: 'https://react.dev/reference/react/Component', note: 'getDerivedStateFromError, componentDidCatch, what boundaries do not catch, no hook equivalent, react-error-boundary.' },
    { title: 'React: useSyncExternalStore', url: 'https://react.dev/reference/react/useSyncExternalStore', note: 'Subscribing to external stores and the snapshot caching rule, relevant to the toast store.' },
    { title: 'React Hook Form: useForm', url: 'https://react-hook-form.com/docs/useform', note: 'Defaults for mode, reValidateMode and shouldFocusError, and resolver behaviour.' },
    { title: 'Zod: API reference', url: 'https://zod.dev/api', note: 'The error parameter, z.email(), trim, and continuable versus non-continuable issues in refinements.' },
    { title: 'Vite: Building for Production', url: 'https://vite.dev/guide/build', note: 'vite:preloadError, browser target, and the advice to set no-cache on HTML.' },
    { title: 'Vite: Build options', url: 'https://vite.dev/config/build-options', note: 'Defaults for sourcemap and chunkSizeWarningLimit; current target and minifier defaults differ from Vite 6.' },
    { title: 'Vite: Env variables and modes', url: 'https://vite.dev/guide/env-and-mode', note: 'VITE_ prefix exposure, static replacement at build time, and the warning against secrets.' },
    { title: 'Tailwind CSS v3: Customizing colors', url: 'https://v3.tailwindcss.com/docs/customizing-colors', note: 'Channel-only CSS variables for opacity modifiers.' },
    { title: 'Tailwind CSS: Upgrade guide (v4)', url: 'https://tailwindcss.com/docs/upgrade-guide', note: 'CSS-first @theme config, removal of @tailwind directives, browser requirements.' },
    { title: 'Radix Primitives: Dialog', url: 'https://www.radix-ui.com/primitives/docs/components/dialog', note: 'Focus trap, Escape returns focus to the trigger, Title and Description announcement.' },
    { title: 'WCAG 2.2: Target Size (Minimum)', url: 'https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html', note: 'Level AA, 24 by 24 CSS pixels; contrasts with the stricter 44 pixel criterion.' },
    { title: 'WCAG 2.2: Status Messages', url: 'https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html', note: 'SC 4.1.3 at level AA and the role=status and role=alert techniques.' },
    { title: 'WCAG 2.2: Focus Appearance', url: 'https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html', note: 'SC 2.4.13 is level AAA with a 2 CSS pixel perimeter and 3:1 contrast change.' },
    { title: 'web.dev: Core Web Vitals', url: 'https://web.dev/articles/vitals', note: 'LCP, INP and CLS and their good thresholds at the 75th percentile.' },
    { title: 'MDN: Cache-Control', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control', note: 'no-cache versus no-store, immutable, and the hashed-asset caching pattern.' },
    { title: 'AWS: Restrict access to an S3 origin (OAC)', url: 'https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html', note: 'OAC versus OAI and the bucket policy with the AWS:SourceArn condition.' },
    { title: 'AWS: Generate custom error responses', url: 'https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/GeneratingCustomErrorResponses.html', note: 'How CloudFront returns custom error pages and response codes; I did not confirm the S3 403-for-missing-key detail on this page.' },
  ],
}
