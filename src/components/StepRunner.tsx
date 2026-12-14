import { useState } from 'react'
import type { Step } from '../content/schema'
import { Rich } from '../lib/rich'
import type { Grade } from '../lib/srs'
import { CodeBlock } from './CodeBlock'

interface Props {
  step: Step
  onGraded: (g: Grade) => void
  onNext: () => void
  nextLabel: string
}

const GRADES: { grade: Grade; label: string; cls: string }[] = [
  { grade: 'nailed', label: 'Knew it', cls: 'good' },
  { grade: 'partial', label: 'Partly', cls: 'mid' },
  { grade: 'missed', label: 'Missed it', cls: 'bad' },
]

export function StepRunner({ step, onGraded, onNext, nextLabel }: Props) {
  const [grade, setGrade] = useState<Grade | null>(null)

  return (
    <div className="step-body">
      <Answer step={step} />
      {!grade ? (
        <div className="grade-row">
          <span>How well did you know this?</span>
          {GRADES.map((g) => (
            <button
              key={g.grade}
              className={`btn ${g.cls}`}
              onClick={() => {
                setGrade(g.grade)
                onGraded(g.grade)
              }}
            >
              {g.label}
            </button>
          ))}
        </div>
      ) : (
        <div className="next-row pop">
          <button className="btn primary" onClick={onNext}>{nextLabel}</button>
        </div>
      )}
    </div>
  )
}

function Answer({ step }: { step: Step }) {
  switch (step.kind) {
    case 'open':
      return (
        <div className="answer-card">
          <h4>Answer</h4>
          <Rich text={step.modelAnswer} className="prose" />
          {step.code && <CodeBlock code={step.code} />}
          <h4>Points to hit</h4>
          <ul className="keypoints">{step.keyPoints.map((k) => <li key={k}>{k}</li>)}</ul>
          {step.extra && (
            <>
              <h4>Extra to know</h4>
              <Rich text={step.extra} className="prose" />
            </>
          )}
          {step.pushbacks?.map((p, i) => (
            <div key={i} className="pushback">
              <h4>Interviewer pushes back</h4>
              <Rich text={p.challenge} className="prose pushback-q" />
              <h4>How to answer</h4>
              <Rich text={p.answer} className="prose" />
            </div>
          ))}
        </div>
      )
    case 'mcq':
      return (
        <div className="answer-card">
          {step.code && <CodeBlock code={step.code} />}
          <div className="options">
            {step.options.map((o, i) => (
              <div key={i} className={`option ${i === step.answerIndex ? 'right' : 'dim'}`}>
                <span className="letter">{i === step.answerIndex ? '✓' : String.fromCharCode(65 + i)}</span>
                <span>
                  <Rich text={o.text} />
                  <span className="why"><Rich text={o.why} /></span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )
    case 'oneword':
      return (
        <div className="answer-card">
          <h4>Answer</h4>
          <p className="big-answer">{step.accepted[0]}</p>
          <Rich text={step.explanation} className="prose" />
        </div>
      )
    case 'code-bug':
      return (
        <div className="answer-card">
          <CodeBlock code={step.code} revealed={step.bugLines} />
          <h4>The bug · line{step.bugLines.length > 1 ? 's' : ''} {step.bugLines.join(', ')}</h4>
          <Rich text={step.explanation} className="prose" />
          {step.fixedSource && <CodeBlock code={{ lang: step.code.lang, source: step.fixedSource, caption: 'One way to fix it' }} />}
        </div>
      )
    case 'code-fill': {
      const parts = step.template.split('___')
      return (
        <div className="answer-card">
          <pre className="fill">
            {parts.map((part, i) => (
              <span key={i}>
                {part}
                {i < step.blanks.length && <mark className="filled">{step.blanks[i]![0]}</mark>}
              </span>
            ))}
          </pre>
          <Rich text={step.explanation} className="prose" />
        </div>
      )
    }
  }
}
