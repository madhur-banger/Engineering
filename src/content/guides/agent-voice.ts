import type { Block, Guide } from '../guide-schema'

const p = (text: string): Block => ({ type: 'p', text })
const code = (lang: Extract<Block, { type: 'code' }>['lang'], source: string, caption: string): Block => ({ type: 'code', lang, source, caption })
const list = (items: string[], ordered = false): Block => ({ type: 'list', ordered, items })
const table = (caption: string, head: string[], rows: string[][]): Block => ({ type: 'table', caption, head, rows })
const terms = (items: { term: string; meaning: string }[]): Block => ({ type: 'terms', items })
const callout = (tone: 'example' | 'practice' | 'warning' | 'note', title: string, text: string): Block => ({ type: 'callout', tone, title, text })

export const guide: Guide = {
  slug: 'agent-voice',
  readingMinutes: 55,
  intro:
    "A voice agent is a text agent with a stopwatch held to its head. Everything you already know about tools, context and evals still applies, but the user is now on a phone, they cannot scroll, and every extra half second of silence reads as a broken call. This chapter builds the topic from zero: the two architectures (a cascaded pipeline of speech-to-text, a language model and text-to-speech, against speech-to-speech models that take audio in and give audio out), the stages every utterance passes through, and the latency budget that those stages spend. Then it goes into the three problems that dominate real voice work: deciding when the caller has finished (voice activity detection, endpointing and semantic turn detection), handling interruptions without lying to the model about what the caller heard (barge-in and history truncation), and hiding slow tool calls. It covers Pipecat and LiveKit Agents from their current docs, telephony (SIP, Twilio-style media streams, DTMF, consent), audio quality, and how to evaluate with simulated callers.\n\nEverything runnable here is plain Python with no audio and no API key: a turn-taking simulator, a per-stage latency budget calculator with a percentile simulation, a tool-latency masker and a simulated-caller evaluation harness. Their real output is pasted in. The Pipecat and LiveKit code is a skeleton copied from the docs and marked not executed, because it needs provider keys and a transport. Every stage latency in this chapter is an assumption chosen to teach the arithmetic, not a measurement of any product.",
  sections: [
    {
      id: 'why-voice',
      title: '1. Why voice is its own specialty, and where it sits in Agent = Model + Harness',
      blocks: [
        p("In the roadmap's framing, an agent is a model plus a harness: the loop, tools, context management and guard rails around the model. A voice agent keeps all of that and adds a second harness underneath it, a real-time audio harness whose job is to turn a continuous stream of sound into discrete turns the model can reason about, and to turn the model's text back into sound that can be stopped at any instant. The model in the middle may be exactly the one you use in a chat product. What changes is that the user's patience is measured in hundreds of milliseconds."),
        p("The roadmap tags voice as Medium priority overall and High if you want the specialty. That is an honest tag. Most agent jobs in 2026 are text and tool-use jobs, and a voice front end is an optional layer on the same backend. But if you do pick voice, the failures are different from text agents: the agent talks over people, waits too long, mishears a name, repeats itself after being interrupted, or goes silent for three seconds while a tool runs. None of these show up in a text eval."),
        p("A mental picture helps. In text, the user presses Enter, so the turn boundary is free: the user told you the turn is over. In voice, nobody presses Enter. The system has to guess, continuously, from audio, whether the person has finished, is thinking, or was interrupted by a dog. Almost every hard voice problem is a version of that guess, made under a latency budget."),
        terms([
          { term: 'Cascaded pipeline', meaning: "Speech-to-text (STT), then a text language model (LLM), then text-to-speech (TTS), each a separate service connected by streams. You can read and log the text between stages." },
          { term: 'Speech-to-speech (realtime) model', meaning: "A single model that consumes audio and produces audio directly, usually over a persistent connection. Lower latency and more natural prosody, with less visibility into what it heard." },
          { term: 'VAD (voice activity detection)', meaning: "A small, fast classifier that says whether the current audio frame contains speech. It knows nothing about words or meaning." },
          { term: 'Endpointing', meaning: "Deciding that an utterance has ended. The simplest form is a silence timer: no speech for N milliseconds means the turn is over." },
          { term: 'Turn detection', meaning: "The broader decision of whether the speaker has yielded the floor. Semantic turn detection uses the words or the sound of the voice, not only silence." },
          { term: 'Barge-in', meaning: "The caller starts speaking while the agent is still talking. The agent must stop and treat it as a new user turn." },
          { term: 'TTFT / TTFB / time-to-first-audio', meaning: "Time to first token from the LLM, time to first byte from a service, and time from end of caller speech to the first sound the caller hears. The last one is what the user feels." },
          { term: 'Jitter buffer', meaning: "A small playback buffer that smooths uneven packet arrival. It adds delay by design, and it also holds audio you have sent but the caller has not yet heard." },
          { term: 'SIP / PSTN', meaning: "SIP is the signalling protocol that sets up voice calls over IP. The PSTN is the ordinary phone network. Providers bridge the two so your server can take a call to a real phone number." },
          { term: 'DTMF', meaning: "The tones sent when a caller presses keypad digits. They arrive as events or tones, separate from speech, and are the reliable way to enter account numbers." },
        ]),
      ],
    },
    {
      id: 'architectures',
      title: '2. Two architectures: cascaded and speech-to-speech',
      blocks: [
        p("Start with the cascaded pipeline because it is the one you can debug. Audio arrives, a streaming STT service produces partial and then final transcripts, your turn logic decides the caller is done, the transcript goes to an LLM along with the conversation so far and the tool definitions, the LLM streams tokens, you cut those tokens into sentences, a streaming TTS service turns each sentence into audio, and the audio goes back to the caller. Every arrow carries text you can log, test and replay."),
        code('text', `CASCADED
 caller audio --> VAD --> STT (streaming) --> turn decision --> LLM (+ tools) --> sentence splitter --> TTS (streaming) --> caller audio
                              |                    |                  |                                      |
                         transcripts           when is the      tool calls, history,                    audio you can
                         you can read          turn over        guard rails, evals                      stop mid-sentence

SPEECH-TO-SPEECH
 caller audio --> [ one model: hears, decides, speaks ] --> caller audio
                       |                    |
                 server-side VAD      tool calls still work,
                 and interruption     but you see fewer intermediate artefacts

HYBRID (common in practice)
 caller audio --> speech-to-speech model for the conversation
                  + your own STT in parallel for transcripts and compliance logs
                  + a text model behind a tool call for hard reasoning`, "Three shapes. In the cascaded one every boundary is a place to log, test and swap a vendor. In the speech-to-speech one the boundaries are inside the model."),
        p("A speech-to-speech model removes two hops (STT and TTS) and, more importantly, removes the information loss between them. A transcript throws away tone, hesitation, laughter and emphasis. A model that hears the audio can use those signals, and it can answer with matching prosody. That is why these models feel more natural and why their end-to-end latency can be lower."),
        p("The costs mirror the benefits. You have less control over what is said and how it is phrased, it is harder to see why it misheard a name (there is no transcript between ear and brain unless the provider also gives you one), swapping a single component is impossible, and the cost model is different, so check current pricing for your provider rather than assuming. Tool use works, but your guard rails around the text between stages have nowhere to live."),
        table("Cascaded versus speech-to-speech. The recommendation column is my opinion for a first build.", ["Concern", "Cascaded", "Speech-to-speech", "My default"], [
          ["Latency floor", "Sum of STT, LLM, TTS plus turn wait. Streamed, but three hops.", "One model, one hop. Usually lower.", "Measure both on your own audio before arguing."],
          ["Debuggability", "Text at every boundary. Replay a bad call with the same transcript.", "You depend on whatever transcripts the provider exposes.", "Cascaded, until you have a reason."],
          ["Control over wording", "Full. You can post-filter sentences before TTS.", "Limited to instructions and the model's own behaviour.", "Cascaded for regulated or scripted calls."],
          ["Vendor flexibility", "Swap STT, LLM or voice independently.", "One vendor owns the whole path.", "Cascaded."],
          ["Prosody and naturalness", "Depends on the TTS voice. Hears no tone.", "Hears tone, answers with matching tone.", "Speech-to-speech when feel is the product."],
          ["Interruption handling", "You build it, or the framework does.", "Built into the server in the vendor's API.", "Use the framework or API default first, tune later."],
          ["Compliance transcripts", "A byproduct.", "Needs a separate transcription path.", "Cascaded, or hybrid."],
        ]),
        callout('practice', "In practice: what OpenAI's Realtime API does for you", "OpenAI's Realtime conversations guide describes a stateful session with a session object, a conversation of items and responses. It says voice activity detection is on by default so the API decides when the user has started and stopped speaking and responds automatically, and that you can set turn_detection to null for push-to-talk. It recommends WebRTC rather than WebSockets for playing output audio on a client, and states a maximum session duration of 60 minutes. Its examples use a semantic_vad mode; I did not read the separate VAD guide, so check it for what that mode does. (Source: OpenAI Realtime conversations guide, read December 2026.)"),
        callout('note', "Where hybrid designs fit", "The honest reason to go hybrid is that the two architectures fail in different places. A realtime model is good at the conversational surface (turn-taking, tone) and weaker at long, careful reasoning with tools. So a common shape is a realtime or fast model that talks, with a slower text model behind a tool call that does the hard part while the talker says a short holding phrase. LiveKit's turn-handling docs also allow pairing a realtime model with its separate turn detector model, which is the same instinct applied to turn-taking. I have not benchmarked any hybrid design; treat this as a pattern to test, not a claim about performance."),
      ],
    },
    {
      id: 'pipeline',
      title: '3. The pipeline stages, and what flows between them',
      blocks: [
        p("The syllabus lists eight stages: audio capture and transport, voice activity detection, streaming speech recognition, turn detection, LLM inference, tool calls, streaming speech synthesis, and playback. It helps to see them as a stream of typed messages rather than function calls, because that is how the frameworks model them."),
        p("Pipecat calls the messages frames and the stages frame processors. Per its docs, frames carry audio from a microphone, transcribed text, LLM responses and synthesized audio; an STT processor turns audio frames into text frames, an LLM processor turns text frames into response frames, a TTS processor turns those into audio frames, and each processor passes through frames it does not handle. Most data flows downstream, though frames can also move upstream. That last point is how an interruption travels: the stage that notices the caller speaking pushes a signal that stops everything downstream of it."),
        p("The reason to stream every stage is pipelining. If you wait for the STT to finish a sentence, then for the LLM to finish its whole reply, then for the TTS to render all of it, the delays add and the caller hears silence for seconds. Streamed, the TTS can start on the first sentence while the LLM is still writing the second. The caller hears sound after roughly the sum of the first-chunk latencies, not the sum of the total latencies."),
        code('text', `time -->
caller:    |-- speaking --|                                   (end of speech)
VAD/turn:                 |-- endpoint wait --|
STT:       |--- partial transcripts --------|-final-|
LLM:                                         |-ttft-|--- tokens ---------------->
sentence splitter:                                   |-first clause-|
TTS:                                                              |-ttfa-|--- audio chunks --->
transport out + jitter buffer:                                            |-delay-|
caller hears:                                                                      first sound ->

Total silence the caller feels = endpoint wait + final STT + LLM ttft + clause buffer + TTS first audio + transport.
Nothing after "first sound" counts toward perceived latency: later stages overlap with playback.`, "Why the budget is a sum of first-chunk latencies. Each stage starts before the previous one finishes, so only the time to the first output of each stage is on the critical path."),
        p("Three details that bite in practice. First, the sentence splitter sits between the LLM and the TTS and decides how much text to wait for before starting to speak. A very short chunk starts sooner but gives the TTS too little context, so intonation can sound odd; a long chunk sounds natural but delays the first sound. Second, the transport is a stage with its own latency. A browser over WebRTC has a different delay profile from a phone call, and the roadmap points out that phone-network transport can add noticeable delay before any model runs. Third, the jitter buffer and any provider-side audio queue hold audio you have already sent; this matters again when we get to barge-in."),
        callout('example', "Worked example: why streaming matters, in numbers", "Suppose the LLM takes 450 ms to the first token and then writes 60 tokens at 10 ms per token, so the whole reply is ready at 450 + 600 = 1,050 ms. The TTS needs a sentence and the first sentence is 12 tokens long. Without streaming into TTS, speech starts after 1,050 ms plus the TTS time to first audio (say 120 ms) = 1,170 ms. With sentence streaming, the first sentence is ready at 450 + 12 x 10 = 570 ms, so speech starts at 570 + 120 = 690 ms. Streaming saved 480 ms, which is as big as the whole endpointing wait in the budget below. The numbers are illustrative; the shape of the saving is not."),
      ],
    },
    {
      id: 'latency',
      title: '4. Latency is the product: building a budget',
      blocks: [
        p("Treat latency as a budget you spend across stages, the way you treat a request deadline in a backend. The target is one number: the time from the caller's last word to the first sound they hear. The roadmap suggests measuring three intervals: end of speech to turn committed, turn committed to first model token, and first model token to first audio. Those map to turn detection, LLM time-to-first-token and synthesis time-to-first-audio, and together with transport they are the whole budget."),
        p("Below is a calculator for a cascaded phone agent. Each stage has a median and a 95th percentile, and the program fits a lognormal distribution to each pair (a right-skewed shape typical of latencies), samples every stage independently and sums them. Every stage figure is an assumption I chose to teach the arithmetic. Replace them with your own measurements as soon as you have any."),
        code('python', `"""Per-stage latency budget for a cascaded voice agent. All stage numbers are ASSUMED, not measurements."""
import math
import random
from dataclasses import dataclass

@dataclass(frozen=True)
class Stage:
    name: str
    p50_ms: float
    p95_ms: float  # used to fit a lognormal: sigma = ln(p95/p50)/1.645

PIPELINE = [
    Stage("phone network + transport (in)",  60, 120),
    Stage("endpointing wait (after speech)",  300, 500),
    Stage("STT final transcript",             80, 200),
    Stage("LLM time-to-first-token",         450, 1100),
    Stage("sentence buffer to first clause",  60, 150),
    Stage("TTS time-to-first-audio",         120, 300),
    Stage("transport out + jitter buffer",    90, 180),
]
TARGET_MS = 1000  # budget from "caller stops speaking" to "caller hears the first sound"

def sample(stage: Stage, rng: random.Random) -> float:
    sigma = math.log(stage.p95_ms / stage.p50_ms) / 1.645
    return rng.lognormvariate(math.log(stage.p50_ms), sigma)

def percentile(xs, q):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, math.ceil(q * len(xs)) - 1)]

def report(stages, n=20000, seed=7):
    rng = random.Random(seed)
    totals = [sum(sample(s, rng) for s in stages) for _ in range(n)]
    print(f"{'stage':<36}{'p50':>6}{'p95':>6}")
    for s in stages:
        print(f"{s.name:<36}{s.p50_ms:>6.0f}{s.p95_ms:>6.0f}")
    print(f"{'sum of stage p50s':<36}{sum(s.p50_ms for s in stages):>6.0f}")
    print(f"{'sum of stage p95s (WRONG as a p95)':<36}{'':>6}{sum(s.p95_ms for s in stages):>6.0f}")
    print(f"{'simulated end-to-end (n=%d)' % n:<36}{percentile(totals, .5):>6.0f}{percentile(totals, .95):>6.0f}")
    over = sum(t > TARGET_MS for t in totals) / n
    print(f"share of turns over {TARGET_MS} ms budget: {over:.1%}")

print("== baseline ==")
report(PIPELINE)

print("\\n== change 1: semantic turn detector, 300 -> 200 ms typical, but p95 rises 500 -> 900 ms ==")
c1 = [Stage("endpointing wait (after speech)", 200, 900) if s.name.startswith("endpointing") else s for s in PIPELINE]
report(c1)

print("\\n== change 2: smaller LLM, ttft 450/1100 -> 250/500 ==")
c2 = [Stage("LLM time-to-first-token", 250, 500) if s.name.startswith("LLM") else s for s in PIPELINE]
report(c2)`, "latency_budget.py. Notice that the budget is a sum of stages, that each stage has a tail, and that the three scenarios let you test a change before building it."),
        code('text', `== baseline ==
stage                                  p50   p95
phone network + transport (in)          60   120
endpointing wait (after speech)        300   500
STT final transcript                    80   200
LLM time-to-first-token                450  1100
sentence buffer to first clause         60   150
TTS time-to-first-audio                120   300
transport out + jitter buffer           90   180
sum of stage p50s                     1160
sum of stage p95s (WRONG as a p95)          2550
simulated end-to-end (n=20000)        1240  1951
share of turns over 1000 ms budget: 83.2%

== change 1: semantic turn detector, 300 -> 200 ms typical, but p95 rises 500 -> 900 ms ==
stage                                  p50   p95
phone network + transport (in)          60   120
endpointing wait (after speech)        200   900
STT final transcript                    80   200
LLM time-to-first-token                450  1100
sentence buffer to first clause         60   150
TTS time-to-first-audio                120   300
transport out + jitter buffer           90   180
sum of stage p50s                     1060
sum of stage p95s (WRONG as a p95)          2950
simulated end-to-end (n=20000)        1190  2163
share of turns over 1000 ms budget: 72.0%

== change 2: smaller LLM, ttft 450/1100 -> 250/500 ==
stage                                  p50   p95
phone network + transport (in)          60   120
endpointing wait (after speech)        300   500
STT final transcript                    80   200
LLM time-to-first-token                250   500
sentence buffer to first clause         60   150
TTS time-to-first-audio                120   300
transport out + jitter buffer           90   180
sum of stage p50s                      960
sum of stage p95s (WRONG as a p95)          1950
simulated end-to-end (n=20000)        1033  1415
share of turns over 1000 ms budget: 57.0%`, "Real output of python3 latency_budget.py (Python 3.12, seed 7, 20,000 simulated turns per scenario)."),
        p("Read the output carefully, because it contains three lessons that are easy to miss."),
        list([
          "**The median of the sum is not the sum of the medians.** The baseline's stage medians add to 1,160 ms, but the simulated end-to-end median is 1,240 ms. Right-skewed stages push the total's centre upward. Do not average stage medians and report that as your latency.",
          "**You cannot add percentiles.** Summing the stage p95s gives 2,550 ms, and the simulated end-to-end p95 is 1,951 ms. The truth sits between the sum of medians and the sum of p95s because it is unlikely that every stage is slow on the same turn. Measure the end-to-end percentile directly on real calls. (This simulation assumes independent stages; real stages can be correlated, for example when a loaded region slows everything at once, which makes real tails worse than this.)",
          "**Median wins and tail wins are different projects.** Change 1 (a semantic detector that is usually faster but sometimes waits longer) improves the median wait by 100 ms yet raises the end-to-end p95 from 1,951 to 2,163 ms in this toy. Change 2 (a smaller LLM) improves both. Whether Change 1 is good depends on whether your callers complain about the average or the worst turns.",
        ]),
        p("Where does a real budget get spent. In most cascaded systems I would expect three places to dominate: the wait before you decide the caller has finished, the LLM's time to first token (which grows with prompt length, so a bloated system prompt and long history cost you here, and prompt caching can help), and the transport. The roadmap says exactly this: turn detection is where much of the latency lives, and time-to-first-token and time-to-first-audio are the metrics that matter for the LLM and synthesis stages. Your own measurements decide the order."),
        callout('example', "Worked example: what a 1,000 ms target actually means", "Take the baseline medians: 60 transport in, 300 endpointing, 80 STT final, 450 LLM, 60 clause buffer, 120 TTS, 90 transport out. They add to 60 + 300 + 80 + 450 + 60 + 120 + 90 = 1,160 ms. To hit a 1,000 ms median you need to remove 160 ms. Options and their rough value: swap to a faster LLM tier (450 to 250 saves 200), or tighten endpointing (300 to 200 saves 100) at the price of more false cut-offs, or start the LLM speculatively on partial transcripts (saves some of the endpoint wait, costs wasted calls when the caller keeps talking). The point of a budget is that you pick the cheapest 160 ms, not that you shave everything."),
        callout('warning', "Do not tune against a single call", "A stopwatch on one test call tells you nothing about p95. Latency tuning needs a few hundred turns of recorded or simulated traffic, per-stage timing on every turn, and percentiles. The Pipecat quickstart sets enable_metrics and enable_usage_metrics on its pipeline parameters, which is the hook for collecting per-processor timing; LiveKit also emits metrics events. Wire this up before you tune anything."),
      ],
    },
    {
      id: 'turn-taking',
      title: '5. Turn-taking: VAD, endpointing and semantic turn detection',
      blocks: [
        p("Three different questions get blurred together, so separate them. **Is someone making sound right now** is voice activity detection. **Has this utterance ended** is endpointing. **Has this person finished their turn and expects me to speak** is turn detection. A person can pause mid-sentence (utterance has a gap, turn is not over), say a complete sentence and trail off (turn is over though silence is short), or say one word like yes (turn over, utterance tiny)."),
        p("The simplest design is a silence timer: after the VAD says speech stopped, wait N milliseconds, and if no speech resumed, commit the turn. It has one knob and a built-in trade-off. A short N is responsive and cuts people off when they pause to think or to read out a phone number. A long N never interrupts but makes every turn feel slow. You cannot win with one number because the right wait depends on what was said."),
        p("A semantic turn detector adds that missing information. It looks at the words (is the sentence grammatically finished, did it end in and or in the middle of a number), the sound (falling intonation, pitch, rhythm) or both, and chooses a short wait when the turn looks finished and a long wait when it does not. Below is a simulator with a toy rule standing in for a real model. The utterances are scripted, and each word has a silence after it, so we can count cut-offs exactly."),
        code('python', `"""Turn-taking simulation: silence-timer endpointing vs a toy completeness check, plus barge-in truncation.
Scripted data only. The 'semantic' detector is a toy rule, a stand-in for a real model."""
from dataclasses import dataclass

@dataclass(frozen=True)
class Utterance:
    label: str
    words: tuple[tuple[str, float], ...]  # (word, silence in seconds after that word)
    final_gap: float                       # silence after the last word (the caller now waits for a reply)

INCOMPLETE_ENDINGS = {"and", "my", "is", "at", "the", "um", "uh", "on", "for", "to", "number", "from"}

def utt(label: str, text: str, pauses: dict[int, float] | None = None) -> Utterance:
    pauses = pauses or {}
    words = tuple((t, pauses.get(i, 0.08)) for i, t in enumerate(text.split()))
    return Utterance(label, words, final_gap=2.0)

def silence_timer(u: Utterance, timeout: float):
    """Commit at the first gap >= timeout. Returns (words_committed, wait_after_last_word or None if cut off)."""
    spoken = []
    for i, (word, gap) in enumerate(u.words):
        spoken.append(word)
        last = i == len(u.words) - 1
        if (u.final_gap if last else gap) >= timeout:
            return spoken, (timeout if last else None)
    return spoken, None

def semantic(u: Utterance, base: float, extended: float):
    """After \`base\` silence commit only if the text looks finished; otherwise wait up to \`extended\`."""
    spoken = []
    for i, (word, gap) in enumerate(u.words):
        spoken.append(word)
        last = i == len(u.words) - 1
        looks_done = word.lower().strip(".,?") not in INCOMPLETE_ENDINGS
        if word.isdigit():  # a phone number is unfinished until 7 digits have been heard
            looks_done = sum(len(x) for x, _ in u.words[: i + 1] if x.isdigit()) >= 7
        needed = base if looks_done else extended
        if (u.final_gap if last else gap) >= needed:
            return spoken, (needed if last else None)
    return spoken, None

UTTS = [
    utt("clean",    "I would like to book a haircut tomorrow"),
    utt("thinking", "I would like um the haircut one", {3: 0.9}),
    utt("number",   "my number is 555 0142 and the name is Priya", {3: 0.7, 4: 0.25, 5: 0.8}),
    utt("short",    "yes"),
    utt("list",     "Tuesday or maybe Wednesday at three", {3: 0.65}),
]

PLANNED = [  # (sentence the model planned to say, seconds of audio)
    ("Sure, I can book that for you.", 1.8),
    ("We have openings Tuesday at 3 and Wednesday at 10.", 3.2),
    ("Which would you like?", 1.2),
]

def spoken_before(t_interrupt: float, plan, playback_lag: float = 0.0):
    """Keep only what had actually been played when the caller started speaking."""
    played_until = max(0.0, t_interrupt - playback_lag)
    kept, clock = [], 0.0
    for sentence, seconds in plan:
        if clock + seconds <= played_until:
            kept.append(sentence)
        elif clock < played_until:
            words = sentence.split()
            n = int(len(words) * (played_until - clock) / seconds)
            if n:
                kept.append(" ".join(words[:n]) + " [cut]")
            break
        else:
            break
        clock += seconds
    return kept

def score(name, policy, utterances):
    cut = 0
    waits = []
    for u in utterances:
        spoken, wait = policy(u)
        if len(spoken) < len(u.words):
            cut += 1
        else:
            waits.append(wait)
    print(f"{name:<24} cut-offs {cut}/{len(utterances)}   mean wait after real end {sum(waits)/len(waits)*1000:5.0f} ms")

def main():
    print("--- endpointing on 5 scripted caller turns (toy data, not a benchmark) ---")
    for t in (0.3, 0.5, 0.8, 1.2):
        score(f"silence timer {t:.1f}s", lambda u, t=t: silence_timer(u, t), UTTS)
    score("toy semantic 0.3s/1.2s", lambda u: semantic(u, 0.3, 1.2), UTTS)
    print("\\n--- barge-in: what goes into history ---")
    for t in (1.0, 3.0, 7.0):
        print(f"caller speaks at t={t:.1f}s -> history keeps: {spoken_before(t, PLANNED)}")
    print("naive (keep full plan)     ->", [s for s, _ in PLANNED])

if __name__ == "__main__":
    main()`, "turn_taking.py. Utterances are scripted data. The semantic function is a deliberately crude rule: it extends the wait after words like and, my, is, um and until a phone number has seven digits. Real detectors are learned models."),
        code('text', `--- endpointing on 5 scripted caller turns (toy data, not a benchmark) ---
silence timer 0.3s       cut-offs 3/5   mean wait after real end   300 ms
silence timer 0.5s       cut-offs 3/5   mean wait after real end   500 ms
silence timer 0.8s       cut-offs 2/5   mean wait after real end   800 ms
silence timer 1.2s       cut-offs 0/5   mean wait after real end  1200 ms
toy semantic 0.3s/1.2s   cut-offs 1/5   mean wait after real end   300 ms`, "Real output of python3 turn_taking.py, endpointing half. The barge-in half is in the next section."),
        p("Read the first block. A 0.3 s silence timer cuts off 3 of 5 turns: the caller who said um, the caller who paused inside their phone number, and the caller who paused between Wednesday and at three. Raising the timer to 1.2 s fixes all three and makes every turn wait 1.2 s. The toy semantic rule keeps the 300 ms wait on finished turns and cuts only 1 of 5. That one miss, the pause after Wednesday, is the honest part: the text Tuesday or maybe Wednesday looks complete to a rule, and a real model also has to guess. Semantic detection reduces the problem; it does not remove it."),
        callout('practice', "In practice: how Pipecat and LiveKit expose this", "Pipecat's docs describe VAD (Silero, running locally on CPU) as separate from turn strategies. VADParams has start_secs and stop_secs, both defaulting to 0.2, and the docs say STT latency figures are measured at that stop value so you should re-benchmark if you change it. The default turn-end strategy is Smart Turn, an AI model, wired as TurnAnalyzerUserTurnStopStrategy with LocalSmartTurnAnalyzerV3; the alternative SpeechTimeoutUserTurnStopStrategy waits a set time after silence. For noisy audio the docs advise an input audio filter rather than raising VAD thresholds. LiveKit's turns docs list turn_detection modes: a turn detector model (the default), vad, stt (the STT's own endpointing), realtime_llm and manual, and describe min_delay and max_delay endpointing bounds. (Sources: Pipecat speech-input docs, LiveKit turns docs, read December 2026.)"),
        callout('practice', "In practice: LiveKit's turn detector numbers", "LiveKit's turn detector page says its multimodal detector takes the user's audio (intonation, pitch, rhythm), has a v1 variant that also reads the agent's last message and a v1-mini variant that uses audio only, and covers 14 languages. It says a prediction timeout is within about a second, after which the agent commits the turn. With the detector the default endpointing delays drop from 0.5 and 3.0 seconds to 0.3 and 2.5 seconds. The older text detector (now marked deprecated) is described as adding roughly 50 to 160 ms per turn. I am reporting the page as read; I did not measure any of these. (Source: LiveKit turn detector docs, December 2026.)"),
        p("What I would do on Monday. Start with the framework default turn detection, because both Pipecat and LiveKit ship a tuned semantic model as the default, and measure false cut-offs and silent gaps on a handful of scripted callers (section 9). Only then adjust. Tune per use case: a phone-number capture state deserves a long wait or a DTMF fallback, while a yes or no confirmation can use a short one. One cheap idea worth testing: let the agent change its own endpointing by conversation state, long while collecting digits and short for a yes or no. I have not seen measured results for it, so test it with your own scripted callers."),
      ],
    },
    {
      id: 'barge-in',
      title: '6. Barge-in and history truncation',
      blocks: [
        p("When the caller starts talking over the agent, three things must happen quickly and in order. Stop the audio the caller is hearing. Cancel any generation or synthesis still in flight. And record in the conversation history what the agent actually said, not what it planned to say. The third is the one people forget, and it is the one that makes the agent confused two turns later."),
        p("Here is the failure. The model planned a three-sentence reply listing two appointment slots. The caller interrupted after the first four words of sentence two. If you append the full planned reply to the history, the model believes the caller heard both slots. On the next turn the caller says the second one, and the model happily books a slot the caller never heard. Truncating the history to the spoken portion makes the model re-offer the slots. The simulator below does the truncation with word-level proportional timing."),
        code('text', `--- barge-in: what goes into history ---
caller speaks at t=1.0s -> history keeps: ['Sure, I can [cut]']
caller speaks at t=3.0s -> history keeps: ['Sure, I can book that for you.', 'We have openings [cut]']
caller speaks at t=7.0s -> history keeps: ['Sure, I can book that for you.', 'We have openings Tuesday at 3 and Wednesday at 10.', 'Which would you like?']
naive (keep full plan)     -> ['Sure, I can book that for you.', 'We have openings Tuesday at 3 and Wednesday at 10.', 'Which would you like?']`, "The barge-in half of the same run. At t=3.0 s the caller has heard the whole first sentence and a slice of the second; the history keeps exactly that, marked [cut]."),
        callout('example', "Worked example: the arithmetic of what was heard", "The plan is three sentences of 1.8 s, 3.2 s and 1.2 s of audio, 6.2 s in total. The caller starts speaking 3.0 s after playback began. But audio you have sent is not audio they have heard: a jitter buffer and any provider queue can hold a few hundred milliseconds. With a 0.25 s playback lag the caller has really heard 2.75 s. Sentence one ends at 1.8 s, so it is fully heard. Sentence two started at 1.8 s, so 0.95 s of its 3.2 s has played, which is 0.95 / 3.2 = 30 percent. The sentence has 10 words, so 30 percent is about 3 words, and the code keeps int(10 x 0.95 / 3.2) = 2 words: We have [cut]. Run with playback_lag 0.25 it printed exactly that. Without the lag correction you would credit the caller with one extra word."),
        p("Mechanisms differ by stack, and it pays to know which one you are on."),
        list([
          "**Frameworks (Pipecat, LiveKit).** Pipecat's interruptions docs say only the words actually spoken reach the LLM context: the output transport pushes text downstream in sync with playback, so text that never played never reaches the assistant aggregator, which commits the spoken portion on interruption. An on_assistant_turn_stopped event reports the committed text and whether the turn was interrupted. That is also why the quickstart pipeline places the assistant aggregator after transport.output(): it sits where it only sees text released with the audio. If the caller makes a noise and nothing is transcribed, no new user message is added and by default the LLM runs once; an empty_user_turn parameter on the user aggregator params controls that.",
          "**Realtime APIs.** OpenAI's Realtime guide says that with VAD enabled the server cancels the running response on user speech and automatically truncates unplayed audio for WebRTC and SIP. Over a WebSocket you must stop playback and handle truncation yourself, sending a conversation.item.truncate event with the item id, content index and audio_end_ms, the amount of audio the user actually heard. The guide notes the transcript for the unplayed part is removed but the result is not a precisely truncated transcript.",
          "**Telephony transports.** Twilio Media Streams has a clear message that empties audio you already sent, and a mark message that tells you when a given piece of audio finished playing. Marks are how you learn what was actually heard: after a clear, Twilio returns marks for the dropped items, so you can tell played from unplayed.",
        ]),
        p("Interruptions have a second problem: false positives. A cough, a car horn or the agent's own voice leaking back into the microphone (echo) can trigger the VAD. If every blip stops the agent mid-word the call feels broken. LiveKit's docs name this a false interruption, a VAD-triggered interruption where no words were transcribed, and give two settings: false_interruption_timeout (how long to wait in silence before declaring it false) and resume_false_interruption (continue speaking from where it stopped). They also list min_duration and min_words thresholds, and an adaptive mode meant to tell a true interruption from backchannel sounds like mm-hm. Echo itself is best solved before the VAD, with acoustic echo cancellation in the client or telephony leg, rather than with thresholds."),
        callout('warning', "Interruptions and tools that change the world", "Pipecat's function-calling docs say cancel_on_interruption defaults to True: a tool call started by the model is synchronous, and if the caller interrupts, the call is cancelled. That is right for a lookup and dangerous for a booking that is half sent. Setting it to False makes the call asynchronous: the conversation continues while it runs and a late result is injected back into context as a developer message. For write tools, make the backend idempotent (a key derived from the call id) so a cancelled-then-retried booking cannot double-book, and decide explicitly which behaviour you want."),
      ],
    },
    {
      id: 'tool-latency',
      title: '7. Masking tool latency',
      blocks: [
        p("A tool call can take a second or two: a calendar lookup, a CRM query, a payment check. In text that is a spinner. In voice it is dead air, and dead air makes people say hello or hang up. The craft is to keep the line alive without lying and without over-talking."),
        p("There are four moves. **Filler after a threshold**: start the tool, and if it is still running after a short threshold (a few hundred milliseconds), say a short acknowledgment. Fast tools then get no filler at all, which sounds better than a reflexive One moment before every lookup. **Parallelize**: when the model asks for several independent lookups, run them together, and start obvious ones before the model asks (speculative prefetch, for read-only data only). **Narrate meaningfully** for long work: instead of one filler, give a status update at a sensible interval (I am checking Tuesday now). **Shorten the path**: cache hot lookups, keep the tool backend in the same region as the voice workers, and return compact results so the next LLM call has less to read."),
        code('python', `"""Mask a slow tool call: start the call, say a filler only if it is still running after FILLER_AFTER seconds."""
import asyncio, time

FILLER_AFTER = 0.4
T0 = time.perf_counter()
def say(msg): print(f"[{time.perf_counter()-T0:5.2f}s] BOT: {msg}")

async def check_availability(day: str, delay: float):
    await asyncio.sleep(delay)        # stands in for your backend
    return ["3pm", "5pm"]

async def answer(day: str, tool_delay: float):
    call = asyncio.create_task(check_availability(day, tool_delay))
    done, _ = await asyncio.wait({call}, timeout=FILLER_AFTER)
    if not done:
        say("One moment while I check the calendar.")   # filler only when needed
    slots = await call
    say(f"On {day} I have {' and '.join(slots)}.")

async def main():
    print("fast tool (0.15 s): no filler expected"); await answer("Tuesday", 0.15)
    print("slow tool (1.80 s): filler at 0.4 s");    await answer("Wednesday", 1.8)
asyncio.run(main())`, "mask_tool.py. The tool is started immediately; asyncio.wait with a timeout decides whether a filler is needed. The filler is spoken by the agent, so it must also be recorded in the conversation history."),
        code('text', `fast tool (0.15 s): no filler expected
[ 0.15s] BOT: On Tuesday I have 3pm and 5pm.
slow tool (1.80 s): filler at 0.4 s
[ 0.55s] BOT: One moment while I check the calendar.
[ 1.96s] BOT: On Wednesday I have 3pm and 5pm.`, "Real output. Timestamps are cumulative across both calls in one process: the fast tool needs no filler, and the slow one triggers the filler at about 0.4 s into its own call (0.55 s on the shared clock)."),
        p("Three cautions. First, the filler is real speech: it enters the history, can be interrupted, and counts against turn-taking like anything else. Second, never speculate on writes; prefetching an availability lookup is free, prefetching a booking is not. Third, a filler with no result is a worse experience than silence if the tool fails. Make tool timeouts short, return an error the model can act on, and let the agent say what happened rather than waiting."),
        callout('practice', "In practice: Pipecat's async tool option", "Besides cancel_on_interruption, Pipecat's function-calling docs describe a per-tool timeout_secs override and say that with an asynchronous call (cancel_on_interruption set to False) the conversation continues while the function runs. A late result comes back as a developer message in context. That gives you a built-in way to let the agent keep talking while a slow tool finishes, at the cost of reasoning about a result that arrives after the topic may have moved on. (Source: Pipecat function-calling docs, read December 2026.)"),
      ],
    },
    {
      id: 'frameworks',
      title: '8. Frameworks and platforms: Pipecat, LiveKit Agents, and the managed options',
      blocks: [
        p("You rarely build the audio harness from raw sockets. The two open-source frameworks the roadmap names are Pipecat and LiveKit Agents. They solve the same problems with different shapes, and the sensible way to choose is to read both quickstarts and build the same small agent in each."),
        p("Pipecat describes itself as an open-source Python framework for voice and multimodal AI pipelines, BSD-2 licensed, orchestrating many AI services. Its model is the frame pipeline from section 3: you list processors in order (transport input, STT, user aggregator, LLM, TTS, transport output, assistant aggregator) and run them in a worker. LiveKit Agents describes agents as Python or Node.js programs that join LiveKit rooms as realtime participants; an agent server is dispatched to rooms, and the SDK handles streaming audio through an STT-LLM-TTS pipeline, turn detection, interruptions and LLM orchestration. Its model is a session object configured with models and turn options."),
        table("What each handles for you, from the docs I read. Verify specifics against the current release.", ["Concern", "Pipecat", "LiveKit Agents"], [
          ["Shape", "Pipeline of frame processors, you assemble it", "AgentSession with stt, llm, tts and turn options, plus Agent classes"],
          ["Transport", "Pluggable (the quickstart shows Daily and a WebRTC transport)", "LiveKit rooms; check LiveKit's telephony docs for SIP (not read for this chapter)"],
          ["VAD and turns", "Silero VAD and user turn strategies, Smart Turn by default", "Turn detector model by default, plus vad, stt, realtime_llm, manual modes"],
          ["Interruptions", "On by default, only spoken text enters context", "Interruption settings, false-interruption recovery, per-speech allow_interruptions"],
          ["Tools", "Direct functions with docstring-derived schemas, cancel_on_interruption", "function_tool decorator on Agent methods"],
          ["Hosting", "Pipecat Cloud or self-hosted", "LiveKit Cloud (lk agent deploy) or self-hosted"],
        ]),
        p("The managed platforms the roadmap names (Vapi, Retell) bundle the pipeline, telephony and dashboards behind configuration. I did not read their docs for this chapter, so I will only say what the roadmap says: understand the underlying pipeline first, because the platform's knobs are the same latency and turn-taking decisions with a nicer UI, and you need to know what you are tuning. The roadmap's own advice is to skip vendor-specific voice platforms until you understand the pipeline."),
        p("Here are both skeletons for the same appointment-booking agent. They are marked not executed: they need provider keys, a transport and the frameworks installed, and package paths move between releases. They are copied in shape from the quickstarts and tool docs I read, with placeholders where the docs use specific model ids."),
        code('python', `# NOT EXECUTED. Shape taken from the Pipecat quickstart and function-calling docs (read December 2026).
# Class names and module paths move between releases: run \`pipecat init quickstart\` and copy its imports.
import os

from pipecat.services.cartesia.tts import CartesiaTTSService
from pipecat.services.deepgram.stt import DeepgramSTTService
from pipecat.services.openai.responses.llm import OpenAIResponsesLLMService
from pipecat.services.llm_service import FunctionCallParams
# ...plus Pipeline, PipelineWorker, PipelineParams, WorkerRunner, LLMContext, LLMContextAggregatorPair,
#    LLMUserAggregatorParams, SileroVADAnalyzer, create_transport: see the scaffolded bot.py

async def check_availability(params: FunctionCallParams, day: str):
    """Look up open appointment slots.

    Args:
        day: Weekday name, e.g. "Tuesday".
    """
    slots = await call_my_backend("GET", f"/slots?day={day}")      # your API; has its own timeout
    await params.result_callback({"slots": slots})

# A write tool must not be cancelled half way by a caller who coughs: see cancel_on_interruption below.
# from pipecat.adapters.llm.schemas.direct_function import tool_options
# @tool_options(cancel_on_interruption=False, timeout_secs=10)
async def book_appointment(params: FunctionCallParams, day: str, time: str, name: str):
    """Book a slot. Only call after the caller has confirmed day, time and name.

    Args:
        day: Weekday name.
        time: 24h time, e.g. "15:00".
        name: Caller's name.
    """
    booking = await call_my_backend("POST", "/bookings", {"day": day, "time": time, "name": name},
                                    idempotency_key=params.tool_call_id)   # retries must not double-book
    await params.result_callback({"booking_id": booking["id"]})

stt = DeepgramSTTService(api_key=os.getenv("DEEPGRAM_API_KEY"))
tts = CartesiaTTSService(api_key=os.getenv("CARTESIA_API_KEY"),
                         settings=CartesiaTTSService.Settings(voice=os.getenv("CARTESIA_VOICE_ID")))
llm = OpenAIResponsesLLMService(api_key=os.getenv("OPENAI_API_KEY"),
                                settings=OpenAIResponsesLLMService.Settings(
                                    model=os.getenv("OPENAI_MODEL"),
                                    system_instruction="You book appointments by phone. Keep replies to one or two short sentences."))

context = LLMContext(tools=[check_availability, book_appointment])
user_aggregator, assistant_aggregator = LLMContextAggregatorPair(
    context, user_params=LLMUserAggregatorParams(vad_analyzer=SileroVADAnalyzer()))

pipeline = Pipeline([
    transport.input(),     # caller audio in
    stt,                   # speech -> text frames
    user_aggregator,       # VAD + turn strategies decide when the user's turn is over
    llm,                   # text -> text (+ tool calls)
    tts,                   # text -> audio frames
    transport.output(),    # audio out; text is released in step with playback
    assistant_aggregator,  # AFTER transport.output(): records only what was actually spoken
])
worker = PipelineWorker(pipeline, params=PipelineParams(enable_metrics=True, enable_usage_metrics=True))`, "Pipecat skeleton, NOT EXECUTED. Notice the assistant aggregator after transport.output(), the VAD analyzer on the user aggregator, and tools as plain async functions whose docstrings become the schema."),
        code('python', `# NOT EXECUTED. Shape taken from the LiveKit Agents voice quickstart, turns and tools docs (read December 2026).
from typing import Any
from livekit import agents
from livekit.agents import Agent, AgentServer, AgentSession, RunContext, TurnHandlingOptions, function_tool, inference

class Receptionist(Agent):
    def __init__(self) -> None:
        super().__init__(instructions="You book appointments by phone. Keep replies to one or two short sentences.")

    @function_tool()
    async def check_availability(self, context: RunContext, day: str) -> dict[str, Any]:
        """Look up open appointment slots.

        Args:
            day: Weekday name, e.g. "Tuesday".
        """
        return {"slots": await call_my_backend("GET", f"/slots?day={day}")}

    @function_tool()
    async def book_appointment(self, context: RunContext, day: str, time: str, name: str) -> dict[str, Any]:
        """Book a slot. Only call after the caller has confirmed day, time and name."""
        booking = await call_my_backend("POST", "/bookings", {"day": day, "time": time, "name": name},
                                        idempotency_key=f"{day}-{time}-{name}")  # derive your own key
        return {"booking_id": booking["id"]}

server = AgentServer()

@server.rtc_session(agent_name="receptionist")
async def entrypoint(ctx: agents.JobContext):
    session = AgentSession(
        stt=inference.STT(model="<stt-model-id>"),
        llm=inference.LLM(model="<llm-model-id>"),
        tts=inference.TTS(model="<tts-model-id>", voice="<voice-id>"),
        turn_handling=TurnHandlingOptions(
            turn_detection=inference.TurnDetector(),   # or "vad", "stt", "realtime_llm", "manual"
            interruption={"false_interruption_timeout": 2.0, "resume_false_interruption": True},
        ),
    )
    await session.start(room=ctx.room, agent=Receptionist())
    await session.generate_reply(instructions="Greet the caller and ask how you can help.")

if __name__ == "__main__":
    agents.cli.run_app(server)`, "LiveKit Agents skeleton, NOT EXECUTED. Notice that turn detection and interruption behaviour are configuration on the session and that tools are decorated methods on the agent class. Run with lk agent dev per the quickstart."),
        callout('practice', "In practice: how LiveKit says to run and deploy", "LiveKit's voice AI quickstart scaffolds an agent with lk agent init and a starter template, runs it locally with lk agent dev (which prints an Agent Console link where you start a session and speak), and deploys to LiveKit Cloud with lk agent create and later lk agent deploy. The quickstart code builds an AgentServer, registers an rtc_session entrypoint and calls agents.cli.run_app. Note that its example uses LiveKit Inference model ids; I replaced them with placeholders because model ids change. (Source: LiveKit voice AI quickstart, read December 2026.)"),
      ],
    },
    {
      id: 'telephony',
      title: '9. Telephony, audio quality, and consent',
      blocks: [
        p("A browser demo hides most of what makes phone calls hard. The phone network carries narrow-band audio, adds its own delay, brings noise and cheap handsets, and arrives through a chain of carriers. Your agent is a program on a server; to reach a real number you need a provider that bridges the PSTN to IP, which in practice means SIP trunks or a programmable-voice provider such as Twilio or Telnyx, as the roadmap names."),
        p("A common integration is a media stream: the provider opens a WebSocket to your server and sends the call's audio in small base64 chunks, and you send audio back. Twilio's Media Streams docs describe this precisely. Bidirectional streaming is started with a Connect and Stream instruction, one bidirectional stream is allowed per call, and the audio in both directions is mu-law (audio/x-mulaw) at 8 kHz, mono, base64-encoded. Messages from Twilio include connected, start, media, dtmf, stop and mark; messages you send are media, mark, clear and dtmf. The 8 kHz point matters: telephone audio is low fidelity, so STT accuracy on calls is typically worse than on a clean 16 kHz browser microphone, and keyword boosting for names and domain terms pays off more."),
        list([
          "**SIP and phone numbers.** A provider gives you numbers and routes inbound calls to your webhook or SIP endpoint; outbound calls go the other way. Agent frameworks connect this to your pipeline, but I did not read either framework's telephony docs for this chapter, so check the current docs for your provider and framework pairing; the glue changes.",
          "**DTMF.** Keypad tones are the reliable channel for numbers: account ids, PINs, and menu choices. Twilio's docs say DTMF is supported in both directions on a media stream (a dtmf message arrives when a key is pressed, and you can send digits into the call). Use it as the fallback when speech recognition struggles with digits.",
          "**Call transfer and voicemail.** A good agent knows when to hand to a person (a transfer instruction to the provider, with context passed along) and, on outbound calls, detects answering machines so it does not read a script to a beep. Voicemail detection is imperfect; design the opening line so it still works on a machine.",
          "**Audio quality problems.** Noise, accents, domain vocabulary, crosstalk and echo are the usual list. Fixes are layered: noise filtering on the input (Pipecat's docs recommend an input audio filter over raising VAD thresholds, and LiveKit's quickstart shows a noise-cancellation plugin), keyword or phrase boosting in the STT for names and product terms, acoustic echo cancellation at the client or telephony leg, and a confirm-back step (I have Priya Shah, is that right) for critical captures.",
        ]),
        callout('warning', "Recording, consent and regulation: do not guess", "Recording or transcribing a call, and calling people with an automated voice, are regulated, and the rules differ by country and by state. In some jurisdictions every party must consent to a recording. I could not open a primary legal source while writing this chapter, so I will not quote a rule. What I can say as an engineer is how to build so you can comply: play a clear disclosure at the start of every call before you record or transcribe, store the consent decision with the call record, make recording and retention configurable per jurisdiction, minimize and redact sensitive data (card numbers, health details) in transcripts and logs, and ask a lawyer before you launch outbound calling. The roadmap lists recording consent and regulation as part of telephony for a reason: it is a launch blocker, not a footnote."),
        callout('practice', "In practice: why marks matter on a phone line", "Twilio's media streams docs describe mark as the mechanism that tells your server when audio you sent has finished playing, and say that after you send clear, Twilio empties buffered audio, discards DTMF digits it has not yet sent, and returns marks for pending items. That is the primitive that lets a phone-based agent know what the caller actually heard, which feeds the history truncation in section 6. (Source: Twilio Media Streams WebSocket messages docs, read December 2026.)"),
      ],
    },
    {
      id: 'evaluation',
      title: '10. Evaluating voice agents with simulated callers',
      blocks: [
        p("You cannot judge a voice agent by talking to it for five minutes. The things that go wrong are statistical: how often is a caller cut off, what is the 95th percentile silence, how often does a booking complete when the caller hesitates. The roadmap lists the metrics: simulated callers, per-turn latency percentiles, interruption and false-cutoff rates, task completion, and cost per minute."),
        p("A simulated caller is a script or a model that plays the caller. At the cheapest level it is scripted turns with controlled hesitations, as in the simulator below. One level up it is an LLM playing a persona (the impatient one, the one who corrects themselves) talking to your agent through a text or audio interface. At the top it is synthetic or recorded audio, with noise added, fed through the real pipeline. Each level catches different bugs: scripted text catches logic and turn policy, LLM personas catch conversation-flow bugs, and audio catches STT, VAD, echo and transport bugs. Start at the cheapest level that can fail."),
        code('python', `"""Simulated-caller evaluation: scripted callers x an endpointing policy, with a fake booking agent. No audio, no API key."""
import random, re, statistics
from turn_taking import utt, silence_timer, semantic

# Each persona = the turns a caller will say, in order. Hesitations are encoded as pauses (seconds).
PERSONAS = {
  "decisive":   [utt("d1", "book a haircut tuesday at three"), utt("d2", "Priya Shah"), utt("d3", "yes")],
  "hesitant":   [utt("h1", "I need um a haircut", {3: 0.9}), utt("h2", "tuesday or maybe wednesday at three", {3: 0.65}), utt("h3", "Priya Shah"), utt("h4", "yes")],
  "number-giver": [utt("n1", "haircut tuesday at three"), utt("n2", "my number is 555 0142 and my name is Priya", {3: 0.7, 4: 0.25, 5: 0.8}), utt("n3", "yes")],
}

class FakeBookingAgent:
    """Needs a service, a day and a name before it will call the tool. Parses whatever text it was handed."""
    def __init__(self): self.slots = {}; self.booked = False; self.tool_calls = 0
    def hear(self, words):
        text = " ".join(words).lower()
        if m := re.search(r"(haircut)", text): self.slots["service"] = m.group(1)
        if m := re.search(r"(tuesday|wednesday)", text): self.slots["day"] = self.slots.get("day") or m.group(1)
        if m := re.search(r"(?:name is|^)\\s*(priya shah|priya)", text): self.slots["name"] = m.group(1)
        if text.strip() == "yes" and {"service", "day", "name"} <= self.slots.keys() and not self.booked:
            self.tool_calls += 1; self.booked = True

def run(policy, seed):
    rng = random.Random(seed)
    results = []
    for name, turns in PERSONAS.items():
        agent, cutoffs, lat = FakeBookingAgent(), 0, []
        for u in turns:
            committed, wait = policy(u)
            if len(committed) < len(u.words):
                cutoffs += 1          # agent answers a half-sentence; the remaining words become a new turn
                agent.hear(committed)
                if rng.random() < 0.5:  # ASSUMPTION: half the time the caller repeats the lost part, half the time they give up
                    agent.hear([w for w, _ in u.words[len(committed):]])
            else:
                agent.hear(committed)
                lat.append((wait or 0) * 1000 + rng.lognormvariate(6.4, 0.35))  # + assumed downstream ms
        results.append((name, agent.booked, cutoffs, len(turns), lat))
    return results

def summarize(label, policy):
    allres = [r for seed in range(200) for r in run(policy, seed)]
    done = sum(r[1] for r in allres) / len(allres)
    cut = sum(r[2] for r in allres) / sum(r[3] for r in allres)
    lat = sorted(x for r in allres for x in r[4])
    p50, p95 = lat[len(lat)//2], lat[int(len(lat)*.95)]
    print(f"{label:<24} completion {done:5.0%}  false-cutoff rate {cut:5.1%}  latency p50 {p50:5.0f} ms  p95 {p95:5.0f} ms")

summarize("silence timer 0.5s", lambda u: silence_timer(u, 0.5))
summarize("silence timer 1.2s", lambda u: silence_timer(u, 1.2))
summarize("toy semantic 0.3/1.2", lambda u: semantic(u, 0.3, 1.2))`, "sim_caller_eval.py. Three scripted personas run against three endpointing policies. The fake booking agent needs service, day and name before it will call the booking tool. After a cut-off, the caller repeats the lost part half the time (an assumption stated in the code)."),
        code('text', `silence timer 0.5s       completion   62%  false-cutoff rate 30.0%  latency p50  1099 ms  p95  1588 ms
silence timer 1.2s       completion  100%  false-cutoff rate  0.0%  latency p50  1806 ms  p95  2270 ms
toy semantic 0.3/1.2     completion   80%  false-cutoff rate 20.0%  latency p50   899 ms  p95  1353 ms`, "Real output of python3 sim_caller_eval.py, 200 seeds per policy. The latency column adds an assumed downstream time to the endpointing wait, so read the ordering, not the absolute milliseconds."),
        p("What this tells you, and what it does not. The 0.5 s silence timer is fast but cuts off 30 percent of turns and completes only 62 percent of tasks. The 1.2 s timer never cuts anyone off and completes everything, but median latency jumps to about 1.8 s in this toy. The toy semantic rule lands in between on completion (80 percent) and is fastest at the median. This is a harness demonstration, not a result about any product: the callers and the detector are scripted and tiny. The value is the pattern: one table that ties turn policy to completion, cut-offs and latency, which you can re-run after every change."),
        callout('example', "Worked example: cost per call, from the shape of the context", "A 20-turn call where the system prompt is 800 tokens, each caller turn adds 60 tokens and each agent turn adds 80. Without caching, turn k sends 800 + 140 x (k - 1) + 60 input tokens. Summed over 20 turns: 20 x 860 = 17,200 for the fixed part plus 140 x (0 + 1 + ... + 19) = 140 x 190 = 26,600 for the growing history, so 43,800 input tokens for the call, plus 20 x 80 = 1,600 output tokens. The history term grows with the square of the turn count, which is why long calls get expensive and why prompt caching and history summarization matter. Multiply by your provider's current per-token prices (check current pricing), then add STT per minute, TTS per character and telephony per minute to get cost per minute."),
        p("Metrics worth a dashboard from day one: end-to-end latency p50, p95 and p99; the three sub-intervals from section 4; false-cutoff rate (agent started speaking before the caller finished); missed-barge-in rate (caller spoke and the agent kept talking); task completion; transfer rate; cost per minute; and word error rate on a labelled sample for the words that matter, such as names and numbers. For false cut-offs, define it operationally: a caller utterance is split by the agent into two committed turns less than some interval apart."),
      ],
    },
    {
      id: 'build-it',
      title: '11. Build it, debug it, and what connects to it',
      blocks: [
        p("The syllabus use case: build a voice agent with Pipecat or LiveKit that books appointments by calling tools on your backend, instrument per-stage timing and plot p50 and p95, tune turn detection and handle interruptions, test with noisy audio, connect a phone number, and write up where the latency went. Here is the order I would work in, each step with a check that tells you it worked."),
        list([
          "**Backend first, as a text agent.** Two tools on your own API: check_availability(day) and book_appointment(day, time, name). Make booking idempotent on a key. Test the text agent with scripted conversations and a fake model, exactly as in the other chapters of this vertical. If the text agent is flaky, the voice agent will be worse.",
          "**Browser voice with one framework.** Use the quickstart's browser transport. Check: you can complete a booking by voice, and the transcript in your logs matches what you said.",
          "**Instrument before tuning.** Record per-stage timings on every turn: end of speech to turn committed, to first LLM token, to first audio. Store them as rows (call id, turn number, interval, milliseconds). Check: you can print p50 and p95 per interval for 50 turns.",
          "**Tune turn detection with simulated callers.** Reuse the harness from section 10 with your three personas. Record false-cutoff rate and completion before and after each change, one change at a time.",
          "**Handle interruptions correctly.** Test by speaking over the agent. Check the history after an interruption: it must contain only the spoken part, and a booking started before the interruption must neither double-book nor vanish.",
          "**Add noise.** Mix recorded background noise into test audio at a few levels, add an input noise filter and keyword boosting for your names, and compare word error rate on names before and after.",
          "**Connect a phone number.** Use a provider trunk or media stream. Add the consent disclosure, a DTMF fallback for phone numbers, and a transfer path. Check: a real call completes a booking, and the latency distribution on the phone leg is measured separately from the browser.",
          "**Write up the latency.** A table of stage, p50, p95 before and after each change, plus the false-cutoff and completion numbers. The write-up is the deliverable that makes the project credible.",
        ], true),
        p("Now a debugging walk-through. Below is a realistic-looking set of per-turn timings from a hypothetical call, labelled illustrative. The complaint: the caller says the agent is slow and sometimes talks over them."),
        code('text', `call c_8f2a (ILLUSTRATIVE, not real data)
turn  caller_text                         endpoint_ms  stt_final_ms  llm_ttft_ms  tts_first_audio_ms  total_ms  flags
  1   "I need a haircut tuesday"                   310           90          480                 130      1010
  2   "my number is five five five"                300           85          470                 125       980   agent_spoke_before_end
  3   "oh four one two"                            305           80          495                 130      1010   caller_repeated_digits
  4   "yes"                                        310           70          470                 120       970
  5   "thanks"                                     300           75         1850                 125      2350   tool_call_in_flight`, "Reading evidence. Turns 2 and 3 are one utterance split in two: the 300 ms endpointing wait fired inside a phone-number pause. Turn 5 is slow for a different reason: the LLM time to first token is 1,850 ms because a tool call was running."),
        p("Diagnosis, from evidence rather than guesses. Turns 1 to 4 sit near 1,000 ms with a stable endpointing wait of about 300 ms; the budget there is fine. The complaint about talking over comes from turns 2 and 3: the endpointing wait fired at 300 ms inside a pause between digit groups, so the agent answered a half-number, then the caller repeated the digits. That is a turn-policy problem, not a latency problem. The fix is state-dependent endpointing (a longer wait while collecting a phone number) or a DTMF fallback, then re-run the scripted number-giver persona to confirm cut-offs drop. Turn 5's 2,350 ms is a tool-latency problem: apply the filler-after-threshold from section 7, and look at why the tool took so long. Different symptoms, different fixes, and only per-turn timing separates them."),
        callout('practice', "In practice: what to write in the README", "The roadmap's own advice for a flagship project is to publish a README with architecture, an honest list of failures you hit, what you changed, and numbers before and after. For a voice agent that means the stage-by-stage latency table, the false-cutoff rate before and after turn tuning, and the incident where the agent double-booked or lost a booking on an interruption. Measured failures you can describe in detail are what make the project convincing. (Source: the AI Agents Roadmap, December 2026.)"),
        p("Voice reuses most of the other chapters. The backend tools are tool design (topic 4) with a harder latency requirement. Evals (topic 8) and the Vertical 3 chapters on graders and simulated environments carry over directly: a scripted caller is an environment and the completion check is a grader. Observability (topic 9) provides the per-turn timing spans; log them as spans per stage so a slow call is a trace you can open. Reliability and cost (topics 15 and 20) apply to retries, fallbacks and cost per minute. Security (topic 10) applies because a caller can say prompt injection out loud, so the same tool permissions and approvals apply, with extra care for spoken confirmations of money or identity."),
        p("For your own projects, the Deep Research Agent and Verity builds are text systems, and the optional voice front end in the roadmap's flagship project suggests the same backend with a Pipecat or LiveKit front. Keep the backend unchanged and add a thin voice layer, so the voice work is isolated and measurable."),
        list([
          "Voice is a text agent plus a real-time audio harness. Most voice bugs are turn-taking bugs, not model bugs.",
          "Latency is a sum of first-chunk latencies across streamed stages. Budget it by stage, measure percentiles end to end, and remember that medians and p95s do not add.",
          "Silence timers trade responsiveness against cut-offs. Semantic turn detection reduces the trade-off but does not remove it; tune with scripted callers, not by ear.",
          "On barge-in, stop the audio, cancel the work, and write only the spoken part to history. Know what your stack does for you (frameworks, realtime API, telephony marks) and what you must do yourself.",
          "Evaluate with simulated callers and record false-cutoff rate, completion, latency percentiles and cost per minute. Treat recording consent and regulation as a launch requirement.",
        ]),
      ],
    },
  ],
  sources: [
    { title: "Pipecat: introduction", url: "https://docs.pipecat.ai/getting-started/introduction", note: "Opened. Open-source Python framework for voice and multimodal pipelines, BSD-2." },
    { title: "Pipecat: quickstart", url: "https://docs.pipecat.ai/pipecat/get-started/quickstart.md", note: "Opened. Source of the pipeline order, PipelineWorker with metrics, and Silero VAD on the user aggregator in the skeleton." },
    { title: "Pipecat: speech input, VAD and turn strategies", url: "https://docs.pipecat.ai/pipecat/learn/speech-input.md", note: "Opened. VADParams defaults, Smart Turn as default strategy, user turn strategies, interruptions on by default." },
    { title: "Pipecat: function calling", url: "https://docs.pipecat.ai/pipecat/learn/function-calling.md", note: "Opened. Direct functions, FunctionCallParams, cancel_on_interruption and timeout_secs." },
    { title: "Pipecat: interruptions", url: "https://docs.pipecat.ai/pipecat/fundamentals/interruptions.md", note: "Opened. Only spoken words reach the LLM context, empty interruptions, enable_interruptions, on_assistant_turn_stopped." },
    { title: "LiveKit Agents: overview", url: "https://docs.livekit.io/agents/", note: "Opened. Agents as realtime participants, STT-LLM-TTS pipeline, agent server dispatch." },
    { title: "LiveKit Agents: voice AI quickstart", url: "https://docs.livekit.io/agents/start/voice-ai.md", note: "Opened. AgentServer, rtc_session, AgentSession, TurnHandlingOptions, lk agent dev and deploy commands." },
    { title: "LiveKit Agents: turns", url: "https://docs.livekit.io/agents/logic/turns.md", note: "Opened. turn_detection modes, endpointing delays, interruption and false-interruption settings." },
    { title: "LiveKit Agents: turn detector model", url: "https://docs.livekit.io/agents/logic/turns/turn-detector.md", note: "Opened. Multimodal detector v1 and v1-mini, endpointing defaults with and without the detector, deprecated text detector latency." },
    { title: "LiveKit Agents: defining tools", url: "https://docs.livekit.io/agents/logic/tools/definition.md", note: "Opened. function_tool decorator on Agent methods and RunContext." },
    { title: "OpenAI: Realtime conversations guide", url: "https://developers.openai.com/api/docs/guides/realtime-conversations", note: "Opened. Stateful session, VAD default, WebRTC versus WebSocket, interruption truncation and conversation.item.truncate." },
    { title: "Twilio: Media Streams overview", url: "https://www.twilio.com/docs/voice/media-streams", note: "Opened. Bidirectional streams via Connect and Stream, one per call, DTMF both directions." },
    { title: "Twilio: Media Streams WebSocket messages", url: "https://www.twilio.com/docs/voice/media-streams/websocket-messages", note: "Opened. mu-law 8 kHz mono base64 audio, message types, clear and mark semantics." },
  ],
}
