# Source material: the user's Mercor experience (verbatim from the user, 2026-12-14)

## 1. Resume bullets with Docker merged in

AI Training & Evaluation Contractor, Mercor (frontier AI lab project) | 2025

- Restored 5-10 legacy open-source scientific Python libraries (NumPy/scikit-learn era) to a testable state, raising passing test rates from ~30-40% to 95%+ by reconstructing working dependency sets from commit history, CI configurations, and contributor discussions, then packaging each environment in Docker so results reproduce on a clean machine.
- Diagnosed failures by root cause (removed NumPy aliases, deprecated standard-library imports, old Cython extension builds, pytest version incompatibilities, CPU/BLAS-specific behavior) and documented each residual failure as a known issue, creating a trustworthy baseline for evaluation.
- Evaluated 3-4 frontier LLMs on coding tasks inside these environments using multi-dimensional rubrics (correctness, efficiency, regression safety, scope discipline, ownership, explanation quality), with written justifications for every score.

## 2. Ten issues the user may have hit
| # | Symptom | Cause | Typical fix |
|1| AttributeError: module 'numpy' has no attribute 'int' (or float, bool, object) | Aliases deprecated in NumPy 1.20, removed in 1.24 | Pin NumPy below 1.24 (or replace with int/np.int64 in code) |
|2| ImportError: cannot import name 'Mapping' from 'collections' | ABC aliases removed in Python 3.10 | Use Python 3.9 or older, or import from collections.abc |
|3| Build fails compiling .pyx files, or Cython errors on old code | Cython 3.0 changed defaults; old generated C is incompatible with new CPython | Pin Cython to the era's version (e.g. 0.29.x), rebuild extensions in place |
|4| ModuleNotFoundError: distutils or setup.py errors | distutils removed in Python 3.12; new setuptools dropped old features | Use older Python and an older setuptools |
|5| pytest.warns(None) errors, nose-style setup() methods ignored, fixture errors | pytest 7/8 removed or changed deprecated features | Pin pytest to the compatible major version |
|6| ImportError: cannot import name 'comb' from 'scipy.misc' or similar | SciPy removed functions over time | Pin the SciPy version of the era |
|7| from sklearn.externals import joblib fails; load_boston missing | Removed in later scikit-learn releases | Pin scikit-learn, or install joblib separately |
|8| Tests fail with tiny numeric differences | MKL vs OpenBLAS, different CPU instruction sets, tolerance limits | Match the BLAS backend, or document as a known issue |
|9| Illegal instruction, or no package for your architecture | Old Conda builds assume x86 AVX; ARM machines lack old wheels | Build linux/amd64 Docker images, use the era's Conda channel |
|10| Tests need to download data, or matplotlib crashes in Docker | Network dependency; no display for plotting | Document network tests as known issues; set MPLBACKEND=Agg |

Others the user could mention if they fit: flaky tests from random seeds or test ordering, apt-get failing on old Debian base images whose repositories were archived, and pip refusing old packages with unusual version strings.

## 3. Interview walkthroughs (the user's own drafted answers)
Q: Give me an example of an issue you resolved.
"On one older NumPy-era repo, the whole suite failed at import with module 'numpy' has no attribute 'int'. That told me the code predated NumPy 1.24. Instead of patching the code, I pinned NumPy to a version from before the removal, plus the Python version of that period. That unlocked the next error, and I kept going until the baseline stabilized."

Q: Why not just edit the code?
"The goal was a faithful baseline of the repo as it existed, because later we evaluated models against it. Editing the repo would mean changing what we were measuring. Pinning the environment preserves it."

Q: Tell me about a build problem.
"One library had Cython extensions that wouldn't compile with a modern Cython. I checked the repo's history and CI config for the Cython version they used, pinned it, rebuilt in place, and the extension tests started running."

Q: pytest issues?
"A newer pytest broke some old tests, for example ones relying on removed behavior like pytest.warns(None). Pinning the pytest version from the project's CI config fixed it, and I recorded that version in the lockfile."

Q: Conda and CPU issues?
"Some environments behaved differently across machines. Numerical results shifted slightly depending on the BLAS backend and CPU. I aligned the backend in the Docker image, and for the few that still differed within tolerance, I documented them as known issues instead of loosening the tests."

Q: How did you handle remaining failures?
"I categorized each one: network-dependent, removed APIs with no clean fix, or numeric tolerance. Each got a written note, so anyone using the baseline knew what to trust."

## 4. Phase 1 workflow (environment restoration)
1. Select the repo and commit. Fix the exact commit you're testing so results are comparable.
2. Run the suite as-is. Save the full log, then categorize errors (import errors, build errors, assertion failures, collection errors).
3. Date the codebase. Check the commit date, the last release, setup.py / requirements.txt / environment.yml, tox.ini, .travis.yml, appveyor.yml. These show the Python and library versions the authors used.
4. Choose the interpreter version that matches the era.
5. Create a clean environment (venv or Conda), install era-appropriate pins, and prefer binary wheels so builds don't fail on compilers.
6. Iterate. Fix the first error, rerun, repeat. Record each pin and why you chose it.
7. Triage the leftovers. Classify each failing test: environment issue (fix), inherent issue (document), or flaky (rerun it several times to confirm).
8. Freeze. Export exact versions (pip freeze or conda env export).
9. Dockerize. Write a Dockerfile with the pinned Python base image, system packages, and install steps.
10. Verify on a clean build. docker build --no-cache, run the suite, confirm the same results.
11. Document. Pass/fail summary plus a known-issues list with causes.

## 5. Phase 2 workflow (model evaluation)
1. Understand the task. Read the issue or prompt, check whether it's unambiguous, and identify which tests verify it.
2. Confirm the baseline in the Docker environment before any model touches the code.
3. Run each model (3-4) on the identical task with the same starting repo, collecting each output.
4. Apply each patch in a fresh container so one model's changes never leak into another's.
5. Run the tests. Check the target test and the full suite for regressions.
6. Score with the rubric: Correctness (does it fix the problem?); Regression safety (did previously passing tests keep passing?); Efficiency (was the approach reasonable or wasteful?); Scope discipline (did it change only what was needed?); Ownership (did it acknowledge uncertainty and limits, or claim success falsely?); Explanation quality (does the explanation match what the code does?).
7. Write justifications that cite evidence, such as the failing test or the diff.
8. Compare models and note patterns across them.
9. Flag task issues (ambiguous prompt, flaky test, unreliable rubric) and suggest fixes.

## 6. Three deep scenarios with follow-ups
Scenario A: "The whole suite fails at import. What do you do?"
Answer: Read the first traceback. If it's np.int, the code predates NumPy 1.24. Check CI configs and dates to choose versions, pin NumPy and Python, rerun. Each fix reveals the next layer.
Follow-ups:
- "Why pin instead of patching the code?" Patching changes what you're measuring. Pinning recreates the original conditions.
- "How do you know the versions are right?" Cross-check the CI config, release dates against the commit date, and whether the suite passes more.
- "What if CI config is missing or outdated?" Use the commit date to pick versions released before it, check changelogs, and bisect versions if needed.
- "What if two libraries conflict?" Find the constraint the older one needs, pin both accordingly, and test the combination.

Scenario B: "Results differ between machines."
Answer: Suspect hardware or backend: BLAS library, CPU instruction sets, or floating-point tolerance. Isolate it by running the same Docker image on two machines. If results match, the problem was the host. If not, compare BLAS backends and thread settings.
Follow-ups:
- "How do you tell a real bug from tolerance noise?" Check the size of the difference against the test's tolerance and whether the algorithm is numerically sensitive.
- "Would you loosen the tolerance?" Not by default, since that changes the test. Document it, and only change tolerance if the project's maintainers did.
- "How does this affect model evaluation?" An unstable baseline makes the comparison meaningless, because you can't tell a model failure from an environment failure.
- "How would you prevent it?" Pin the BLAS backend, fix thread counts, and standardize on one Docker image.

Scenario C: "A model makes the failing test pass. Is it a good answer?"
Answer: Not necessarily. I check how it got there. Did it fix the code, or edit or skip the test? Did it break other tests? Did it change unrelated files? A model that special-cases the test passes the check and fails the intent.
Follow-ups:
- "How do you score that on your rubric?" Correctness fails if the underlying behavior isn't fixed, and scope discipline takes a hit for unrelated edits.
- "How would you catch test tampering systematically?" Diff the test files and run the original, unmodified tests against the patch.
- "Two reviewers disagree on a score. What do you do?" Return to the rubric wording, check whether the criterion is ambiguous, and rewrite it so it's checkable.
- "What makes a good rubric?" Criteria that are specific, evidence-based, and likely to produce the same score from different reviewers.
- "What did you learn about model behavior?" Name patterns you genuinely noticed, in general terms, such as overconfident explanations, over-broad edits, or fixing symptoms instead of causes.
