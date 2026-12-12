import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ALL_CHAINS } from '../content'
import { StepRunner } from '../components/StepRunner'
import { Rich } from '../lib/rich'
import { dueStepIds } from '../lib/progress'
import { actions, useProgress } from '../lib/store'

const STEP_INDEX = new Map(ALL_CHAINS.flatMap(({ topic, chain }) => chain.steps.map((step) => [step.id, { topic, chain, step }] as const)))

export function Review() {
  const p = useProgress()
  const queue = useMemo(() => dueStepIds(p, Date.now()).filter((id) => STEP_INDEX.has(id)), []) // snapshot at entry so answering doesn't reshuffle
  const [i, setI] = useState(0)

  if (queue.length === 0) {
    return (
      <div className="empty pop">
        <h2>Nothing due 🎉</h2>
        <p>Missed or shaky questions show up here after you practise a thread.</p>
        <Link className="btn primary" to="/">Pick a topic</Link>
      </div>
    )
  }
  if (i >= queue.length) {
    return (
      <div className="empty pop">
        <h2>Queue cleared</h2>
        <p>{queue.length} reviewed. Come back tomorrow for the next batch.</p>
        <Link className="btn primary" to="/">Back to topics</Link>
      </div>
    )
  }
  const { topic, chain, step } = STEP_INDEX.get(queue[i]!)!
  return (
    <>
      <p className="eyebrow">Review {i + 1} of {queue.length} · {topic.title} · {chain.title}</p>
      <section className="turn current">
        <div className="bubble who-int"><span className="avatar">🎙️</span><Rich text={step.interviewer} /></div>
        <StepRunner key={step.id} step={step} nextLabel="Next" onGraded={(g) => actions.grade(chain.id, step.id, g)} onNext={() => setI(i + 1)} />
      </section>
    </>
  )
}
