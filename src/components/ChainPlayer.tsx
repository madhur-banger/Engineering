import { useEffect, useRef, useState } from 'react'
import type { Chain } from '../content/schema'
import { Rich } from '../lib/rich'
import { actions } from '../lib/store'
import type { Grade } from '../lib/srs'
import { StepRunner } from './StepRunner'

const SCORE: Record<Grade, number> = { nailed: 1, partial: 0.5, missed: 0 }

export function ChainPlayer({ chain, onFinish, finishLabel = 'Back to topic' }: { chain: Chain; onFinish: () => void; finishLabel?: string }) {
  const [index, setIndex] = useState(0)
  const [grades, setGrades] = useState<Grade[]>([])
  const bottom = useRef<HTMLDivElement>(null)
  const done = index >= chain.steps.length

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [index])

  const finish = (all: Grade[]) => {
    actions.complete(chain.id)
    setGrades(all)
    setIndex(chain.steps.length)
  }

  const total = grades.reduce((s, g) => s + SCORE[g], 0)

  return (
    <div className="thread">
      <p className="setup fade-up">{chain.setup}</p>
      {chain.steps.slice(0, Math.min(index + 1, chain.steps.length)).map((step, i) => {
        const current = i === index
        return (
          <section key={step.id} className={`turn ${current ? 'current' : 'past'} fade-up`}>
            <div className="dots-row" aria-label={`Question ${i + 1} of ${chain.steps.length}`}>
              {chain.steps.map((_, j) => (
                <i key={j} className={j < i ? 'done' : j === i ? 'now' : ''} />
              ))}
              <span>{i === 0 ? 'Opening question' : `Follow-up ${i}`}</span>
            </div>
            {step.bridge && (
              <div className="bubble who-int bridge"><span className="avatar">🎙️</span><Rich text={step.bridge} /></div>
            )}
            <div className="bubble who-int"><span className="avatar">🎙️</span><Rich text={step.interviewer} /></div>
            {current ? (
              <StepRunner
                key={step.id}
                step={step}
                nextLabel={i === chain.steps.length - 1 ? 'Finish thread' : 'Next follow-up →'}
                onGraded={(g) => {
                  actions.grade(chain.id, step.id, g)
                  setGrades((prev) => {
                    const next = [...prev]
                    next[i] = g
                    return next
                  })
                }}
                onNext={() => (i === chain.steps.length - 1 ? finish(grades) : setIndex(i + 1))}
              />
            ) : (
              <p className={`past-grade ${grades[i]}`}>{grades[i] === 'nailed' ? '✓ nailed' : grades[i] === 'partial' ? '◐ partly' : '✗ missed'}</p>
            )}
          </section>
        )
      })}
      {done && (
        <section className="summary pop">
          <h3>Thread complete</h3>
          <p className="score">{total} / {chain.steps.length}</p>
          <Rich text={chain.takeaway} className="prose" />
          <p className="muted">Anything you missed or only half-got is now in your review queue.</p>
          <button className="btn primary" onClick={onFinish}>{finishLabel}</button>
        </section>
      )}
      <div ref={bottom} />
    </div>
  )
}
