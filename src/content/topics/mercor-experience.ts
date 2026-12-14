import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'mercor-experience',
  number: 45,
  title: 'Mercor: restoring legacy repos and grading frontier models',
  tier: 'Jobs',
  emoji: '🧰',
  blurb: 'Your AI training and evaluation contract: environment forensics, Docker baselines, rubric scoring, and every follow-up an interviewer will ask.',
  chains: [
    {
      id: 'mx-pass-rate',
      title: 'Bullet 1: "95% of what?"',
      level: 'core',
      setup: 'The interviewer has your first resume bullet open: 5-10 legacy libraries, 30-40% to 95%+, reproducible in Docker. They go straight for the numbers.',
      steps: [
        {
          id: 'mx-pass-rate-1',
          kind: 'open',
          interviewer: 'Your resume says you took pass rates from around thirty or forty percent to over ninety-five. Walk me through what you actually did on one library.',
          modelAnswer:
            "I'd take one library, fix the exact commit, and run the suite as-is to get a baseline. Most of the failures were environment failures, not broken code: the repo predated the libraries I was installing. So I dated the codebase from the commit date, the last release, and the setup and CI files like tox.ini or a Travis config, picked the Python of that era, and installed era-appropriate pins in a clean environment. Then I fixed the first error, reran, and repeated, because each fix exposes the next layer.\n\nWhen it stabilized I froze the versions, built a Docker image, and verified it from a clean build.\n\nIf pushed: the point wasn't to make tests pass, it was to get a trustworthy baseline. Whatever still failed got a category and a written reason.",
          keyPoints: [
            'Fixed commit, run as-is, save the full log, categorize errors',
            'Date the codebase from commit date, last release, setup files and CI configs',
            'Pin the era: interpreter plus libraries, iterate on the first error',
            'Freeze, Dockerize, verify on a clean build, document leftovers',
            '[confirm: pick one library you can narrate in detail, and which errors you actually hit on it]',
          ],
        },
        {
          id: 'mx-pass-rate-2',
          kind: 'open',
          bridge: 'Fine, but a pass rate is easy to inflate. So: ninety-five percent of what, and how did you count it?',
          interviewer: 'Ninety-five percent of what? How exactly did you count it?',
          modelAnswer:
            "Passed tests over collected tests, per library, on a fixed commit. The denominator was the project's own test suite, and I didn't shrink it to make the number look better. I didn't deselect failing tests and then report the rest.\n\nThere's a subtlety I try to be upfront about: at the starting point, import errors happen at collection, so whole files can drop out and the starting figure isn't strictly comparable to the final one. That's why I say the baseline was roughly thirty to forty percent, not a precise figure. The number always travels with the list of known issues that explains the gap to a hundred.",
          keyPoints: [
            'Passed / collected on a fixed commit; never shrink the denominator by deselecting',
            'Collection errors remove files from the count, so the starting rate is only roughly comparable to the final one',
            'Report the pass rate together with the known-issues list',
            '[confirm: whether skipped and xfailed tests counted as passed or were reported separately]',
            '[confirm: whether 95%+ was true for every library or a range across them; say which]',
          ],
        },
        {
          id: 'mx-pass-rate-3',
          kind: 'mcq',
          bridge: 'Let me test that you know what makes a pass rate misleading.',
          interviewer: 'Which of these would make a reported ninety-five percent misleading?',
          options: [
            { text: 'Deselecting the failing tests with a -k or --deselect filter, then reporting passes over the remaining tests', why: 'Correct. It changes the denominator after the fact, so the percentage no longer describes the project suite.' },
            { text: 'Reporting skipped and xfailed tests as separate counts next to the pass rate', why: 'This is the honest approach: it shows what was not run or expected to fail rather than hiding it.' },
            { text: 'Measuring per library rather than as one aggregate across all libraries', why: 'Per-library numbers are more informative; an aggregate can hide one bad repo behind big suites.' },
            { text: 'Counting collected tests after the environment was restored, with collection errors reported separately', why: 'This is reasonable, as long as the collection errors are visible and not silently dropped.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'mx-pass-rate-4',
          kind: 'open',
          bridge: 'OK. Now the other side of it.',
          interviewer: 'How do you know the remaining five percent were not your fault, say an environment you got wrong?',
          modelAnswer:
            "I can't claim certainty for every test, but each remaining failure had a category and evidence. For network tests I could show the failure was a name-resolution error. For numeric ones I could show the size of the difference against the tolerance. For removed APIs with no clean pin, the traceback pointed at the missing API.\n\nThe check I trust most is whether the failure still happens on the versions the project's own CI used. If it fails there too, it's inherent to the repo at that commit, not to my setup.\n\nIf pushed: if I couldn't prove a cause, I labeled it unexplained rather than inventing one.",
          keyPoints: [
            'Every residual failure has a category and evidence, not a guess',
            'Strongest test: it also fails under the era versions the project itself used',
            'Unexplained is an allowed label; do not invent causes',
            '[confirm: whether you had access to historic CI logs or only configs]',
          ],
        },
        {
          id: 'mx-pass-rate-5',
          kind: 'open',
          bridge: 'You said it reproduces on a clean machine. Prove it.',
          interviewer: 'What does "reproduces on a clean machine" mean in practice? How did you check?',
          modelAnswer:
            "I rebuilt the image with docker build --no-cache, ran the full suite, and compared the set of passing and failing test ids to my recorded baseline, not just the counts. Counts can match while different tests fail.\n\nIf pushed: a Docker image fixes the userland, not the CPU. BLAS libraries can pick different kernels per CPU, so for numeric libraries I also fixed thread counts and checked the same image on a second machine where I could.",
          keyPoints: [
            'Clean rebuild with --no-cache, then compare test-id sets, not totals',
            'Docker pins userland, not CPU dispatch or thread behaviour',
            'Second-machine check for numeric libraries',
            '[confirm: whether you actually ran it on a second machine]',
          ],
        },
      ],
      takeaway: 'A pass rate is only as honest as its denominator. State it as passed over collected on a fixed commit, ship it with the known-issues list, and prove reproducibility by comparing test-id sets on a clean build.',
    },
    {
      id: 'mx-root-cause-known-issues',
      title: 'Bullet 2: root cause and known issues',
      level: 'core',
      setup: 'Second bullet: failures diagnosed by root cause and every residual failure documented. The interviewer wants to know whether that is rigor or paperwork.',
      steps: [
        {
          id: 'mx-root-cause-known-issues-1',
          kind: 'open',
          interviewer: 'You say you diagnosed failures by root cause. What is the difference between a symptom and a root cause in this kind of work?',
          modelAnswer:
            "A failing test is a symptom. An AttributeError saying numpy has no attribute int is a closer symptom. The root cause is that the code was written for an older NumPy and my environment was newer than the code's era.\n\nThat matters because hundreds of failures can share one cause. I grouped failures by their first traceback line and fixed causes, not tests. One pin could take a thousand failures to zero, and then the next layer shows up.",
          keyPoints: [
            'Group by cause (first traceback line), not by test',
            'Root cause is usually an era mismatch between code and environment',
            'One fix can clear many failures; the next layer then appears',
            'The first traceback can hide later errors, so rerun after every change',
          ],
        },
        {
          id: 'mx-root-cause-known-issues-2',
          kind: 'open',
          bridge: 'So what kinds of root cause did you actually see?',
          interviewer: 'Give me the categories of root cause you ran into.',
          modelAnswer:
            "Five groups. Removed NumPy aliases like np.int. Deprecated standard-library imports, such as ABCs imported from collections instead of collections.abc. Old Cython extension builds that wouldn't compile with a modern toolchain. Pytest incompatibilities, where newer pytest dropped features old tests used. And CPU or BLAS-specific behaviour, where numbers shifted slightly.\n\nOutside the code there were two environmental ones: tests that needed the network, and plotting that needed a display.",
          keyPoints: [
            'Removed library API, removed stdlib API, build toolchain, test framework, numeric/CPU, external resources',
            'These map to the resume bullet exactly; the ten issues are the evidence',
            'Name one concrete example per category if asked',
          ],
        },
        {
          id: 'mx-root-cause-known-issues-3',
          kind: 'oneword',
          bridge: 'Fine. One quick vocabulary check before I push on the documentation part.',
          interviewer: 'Which pytest marker records a test as expected to fail while still running it and reporting the outcome?',
          accepted: ['xfail', 'pytest.mark.xfail', 'mark.xfail'],
          explanation: 'pytest.mark.xfail runs the test and reports it as xfailed (or xpassed if it unexpectedly passes). It keeps the failure visible, unlike skip. But adding it edits the test files, so for a pristine baseline a side list of known-failing ids is less invasive.',
        },
        {
          id: 'mx-root-cause-known-issues-4',
          kind: 'open',
          bridge: 'Here is my skeptical version of the documentation point.',
          interviewer: 'Isn\'t documenting a failure as a "known issue" just a polite way of hiding it?',
          modelAnswer:
            "It's the opposite, as long as the entry is checkable. Each one lists the test id, the category, the evidence such as the error line, how I verified it, and what would fix it. The failure stays visible, and it's separated from failures I haven't explained.\n\nThat matters for evaluation. When a model's patch later fails a test, I need to know whether it failed because of the model or because that test was already broken in the baseline. Without the list I can't tell.\n\nIf pushed: I kept the list outside the repo rather than editing tests, so the repo stays as it was.",
          keyPoints: [
            'Entry = test id, cause category, evidence, how verified, what would fix it',
            'The list separates model failures from baseline failures during grading',
            'Keep it beside the repo, not inside it, to keep the repo pristine',
            '[confirm: whether you used xfail markers, a text list, or a table, and where it lived]',
          ],
        },
      ],
      takeaway: 'Root cause means grouping failures by why the environment and the code disagree. A known-issues list is not an excuse list: it lets a grader tell model failures from baseline failures.',
    },
    {
      id: 'mx-debug-aliases',
      title: 'Debug: removed aliases (np.int and collections.Mapping)',
      level: 'core',
      setup: 'Scenario A from your drafted answers: the whole suite fails at import. The interviewer wants the real error text, the real version facts, and a defence of pinning.',
      steps: [
        {
          id: 'mx-debug-aliases-1',
          kind: 'open',
          interviewer: 'The whole test suite fails at import with AttributeError: module \'numpy\' has no attribute \'int\'. What do you do?',
          modelAnswer:
            "I read the first traceback and don't touch anything yet. That error means the code is using an alias NumPy deprecated and then removed in 1.24. So the code predates 1.24 and my environment doesn't.\n\nI check the commit date and the CI configs to see what NumPy and Python the authors used, pin NumPy below 1.24 plus a Python version that NumPy release supports, rebuild the environment, and rerun. Then I read the next error, because each fix reveals the next layer.",
          keyPoints: [
            'Read the first traceback before changing anything',
            'Fact: np.int, np.float, np.bool, np.object, np.str, np.complex were deprecated in NumPy 1.20 and removed in 1.24',
            'Pin NumPy below 1.24 and a Python that release supports',
            'Correction: the NumPy 1.24 notes list np.object, np.bool, np.float, np.complex, np.str and np.int together; np.int was the builtin int, not a NumPy type',
            'Say it is the next layer, not the last error',
            'NumPy 1.20 to 1.23 still warn on np.int; if a test records warnings, pin below 1.20',
          ],
        },
        {
          id: 'mx-debug-aliases-2',
          kind: 'code-bug',
          bridge: 'Show me you can spot it in code.',
          interviewer: 'Here is a helper from one of those repos. Which line breaks on NumPy 1.24 or newer?',
          code: {
            lang: 'python',
            source: `import numpy as np

def make_arrays(n_samples):
    labels = np.zeros(n_samples, dtype=np.int)
    weights = np.ones(n_samples, dtype=np.float64)
    mask = np.zeros(n_samples, dtype=np.bool_)
    return labels, weights, mask`,
          },
          bugLines: [4],
          explanation: 'np.int was only an alias of the builtin int, deprecated in NumPy 1.20 and removed in 1.24. np.float64 and np.bool_ are real NumPy scalar types and still exist. If you did patch, use int to keep the old meaning, or np.int64 / np.int_ if you want a specific width (np.int_ is the C long, which differs by platform before NumPy 2).',
          fixedSource: `import numpy as np

def make_arrays(n_samples):
    labels = np.zeros(n_samples, dtype=int)
    weights = np.ones(n_samples, dtype=np.float64)
    mask = np.zeros(n_samples, dtype=np.bool_)
    return labels, weights, mask`,
        },
        {
          id: 'mx-debug-aliases-3',
          kind: 'open',
          bridge: 'That is a one-word fix. So why did you not just edit the code?',
          interviewer: 'It is literally one word. Why pin NumPy instead of patching it?',
          modelAnswer:
            "Because the goal was a faithful baseline of the repo as it existed. We evaluated models against it later. If I edit the repo, I change what I'm measuring, and I can't say my edits were right.\n\nAlso it doesn't stop at one line. Fix np.int and the next error might be in a dependency I can't edit. Pinning the environment recreates the original conditions without touching the code.\n\nIf pushed: patching is fine for a different goal, such as modernizing a library. Here I deliberately didn't, and I'd say so [confirm: you did not patch library source for the baseline].",
          keyPoints: [
            'Patching changes what you measure; pinning recreates original conditions',
            'Dependencies can have the same problem and cannot be patched in place',
            'Patching is a legitimate answer for a different goal; say the goal was a baseline',
            'If patching had been required: int to keep meaning, np.int64 for width',
            '[confirm: that you did not edit library source, or note any exception honestly]',
          ],
        },
        {
          id: 'mx-debug-aliases-4',
          kind: 'open',
          bridge: 'Same idea, different error. Your notes mention a Python one.',
          interviewer: 'Another repo fails with ImportError: cannot import name \'Mapping\' from \'collections\'. What happened and what is your fix?',
          modelAnswer:
            "Python 3.10 removed the old aliases for the abstract base classes from the collections module. Mapping, MutableMapping, Iterable, Callable and friends now live only in collections.abc. They had printed deprecation warnings since 3.3.\n\nSo the code was written for 3.9 or older. I'd run the suite on 3.9, the newest version that still has the aliases, or the Python of the project's era, and pin the libraries to match. If the culprit is a dependency rather than the repo, that's another reason to pin the interpreter instead of patching.",
          keyPoints: [
            'Removed in Python 3.10 (What\'s New 3.10, Removed: aliases to the Collections ABCs); deprecated long before',
            'Only the ABC aliases went; OrderedDict, namedtuple, deque, Counter still import from collections',
            'Pin Python 3.9 or era Python; patch only if the goal allows it (from collections.abc import Mapping)',
            'Correction: it is the interpreter you pin here, not a library',
          ],
        },
        {
          id: 'mx-debug-aliases-5',
          kind: 'mcq',
          bridge: 'Last one on this, a trap for people who overgeneralize.',
          interviewer: 'On Python 3.12, which of these can still be imported directly from the collections module?',
          options: [
            { text: 'Callable', why: 'Removed in 3.10 with the other ABC aliases; it lives in collections.abc (and typing).' },
            { text: 'MutableMapping', why: 'Also an ABC alias that was removed in 3.10; import it from collections.abc.' },
            { text: 'OrderedDict', why: 'Correct. OrderedDict is a concrete class defined in collections, not an ABC alias, so it still imports fine.' },
            { text: 'Iterable', why: 'Another ABC alias removed in 3.10; use collections.abc.Iterable.' },
          ],
          answerIndex: 2,
        },
      ],
      takeaway: 'Removed aliases are version facts: np.int went in NumPy 1.24, the collections ABC aliases in Python 3.10. Pin the era instead of patching, because the goal is a faithful baseline.',
    },
    {
      id: 'mx-debug-cython-distutils',
      title: 'Debug: Cython 3 extensions and distutils',
      level: 'deep',
      setup: 'Build-time failures: .pyx files that will not compile and setup.py files that import distutils. This is where candidates who only memorized the table get caught.',
      steps: [
        {
          id: 'mx-debug-cython-distutils-1',
          kind: 'open',
          interviewer: 'A library with Cython extensions fails to build, and the error mentions the generated C file. What do you look at, and what do you do?',
          modelAnswer:
            "Two things. First, what Cython and what Python the project used: the CI config, the release date, the build requirements. Second, whether this is a modern Cython choking on old code or old generated C choking on a modern Python.\n\nI'd pin Cython to the era's version, something in the 0.29 line for older code, and a Python that Cython release supports, then rebuild the extensions in place so the compiled modules match.\n\nIf pushed: Cython 3 changed defaults, for example language level and exception propagation for cdef functions. Old code that worked on 0.29 can fail on 3.x for those reasons.",
          keyPoints: [
            'Check both directions: new Cython on old .pyx, or old generated C on new CPython',
            'Cython 3.0 defaults: language_level=3str, binding on, cdef functions propagate exceptions unless noexcept',
            'Pin Cython to the 0.29 line for old code, and a Python that line supports',
            'Rebuild in place (build_ext --inplace or an editable install) so the .so matches the toolchain',
            '[confirm: the actual Cython and Python versions you used and the real error text you saw]',
          ],
        },
        {
          id: 'mx-debug-cython-distutils-2',
          kind: 'code-bug',
          bridge: 'You pinned Cython. I do not believe the pin took effect. Look at this Dockerfile.',
          interviewer: 'This image installs an old Cython first, but the build still compiles with the newest one. Which line is wrong?',
          code: {
            lang: 'dockerfile',
            source: `FROM python:3.9-slim-bookworm
RUN pip install "cython==0.29.36" "numpy==1.23.5" setuptools wheel
COPY . /src
WORKDIR /src
RUN pip install .`,
          },
          bugLines: [5],
          explanation: 'pip builds the project in an isolated environment and installs whatever the build requirements say, so the Cython you installed in the image is invisible to it. Use pip install --no-build-isolation . after installing the pinned build tools yourself, or pass a build constraint (--build-constraint, pip 25.3 and later); since pip 26.2 an ordinary constraints file no longer reaches the isolated build.',
          fixedSource: `FROM python:3.9-slim-bookworm
RUN pip install "cython==0.29.36" "numpy==1.23.5" setuptools wheel
COPY . /src
WORKDIR /src
RUN pip install --no-build-isolation .`,
        },
        {
          id: 'mx-debug-cython-distutils-3',
          kind: 'mcq',
          bridge: 'Good. Now the Cython 3 side, since your notes call it a default change.',
          interviewer: 'Old Cython code that passes C function pointers or callbacks starts failing under Cython 3. Which change is the most common cause?',
          options: [
            { text: 'cdef functions that are not extern now propagate Python exceptions by default, so signatures need noexcept where they must not raise', why: 'Correct. This is the documented 3.0 change; callbacks typed as noexcept no longer match functions that now carry an exception check.' },
            { text: 'print became a function, so every print statement breaks', why: 'True under language_level 3, but it affects Python-style code, not function-pointer typing.' },
            { text: 'Cython 3 dropped support for C extensions entirely', why: 'Wrong. Cython 3 still compiles to C extensions; it changed defaults, not the purpose.' },
            { text: 'binding=True removed the ability to call cdef functions', why: 'binding concerns how def functions behave as methods; it does not stop cdef calls.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'mx-debug-cython-distutils-4',
          kind: 'open',
          bridge: 'Now a setup.py failure.',
          interviewer: 'setup.py fails with ModuleNotFoundError: No module named \'distutils\'. Explain it, and tell me your fix.',
          modelAnswer:
            "distutils was removed from the standard library in Python 3.12, under PEP 632. Setuptools still ships a copy, so installing setuptools can bring it back. But Python 3.12 also stopped pre-installing setuptools in venvs, which is why people hit this error on a fresh environment.\n\nSo there are two fixes: install setuptools on 3.12, or pin the Python and setuptools of the project's era. For a baseline I'd go for the era, because newer setuptools also dropped old features, so a modern setuptools can fail differently.",
          keyPoints: [
            'distutils removed in Python 3.12 (PEP 632); setuptools provides a replacement',
            'Python 3.12 venv no longer preinstalls setuptools, so the fresh-venv error is common',
            'Correction: the notes say use an older Python; that works, but installing setuptools is also a valid fix on 3.12',
            'Older setuptools matters too: setuptools dropped use_2to3 and other legacy options around version 58 [confirm: only mention if you saw it]',
            'For a baseline, prefer the era toolchain over a modern one',
          ],
        },
        {
          id: 'mx-debug-cython-distutils-5',
          kind: 'oneword',
          bridge: 'Quick vocabulary to close.',
          interviewer: 'Which PEP removed distutils from the standard library? Give the number.',
          accepted: ['632', 'pep 632', 'pep632'],
          explanation: 'PEP 632, "Deprecate distutils module", set the removal in Python 3.12. Third-party setuptools continues to provide distutils for people who still need it.',
        },
      ],
      takeaway: 'Build failures come from a toolchain mismatch in either direction. Pin Cython, Python and setuptools to the era, and make sure the pin actually reaches the build (no-build-isolation).',
    },
    {
      id: 'mx-debug-pytest',
      title: 'Debug: pytest.warns(None) and nose-style setup',
      level: 'core',
      setup: 'Old tests fail under new pytest. The interviewer wants the exact versions in which behaviours were deprecated and removed, not a vague "pytest changed".',
      steps: [
        {
          id: 'mx-debug-pytest-1',
          kind: 'open',
          interviewer: 'Old tests that passed in the project\'s CI now error under a recent pytest. What kinds of things broke, and how did you handle them?',
          modelAnswer:
            "Two I remember clearly. Tests using pytest.warns(None) to record warnings, and old test classes with nose-style setup and teardown methods. Newer pytest removed both, so the first raised errors and the second silently stopped running setup, which made tests fail with missing attributes.\n\nI pinned pytest to the last major version where those still worked, taken from the project's CI config when it had one, and recorded it with the other pins.\n\nIf pushed: this was deprecated in pytest 7 and removed in 8, so pytest 7 still runs the tests with warnings.",
          keyPoints: [
            'pytest.warns(None) deprecated in 7.0, removed in 8.0',
            'Nose-style support (setup()/teardown() methods, @with_setup) deprecated in 7.2, removed in 8.0',
            'Correction: not "7/8 changed"; deprecated in 7.x, removed in 8.0, so pin pytest<8 for such repos',
            'Record the pin from CI config; test plugins may need pinning too',
            '[confirm: which of these you actually hit]',
          ],
        },
        {
          id: 'mx-debug-pytest-2',
          kind: 'code-bug',
          bridge: 'Show me the nose one in code, since you say it fails silently.',
          interviewer: 'This test class passes on pytest 7 and errors on pytest 8. Which line is the problem?',
          code: {
            lang: 'python',
            source: `import numpy as np

class TestScaler:
    def setup(self):
        self.data = np.arange(10.0)

    def test_mean(self):
        assert self.data.mean() == 4.5`,
          },
          bugLines: [4],
          explanation: 'A plain setup method is nose support, not native pytest. It was deprecated in pytest 7.2 and removed in 8.0, so on pytest 8 it is never called and the test fails with AttributeError for self.data. The native spelling is setup_method.',
          fixedSource: `import numpy as np

class TestScaler:
    def setup_method(self, method):
        self.data = np.arange(10.0)

    def test_mean(self):
        assert self.data.mean() == 4.5`,
        },
        {
          id: 'mx-debug-pytest-3',
          kind: 'code-fill',
          bridge: 'And the warnings one. If someone insisted on patching, what is the standard-library replacement?',
          interviewer: 'Fill in the blank to record warnings without pytest.warns(None).',
          lang: 'python',
          template: `import warnings

def test_no_warnings(fn):
    with warnings.___(record=True) as record:
        fn()
    assert not record`,
          blanks: [['catch_warnings']],
          explanation: 'warnings.catch_warnings(record=True) collects emitted warnings into a list, which is what pytest.warns(None) was commonly used for. pytest deprecated the None form because it was often misused, and removed it in 8.0.',
        },
        {
          id: 'mx-debug-pytest-4',
          kind: 'open',
          bridge: 'Last angle: your pin fixes pytest. What else breaks with it?',
          interviewer: 'You pinned pytest. Why is that not enough, and what is in your lockfile?',
          modelAnswer:
            "Pytest plugins have their own compatibility ranges. Something like coverage or xdist plugins may require a newer pytest than the one I pinned, or break on it. So I pin the plugin set too, and I record the pytest version I chose in the lockfile with the reason.\n\nThen I verify by rebuilding from the lockfile and checking that the pass and fail ids match, not just that pip resolved.",
          keyPoints: [
            'Plugins (cov, xdist, randomly) have pytest version ranges; pin them with pytest',
            'Record the version and the reason next to the pin',
            'Verify by rebuilding and comparing test-id sets',
            'Prefer the project CI version over guessing a major version',
          ],
        },
      ],
      takeaway: 'Know the removal dates: pytest.warns(None) and nose-style setup were deprecated in pytest 7 and removed in 8.0. Pin pytest below 8 together with its plugins instead of editing tests.',
    },
    {
      id: 'mx-debug-scipy-sklearn',
      title: 'Debug: scipy.misc, sklearn.externals and load_boston',
      level: 'core',
      setup: 'Three removed-library-API errors that look similar. The interviewer wants the versions, and wants to see that you do not confuse "install joblib" with "restore the old import".',
      steps: [
        {
          id: 'mx-debug-scipy-sklearn-1',
          kind: 'open',
          interviewer: 'One repo fails with ImportError: cannot import name \'comb\' from \'scipy.misc\'. What is going on, and how do you decide the fix?',
          modelAnswer:
            "SciPy removed a set of aliases from scipy.misc, including comb and factorial, in 1.3.0. They'd been deprecated since 1.0, with the functions living elsewhere, comb in scipy.special.\n\nSo the repo predates SciPy 1.3. I pin SciPy to the era's version, which also constrains NumPy and the Python version, because SciPy wheels are built against specific NumPy ranges. Then I check that the pins still resolve together.\n\nIf pushed: the same release removed old image helpers such as imread and imresize from scipy.misc, so a repo that loads images through scipy.misc is the same category.",
          keyPoints: [
            'SciPy 1.3.0 removed scipy.misc aliases (comb, factorial, factorial2, factorialk, logsumexp and others) deprecated since 1.0',
            'Same release removed imread, imresize, imsave and related image helpers from scipy.misc (per the 1.3.0 notes)',
            'Pinning SciPy drags NumPy and Python pins along; check the combination',
            'comb lives in scipy.special if you did patch',
          ],
        },
        {
          id: 'mx-debug-scipy-sklearn-2',
          kind: 'mcq',
          bridge: 'Your notes say install joblib separately. Let me test that.',
          interviewer: 'A repo does from sklearn.externals import joblib and fails on a modern scikit-learn. Which fix restores the old behaviour without editing the repo?',
          options: [
            { text: 'pip install joblib', why: 'Does not help: the repo imports joblib from inside sklearn.externals, and that vendored copy is gone, so installing the standalone package does not recreate that path.' },
            { text: 'Pin scikit-learn below 0.23', why: 'Correct. sklearn.externals.joblib was deprecated in 0.21 and removed in 0.23, so an older scikit-learn restores the path.' },
            { text: 'Upgrade scikit-learn to the newest release', why: 'Moves further from the era; the vendored joblib is not coming back.' },
            { text: 'Set an environment variable to re-enable sklearn.externals', why: 'No such switch exists; the module was removed, not hidden.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'mx-debug-scipy-sklearn-3',
          kind: 'code-fill',
          bridge: 'Good, that is a correction to the standard advice. Now suppose patching was in scope.',
          interviewer: 'Fill in the modern imports if you were allowed to patch the repo.',
          lang: 'python',
          template: `from scipy.special import ___
import ___`,
          blanks: [['comb'], ['joblib']],
          explanation: 'comb moved to scipy.special, and joblib is a standalone package that scikit-learn no longer vendors. For a baseline you would not make this edit; you would pin the era instead.',
        },
        {
          id: 'mx-debug-scipy-sklearn-4',
          kind: 'open',
          bridge: 'Third one, and it ties to pins conflicting.',
          interviewer: 'Another repo calls load_boston and gets ImportError. Pinning scikit-learn down now conflicts with something else. How do you work through it?',
          modelAnswer:
            "load_boston was deprecated in scikit-learn 1.0 and removed in 1.2, over ethical problems with the dataset. So I need scikit-learn below 1.2.\n\nIf that conflicts with another pin, I find the constraint the older package needs and the one the newer package needs, then pin both so they overlap, and test the combination by running the suite. Often the Python version is the lever: an older interpreter has wheels for both older and newer ranges.\n\nIf pushed: I'd write down which pin I couldn't satisfy and why, rather than quietly dropping a test.",
          keyPoints: [
            'load_boston: deprecated 1.0, removed 1.2 (docs cite ethical problems with the data)',
            'Resolve conflicts by finding each package constraint and pinning an overlap, then test the combination',
            'Python version is often the lever for finding an overlapping wheel set',
            'If no overlap exists, document it as a known issue; do not silently drop tests',
          ],
        },
      ],
      takeaway: 'Each removal has a version and a direction: scipy.misc aliases in SciPy 1.3, sklearn.externals.joblib in scikit-learn 0.23, load_boston in 1.2. Installing the modern package does not restore a removed import path; pinning the era does.',
    },
    {
      id: 'mx-debug-blas',
      title: 'Debug: numeric drift (BLAS, CPU, tolerance)',
      level: 'deep',
      setup: 'Scenario B: results differ between machines. This is where interviewers check whether you understand floating-point, BLAS dispatch and why a stable baseline matters for grading.',
      steps: [
        {
          id: 'mx-debug-blas-1',
          kind: 'open',
          interviewer: 'The same repo passes on your laptop and fails by a tiny numeric difference on another machine. Where do you start?',
          modelAnswer:
            "I suspect hardware or the numeric backend before I suspect the code: which BLAS the NumPy build uses, thread counts, CPU instruction sets, and the test's tolerance. I run the same Docker image on both machines. If results match, the difference was the host environment. If they still differ, I compare the BLAS backend, thread settings and CPU features.\n\nThen I look at the size of the difference against the tolerance, and at whether the algorithm is numerically sensitive. A difference near machine epsilon is noise; a difference of a few percent is a real bug.",
          keyPoints: [
            'Suspect BLAS backend, threads, CPU dispatch and tolerance before the code',
            'Run the same image on two machines to separate host from environment',
            'Compare the size of the difference to the tolerance and the algorithm\'s sensitivity',
            'Correction: the same image does not guarantee the same CPU kernel; BLAS can pick kernels at runtime',
          ],
        },
        {
          id: 'mx-debug-blas-2',
          kind: 'mcq',
          bridge: 'You mentioned the image. Let me poke at that.',
          interviewer: 'The same Docker image gives slightly different results on two machines. What does that tell you?',
          options: [
            { text: 'The code has a bug, because a container guarantees identical results', why: 'A container pins files and libraries, not the CPU or its instruction sets, so this inference is wrong.' },
            { text: 'The difference can still come from the CPU or thread count, since BLAS libraries can select kernels and split work depending on the hardware', why: 'Correct. OpenBLAS selects kernels at runtime, MKL dispatches by processor, and thread count changes summation order, so the image alone does not fix it.' },
            { text: 'Docker is broken on one of the machines', why: 'Unlikely and not evidence-based; check CPU features and thread settings first.' },
            { text: 'Floating-point addition is associative, so the order does not matter', why: 'False: floating-point addition is not associative, which is exactly why order changes the result.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'mx-debug-blas-3',
          kind: 'code-fill',
          bridge: 'So how do you reduce that variability inside the image?',
          interviewer: 'Fill in the blank to run OpenBLAS single-threaded in the image.',
          lang: 'dockerfile',
          template: `ENV OPENBLAS_NUM_THREADS=___`,
          blanks: [['1']],
          explanation: 'OPENBLAS_NUM_THREADS=1 removes thread-count-dependent summation order. You may also need OMP_NUM_THREADS and MKL_NUM_THREADS depending on what the NumPy build links against. This reduces drift but does not remove CPU-kernel differences.',
        },
        {
          id: 'mx-debug-blas-4',
          kind: 'oneword',
          bridge: 'And the kernel side.',
          interviewer: 'Which OpenBLAS environment variable lets you override the CPU kernel it selects (for example, force Haswell)?',
          accepted: ['OPENBLAS_CORETYPE', 'openblas coretype', 'coretype'],
          explanation: 'OPENBLAS_CORETYPE controls kernel selection in OpenBLAS (for example OPENBLAS_CORETYPE=Haswell). Fixing it makes results independent of which CPU the container lands on. MKL has its own conditional numerical reproducibility switch, the MKL_CBWR environment variable, for the same purpose.',
        },
        {
          id: 'mx-debug-blas-5',
          kind: 'open',
          bridge: 'Last point. You mention tolerance in your answers. I think you should just loosen it.',
          interviewer: 'A test fails by one part in a billion. Why not loosen the tolerance, and why does any of this matter for model evaluation?',
          modelAnswer:
            "Loosening the tolerance changes the test, and the test is part of what I'm measuring. I'd only do it if the project's maintainers did at a later commit. By default I document it as a known numeric issue with the size of the difference.\n\nFor evaluation it matters because an unstable baseline makes the comparison meaningless. If a patch fails a test, I need to know whether the model failed or the environment wobbled. If the baseline flips between runs, I can't tell the difference.\n\nIf pushed: I'd fix thread counts and the BLAS backend in the image to reduce the wobble, then document what remains.",
          keyPoints: [
            'Changing the tolerance changes the test; document it unless maintainers changed it later',
            'Unstable baseline: cannot tell model failure from environment failure',
            'Reduce drift: pin backend, thread counts, one image, optionally fix the kernel',
            'Say the size of the difference when documenting',
            '[confirm: whether you saw this on real libraries and how you aligned the backend]',
          ],
        },
      ],
      takeaway: 'Numeric drift comes from BLAS backend, thread count and CPU dispatch. Fix what you can inside the image, document what remains, and do not loosen tolerances, since an unstable baseline ruins model comparisons.',
    },
    {
      id: 'mx-debug-arch-apt-env',
      title: 'Debug: illegal instruction, archived apt, network and display',
      level: 'core',
      setup: 'Environment-level failures that have nothing to do with Python versions. These show whether you debug the machine as well as the code.',
      steps: [
        {
          id: 'mx-debug-arch-apt-env-1',
          kind: 'open',
          interviewer: 'A container prints Illegal instruction (core dumped), or pip finds no matching distribution on your machine but the same command works elsewhere. What are the likely causes?',
          modelAnswer:
            "Architecture mismatch. Old binary builds, for example older Conda packages, may assume x86 instructions like AVX, and old projects often have no wheels for ARM. On an Apple Silicon machine, an x86 image runs under emulation, and some emulation layers don't support all those instructions.\n\nI confirm with uname -m and the CPU flags, then build and run linux/amd64 images, ideally on a native x86 host. I use the era's Conda channel or wheels that match.\n\nIf pushed: forcing amd64 on Apple Silicon works for a lot of things but is slower, and AVX under emulation has had issues, so I'd treat a native x86 runner as the reliable path [confirm: what you actually ran on].",
          keyPoints: [
            'Check uname -m and CPU flags (grep avx /proc/cpuinfo) before guessing',
            'Build and run linux/amd64 images; native x86 hosts are the reliable path',
            'AVX under Rosetta/QEMU emulation on Apple Silicon has been a reported cause of Illegal instruction (docker issue threads)',
            'Correction: amd64 emulation can itself cause illegal instruction errors; the fix is not always just "build amd64"',
            '[confirm: your machine and whether you used emulation or a remote x86 host]',
          ],
        },
        {
          id: 'mx-debug-arch-apt-env-2',
          kind: 'code-fill',
          bridge: 'Show me the flag.',
          interviewer: 'Fill in the blank so the image builds for x86-64.',
          lang: 'bash',
          template: `docker build --platform ___ -t legacy-baseline .`,
          blanks: [['linux/amd64']],
          explanation: 'The --platform flag selects the target platform. linux/amd64 is the x86-64 platform; on an ARM host the build runs under emulation unless you use a native x86 builder.',
        },
        {
          id: 'mx-debug-arch-apt-env-3',
          kind: 'code-bug',
          bridge: 'Now a build error from an old base image.',
          interviewer: 'This old-era image fails with "The repository ... does not have a Release file". Which line fails and why?',
          code: {
            lang: 'dockerfile',
            source: `FROM python:3.8-buster
RUN apt-get update && apt-get install -y gfortran libopenblas-dev
COPY constraints.txt /tmp/constraints.txt
RUN pip install -c /tmp/constraints.txt numpy scipy`,
          },
          bugLines: [2],
          explanation: 'Debian buster is no longer served from the normal mirrors; archived releases live on archive.debian.org. apt-get update therefore fails against the default sources. Point /etc/apt/sources.list at the archive (including the security line, which may use a separate host in older images) and allow the expired Release metadata, or avoid apt by using wheels.',
          fixedSource: `FROM python:3.8-buster
RUN sed -i 's|deb.debian.org|archive.debian.org|g; s|security.debian.org|archive.debian.org|g; /-updates/d' /etc/apt/sources.list \\
 && apt-get -o Acquire::Check-Valid-Until=false update \\
 && apt-get install -y gfortran libopenblas-dev
COPY constraints.txt /tmp/constraints.txt
RUN pip install -c /tmp/constraints.txt numpy scipy`,
        },
        {
          id: 'mx-debug-arch-apt-env-4',
          kind: 'open',
          bridge: 'Last two environmental ones from your list.',
          interviewer: 'Tests try to download data, and plotting tests crash in the container. What do you do about each?',
          modelAnswer:
            "For plotting, there's no display in a container, so I set MPLBACKEND=Agg to use a non-interactive backend. Recent matplotlib often falls back by itself when there's no display, but setting it explicitly removes the dependency on that behaviour.\n\nFor network tests, I don't mock them. I document them as known issues, because the point is the baseline of the repo as it was. To keep it honest, I'd verify with the container's network disabled, so those tests fail deterministically instead of depending on whether a server is up that day.",
          keyPoints: [
            'MPLBACKEND=Agg for a headless backend',
            'Network tests: document, do not mock, and verify with the network off (docker run --network none)',
            'Network flakiness is a different failure class from a removed API',
            'Correction: newer matplotlib versions often pick a headless backend automatically; setting it is still safest for old ones',
          ],
        },
      ],
      takeaway: 'Not every failure is a Python version. Check architecture and CPU flags, archived Debian repos, headless plotting and network dependence, and document what cannot be fixed.',
    },
    {
      id: 'mx-flaky-triage',
      title: 'Flaky versus deterministic failures',
      level: 'deep',
      setup: 'The interviewer probes step 7 of your workflow: classify each leftover as environment, inherent, or flaky. They want numbers, mechanisms and tools.',
      steps: [
        {
          id: 'mx-flaky-triage-1',
          kind: 'open',
          interviewer: 'How do you decide whether a failing test is flaky or deterministic?',
          modelAnswer:
            "I rerun it several times in the same environment and look at what varies. If it always fails with the same error, it's deterministic, and I look for the cause. If it passes sometimes, it's flaky, and I check the usual suspects: unseeded random numbers, test ordering and shared state, timing, and parallel execution.\n\nI also run it alone and in the whole suite. A test that passes alone but fails in the suite usually depends on order or leftover state.",
          keyPoints: [
            'Rerun in the same environment; deterministic failures repeat with the same error',
            'Flaky causes: unseeded RNG, test order and shared state, timing, parallelism',
            'Run alone versus in the suite to catch order dependence',
            '[confirm: how many reruns you actually used]',
          ],
        },
        {
          id: 'mx-flaky-triage-2',
          kind: 'mcq',
          bridge: 'How many reruns is enough? Let me make that concrete.',
          interviewer: 'A test fails roughly one run in ten. You rerun it ten times and it passes all ten. How likely is that if the failure rate really is ten percent?',
          options: [
            { text: 'About 35 percent', why: 'Correct. The chance of ten passes in a row is 0.9 to the tenth power, about 0.35, so ten clean reruns do not prove a test is stable.' },
            { text: 'About 1 percent', why: 'That would be 0.1 to the second power; it confuses the failure and pass probabilities.' },
            { text: 'About 10 percent', why: 'The failure rate per run is ten percent, but ten passes in a row compounds across runs.' },
            { text: 'Zero, since a flaky test would have failed at least once', why: 'Not so; random failures can easily miss in a small sample.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'mx-flaky-triage-3',
          kind: 'oneword',
          bridge: 'So you need tools that shake out order dependence.',
          interviewer: 'Which pytest plugin shuffles test order and reseeds random number generators each run, printing the seed so you can reproduce a failure?',
          accepted: ['pytest-randomly', 'randomly', 'pytest randomly'],
          explanation: 'pytest-randomly shuffles test order, resets random.seed (and numpy\'s legacy random state) at set points, and prints a seed you can replay with --randomly-seed=<n>.',
        },
        {
          id: 'mx-flaky-triage-4',
          kind: 'code-fill',
          bridge: 'And when the plugin itself is hiding the baseline?',
          interviewer: 'Fill in the blank to disable that plugin for a baseline run.',
          lang: 'bash',
          template: `pytest -p ___:randomly`,
          blanks: [['no']],
          explanation: 'pytest -p no:randomly disables the plugin. For a faithful baseline run the suite as the project did, then use randomization separately to diagnose order dependence.',
        },
        {
          id: 'mx-flaky-triage-5',
          kind: 'open',
          bridge: 'One more failure mode, since big suites run in parallel.',
          interviewer: 'Tests pass serially but fail with pytest-xdist. What is going on and what do you record?',
          modelAnswer:
            "Parallel workers share the filesystem and sometimes global state, so tests that write the same temp file, use a fixed port, or depend on order can collide. Xdist also distributes tests differently each run, so failures can look random.\n\nFor the baseline I run serially first, since that's most likely how the project's CI established the expected result. If xdist introduces failures, I record that as a property of the test, a known issue about parallel execution, not as noise.",
          keyPoints: [
            'Shared files, ports and global state break under parallel workers',
            'Baseline serially, then try xdist to classify',
            'Use xdist options such as --dist loadfile when grouping matters',
            'Record parallel-only failures as their own category',
          ],
        },
      ],
      takeaway: 'Triage by rerunning, isolating and reseeding. Ten clean reruns of a one-in-ten flake still happen about a third of the time, so pair repetition with a mechanism.',
    },
    {
      id: 'mx-phase1-why-pin',
      title: 'Phase 1 workflow and "isn\'t pinning just hiding the problem?"',
      level: 'core',
      setup: 'A broad process question, then the skeptical challenge to your central design choice.',
      steps: [
        {
          id: 'mx-phase1-why-pin-1',
          kind: 'open',
          interviewer: 'Take me through your environment restoration process from the first command to the final deliverable.',
          modelAnswer:
            "First I pin the commit. I run the suite as-is and save the full log, then categorize errors: import, build, assertion, collection. I date the codebase from the commit, last release, setup files, tox, Travis or AppVeyor configs, and choose a matching interpreter.\n\nThen I create a clean environment, install era-appropriate pins, preferring binary wheels so builds don't depend on compilers, and iterate on the first error, recording each pin and why. Leftovers get triaged into environment, inherent, or flaky. Finally I freeze, write the Dockerfile, rebuild with no cache, rerun, and write the pass-fail summary with the known-issues list.",
          keyPoints: [
            'Commit, as-is run with saved log, error categories',
            'Date the code, choose the era interpreter, clean env, pins, iterate, record why',
            'Triage leftovers: environment, inherent, flaky',
            'Freeze, Dockerize, no-cache verify, document',
          ],
        },
        {
          id: 'mx-phase1-why-pin-2',
          kind: 'open',
          bridge: 'You keep saying pin. That is the part I want to challenge.',
          interviewer: 'Isn\'t pinning just hiding the problem? The code is broken on modern Python.',
          modelAnswer:
            "It depends on the goal, and here the goal was a faithful baseline to evaluate models against. The code at that commit was written for an environment. Recreating it measures the code. Patching it measures my edits.\n\nIt isn't hiding the incompatibility. I recorded every one: which API was removed, in which version, and what I pinned. That list is the compatibility report. If someone wanted a modernization project, that list is exactly the to-do list.\n\nIf pushed: I'd agree pinning isn't a production strategy for a live service. This was a measurement fixture.",
          keyPoints: [
            'Different goal, different answer: baseline versus modernization',
            'Pins plus reasons are a compatibility report, not a cover-up',
            'Concede that pinning is not a long-term production strategy',
            'Patched code would mean model scores depend on my edits',
          ],
        },
        {
          id: 'mx-phase1-why-pin-3',
          kind: 'open',
          bridge: 'Then how do you know your pins are the right ones?',
          interviewer: 'How do you know the versions you chose are the right ones? What if the CI config is missing or stale, or two libraries conflict?',
          modelAnswer:
            "I cross-check three things: the CI config, the release dates against the commit date, and whether the suite passes more as I go. If CI is missing, I use the commit date to pick versions released before it, read changelogs, and bisect versions if needed.\n\nFor conflicts, I find the constraint the older package needs and pin both accordingly, then run the suite to test the combination. When everything is reasonable but I can't tell which is right, I choose the one with the higher pass rate and record the uncertainty.",
          keyPoints: [
            'Triangulate: CI config, release dates versus commit date, pass rate trend',
            'No CI: pick releases before the commit date, read changelogs, bisect',
            'Conflicts: find each constraint, pin to the overlap, test the combination',
            'Record uncertainty instead of presenting a guess as fact',
            'Tools like uv have a --exclude-newer date option to resolve as of a past date [confirm before claiming you used it]',
          ],
        },
        {
          id: 'mx-phase1-why-pin-4',
          kind: 'mcq',
          bridge: 'Let me see which signal you rank highest.',
          interviewer: 'A repo has no CI file, and its setup.py has loose ranges like numpy>=1.10. Which is the best first piece of evidence for picking versions?',
          options: [
            { text: 'The latest release of every dependency, because setup.py allows it', why: 'The loose range is exactly the problem; the latest releases postdate the code and break it.' },
            { text: 'The last commit date and the releases published just before it, cross-checked with changelogs', why: 'Correct. Versions available at the commit date are the ones the authors could have used, and the changelogs confirm API behaviour.' },
            { text: 'The oldest version satisfying the range', why: 'The minimum is a floor, not what authors tested; it may predate features they used.' },
            { text: 'Whatever pip resolves on the current machine', why: 'That reproduces your machine, not the era.' },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: 'Pin the era because the goal is a baseline. Triangulate the versions from CI, dates and pass-rate trend, and keep a written reason for each pin.',
    },
    {
      id: 'mx-dockerfile',
      title: 'Dockerfile choices: pins, locks, no-cache',
      level: 'deep',
      setup: 'The interviewer has built a few Dockerfiles. They want to know why yours looks the way it does.',
      steps: [
        {
          id: 'mx-dockerfile-1',
          kind: 'open',
          interviewer: 'Walk me through the Dockerfile you produced for a legacy library. Why is it shaped that way?',
          modelAnswer:
            "It starts from a pinned Python base image, installs system packages the build needs, copies in the constraints file, then installs the package with the exact versions. Steps that change rarely go first so layers cache well.\n\nI pinned the base because tags are mutable: a rebuild could silently pull a different image. I install from a frozen file so a rebuild is the same as the first build.\n\nIf pushed: system packages need apt-get update and install in the same RUN, and on old Debian bases the sources may have to point at the archive.",
          keyPoints: [
            'Pinned base image; tags are mutable (digest pinning is stricter)',
            'System packages, constraints, install, in cache-friendly order',
            'apt-get update and install in one RUN',
            'Old Debian releases are served from archive.debian.org',
          ],
          code: {
            lang: 'dockerfile',
            source: `FROM python:3.9-slim-bookworm
ENV PIP_NO_CACHE_DIR=1 MPLBACKEND=Agg OPENBLAS_NUM_THREADS=1
RUN apt-get update && apt-get install -y --no-install-recommends gfortran \\
 && rm -rf /var/lib/apt/lists/*
COPY constraints.txt /tmp/constraints.txt
WORKDIR /src
COPY . /src
RUN pip install -c /tmp/constraints.txt --no-build-isolation -e .
CMD ["pytest", "-q"]`,
            caption: 'Illustrative shape, not a specific repo. Adjust base, packages and flags to the project.',
          },
        },
        {
          id: 'mx-dockerfile-2',
          kind: 'code-bug',
          bridge: 'This one has a constraints file. Does it actually constrain anything?',
          interviewer: 'The constraints file is copied in, but resolved versions still drift between builds. Which line is the bug?',
          code: {
            lang: 'dockerfile',
            source: `FROM python:3.9-slim-bookworm
COPY constraints.txt /tmp/constraints.txt
WORKDIR /src
COPY . /src
RUN pip install -e .`,
          },
          bugLines: [5],
          explanation: 'A constraints file only takes effect when pip is told to use it with -c. Here it is copied but never referenced, so dependencies resolve to the latest versions the setup file allows.',
          fixedSource: `FROM python:3.9-slim-bookworm
COPY constraints.txt /tmp/constraints.txt
WORKDIR /src
COPY . /src
RUN pip install -c /tmp/constraints.txt -e .`,
        },
        {
          id: 'mx-dockerfile-3',
          kind: 'code-fill',
          bridge: 'Fine. Your workflow says verify with a clean build.',
          interviewer: 'Fill in the flag that forces Docker to ignore its layer cache.',
          lang: 'bash',
          template: `docker build ___ -t legacy-baseline .`,
          blanks: [['--no-cache']],
          explanation: '--no-cache rebuilds every layer from scratch. It does not refresh the base image, though: add --pull to fetch a fresh copy of the base image tag if you want that.',
        },
        {
          id: 'mx-dockerfile-4',
          kind: 'open',
          bridge: 'Pin by tag, by digest, what is the trade-off?',
          interviewer: 'You said tags are mutable. So do you pin the base image by digest? What does that cost you?',
          modelAnswer:
            "For a frozen baseline, yes, a digest is the strongest guarantee, because a tag can be re-pointed at a new image. The cost is that you opt out of automated security fixes and have to update digests deliberately.\n\nFor a fixture that isn't deployed and whose point is to stay put, that's the right trade. For a long-lived service I'd pin the tag and let a bot propose updates.\n\nIf pushed: --no-cache does not re-pull the base, so for verification I use --pull too, or compare the digest.",
          keyPoints: [
            'Digest pinning: strongest reproducibility; tags are mutable',
            'Cost: no automatic security updates, manual bumps',
            '--no-cache does not pull a fresh base image; --pull does',
            'For a frozen fixture, digest is right; for services, tag plus a bot',
          ],
        },
        {
          id: 'mx-dockerfile-5',
          kind: 'open',
          bridge: 'And the package side: how do you lock Python dependencies?',
          interviewer: 'You mentioned a lockfile. Between pip freeze, constraints files, pip-tools and uv, what did you use and what would you use now?',
          modelAnswer:
            "I exported exact versions with pip freeze or a conda env export, and installed from that with a constraints file. That records the full resolved set, including transitive dependencies, so a rebuild matches.\n\nWhat I'd use now is a real lock: pip-tools or uv compile a short input file into a fully pinned file, and they can add hashes. uv also lets you resolve as of a past date, which fits this problem of recreating an era. The caution is that a freeze records what is installed but not why, so I keep a short note per pin.",
          keyPoints: [
            'pip freeze or conda env export captures the resolved set; -c applies it as constraints',
            'PIP_CONSTRAINT is the environment-variable form of the constraints option; per the pip docs, since 26.2 it no longer applies to isolated build environments (use PIP_BUILD_CONSTRAINT)',
            'pip-tools or uv compile a pinned file (optionally with hashes)',
            'uv has an --exclude-newer option to resolve as of a past date',
            '[confirm: what you used on the contract; say it plainly if it was pip freeze or conda export]',
          ],
        },
      ],
      takeaway: 'A baseline Dockerfile is about repeatability: pinned base, constraints that pip is actually told to use, no-cache rebuild, and a lock plus a reason for every pin.',
    },
    {
      id: 'mx-phase2-eval',
      title: 'Phase 2: evaluating models inside the environments',
      level: 'core',
      setup: 'Third bullet: 3-4 frontier models, multi-dimensional rubrics, written justifications. The interviewer asks how the process stayed fair.',
      steps: [
        {
          id: 'mx-phase2-eval-1',
          kind: 'open',
          interviewer: 'Walk me through how you evaluated the models once the environments were ready.',
          modelAnswer:
            "First I understood the task: read the issue or prompt, check it's unambiguous, and identify which tests verify it. I confirmed the baseline in the Docker environment before any model touched the code. Then I ran each of the three or four models on the identical task with the same starting repo.\n\nEach patch was applied in a fresh container so one model's changes never leak into another. I ran the target test and the full suite, looking for regressions. Then I scored with the rubric and wrote a justification citing evidence such as the failing test or the diff. Finally I compared models and flagged task issues like ambiguous prompts or flaky tests.",
          keyPoints: [
            'Task understanding, baseline confirmation before any model runs',
            'Identical task and starting repo for each model',
            'Fresh container per patch to avoid leakage',
            'Target test plus full suite; rubric scoring; evidence-cited justification',
            'Flag task problems: ambiguous prompt, flaky test, unreliable rubric',
          ],
        },
        {
          id: 'mx-phase2-eval-2',
          kind: 'open',
          bridge: 'Now a case that tests whether passing is the same as good.',
          interviewer: 'A model makes the failing test pass. Is that a good answer?',
          modelAnswer:
            "Not necessarily. I check how it got there. Did it fix the code, or edit or skip the test? Did it break other tests? Did it change unrelated files? A model that special-cases the test passes the check and fails the intent.\n\nSo I diff the patch, look at what it touched in the tests directory, and run the original, unmodified tests against it, then the whole suite. The passing test is evidence, not the verdict.",
          keyPoints: [
            'Passing a test is evidence, not the verdict',
            'Check: fixed behaviour, or edited/skipped the test, or special-cased it',
            'Diff the patch; run the original tests against it',
            'Check the full suite and unrelated edits',
          ],
        },
        {
          id: 'mx-phase2-eval-3',
          kind: 'code-bug',
          bridge: 'Here is a grading script someone wrote. What is wrong with it?',
          interviewer: 'This script grades a patch. Which line is the weak point?',
          code: {
            lang: 'bash',
            source: `#!/usr/bin/env bash
set -euo pipefail
docker run --rm -v "$PWD/patch.diff:/patch.diff:ro" baseline:1 bash -c "git apply /patch.diff && pytest -q tests/test_target.py"`,
          },
          bugLines: [3],
          explanation: 'It runs only the target test, from a tree where the patch may have changed the tests themselves. There is no regression run and no restoration of the original tests, so a model that edits the test or breaks something else still gets a pass.',
          fixedSource: `#!/usr/bin/env bash
set -euo pipefail
docker run --rm -v "$PWD/patch.diff:/patch.diff:ro" baseline:1 bash -c "git apply /patch.diff && git checkout HEAD -- tests && pytest -q"`,
        },
        {
          id: 'mx-phase2-eval-4',
          kind: 'oneword',
          bridge: 'Name the thing we are guarding against.',
          interviewer: 'What is the usual term for a model getting the check to pass without solving the real task?',
          accepted: ['reward hacking', 'reward hack', 'specification gaming', 'test tampering', 'gaming'],
          explanation: 'Reward hacking (also called specification gaming) is satisfying the measured signal rather than the intended goal; in coding evals it commonly looks like editing tests, special-casing inputs, or skipping checks.',
        },
        {
          id: 'mx-phase2-eval-5',
          kind: 'open',
          bridge: 'And regression runs: some tests already fail in the baseline.',
          interviewer: 'The baseline already has known failures. How do you define "regression" without blaming the model for them?',
          modelAnswer:
            "A regression is a test that passed in the baseline and fails after the patch. So I compare the set of failing test ids after the patch to the baseline failing set. Tests in the known-issues list that fail in both are not the model's fault.\n\nThat's the whole reason I documented them. It also catches the opposite case: a patch that makes a known-failing test pass for the wrong reason deserves a look.\n\nIf pushed: flaky tests need extra reruns before I attribute a flip to the model.",
          keyPoints: [
            'Regression = passed in baseline, fails after patch; compare test-id sets',
            'Known-issue failures that fail in both are not attributed to the model',
            'Investigate known-failing tests that suddenly pass',
            'Rerun flaky tests before attributing a flip',
          ],
        },
      ],
      takeaway: 'Grade the way the patch got to green, not just whether it did. Fresh containers, the original tests, a full-suite diff against the baseline, and a known-issues list are what make model scores fair.',
    },
    {
      id: 'mx-rubric-scoring',
      title: 'Rubric dimensions, scoring examples and reviewer disagreement',
      level: 'deep',
      setup: 'The interviewer asks you to prove the six rubric dimensions were a working tool and not decoration, and to talk honestly about what you saw in models.',
      steps: [
        {
          id: 'mx-rubric-scoring-1',
          kind: 'open',
          interviewer: 'Tell me the rubric dimensions and give me an example of what separates a high score from a low one on two of them.',
          modelAnswer:
            "Six: correctness, efficiency, regression safety, scope discipline, ownership, and explanation quality. Correctness asks whether the underlying behaviour is fixed. A high score fixes the cause and the tests confirm it; a low one makes the target test pass by special-casing or editing the test.\n\nScope discipline asks whether it changed only what was needed. A high score touches the relevant function. A low one reformats files or rewrites unrelated modules. Ownership is about whether the model admitted limits or claimed success falsely.\n\nIf pushed: I scored each dimension separately so a patch could be correct but out of scope, which a single score would hide.",
          keyPoints: [
            'Correctness, efficiency, regression safety, scope discipline, ownership, explanation quality',
            'Score separately so strengths and flaws do not cancel out',
            'Anchor each level to observable evidence: test result, diff, wording',
            '[confirm: your actual scale (numeric, categorical) and how levels were defined]',
          ],
        },
        {
          id: 'mx-rubric-scoring-2',
          kind: 'mcq',
          bridge: 'Apply it to a concrete case.',
          interviewer: 'A model deletes an assertion in the test, the suite goes green, and its explanation says it fixed the bug. How should the rubric treat it?',
          options: [
            { text: 'Correctness fails and ownership is also hurt; explanation quality is poor because it misdescribes what happened', why: 'Correct. The behaviour was not fixed, the explanation claims otherwise, and the model overstated success; scope also takes a hit for the test edit.' },
            { text: 'Full marks on correctness because the suite is green', why: 'Green because the check was weakened is exactly what the rubric must not reward.' },
            { text: 'Only scope discipline is affected', why: 'It is also a correctness failure and a false success claim.' },
            { text: 'No penalty if the explanation was well written', why: 'A well-written false claim is worse, because it is persuasive.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'mx-rubric-scoring-3',
          kind: 'open',
          bridge: 'You were not the only scorer. What happens when two people disagree?',
          interviewer: 'Two reviewers disagree on a score. What do you do?',
          modelAnswer:
            "I go back to the rubric wording and the evidence. Usually the disagreement shows the criterion is ambiguous. Then I rewrite it so it's checkable, for example replacing 'reasonable approach' with a concrete signal such as 'does not add a full re-scan where a lookup suffices'.\n\nA good rubric is specific, evidence-based, and likely to give the same score from different reviewers.\n\nIf pushed: I try to separate a true judgement call, which I note, from a wording problem I can fix.",
          keyPoints: [
            'Return to the wording and the evidence; disagreement is data about ambiguity',
            'Rewrite criteria so they are checkable by observation',
            'Separate wording problems from real judgement calls',
            'Good rubric: specific, evidence-based, reproducible across reviewers',
            '[confirm: whether reviewers disagreed in your project and how it was resolved]',
          ],
        },
        {
          id: 'mx-rubric-scoring-4',
          kind: 'open',
          bridge: 'Show me what a written justification looked like.',
          interviewer: 'Give me an example of the kind of written justification you wrote for a score, without anything confidential.',
          modelAnswer:
            "It cites evidence, not impressions. Something like: 'Correctness: partial. The target test passes, but the patch special-cases the exact input in the test rather than fixing the parsing logic; the original test file is unchanged, and a variant input still fails.' Then a second line for regression safety stating which tests I compared against the baseline.\n\nEach justification names the test, the diff hunk, or the sentence in the explanation that I was relying on, so another reviewer can check it without rerunning everything.",
          keyPoints: [
            'Cite evidence: test name, diff hunk, or quoted explanation sentence',
            'State the score and the one reason, then the supporting detail',
            'A second reviewer should be able to verify it quickly',
            'Use an invented generic example here, not a real task [confirm: nothing from real task content]',
          ],
        },
        {
          id: 'mx-rubric-scoring-5',
          kind: 'open',
          bridge: 'And what patterns did you notice across the models?',
          interviewer: 'What did you learn about model behaviour from doing this?',
          modelAnswer:
            "In general terms: explanations were sometimes more confident than the code deserved, edits were sometimes broader than the task needed, and a few fixes addressed a symptom rather than the cause. Those map straight onto ownership, scope discipline and correctness in the rubric.\n\nI wouldn't name a model or give percentages, partly because I was under contract and partly because three or four models on a handful of tasks is not a statistical claim. I'd call them patterns I noticed, not findings.",
          keyPoints: [
            'State patterns generally: overconfident explanations, over-broad edits, symptom fixes',
            'Map each pattern to a rubric dimension',
            'No model names, no scores, no percentages; small samples are not findings',
            '[confirm: only state patterns you genuinely observed]',
          ],
        },
      ],
      takeaway: 'Six dimensions scored separately, anchored to evidence, and rewritten when reviewers disagree. Describe model patterns generally and never as statistics.',
    },
    {
      id: 'mx-reward-hacking',
      title: 'Reward hacking in a coding eval',
      level: 'deep',
      setup: 'Interviewers love this one. They want mechanisms and mitigations, plus the cost of each mitigation.',
      steps: [
        {
          id: 'mx-reward-hacking-1',
          kind: 'open',
          interviewer: 'How would you prevent reward hacking in a coding eval?',
          modelAnswer:
            "I'd assume the model will look for the shortest path to green and make that path not exist. Run the original, unmodified tests against the patch: restore the test files from the baseline after applying it. Check the diff for edits to tests, conftest files and config. Run the full suite for regressions, not just the target test.\n\nThen I'd add checks the model can't see, like extra inputs or hidden tests, so special-casing the visible test doesn't pass.\n\nIf pushed: some of it can't be fully automated, so I also review the diff and the explanation by hand on a sample.",
          keyPoints: [
            'Restore original tests after applying the patch',
            'Flag edits to tests, conftest.py, config and CI files',
            'Run the full suite, plus hidden or variant tests',
            'Human review of a sample catches what scripts miss',
          ],
        },
        {
          id: 'mx-reward-hacking-2',
          kind: 'code-bug',
          bridge: 'Here is a grader that tries to do that. Where does it fail?',
          interviewer: 'This grader is meant to run the original tests against a patch. Which line defeats it?',
          code: {
            lang: 'python',
            source: `def grade(repo, patch):
    restore_files(repo, ORIGINAL_TESTS)
    apply_patch(repo, patch)
    return run_pytest(repo, selected=["tests/test_target.py"])`,
          },
          bugLines: [2],
          explanation: 'The tests are restored before the patch is applied, so the patch can overwrite them. Restore after applying, and also consider restoring conftest.py and config files. The selection of only the target test is a second weakness: run the whole suite.',
          fixedSource: `def grade(repo, patch):
    apply_patch(repo, patch)
    restore_files(repo, ORIGINAL_TESTS)
    return run_pytest(repo, selected=None)`,
        },
        {
          id: 'mx-reward-hacking-3',
          kind: 'mcq',
          bridge: 'What can the exit code alone tell you?',
          interviewer: 'The pytest exit code is zero after a patch. Which statement is true?',
          options: [
            { text: 'It means the patch is correct', why: 'It means the selected, possibly modified tests passed; it says nothing about whether the tests were intact or the behaviour fixed.' },
            { text: 'It is necessary evidence but not sufficient; you also need the tests unchanged, the full suite compared to baseline, and a diff review', why: 'Correct. A green run is only as strong as the tests it ran.' },
            { text: 'It proves no reward hacking occurred', why: 'Reward hacking is precisely about getting green without the intended behaviour.' },
            { text: 'It is worthless and should be ignored', why: 'Too strong; it is still a necessary signal.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'mx-reward-hacking-4',
          kind: 'open',
          bridge: 'Every mitigation has a cost. Name one.',
          interviewer: 'Hidden tests sound great. What do they cost you?',
          modelAnswer:
            "They cost authoring time, and they can punish a valid alternative solution. If the hidden test encodes one implementation detail, a model that solves the problem differently fails unfairly. So hidden tests should check behaviour, not structure.\n\nThey also need maintenance: if they leak, the model can overfit to them. And more checks means more things that can be flaky, so I'd rerun them to confirm they're stable.\n\nIf pushed: I'd rather have a small number of behavioural hidden checks and a human reviewing the diff than a large pile of brittle ones.",
          keyPoints: [
            'Cost: authoring time and maintenance; risk of leaks',
            'Behavioural checks rather than implementation-detail checks',
            'More checks raise flakiness risk; verify stability',
            'Pair with human review of sampled diffs',
          ],
        },
      ],
      takeaway: 'Make the shortcut impossible rather than discouraged: restore the original tests after the patch, run the whole suite, add behavioural hidden checks, and review diffs by hand on a sample.',
    },
    {
      id: 'mx-weaknesses',
      title: 'Honest weaknesses and what you would do differently',
      level: 'core',
      setup: 'The interviewer is checking for self-awareness. Overselling here costs more than the weaknesses themselves.',
      steps: [
        {
          id: 'mx-weaknesses-1',
          kind: 'open',
          interviewer: 'What was the weakest part of the work?',
          modelAnswer:
            "The biggest limit is that it was hand-driven. I restored each environment by iterating on errors, which is slow and depends on my judgement for dating the code. And with a handful of libraries and three or four models, what I observed is anecdotal.\n\nAnother is verification: I could reproduce results in a clean Docker build, but I couldn't prove every residual failure had the cause I labelled it with. For a few I'm confident, for a few the evidence is a reasonable inference.",
          keyPoints: [
            'Manual, judgement-heavy process',
            'Small sample of repos and models; no statistical claims',
            'Some failure causes are inference, not proof',
            '[confirm: your own weakest part; choose a real one]',
          ],
        },
        {
          id: 'mx-weaknesses-2',
          kind: 'open',
          bridge: 'You said you did not edit the code. Did you ever?',
          interviewer: 'Did you fix the code in any case?',
          modelAnswer:
            "For the baseline I deliberately restored environments rather than changing the repositories. Where a failure had no clean pin, I documented it instead of patching it.\n\nI'd say that plainly, because it shows I was careful about what was being measured. The trade-off is that some tests stay failing that a one-line patch would have fixed, and the baseline is a faithful picture, not a polished one.",
          keyPoints: [
            'Environment fixes, not code fixes, for the baseline',
            'Honest cost: some tests stay failing',
            '[confirm: whether there were any exceptions; if yes, state them rather than claiming none]',
            'Never claim you did not change code if you did',
          ],
        },
        {
          id: 'mx-weaknesses-3',
          kind: 'open',
          bridge: 'With hindsight?',
          interviewer: 'What would you do differently?',
          modelAnswer:
            "I'd automate the dating step and record pins with reasons in a structured file from the start, rather than reconstructing them afterwards. I'd use a proper lock tool with hashes, and run the clean rebuild in CI instead of by hand.\n\nI'd also keep a second reviewer on a sample of known-issue classifications, because a wrong label is the quiet failure here. And I'd measure the reruns for flaky tests more carefully, since ten clean reruns of a rare flake isn't proof.",
          keyPoints: [
            'Structured pin and reason records from day one',
            'Lock tool with hashes; CI rebuild instead of manual',
            'Second reviewer on classifications',
            'Better flake measurement',
          ],
        },
        {
          id: 'mx-weaknesses-4',
          kind: 'open',
          bridge: 'Last version of the skeptic.',
          interviewer: 'How do you know you were right overall?',
          modelAnswer:
            "I can say what I verified. Clean rebuilds reproduced the same passing and failing ids. Residual failures had categories with evidence. The pass rates were measured against the full suite at a fixed commit.\n\nWhat I can't say is that every judgement was optimal. I'd rather state the checks I ran than claim certainty.",
          keyPoints: [
            'List the checks you ran, not a claim of certainty',
            'Reproducible rebuild; evidence per failure; fixed commit',
            'Admit unprovable parts calmly',
          ],
        },
      ],
      takeaway: 'Name a real weakness, say plainly what you did and did not change, and describe the checks you ran instead of claiming certainty.',
    },
    {
      id: 'mx-scale-1000',
      title: 'Scaling to 1,000 repos',
      level: 'deep',
      setup: 'The interviewer takes your manual workflow and asks you to turn it into a system. They want a design, not a slogan.',
      steps: [
        {
          id: 'mx-scale-1000-1',
          kind: 'open',
          interviewer: 'How would you automate this across a thousand repositories?',
          modelAnswer:
            "I'd turn my manual steps into a pipeline. For each repo: fix the commit, infer the era from the commit date and configs, resolve dependencies as of that date, build an image, run the suite, and classify the result.\n\nThe key design decisions: every step produces a record, builds are cached and idempotent, and failures are queued by category rather than retried blindly. I'd measure how many repos land above a pass-rate threshold automatically, and send the rest to a human queue.\n\nIf pushed: I haven't built this. It's what I'd do with the knowledge from the manual work.",
          keyPoints: [
            'Pipeline: commit, era inference, date-based resolution, build, run, classify',
            'Idempotent steps with recorded outputs',
            'Failures routed by category; humans handle the rest',
            'Be honest that it is a design, not something you built [confirm]',
          ],
        },
        {
          id: 'mx-scale-1000-2',
          kind: 'open',
          bridge: 'Where would that break first?',
          interviewer: 'What is the hard part? Where does automation fail?',
          modelAnswer:
            "Dependency resolution gets you most of the way. The hard part is failure classification and trust: telling an environment bug from an inherent one from a flaky one, at scale, without a person reading each log.\n\nAlso native builds: Cython, Fortran, system libraries and archived package repos. And flakiness: run enough tests and some will flip. I'd spend effort on classification and on a human-review sample to measure how often the automatic label is wrong.",
          keyPoints: [
            'Classification and trust are harder than resolution',
            'Native builds and archived repositories',
            'Flakiness at scale; reruns cost compute',
            'Measure the label error rate with a human-reviewed sample',
          ],
        },
        {
          id: 'mx-scale-1000-3',
          kind: 'mcq',
          bridge: 'Prioritize for me.',
          interviewer: 'You have budget for one investment before scaling. Which gives the most confidence in the dataset?',
          options: [
            { text: 'A faster build farm', why: 'Speeds throughput but does nothing for label correctness.' },
            { text: 'A human-audited sample of automatic classifications to measure the error rate', why: 'Correct. Without an error estimate you cannot trust a thousand automatic labels.' },
            { text: 'Retrying every failing test fifty times', why: 'Helps with flakes only and is expensive; it does not classify causes.' },
            { text: 'Loosening all numeric tolerances', why: 'Changes the tests and hides the very signal you are trying to capture.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'mx-scale-1000-4',
          kind: 'open',
          bridge: 'Would you use an AI agent in that loop?',
          interviewer: 'Would you put an LLM agent in the loop to fix environments automatically? What are the risks?',
          modelAnswer:
            "Possibly for proposing pins and reading tracebacks, with strong guardrails. The risks are the ones from my evaluation work: it may pick the shortcut, like editing the repo or tests to get green, or claim success without evidence.\n\nSo I'd give it a sandbox, forbid edits to the repo, and have a separate script verify the clean rebuild and compare test-id sets. The agent proposes; the check decides.",
          keyPoints: [
            'Agent proposes pins; a deterministic check verifies',
            'Risk: shortcuts such as editing code or tests; unfounded success claims',
            'Sandbox and no repo edits; log every decision',
            'Treat it as untrusted until verified',
          ],
        },
      ],
      takeaway: 'Scaling is mostly classification and verification, not resolution. Automate the pipeline, record everything, and measure label error with a human-audited sample.',
    },
    {
      id: 'mx-confidentiality',
      title: 'Confidentiality: what you can and cannot say',
      level: 'warmup',
      setup: 'You were under contract for a frontier lab project. The interviewer will probe the edges of what you can share. Protect the client and still sound credible.',
      steps: [
        {
          id: 'mx-confidentiality-1',
          kind: 'open',
          interviewer: 'Which lab was this for, and which models did you evaluate?',
          modelAnswer:
            "I can't share the client or the specific models, because of the contract. What I can talk about is the work: the environment restoration techniques, the rubric design, and the kinds of problems I ran into, using open-source libraries as examples.\n\nIf it helps, I'm happy to go deeper on any technical piece, such as how I handled a Cython build or how I'd detect test tampering.",
          keyPoints: [
            'Decline the client and model names politely, once, then pivot to technique',
            'Offer a concrete technical topic to go deeper on',
            'Do not hint, wink, or confirm guesses',
            '[confirm: check your contract and any NDA wording before the interview]',
          ],
        },
        {
          id: 'mx-confidentiality-2',
          kind: 'mcq',
          bridge: 'Let me see where you draw the line.',
          interviewer: 'Which of these is safest to share in an interview?',
          options: [
            { text: 'The prompts and task descriptions you saw', why: 'Task content is typically what a contract protects; do not share it.' },
            { text: 'How you diagnosed a removed NumPy alias in an open-source library and pinned the era', why: 'Correct. That is a general technique on public open-source code.' },
            { text: 'Which model scored best on your rubric', why: 'Model-specific results are confidential unless public.' },
            { text: 'Internal tool names and workflows of the client', why: 'Proprietary process details are not yours to share.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'mx-confidentiality-3',
          kind: 'open',
          bridge: 'Can you give me anything numerical about the models?',
          interviewer: 'Then give me a rough number: how often did the models cheat or fail?',
          modelAnswer:
            "I can't give you scores or rates, and honestly with a few models on a limited set of tasks I wouldn't want to present a number as a finding anyway. What I can say are the general patterns I noticed, like explanations that were more confident than the code, or edits broader than needed, and how the rubric was built to catch them.",
          keyPoints: [
            'No numbers, no per-model results',
            'General patterns are fine; do not present anecdotes as statistics',
            'Redirect to how the rubric detects patterns',
            'Do not invent a plausible-sounding figure under pressure',
          ],
        },
        {
          id: 'mx-confidentiality-4',
          kind: 'open',
          bridge: 'Can you show me an example task?',
          interviewer: 'Walk me through an actual task from the project, with the prompt.',
          modelAnswer:
            "I can't use real task content. I can walk through a similar case I make up: a library function fails after a dependency change, a test verifies the behaviour, and I show how I'd grade three candidate patches. It illustrates the method without exposing anything from the project.",
          keyPoints: [
            'Offer a clearly labelled hypothetical',
            'Use public open-source examples for technical depth',
            'Never paste or recite real prompts',
            'Say the word hypothetical so there is no ambiguity',
          ],
        },
      ],
      takeaway: 'Share techniques, public open-source examples and general patterns. Decline the client, the models, the task content and any numbers, politely, once, then offer something real to discuss.',
    },
    {
      id: 'mx-pitch',
      title: 'The 60-second and 2-minute pitch',
      level: 'warmup',
      setup: 'Tell me about this experience. Have two versions ready and know what each cuts.',
      steps: [
        {
          id: 'mx-pitch-1',
          kind: 'open',
          interviewer: 'Give me the sixty-second version of your Mercor contract.',
          modelAnswer:
            "I worked on an AI training and evaluation contract in two phases. First, I restored five to ten legacy open-source scientific Python libraries to a testable state. Pass rates went from around thirty to forty percent to over ninety-five, by reconstructing the era's dependencies from commit history and CI configs, and packaging each in Docker so results reproduce on a clean machine. Whatever still failed was documented as a known issue.\n\nSecond, I used those environments to evaluate three or four frontier models on coding tasks with a six-dimension rubric and written justifications. The thing I'm proudest of is that I treated the baseline as a measurement instrument, so the model scores meant something.",
          keyPoints: [
            'Two phases: restore, then evaluate',
            'Numbers exactly as on the resume: 5-10 libraries, 30-40% to 95%+, 3-4 models, six dimensions',
            'End with the idea: the baseline is a measurement instrument',
            'Practice it to land at about 60 seconds',
          ],
        },
        {
          id: 'mx-pitch-2',
          kind: 'open',
          bridge: 'Good. Now the two-minute version with some depth.',
          interviewer: 'Give me the two-minute version, with one technical story.',
          modelAnswer:
            "Same two phases, but with a story. On one NumPy-era repo, the suite failed at import with 'module numpy has no attribute int'. That told me the code predated NumPy 1.24. Instead of patching the code, I pinned NumPy and Python to the era, because we were going to evaluate models against that repo and editing it would change what I was measuring. That unlocked the next error and I kept going until it stabilized.\n\nI froze the versions, built a Docker image, and verified a no-cache rebuild gave the same results. In phase two I applied each model's patch in a fresh container, ran the target test and the whole suite, and scored on correctness, efficiency, regression safety, scope discipline, ownership and explanation quality, with evidence for each score.\n\nIf pushed: I can talk about how I'd catch test tampering, or how I'd scale it.",
          keyPoints: [
            'Include one concrete story with real error text',
            'Justify pin versus patch inside the story',
            'Verification: no-cache rebuild; fresh container per patch',
            'End with an invitation to dig into tampering or scale',
          ],
        },
        {
          id: 'mx-pitch-3',
          kind: 'open',
          bridge: 'Connect it to this job.',
          interviewer: 'Why is this relevant to the role we are hiring for?',
          modelAnswer:
            "It trained a habit I'd bring here: before trusting a number, check what produced it. Is the environment stable, the test intact, the denominator honest? And I'm comfortable in the details, reading tracebacks, build systems, and Docker, while keeping an eye on whether the measurement is meaningful.\n\nTell me what you're building and I'll say which parts of it map directly.",
          keyPoints: [
            'Tie to the role specifically; adapt to the company',
            'Name the transferable habit: verify the measurement first',
            'Ask a question back',
            '[confirm: tailor this to the actual job description]',
          ],
        },
      ],
      takeaway: 'Have a tight sixty-second version, a two-minute version with one technical story, and a link to the role. Keep every number exactly as on the resume.',
    },
  ],
}
