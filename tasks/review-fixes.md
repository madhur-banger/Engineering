# Fix list from the independent review (apply ONLY the section for your file; edit only your own file)

The owner will say these answers aloud to real interviewers and said: "I don't want AI slop". Reviewers scored the files 6 to 7.5 out of 10. Fix every item, then re-verify. Keep ids stable where you can; new chains get new ids. Keep `npx tsc --noEmit` and `npx vitest run` green (the `src/content/interview.test.ts` gate still applies). Report in under 120 words what you changed and anything you could not verify.

## Systemic fixes (all five files)
1. SPOKEN LENGTH: any `open` modelAnswer over ~120 words is too long (target 20-45 s, about 60-110 words). Cut it to the speakable core; move the rest into `extra` or an "If pushed:" line. Never put `[confirm: ...]`, "A plausible one:", "[Say exactly what happened]" or other placeholders inside a spoken answer: write a complete defensible default answer and put the confirm/fill-in in keyPoints/extra.
2. SHAPE: every chain is open, open, open, quiz, trap. Break it. In at least 8 chains per file: start from a skeptical or trivial question, use 3 or 4 steps, put a curveball mid-chain, or end on an `open` that is a one-line fundamentals check. Vary the `bridge` wording (not always "Follow-up:" / "Follow-up on that:").
3. QUIZ KEYS: move correct MCQ options away from index 0 (spread across positions). Drop quiz steps that an interviewer would never ask ("what does W stand for"); keep ones that test the project's real design.
4. SLOGANS / HUMBLE-BRAGS: delete lines like "Autonomy inside, determinism around it", "Retries smooth blips", "I would rather tell you that now than have you find it", "I'd rather have ten honest unknowns", "the honest part is". Say the plain fact instead. Vary the concession opener in pushbacks ("Fair, I'd fix it" is used too often); make a third of the pushbacks HARD: the interviewer is right about a real flaw and the answer says what you would concretely do and what you will not claim.
5. Do not hedge aloud ("I'd check the release notes before relying on that"); say what you know and mark the uncertainty in coaching.

## interview-chefpulse.ts
- :983 and :980: the difference 78.5% -> 99.1% is more than 20 standard errors (SE of the difference about 0.94 points; each proportion's own SE about 0.2-0.9), NOT "about 100". Fix both.
- :1685 / :1671-1675: 248 F misread as 248 C is below the 250 limit; threshold fix does not catch it; the real fix is converting units at the boundary. Rewrite the explanation and the "fixed" code accordingly.
- :236 and :251 and the chef-interview chain: the sources record NOTHING about what chefs said. Remove claims that chefs "must see and confirm the program" and that "the probe decides when food is done". Rewrite as an honest conditional answer ("what I took away was...") with the facts as `[confirm]` in coaching.
- :859 breaker fixedSource sets `_probe_in_flight = True` and never clears it: add the reset in record_success and record_failure or label as allow()-only.
- Reconcile "built end to end" (resume) with "re-architected" (:154) and "wider team and client's engineers" (:169): add a pushback "who owned what" with an honest answer, `[confirm: scope]`.
- :659/:662: the 1.3% non-LLM-tier share cause is speculation; state it as unknown. Numbers 85.9% at zero faults, 507 calls, 137-175 rps range are not in the claims register: label as derived/illustrative or remove.
- ADD chains: (a) "So what did the agent add over the regressor alone?" (register A9: regressor alone also scores 99.1% on the synthetic set, 99.3% vs 98.3% on cold start; honest answer: robustness under faults, explainability, critic/fallback, not accuracy); (b) why Gemini over alternatives; (c) a behavioural disagreement story chain using only facts from the sources with `[confirm]`; (d) "walk me through your first week".

## interview-mercor.ts
- :1059 and the joblib text: standalone joblib does NOT recreate `sklearn.externals.joblib`; delete "install joblib separately" and keep only pinning an era-appropriate scikit-learn (or patching the import). `src/content/topics/mercor-experience.ts:422` is right.
- :270 "small scripts to categorize failures from test logs" contradicts :2167 and the source (logs and notes only). Remove the scripts claim.
- :554 "fully restored, some where I got partway", :583 "set of models varied by task", :53 "two need the network and a handful differ": not in the source. Replace with "the range is what I can stand behind" style answers and label illustrative counts.
- :331, :358, :364, :2197: placeholders inside spoken text; rewrite as complete default answers.
- :654 `cython==0.29.36 # last of the 0.29 line`: the last 0.29 release is 0.29.37. :761 `pip install "numpy<1.24" "python_requires==3.9.*"` is invalid; use a `FROM python:3.9` line.
- ADD chains: two libraries with conflicting constraints (scenario A in tasks/mercor-source.md); conda and MKL vs OpenBLAS (row 8 of the source); Python 2-era syntax in old repos; how you chose repos and how long a restoration took; whether you used LLM help yourself (honest); how you verified the 30-40% starting figure (denominator, how measured).

## interview-astrix.ts
- :276, :288 "the port was hand-written / I hand-ported": WRONG. Commits 3e75712 (migration) and 57d744a (constraint repair) are co-authored with Claude. Rewrite: the port was AI-assisted, I missed constraints in review, found and repaired them (migration 0003). :185 "I reviewed it in a fresh context" is unprovable: replace with what was actually done. Add a full chain "Did AI write this? / I see Claude co-author trailers in git log" with an honest, confident answer (what you designed, what you reviewed, what you verified, how you use AI), `[confirm: what you wrote yourself]`.
- :1951 and :1052: debug chains read as lived incidents; the owner never ran the rollback or hit the cross-site cookie failure. Reframe as "found by reading the code / expected, not observed" everywhere.
- :562, :566, :570, :611: wrong. Only one unused `sns:Publish` statement exists in infra/modules/iam/main.tf; SQS appears only in a template comment and the roadmap. Fix to that.
- Answers are 130-190 words: cut to ~90.
- ADD: which provider hosts the managed Postgres and Redis (`[confirm: provider]`); solo vs coursework (`[confirm]`); a behavioural chain (hardest thing, a disagreement); a Postgres indexing/EXPLAIN chain from the real schema; a CORS chain; a frontend state-management depth chain (Zustand vs TanStack Query) from the real code.

## interview-deep-research.ts
- :1003 and :1048 WRONG: LangGraph's `default_retry_on` DOES retry `ConnectionError` (it returns True for ConnectionError first) and 5xx from httpx/requests; it does NOT retry `TimeoutError` or other `OSError`s. Correct: "the default does retry ConnectionError and 5xx; I add 429, timeouts and Groq's tool_use_failed".
- :793 invents "from my notes ... about 20". Fitting the baselines gives about 17 calls/run; 0.9^20 is 12%, not 16.2%. Say that.
- :806 caption is wrong: running the snippet gives 17.9, 17.3 and 17.4; fix the caption and use it as support.
- :616/:669 versus :714: CI contradiction; add `[confirm: has the Postgres CI job ever run green?]`; soften the Redis-service claim (not in the source) to "I believe", or remove.
- :874, :348: completed parallel siblings' pending writes are kept; only failed/in-flight nodes repeat. Fix.
- ADD chains: why LangGraph over CrewAI/AutoGen; provider/model choice and why Tavily (only from the source, else `[confirm]`); structured-output failure handling; context-window overflow when the writer gets many findings; observability (OTel, Prometheus, Grafana, on the resume); streaming; "what did you personally build"; why 886 of 886 is partly a tautology under an in-process saver (the source flags it): an honest answer.
- Held-out recall 0.615 is inferred from quoted precision/F1: put the label in the spoken answer, not just keyPoints.

## interview-resume.ts
- Whole chains are `[confirm]` shells: salary (:2713-2733), conflict (:2653), why-role (:1238, :1247), relocation (:2773), Community Builders (:2199), weakest course (:1514). Write one COMPLETE speakable answer for each (a sensible default structure with obviously swappable facts that does not claim unknown facts), and put the fill-in questions in keyPoints. Add at the top of keyPoints a short "Facts to fill in" list.
- :2255 and :2711: ChefPulse tolerance is 10 C, 15% on duration and 1 fan step (tasks/chefpulse-claims-register.md lines 36-37), NOT 2 minutes. Fix text and snippet. ADD the pushback "so what did the agent add over the regressor alone?" (register A9).
- :1418 "both stints were in my final year" is false (Mercor Apr-Aug 2025, degree ends 2026). :1129 "every decision is mine" conflicts with Claude co-author trailers on AstriX commits 3e75712, 57d744a, 395290c: add an honest chain on AI-assisted development. :1139 "others owned the oven platform integration" and :1534 "shellcheck habits" are invented: remove or mark `[confirm]` in coaching and keep the spoken text neutral. :525 leaks tooling text ("A hook in this environment blocks apply"): delete.
- :553, :1959, :1969, :589: the repo settles these. Tasks run in private subnets with assign_public_ip=false (infra/modules/ecs/main.tf:257) via one NAT by default; CloudFront is invalidated in deploy-frontend.yml:120; the OIDC trust policy is pinned to main (iam/main.tf:424). Task routes are `PUT .../update` and `.../create` (task.route.ts:12-18): the :1634 answer must concede verbs-in-URLs and say what you would change.
- :2536, :2566: 22 was the adversarial test cap; the real default is 36 (tasks/deep-research-source.md:238); "synthesis reserve of 6" is invented (source: `1 + max_output_repairs`). Fix.
- The conflict story must not be the 00:00:20 duration ambiguity; use a real disagreement from the sources or a clearly generic structure with `[confirm]`. Replace the humble-brag weakness (:2603).
- ADD: a concise speakable answer for "Software Engineer" (resume) vs contractor (source); a REST verbs-in-URLs script; "why 886/886 is partly tautological".
