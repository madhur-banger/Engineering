import type { Guide } from '../guide-schema'

type Block = Guide['sections'][number]['blocks'][number]
type Tone = 'example' | 'practice' | 'warning' | 'note'
type Lang = 'python' | 'bash' | 'yaml' | 'dockerfile' | 'text' | 'toml' | 'json'

const p = (text: string): Block => ({ type: 'p', text })
const list = (items: string[], ordered = false): Block => ({ type: 'list', ordered, items })
const code = (lang: Lang, caption: string, source: string): Block => ({ type: 'code', lang, caption, source: source.replace(/^\n/, '').replace(/\n$/, '') })
const callout = (tone: Tone, title: string, text: string): Block => ({ type: 'callout', tone, title, text })
const table = (caption: string, head: string[], rows: string[][]): Block => ({ type: 'table', caption, head, rows })
const terms = (items: [string, string][]): Block => ({ type: 'terms', items: items.map(([term, meaning]) => ({ term, meaning })) })

export const guide: Guide = {
  slug: 'interview-mercor',
  intro:
    "This is the architecture of your Mercor contract written as a pipeline. There is no repository of yours to read, because the work happened inside a client's existing harness, so 'which file did what' becomes 'which artifact or stage did what'. The page is deliberately split in two. The confirmed group is only what you told me in tasks/mercor-notes-true.md: 15 real open-source Python repositories, each pinned at historical commits (20 to 30 per repository) as SWE-bench-style task instances with a JSON spec; you filled in the dependencies and made each instance run deterministically in a clean container; 90 to 95 percent coverage of the repo's existing suite; a Docker workflow; no editing of source or tests; work inside an existing verification harness; use of an AI coding assistant in your own debugging; and a phase-two rubric comparison of Grok 4 (and versions) against Claude and OpenAI models on correctness, readability and completeness. The second group is how this kind of work is typically done in the field: repeated-run verification, no-cache rebuilds, known-issues lists, patch application in fresh containers, FAIL_TO_PASS and PASS_TO_PASS in phase two, and so on. That group is coaching, not your experience, and every item in it is labelled 'typical practice, confirm' where it appears. Code snippets are illustrative or condensed from your notes; none is a real file from your task, and each caption says which. Anything only you can supply is in a callout starting 'Confirm:'.",
  readingMinutes: 75,
  sections: [
    {
      id: 'spoken-overview',
      title: '1. The 60-second and 3-minute overview, in words you can say',
      blocks: [
        p("Both scripts use only confirmed facts, so you can say them as they are. They name the lab and the models, which your notes allow, but read the contract caveat in section 14 before you do that in a real interview."),
        callout('example', 'The 60-second version', "I worked as a contractor through Mercor on a project for xAI's Grok models. First, I built reproducible test environments for 15 real open-source Python repositories, each pinned at a historical commit, 20 to 30 commits per repository, set up the way SWE-bench does it. The test result is the reward signal for a coding model, so a wrong environment means a noisy signal. My job was to rebuild the old world the code was written in inside a modern container until the repo's own test suite ran deterministically. I never edited source or tests, and I got to 90 to 95 percent coverage of the existing suite. Second, I did structured rubric comparisons of code from Grok 4 and its versions against Claude and OpenAI models, on correctness, readability and completeness, which fed capability reporting."),
        list([
          "Beat one, the framing: the code is frozen in time but the ecosystem is not, so the job is to rebuild the exact 2020 world inside a 2024 container so the results mean what they are supposed to mean.",
          "Beat two, the unit of work: a task instance, a JSON spec with repo, base commit, setup commands, test command and a dependencies field. You filled in the dependencies and made it work in a clean container.",
          "Beat three, the discipline: never edit source or tests; when a failure is real or comes from a sandbox limit, leave it and move on.",
          "Beat four, the result: 90 to 95 percent coverage of the existing suite once the environment was verified (say which measure, see section 10).",
          "Beat five, phase two: a rubric comparison of Grok 4 and versions against Claude and OpenAI models, feeding capability reporting.",
        ]),
        callout('note', 'Confirm: details to fill before you tell these stories', "Confirm: which of the 15 repositories each story happened in beyond those named in your chats (devpi, XiaomiGateway3, elastic/curator, jina-ai/dev-gpt, a Telegram tracking bot). Confirm: whether you helped label FAIL_TO_PASS and PASS_TO_PASS or only built environments. Confirm: whether you chose the tasks or were assigned them. Confirm: whether you had any role in training the models; your notes say you did evaluations, so keep to that unless you know more."),
        callout('practice', 'Lead with your own sentence', "'The code is frozen in time but the ecosystem is not.' It sets up every later technical answer: era reconstruction, pins, drift, why not to edit the code. Say what the work was for (a trustworthy reward signal) before any tool name."),
      ],
    },
    {
      id: 'system-map',
      title: '2. System map: what is confirmed, what is typical practice, and how the stages flow',
      blocks: [
        p("The pipeline is a sequence of stages that each leave an artifact. Nothing here is a service you deployed. The stages ran inside a client harness (build, lint, test, pass or fail) that you worked within; you have not said you built it, so do not imply it. Each row below carries a status so you never present coaching as memory."),
        table('Two groups. Status is Confirmed (in tasks/mercor-notes-true.md) or Typical (how such work is usually done; confirm before presenting it as yours).', ['Stage', 'What happens', 'Status'], [
          ['Select', 'Repository and historical commit fixed as the base commit of a task instance', 'Confirmed that instances were SWE-bench style; who chose them is unconfirmed'],
          ['Date the code', 'Read commit dates, CI configs and requirements to find the era', 'Typical (consistent with your conda/pip skills; confirm per repo)'],
          ['Build the environment', 'Era interpreter and pinned packages so the existing suite runs in a clean container', 'Confirmed: you filled the dependencies field and made it deterministic'],
          ['Triage failures', 'Separate real failures, environment failures and sandbox limits', 'Confirmed in outline (check_type() real failure, missing pytest-mock environment, network and Docker-in-Docker skipped)'],
          ['Measure', '90 to 95 percent coverage of the existing suite once verified', 'Confirmed number; measurement method unconfirmed'],
          ['Verify repeatability', 'Rebuild from scratch, run more than once, compare pass-sets', 'Typical; confirm'],
          ['Known-issues list', 'Written record of failures left in place, with causes', 'Typical; confirm'],
          ['Dockerfile as a deliverable', 'A built image or recipe handed to the harness', 'Typical; your notes confirm Docker work, not what the deliverable was'],
          ['Phase 2 comparison', 'Rubric scoring of Grok 4 (and versions) vs Claude and OpenAI model code', 'Confirmed: correctness, readability, completeness; fed capability reporting'],
          ['Patch application in fresh containers, FAIL_TO_PASS and PASS_TO_PASS checks', 'How model patches are usually judged in SWE-bench style work', 'Typical; confirm'],
        ]),
        code('text', 'Data flow. Illustrative diagram drawn for this guide. Solid steps are from your notes; steps marked (typical) are common practice to confirm.', `
 15 open-source Python repos, 20-30 historical commits each
        |
        v
 SWE-bench-style task instance (JSON spec)
   repo, base_commit, setup_environment_cmds, setup_repo_cmds,
   test_cmds, test_files, dependencies   <-- the part you fill in
        |
        v
 clean container: era reconstruction, pins, existing suite runs
        |        triage: real failure | env failure | sandbox limit
        v
 existing suite runs deterministically; 90-95% coverage
        |        (typical) rebuild from scratch, repeat runs, compare
        v
 test results = reward / eval signal
        |
        +--> phase 2: rubric comparison of model-generated code
              Grok 4 (+ versions) vs Claude, OpenAI models
              correctness, readability, completeness
              --> capability reporting
              (typical) patch applied in a fresh container per model
`),
        p("The arrow that carries the argument is the one into the reward signal. Everything before it exists to make that arrow trustworthy, and the model comparison afterwards is only as good as it."),
        callout('practice', 'Say the denominator', "300 to 450 environments is computed as 15 repositories times 20 to 30 commits. Say 'several hundred'. You do not have a precise total, and you have not said every commit became a finished environment."),
      ],
    },
    {
      id: 'swe-bench-anatomy',
      title: '3. SWE-bench anatomy, and why the environment is the reward signal',
      blocks: [
        p("SWE-bench is a public benchmark: each task is a real issue from a real repository, a model produces a patch, and success is decided by running the repository's tests. The field names below are the public ones; your own spec had the fields listed in your notes."),
        terms([
          ['base_commit', 'The exact commit the model starts from, before the reference fix. Fixing it makes runs comparable, and it is why you needed the historical era.'],
          ['FAIL_TO_PASS', 'Tests that fail on the base commit and pass once the reference fix is applied. They demonstrate the issue; a model patch has to turn them green.'],
          ['PASS_TO_PASS', 'Tests that pass before and after the reference fix. A model patch must keep them green; they catch regressions and collateral damage.'],
          ['Task instance', 'One benchmark item: repo, base commit, test lists and the commands to build and run it.'],
          ['Reward signal', 'The number a training or evaluation process uses to say a model did well. For coding it is typically that the target tests pass and nothing else broke.'],
          ['Era reconstruction', 'Rebuilding the library and interpreter versions that existed when the commit was written, so tests exercise the code as its authors saw it.'],
        ]),
        code('json', 'Illustrative task spec, condensed from the field names in your notes. Values are made up to show the shape; this is not a real spec from your task.', `
{
  "repo": "example-org/example-lib",
  "base_commit": "<sha of the historical commit>",
  "setup_environment_cmds": ["conda create -n testbed python=3.8 -y"],
  "setup_repo_cmds": ["pip install --no-deps -e ."],
  "test_cmds": ["pytest -vrA --continue-on-collection-errors"],
  "test_files": ["tests/"],
  "dependencies": "<the part you fill in: pinned packages for this era>"
}
`),
        p("Why the environment is the reward signal. A test result has two causes: the patch and the environment. If the environment is wrong, a correct patch can fail and an incorrect one can pass. Training on that signal teaches the wrong thing, and evaluating with it measures the environment rather than the model. That is why your work sits upstream of everything else: it sets the noise floor."),
        callout('example', 'Same patch, different environments (hypothetical)', "A correct patch fixes a function in a repo that uses np.int. In a modern container with NumPy 1.24 or later, a use of np.int at module level makes the import itself fail and every test in that module errors, so the correct patch scores zero. If np.int sits inside a function, only the tests that reach it fail. Both are environment-driven false failures. The opposite error, a false pass, is usually a different mechanism: for example a test that calls pytest.importorskip on a missing optional dependency is skipped, and a harness that counts skips as non-failures shows green. Numbers and cases are invented to show the mechanism."),
        callout('note', 'Confirm: who chose FAIL_TO_PASS and PASS_TO_PASS', "Your notes say you filled the dependencies field and made the instance work deterministically; they do not say who chose the two test lists. If the lists were given, say you checked they behaved as labelled in your environment. If you labelled them, say how. Do not claim the second until you are sure."),
        p("What this does not claim: you made environments in which the signal is trustworthy. You did not decide which model is better, and the 75 percent benchmark line on your resume is not something you can attribute to your work (section 14)."),
      ],
    },
    {
      id: 'technology-inventory',
      title: '4. Technology inventory: what you used, why, and the alternative',
      blocks: [
        p("Versions are not listed: each repo had its own era, and your notes name no fixed stack. Where a tool is confirmed, the table says so; where it is the usual tool for the job but your notes do not name it, it says that instead."),
        table('Technology inventory. Status shows whether your notes confirm it.', ['Technology', 'Role', 'Why', 'Alternative', 'Status'], [
          ['Python (era interpreter)', 'Interpreter the repo last worked on', 'Removed standard-library names and C-API changes break old code on new Python', 'Patch the code (rejected, changes what is measured)', 'Confirmed as the 2020 world in a 2024 container'],
          ['Docker', 'Clean, repeatable container', 'Proves it works on a clean machine', 'Bare virtualenv (not reproducible)', 'Confirmed: Docker debugging, docker exec failures, rebuilding corrupted conda envs'],
          ['conda', 'Era interpreter and native libs', 'Pins Python and binary libraries together', 'venv plus system packages', 'Confirmed (conda/pip resolution)'],
          ['pip', 'Exact Python pins, extra index URLs', 'Packages conda lacks, CPU torch index', 'conda-only', 'Confirmed'],
          ['pip install -e .', 'Editable install of the repo under test', 'Makes the package importable from tests', 'PYTHONPATH', 'Confirmed as a skill area'],
          ['pytest', 'Test runner; source of the reward signal', 'The repos already use it', 'unittest or nose (repo dependent)', 'Confirmed (collection flags, plugins, fixtures)'],
          ['pytest-mock, pytest-xdist', 'Plugins tests may require', 'Missing plugin shows as fixture error', 'Skip those tests', 'Confirmed as things found missing'],
          ['Coverage tool', 'Produces the 90-95 percent number', 'Measures how much code the suite runs', 'Counting passing tests only', 'Number confirmed; tool and mode unconfirmed (coverage.py or pytest-cov are the usual choices)'],
          ['PyTorch CPU build', 'ML dependency without CUDA libraries', 'Default wheel pulls 2-3 GB of CUDA libs', 'Default wheel', 'Confirmed: torch==X+cpu with --extra-index-url'],
          ['SWE-bench-style JSON spec', 'The task instance format', 'The harness consumes it', 'Ad-hoc scripts', 'Confirmed field names'],
          ['Grok 4 and versions, Claude, OpenAI models', 'Models compared in phase 2', 'Client lab benchmarking', '-', 'Confirmed (Grok 4 main model)'],
          ['An AI coding assistant', 'Used in your own debugging workflow', 'Speed in reading failures', '-', 'Confirmed that you used one; which tool and for what is yours to supply'],
        ]),
        callout('warning', 'Do not invent a stack', "If asked which Python version, describe the method (the one the repo's CI used at the time, from release dates and config files) and name a version only for a repo where you remember it. 'Per repo, from the era' is a complete answer."),
      ],
    },
    {
      id: 'artifact-map',
      title: '5. Artifact map: which artifact did what',
      blocks: [
        p("This replaces the usual file map. Names are generic placeholders, not real paths from your task. The first four rows are confirmed by your notes; the rest are typical artifacts of this kind of work."),
        table('Artifacts and their jobs.', ['Artifact', 'Responsibility', 'Key content', 'Status'], [
          ['Task spec JSON', 'Defines the instance for the harness', 'repo, base_commit, setup_environment_cmds, setup_repo_cmds, test_cmds, test_files, dependencies', 'Confirmed'],
          ['dependencies field', 'The era pins; the part you wrote', 'Pinned packages, extra index URLs', 'Confirmed'],
          ['Test command', 'Runs the existing suite deterministically', 'pytest flags such as --continue-on-collection-errors, --collect-only, --maxfail=1, --tb=short', 'Confirmed flags'],
          ['Existing test suite', 'The thing measured; never edited', 'The repo tests at the base commit', 'Confirmed'],
          ['Known-issues list', 'Record of failures left in place', 'Test id, category, evidence', 'Typical; confirm'],
          ['Dockerfile or image', 'Repeatable build from a base image', 'Base image, system packages, env, pins', 'Typical; confirm what was delivered'],
          ['Verification record', 'Proof of repeatability', 'Compared pass-sets, coverage output', 'Typical; confirm'],
          ['Rubric sheet', 'Structured scoring of model code', 'Dimensions, scores', 'Confirmed rubric dimensions; sheet format unconfirmed'],
          ['Patch file', 'The model-generated change evaluated', 'A diff applied in a clean container', 'Typical; confirm'],
        ]),
        code('text', 'Illustrative layout of one instance inside a container. A generic arrangement drawn for this guide, not a real directory from your task.', `
/testbed/                  repo at base_commit (never edited)
/testbed/tests/            existing suite (never edited)
/opt/conda/envs/testbed/   era environment (what you build)
/work/spec.json            task spec
/work/known_issues.md      documented failures (typical practice)
/work/run_logs/            pytest output per run (typical practice)
`),
        p("The invariant behind all of it: the two top directories are read-only in spirit. You change the environment, which sits next to them, never them."),
      ],
    },
    {
      id: 'flow-era',
      title: '6. Flow one: era reconstruction from the first traceback to a stable baseline',
      blocks: [
        p("The method is a loop: run the suite, read the first error, decide what era it implies, change the environment, run again. Each fix reveals the next layer. The loop is the standard way to do this work; your confirmed stories (below) are instances of it."),
        list([
          "Fix the base commit and run the suite as it stands. Save the log.",
          "Sort errors by category: import, build, collection, assertion. Each points to a different cause.",
          "Date the code from commit dates, setup.py or pyproject, requirements files, tox.ini and CI configs.",
          "Choose the interpreter first; library versions have support windows that limit the pins.",
          "Pin the library named by the error, rerun, repeat until the remaining failures are not environment problems.",
        ], true),
        code('bash', 'Illustrative triage commands, condensed from the flags in your notes (--collect-only, --maxfail=1, --tb=short, --continue-on-collection-errors). Not a log from your task.', `
mkdir -p run_logs

# Do the tests even import and collect
pytest --collect-only -q 2>&1 | tail -n 15

# Stop at the first real failure, short traceback
pytest --maxfail=1 --tb=short -q

# Keep going past files that cannot be collected
pytest -vrA --continue-on-collection-errors 2>&1 | tee run_logs/run_01.txt

# Date the code
git log -1 --format=%cd
ls tox.ini .travis.yml appveyor.yml setup.cfg pyproject.toml 2>/dev/null
`),
        callout('example', 'Your confirmed cases, as patterns', "jina-ai/dev-gpt: openai.error was removed in openai 1.0, so the code needs openai==0.27.8; a removed name fixed by an era pin, with no code edit. The Telegram tracking bot (rastreio): check_type() returned a class rather than a module, a real failure at that commit, while a missing pytest-mock was an environment failure. The same symptom, tests fail, got two different responses. The exact test names are not recorded, so tell them as a pair of cases."),
        p("The stopping condition is not 'all tests pass'. It is that every remaining failure has a reason you can write down. Some repos will not go fully green at their commit because the code was already broken then, or needs a network."),
        callout('practice', 'Use the commit date as a tie-breaker', "When CI config is missing or stale, pick versions released before the commit date and see whether the suite passes more with them. When two libraries conflict, find the constraint the older one needs and pin both. This is a general method; present it as one, not as a memory of a repo."),
      ],
    },
    {
      id: 'flow-pinning',
      title: '7. Flow two: conda, pip and torch-CPU pinning',
      blocks: [
        p("Pinning makes the era concrete. Confirmed from your notes: conda and pip resolution is a real skill area, a default torch install pulls 2 to 3 GB of CUDA libraries, and the fix is a CPU build pinned as torch==X+cpu with --extra-index-url."),
        table('Where pins come from, in priority order. Standard practice, condensed; not a record of what you did per repo.', ['Source', 'What it tells you', 'Reliability'], [
          ['CI config (.travis.yml, tox.ini, Actions)', 'Python versions the authors tested on', 'High if it matches the commit date'],
          ['requirements.txt or install_requires at the commit', 'Direct dependencies, sometimes bounds', 'Medium: bounds are often loose'],
          ['Release dates vs commit date', 'Which versions could exist then', 'High, objective'],
          ['First traceback of the failing run', 'The specific API that disappeared', 'High for that package'],
        ]),
        code('bash', 'Illustrative commands. The torch CPU line follows your notes (X is a placeholder); the rest shows the shape of a recipe and is not from your task.', `
conda create -n testbed python=3.8 -y
conda activate testbed

# Pip still resolves any dependency not named in the file. To keep transitive
# packages from drifting, install against a full freeze or a constraints file.
pip install -r requirements.era.txt -c constraints.era.txt

# CPU-only torch: the default wheel can pull 2-3 GB of CUDA libraries
pip install "torch==X+cpu" --extra-index-url https://download.pytorch.org/whl/cpu

# Final layer: the repo itself, without letting pip re-resolve anything
pip install --no-deps -e .

pip freeze > requirements.frozen.txt
`),
        p("Why both conda and pip: conda supplies the interpreter and native libraries together, which matters when a wheel for the old interpreter does not exist; pip supplies exact packages, including from extra indexes. Mixing them is a known source of subtle breakage, so keep the order fixed and write it down. A requirements file that pins only top-level packages is not a pin of the environment. The freeze captured after a working run is the artifact that can be rebuilt, and a constraints file made from it pins the transitive packages."),
        callout('warning', 'The torch trap', "The default PyTorch install can pull 2 to 3 GB of CUDA libraries, which is wasteful and can fail in a sandbox with no GPU and limited disk. If the repo's tests assume a GPU you cannot have, that is a sandbox limit (section 9), not an environment bug."),
        callout('practice', 'Write the reason next to every pin', "'numpy<1.24: np.int removed in 1.24, error at import.' A pin with no reason is a guess the next reader cannot check, and the reason is also your interview answer."),
      ],
    },
    {
      id: 'flow-packaging',
      title: '8. Flow three: packaging, imports and pytest internals',
      blocks: [
        p("Many failures that look like code bugs are packaging or collection problems. Check in order: can Python import the package, can pytest collect the tests, and only then do tests pass. The first three rows come from your notes."),
        table('Packaging and import issues, with the mechanism.', ['Symptom', 'Mechanism', 'Response'], [
          ['pip install -e . fails or installs nothing useful', 'With no setup.py or pyproject.toml pip stops with an error that the directory does not appear to be a Python project, so the package never gets installed', 'Find how the repo is meant to be used; as a bridge set PYTHONPATH and record that you did'],
          ['PYTHONPATH vs an install', 'PYTHONPATH makes a directory importable without metadata, entry points or compiled artifacts', 'Prefer an install; use PYTHONPATH only when there is no packaging'],
          ['Namespace package confusion', 'A directory without __init__.py can be a namespace package, which changes imports and discovery', 'Check for a missing __init__.py before blaming the code'],
          ['Collection errors', 'pytest could not import a test module: missing plugin, dependency or removed API', 'Use --continue-on-collection-errors to see the rest, then trace each cause'],
          ['Fixture not found', 'A plugin such as pytest-mock is not installed', 'Install the plugin at the era version'],
          ['Coverage threshold failure', 'A config with a fail-under setting fails a run below a number', 'Read the config and note it; do not edit it'],
        ]),
        code('bash', 'Illustrative import-layer checks. Generic commands; the order is the standard one.', `
python -c "import example_pkg; print(example_pkg.__file__)"
pip show example-lib
pip list | grep -i -E "pytest|mock|xdist|cov"
pytest --collect-only -q 2>&1 | head -n 30
`),
        p("Four pytest internals to say in a sentence each. Collection imports every test module before any test runs, so an import problem appears as a collection error, not a failing test. rootdir and conftest.py files decide configuration and fixtures, and the default import mode puts test directories on sys.path, which is why a missing __init__.py can change what imports. Fixtures come from conftest.py and plugins, so a missing plugin looks like a missing fixture. Config in pytest.ini, tox.ini or setup.cfg can change behaviour, for example by turning warnings into errors, so read it before changing flags."),
        callout('note', 'Confirm: the devpi collection failure', "Your notes record a collection failure in devpi but not its root cause. If you cannot remember it, use the generic form: a collection error, so you used --continue-on-collection-errors to see the rest and traced each one to a missing dependency or a removed API."),
      ],
    },
    {
      id: 'flow-isolation-sandbox',
      title: '9. Flow four: test isolation, sandbox limits, and never editing source or tests',
      blocks: [
        p("Three disciplines sit together. Tests must not influence each other, the sandbox has limits you respect rather than fight, and you do not change what is measured. Your notes confirm all three: test isolation as a skill, no Docker-in-Docker and no network (skip, do not chase), and never editing source or tests."),
        table('Situations and responses. The first three rows are confirmed; the rest are standard practice.', ['Situation', 'You do', 'You do not'], [
          ['Test needs the network', 'Exclude it at the command level and document it', 'Chase a way to get network in'],
          ['Test needs Docker-in-Docker', 'Document as a sandbox limit', 'Run Docker inside the container'],
          ['A fix would be a one-line source change', 'Find the era pin that makes it unnecessary', 'Edit source or tests'],
          ['A test passes alone and fails in the suite (or the reverse)', 'Run it alone, then with its neighbours; look for shared state and files', 'Reorder or edit tests to hide it'],
          ['A test needs a GPU', 'Use a CPU build where the repo allows; otherwise document', 'Install CUDA stacks'],
          ['A test is flaky', 'Rerun several times to classify, then document', 'Delete it or add retries to the test code'],
        ]),
        code('bash', 'Illustrative isolation checks. -p no:randomly applies only if pytest-randomly is installed; -n needs pytest-xdist installed in the era environment. Not a log from your task.', `
# Alone, then module, then whole suite
pytest "tests/test_example.py::test_thing" -q
pytest tests/test_example.py -q
pytest -q

# Order dependence: with pytest-randomly installed, compare fixed and shuffled order
pytest -q -p no:randomly
pytest -q -p randomly --randomly-seed=1234

# Parallelism changes shared-state behaviour (needs pytest-xdist)
pytest -q -n 4
`),
        p("The no-edit rule has a precise reason. The test results are the measurement. Change the source and you measure a different program; change a test and you change what passing means. If you must exclude a test, do it in the test command or the spec's test list, where it is visible and reversible, never inside the test source."),
        callout('practice', 'Skip, do not chase', "For a network or Docker-in-Docker test, exclude it, write down that you did and why, and move on. The point you can make is that you can tell a real limit from a puzzle worth solving."),
      ],
    },
    {
      id: 'flow-verify-coverage',
      title: '10. Flow five: Docker reproducibility checks and coverage measurement',
      blocks: [
        p("Confirmed: you debugged Docker (docker exec failures, rebuilding corrupted conda environments) and the environments had to work in a clean container. The detailed checks below, no-cache rebuild, repeated runs and comparing pass-sets, are typical practice for proving that; confirm which you actually did."),
        code('dockerfile', 'Illustrative Dockerfile showing the usual pattern. Not a real file from your task; tags and names are placeholders.', `
FROM continuumio/miniconda3:<pinned-tag>

RUN apt-get update && apt-get install -y --no-install-recommends \\
      git build-essential \\
    && rm -rf /var/lib/apt/lists/*

RUN conda create -n testbed python=3.8 -y

COPY requirements.era.txt constraints.era.txt /work/
RUN conda run -n testbed pip install -r /work/requirements.era.txt -c /work/constraints.era.txt

WORKDIR /testbed
RUN git clone <repo-url> . && git checkout <base_commit>
RUN conda run -n testbed pip install --no-deps -e .

CMD ["conda", "run", "-n", "testbed", "pytest", "-vrA", "--continue-on-collection-errors"]
`),
        p("Layer order serves both correctness and cache: pins come before the repo checkout so a repo change does not rebuild the environment, and the repo installs last with --no-deps. A verification rebuild uses --no-cache so a stale layer cannot hide a missing step."),
        code('python', 'Illustrative check script (typical practice: run the container more than once and compare passing sets). Written for this guide; not the client harness.', `
import re
import subprocess
import sys

PASSED = re.compile(r"^PASSED (.+?)(?: - .*)?$", re.M)


def passing_tests(image: str) -> set[str]:
    proc = subprocess.run(
        ["docker", "run", "--rm", image],
        capture_output=True, text=True, timeout=3600,
    )
    return set(PASSED.findall(proc.stdout))


def main(image: str, runs: int = 3) -> int:
    results = [passing_tests(image) for _ in range(runs)]
    if any(len(r) == 0 for r in results):
        print("at least one run had zero passing tests; treat the build as broken")
        return 2
    base = results[0]
    for i, r in enumerate(results[1:], start=2):
        flipped = base ^ r
        if flipped:
            print(f"run {i} differs on {len(flipped)} tests")
            for t in sorted(flipped)[:20]:
                print("  ", t)
            return 1
    print(f"stable: {len(base)} tests pass in every run")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
`),
        code('bash', 'Illustrative verification sequence (typical practice).', `
docker build --no-cache -t task-env:verify .
python check_stable.py task-env:verify
`),
        p("Coverage. Your confirmed metric is 90 to 95 percent coverage of the target repository's existing suite, measured once the environment was verified, with no tests of your own. Coverage in the usual sense is line (and optionally branch) coverage: the share of the package's source lines executed by that suite. It says how much code the suite exercises, not whether the code is correct."),
        code('bash', 'Illustrative coverage command. pytest-cov is the common plugin on top of coverage.py; the package name is a placeholder and the tool and mode are unconfirmed.', `
pytest --cov=example_pkg --cov-report=term-missing --continue-on-collection-errors -q 2>&1 | tail -n 25
`),
        callout('warning', 'A high number invites scrutiny', "90 to 95 percent line coverage is high for old open-source code, and it was claimed across hundreds of commits. Expect to be asked how it was measured and whether it held on every repo. Prepare the answer rather than the number."),
        callout('note', 'Confirm: exactly how coverage was measured', "Confirm: the tool (coverage.py, pytest-cov, something in the harness); line or branch coverage; whole package or only a subdirectory; whether it was computed per instance or averaged; which repos fell short and why. Until you know, say 'about 90 to 95 percent coverage of the existing suite' and do not reinterpret the number."),
      ],
    },
    {
      id: 'flow-rubric',
      title: '11. Flow six: phase 2, the rubric comparison',
      blocks: [
        p("Confirmed: phase two was a structured, rubric-based comparison of model-generated code, Grok 4 and versions of it against Claude and OpenAI (ChatGPT) models, on functional correctness, readability, and output quality or completeness, and it fed capability reporting. Your notes do not describe the mechanics. The patch-application step, FAIL_TO_PASS and PASS_TO_PASS checks, and written justifications below are how SWE-bench-style comparison is usually done; confirm which applied to you."),
        code('bash', 'Illustrative patch-application script (typical practice, not your task). Run once per model output in a fresh container; stops on any failure.', `
#!/usr/bin/env bash
set -euo pipefail
patch="$1"
cd /testbed

git apply --check "$patch"
git apply "$patch"

# Test files changed or added anywhere in the tree
pattern='(^|/)(tests|test)/|(^|/)test_[^/]*\\.py$|_test\\.py$|(^|/)conftest\\.py$'
touched=$( { git diff --name-only; git ls-files --others --exclude-standard; } | grep -E "$pattern" || true)
if [ -n "$touched" ]; then
  echo "PATCH TOUCHES TEST FILES:"
  echo "$touched"
  git ls-files --others --exclude-standard | grep -E "$pattern" | xargs -r rm -f
  git diff --name-only | grep -E "$pattern" | xargs -r git checkout HEAD --
fi

conda run -n testbed pytest -vrA --continue-on-collection-errors
`),
        table('Illustrative rubric table. The three dimensions are confirmed; the anchors and 0-2 scale are made up to show the shape, and your real rubric may differ.', ['Dimension', '0', '1', '2', 'Evidence to cite'], [
          ['Functional correctness', 'Target tests still fail', 'Target tests pass, another test broke', 'Target tests pass, nothing else broke', 'Test ids, diff hunk'],
          ['Readability', 'Hard to follow, unclear names', 'Works, needs cleaning', 'Matches repo style, clear intent', 'Specific lines'],
          ['Output quality and completeness', 'Missing cases', 'Main case only', 'Task cases handled, explanation matches the code', 'Task text vs diff'],
        ]),
        p("A good rubric is checkable: two reviewers reading the same evidence reach the same score, and when they disagree the fix is to rewrite the criterion. Written justifications that cite evidence make a score auditable (typical practice; confirm whether yours were written). Patterns across models, such as over-broad edits or overconfident explanations, are commonly reported in this kind of work; say them only if you remember seeing them."),
        callout('example', 'The test-tampering case', "A model makes a failing test pass by editing the test, skipping it, or special-casing its input. It passes the check and fails the intent, so correctness has to be judged on the original tests, with the edit recorded. The script above restores tests before running for exactly that reason. This is a general illustration, not a story from your task."),
        callout('note', 'Confirm: scale and what you saw', "Confirm: how many tasks per model you scored, whether you wrote justifications, and any model behaviour you genuinely remember. Without that, keep the answer at the level of method and the three dimensions, and give no counts, win rates or rankings."),
      ],
    },
    {
      id: 'tradeoffs',
      title: '12. Trade-offs made',
      blocks: [
        p("Each row carries a status. 'Confirmed' means the decision is in your notes. 'Inferred' follows from the method and is reasoning you can offer, not a memory."),
        table('Trade-off table.', ['Decision', 'Chosen', 'Alternative', 'Why', 'Cost', 'How to say it', 'Status'], [
          ['Fix the environment or the code', 'Pin the environment', 'Patch the code for modern libraries', 'Patching changes what is measured', 'Archaeology time', "'I rebuilt the old world instead of editing the code.'", 'Confirmed'],
          ['Sandbox-limited tests', 'Skip, not chase', 'Engineer around the limit', 'No network, no Docker-in-Docker', 'Those tests do not run', "'I skipped it and wrote down why.'", 'Confirmed'],
          ['GPU libraries', 'CPU torch build', 'Default wheel', 'Avoid 2-3 GB of CUDA libs', 'GPU-only tests cannot run', "'The CPU build kept the image small.'", 'Confirmed'],
          ['Editing tests', 'Never', 'Loosen or delete a check', 'Changes the measurement', 'Failures stay visible', "'If the maintainers did not change it, I did not.'", 'Confirmed as the no-edit rule'],
          ['Install order', 'Pins first, repo last with --no-deps', 'Let pip resolve at the end', 'The repo cannot move a pin', 'Longer recipe', "'The repo installs last.'", 'Inferred'],
          ['Verification depth', 'Repeated clean rebuilds, compare pass-sets', 'One green run', 'Catches flakiness and hidden state', 'Longer cycle', "'One green run proves nothing about repeatability.'", 'Inferred; confirm what you did'],
          ['Imperfect instances', 'Leave failing tests documented', 'Force green', 'Honest baseline', 'Some instances stay partly red', "'Every remaining failure has a reason.'", 'Inferred; whether any instance stayed red is unconfirmed'],
        ]),
        callout('practice', 'Offer one trade-off unprompted', "The first row. It shows you understood why the work existed, not only the tools. Follow it with the cost, and only claim the partly-red outcome if it is true for you."),
      ],
    },
    {
      id: 'failure-modes',
      title: '13. Failure modes, testing and operations',
      blocks: [
        p("What goes wrong and how it would be detected. Detection methods here are standard practice rather than a record of what you ran; the first four failure modes are ones your notes show you met."),
        table('Failure modes.', ['Failure mode', 'Shows up as', 'Detected by (typical)', 'Response'], [
          ['Wrong era pin', 'Import errors or different behaviour', 'First traceback, collected-test count', 'Re-date the code, repin'],
          ['Corrupted conda environment', 'Strange import errors after many edits', 'A scratch rebuild gives a clean result', 'Recreate the environment (confirmed as a skill)'],
          ['docker exec failure', 'Commands fail in a running container', 'Check container state and shell', 'Restart or rebuild (confirmed as a skill)'],
          ['Missing plugin', 'Fixture not found, collection error', 'Read the error; list installed plugins', 'Install it at the era version (confirmed: pytest-mock)'],
          ['Transitive upgrade', 'Pass-set changes between rebuilds', 'Compare pip freeze across builds', 'Pin the package via a constraints file'],
          ['Flaky test', 'Pass-set differs between identical runs', 'Repeat runs and diff', 'Classify and document'],
          ['Silent collection drop', 'Fewer tests than expected', 'Compare collected count to a baseline', 'Fix the import, never ignore it'],
          ['Test tampering (phase 2)', 'A patch passes by editing tests', 'Diff test files, rerun original tests', 'Judge on original tests, record the edit'],
        ]),
        code('text', 'Illustrative known-issues entry (typical practice). A shape drawn for this guide, not an entry from your task.', `
test:      tests/test_net.py::test_fetch_remote
category:  sandbox limit (needs network)
evidence:  ConnectionError; no network in the container
action:    excluded in the test command, file not edited
`),
        p("CI and observability belonged to the client's harness: you worked inside an existing verification harness (build, lint, test, pass or fail) and fed it specs it could run. Your resume says you owned CI/CD and validation workflows; section 14 has the honest version."),
        callout('example', 'A debugging story shape', "A suite fails at import. Read the first traceback, date the code, choose the interpreter, pin the named package, rerun, and the next error appears. After a few layers the suite collects. Then triage what is left. The shape is a loop with evidence at each turn, not one clever fix."),
        callout('practice', 'Say the AI use plainly', "You used an AI coding assistant in your own debugging workflow. Say that, and then say what you verified yourself by running the suites. Do not describe what the assistant did in detail unless you remember it."),
      ],
    },
    {
      id: 'honest-limits',
      title: '14. Known gaps and honest limits',
      blocks: [
        p("The work is real and the claims you can make from it are specific. The risk is overreach, on the benchmark number, the harness, and the contract."),
        table('Limits and safer wording.', ['Topic', 'What is true', 'What not to claim', 'Safer wording'], [
          ['Benchmark number', 'Your resume line says you contributed to Grok-4 achieving 75% reasoning accuracy on SWE-Bench', 'That your work caused it', "'Built and verified several hundred reproducible task environments across 15 open-source Python repositories and contributed comparative code-quality evaluations of Grok 4 vs Claude/OpenAI models for xAI's capability reporting.'"],
          ['Public figure', 'Reported 72 to 75 percent on SWE-bench Verified is an unverified public figure. A reviewer found 72 attributed to a Grok 4 Code variant, 75 to another model, and a third-party run near 58', 'Any number you cannot source', 'Do not quote a figure unless you can cite it; or leave it out'],
          ['CI/CD ownership', 'You worked inside an existing harness: build, lint, test, pass or fail', 'That you built the harness', "'I worked within it and delivered specs it could run.'"],
          ['Environment count', '15 repos times 20 to 30 commits is 300 to 450 by arithmetic', 'A precise total', "'Several hundred.'"],
          ['Coverage', '90 to 95 percent of the existing suite after verification; the tests were not yours', 'That it measures correctness; an unconfirmed method', 'State tool and mode once you have confirmed them'],
          ['Naming the lab and repos', 'Your notes allow naming xAI, Grok and the public repos', 'Naming them without checking your agreement', 'Check the contract first; fall back to a frontier lab through Mercor'],
          ['AI-tool use', 'You used an AI coding assistant in debugging', 'That no assistant was used', 'Say so plainly'],
          ['Phase 2 scale and findings', 'Not in your notes', 'Counts, win rates, rankings', 'Method and the three dimensions only'],
        ]),
        callout('warning', 'Causation on the benchmark', "Many things move a benchmark number and you cannot isolate your contribution. If asked about the resume line, correct it yourself, calmly, and give the safer sentence from the table."),
        callout('note', 'Confirm: the contract', "Confirm: your agreement with Mercor and the client on naming the lab, the repos, and on AI-tool use, before naming anyone in an interview."),
        p("Not verified by this guide: the real structure of the client's spec beyond the field names in your notes, any file from your task, how coverage was measured, whether any instance stayed partly red, and the benchmark figures above."),
      ],
    },
    {
      id: 'hard-points',
      title: '15. Hard points and how to land them',
      blocks: [
        p("These are statements to practise aloud, in order of how likely they are to be pushed on. Each states only what your notes support and marks the rest."),
        list([
          "On what you built against the benchmark: 'I built and verified the environments the tests ran in, and I contributed comparative evaluations. I cannot say what moved the model's benchmark number, and I would not claim it.'",
          "On what reproducible means: 'The suite gives the same results when the environment is rebuilt from its recipe in a clean container. For me that meant the recipe, not my shell, was the source of truth.' If you did repeated runs, add that; otherwise do not.",
          "On 90 to 95 percent coverage: 'That is coverage of the repository's own existing suite, not tests I wrote.' Then give the measurement details once you have confirmed them (tool, line or branch, scope, repos that fell short). Until then, do not elaborate.",
          "On the harness: 'I worked inside an existing verification harness, build, lint, test, pass or fail, and my job was to deliver instances it could run deterministically.'",
          "On AI use: 'I used an AI coding assistant in my debugging workflow and verified outcomes by running the suites.'",
          "On never editing source or tests: 'The results are the measurement; changing code or tests changes what is measured, so I fixed the environment and documented what remained.'",
          "On things you do not remember: describe the method, not a guessed detail.",
        ]),
      ],
    },
    {
      id: 'interview',
      title: '16. How to explain it in an interview',
      blocks: [
        p("Use a fixed shape so you never improvise structure: purpose, unit of work, method, discipline, result, phase two, limits. Keep it under three minutes unprompted and have a technical thread ready for whichever part gets pulled."),
        callout('practice', 'Lead with five things', "The frozen-code and drifting-ecosystem framing; the environment as the reward signal; never editing source or tests; the 90 to 95 percent coverage of the existing suite stated with its measure; the three rubric dimensions in phase two."),
        callout('example', 'If asked whether you did this yourself', "'I did the environment work and verified it by running the suites. I also used an AI coding assistant in my debugging workflow.' Keep it that short; do not call the work hand-written, and do not understate your part."),
        callout('example', 'When you do not remember a detail', "Say what you would do: date the commit, read the CI config, check release dates, run and read the first traceback. A clear method answers better than a guessed version."),
        p("Things not to claim are in the table in section 14: causation on the benchmark, a precise environment total, ownership of the harness, and anything unconfirmed from the typical-practice group."),
        terms([
          ['Reproducible environment', 'One that gives the same test results when rebuilt from its recipe on a clean machine. Define this first.'],
          ['Drift', 'The way pip, pytest, Python, transitive dependencies and OS libraries change over time so old code stops working without being edited.'],
          ['Hermetic', 'Having no dependency on the outside world at run time, such as the network. A test that needs the network is not hermetic.'],
          ['Flaky test', 'A test whose result changes across identical runs.'],
          ['Capability reporting', 'A lab report on what a model can and cannot do, built from evaluations. Say you fed it, not that you wrote it.'],
          ['Test tampering', 'Making tests pass by changing or skipping the tests rather than fixing the code.'],
        ]),
      ],
    },
    {
      id: 'cheat-sheet',
      title: '17. Cheat sheet: numbers, names, one-liners',
      blocks: [
        table('Numbers and how each was obtained.', ['Item', 'Value', 'Source', 'Status'], [
          ['Repositories', '15', 'Your notes', 'Confirmed'],
          ['Commits per repository', '20 to 30', 'Your notes', 'Confirmed'],
          ['Task environments', 'Several hundred (300 to 450)', 'Arithmetic: 15 times 20 to 30', 'Derived range, not a count'],
          ['Coverage', '90 to 95 percent of the existing suite', 'Your notes, once the environment was verified', 'Confirmed number; measure unconfirmed'],
          ['CUDA libraries in default torch', '2 to 3 GB', 'Your notes', 'From your experience'],
          ['SWE-bench Verified figures for Grok 4', 'Unsourced', 'Public reports not checked', 'Do not quote'],
        ]),
        table('Names to remember. Public open-source repos from your chats; which story belongs to which is only partly known.', ['Name', 'What it is', 'What to say'], [
          ['devpi', 'Package server', 'A collection failure occurred; root cause not recorded (Confirm)'],
          ['XiaomiGateway3', 'Home Assistant custom integration', 'The exact fix is not recorded (Confirm)'],
          ['elastic/curator', 'Search index management tool', 'Mentioned in your chats; no story recorded'],
          ['jina-ai/dev-gpt', 'AI code generator', 'openai.error removed in openai 1.0; pin openai==0.27.8'],
          ['Telegram tracking bot (rastreio)', 'Tracking bot', 'check_type() returned a class not a module (real failure); missing pytest-mock (environment)'],
        ]),
        list([
          "The code is frozen in time but the ecosystem is not.",
          "Never edit source or tests; fix the environment; document what remains.",
          "The test result is the reward signal; a wrong environment makes it noise.",
          "Phase two: Grok 4 and versions vs Claude and OpenAI models, on correctness, readability and completeness.",
          "Several hundred environments, 15 repos, 20 to 30 commits each; coverage about 90 to 95 percent of the existing suite.",
        ]),
        callout('practice', 'Before the interview', "Reread section 14, check the contract, settle how coverage was measured, pick two repo stories you remember, and prepare the generic method for everything else."),
        callout('example', 'The 20-second version', "I made old open-source Python repos testable again, 15 of them at 20 to 30 historical commits each, by rebuilding the era-correct environment in a clean container without editing code or tests, and I contributed rubric comparisons of Grok 4 against Claude and OpenAI models."),
      ],
    },
  ],
  sources: [
    { title: 'SWE-bench repository', url: 'https://github.com/SWE-bench/SWE-bench', note: 'Public benchmark: task instances, FAIL_TO_PASS and PASS_TO_PASS, environment build method. Not re-fetched this session.' },
    { title: 'SWE-bench paper (Jimenez et al.)', url: 'https://arxiv.org/abs/2310.06770', note: 'Original description of the benchmark and test-based evaluation. Not re-fetched this session.' },
    { title: 'pytest documentation', url: 'https://docs.pytest.org/en/stable/', note: 'Collection, rootdir and conftest, fixtures, plugins and flags such as --continue-on-collection-errors and --collect-only.' },
    { title: 'pip documentation', url: 'https://pip.pypa.io/en/stable/', note: 'Editable installs, --no-deps, constraints files, extra index URLs and freeze.' },
    { title: 'coverage.py documentation', url: 'https://coverage.readthedocs.io/', note: 'How line and branch coverage are measured and reported.' },
    { title: 'pytest-cov documentation', url: 'https://pytest-cov.readthedocs.io/', note: 'The pytest plugin that runs coverage.py with the --cov options.' },
    { title: 'PyTorch: Get Started Locally', url: 'https://pytorch.org/get-started/locally/', note: 'Official install selector, including the CPU-only wheel index used with --extra-index-url.' },
    { title: 'conda documentation', url: 'https://docs.conda.io/projects/conda/en/stable/', note: 'Creating and managing environments with a pinned interpreter.' },
    { title: 'Docker build documentation', url: 'https://docs.docker.com/build/', note: 'Layer caching and --no-cache rebuilds.' },
    { title: 'Python Packaging User Guide', url: 'https://packaging.python.org/', note: 'setup.py, pyproject.toml, editable installs and namespace packages.' },
  ],
}
