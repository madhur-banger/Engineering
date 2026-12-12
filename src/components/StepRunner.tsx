import { useState } from 'react'
import type { Step } from '../content/schema'
import { gradeBug, gradeFill, gradeMcq, gradeOneWord } from '../lib/grading'
import { Rich } from '../lib/rich'
import type { Grade } from '../lib/srs'
import { CodeBlock } from './CodeBlock'

interface Props {
  step: Step
  onGraded: (g: Grade) => void
  onNext: () => void
  nextLabel: string
}

const VERDICT: Record<Grade, string> = {
  nailed: 'Nailed it ✨',
  partial: 'Close, partly there',
  missed: 'Not this time',
}

export function StepRunner({ step, onGraded, onNext, nextLabel }: Props) {
  const [grade, setGrade] = useState<Grade | null>(null)
  const settle = (g: Grade) => {
    setGrade(g)
    onGraded(g)
  }

  return (
    <div className="step-body">
      {step.hint && !grade && <details className="hint"><summary>Need a nudge?</summary>{step.hint}</details>}
      {step.kind === 'open' && <Open step={step} grade={grade} settle={settle} />}
      {step.kind === 'mcq' && <Mcq step={step} grade={grade} settle={settle} />}
      {step.kind === 'oneword' && <OneWord step={step} grade={grade} settle={settle} />}
      {step.kind === 'code-bug' && <Bug step={step} grade={grade} settle={settle} />}
      {step.kind === 'code-fill' && <Fill step={step} grade={grade} settle={settle} />}
      {grade && (
        <div className="next-row pop">
          {step.kind !== 'open' && <span className={`verdict ${grade}`}>{VERDICT[grade]}</span>}
          <button className="btn primary" onClick={onNext}>{nextLabel}</button>
        </div>
      )}
    </div>
  )
}

type P<K extends Step['kind']> = { step: Extract<Step, { kind: K }>; grade: Grade | null; settle: (g: Grade) => void }

function Open({ step, grade, settle }: P<'open'>) {
  const [text, setText] = useState('')
  const [revealed, setRevealed] = useState(false)
  return (
    <>
      {!revealed && (
        <>
          <textarea
            className="answer"
            placeholder="Answer out loud, or jot your points here. Speaking is the real practice."
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
          />
          <button className="btn" onClick={() => setRevealed(true)}>Reveal model answer</button>
        </>
      )}
      {revealed && (
        <div className="reveal fade-up">
          <h4>How a strong answer sounds</h4>
          <Rich text={step.modelAnswer} className="prose" />
          {step.code && <CodeBlock code={step.code} />}
          <h4>Did you hit these?</h4>
          <ul className="keypoints">{step.keyPoints.map((k) => <li key={k}>{k}</li>)}</ul>
          {!grade && (
            <div className="grade-row">
              <span>Be honest, how did you do?</span>
              <button className="btn good" onClick={() => settle('nailed')}>Nailed it</button>
              <button className="btn mid" onClick={() => settle('partial')}>Partly</button>
              <button className="btn bad" onClick={() => settle('missed')}>Missed it</button>
            </div>
          )}
        </div>
      )}
    </>
  )
}

function Mcq({ step, grade, settle }: P<'mcq'>) {
  const [picked, setPicked] = useState<number | null>(null)
  const choose = (i: number) => {
    if (grade) return
    setPicked(i)
    settle(gradeMcq(i, step.answerIndex))
  }
  return (
    <>
      {step.code && <CodeBlock code={step.code} />}
      <div className="options">
        {step.options.map((o, i) => {
          const state = !grade ? '' : i === step.answerIndex ? 'right' : i === picked ? 'wrong' : 'dim'
          return (
            <button key={i} className={`option ${state}`} onClick={() => choose(i)} disabled={!!grade}>
              <span className="letter">{String.fromCharCode(65 + i)}</span>
              <span>
                <Rich text={o.text} />
                {grade && <span className="why fade-up"><Rich text={o.why} /></span>}
              </span>
            </button>
          )
        })}
      </div>
    </>
  )
}

function OneWord({ step, grade, settle }: P<'oneword'>) {
  const [value, setValue] = useState('')
  return (
    <>
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!grade && value.trim()) settle(gradeOneWord(value, step.accepted))
        }}
      >
        <input className="answer-line" value={value} onChange={(e) => setValue(e.target.value)} placeholder="One word or short phrase" disabled={!!grade} autoFocus />
        {!grade && <button className="btn" type="submit" disabled={!value.trim()}>Check</button>}
        {!grade && <button className="btn ghost" type="button" onClick={() => settle('missed')}>Give up</button>}
      </form>
      {grade && (
        <div className="reveal fade-up">
          <p><strong>Answer:</strong> {step.accepted[0]}</p>
          <Rich text={step.explanation} className="prose" />
        </div>
      )}
    </>
  )
}

function Bug({ step, grade, settle }: P<'code-bug'>) {
  const [sel, setSel] = useState<Set<number>>(new Set())
  const toggle = (n: number) => {
    if (grade) return
    const next = new Set(sel)
    if (next.has(n)) next.delete(n)
    else next.add(n)
    setSel(next)
  }
  return (
    <>
      <p className="muted">Click the line(s) you think are wrong, then check.</p>
      <CodeBlock code={step.code} selectable={!grade} selected={sel} onToggle={toggle} revealed={grade ? step.bugLines : undefined} />
      {!grade && (
        <div className="grade-row">
          <button className="btn" disabled={sel.size === 0} onClick={() => settle(gradeBug([...sel], step.bugLines))}>Check my lines</button>
          <button className="btn ghost" onClick={() => settle('missed')}>Show me</button>
        </div>
      )}
      {grade && (
        <div className="reveal fade-up">
          <p><strong>Bug on line{step.bugLines.length > 1 ? 's' : ''} {step.bugLines.join(', ')}.</strong></p>
          <Rich text={step.explanation} className="prose" />
          {step.fixedSource && <CodeBlock code={{ lang: step.code.lang, source: step.fixedSource, caption: 'One way to fix it' }} />}
        </div>
      )}
    </>
  )
}

function Fill({ step, grade, settle }: P<'code-fill'>) {
  const [values, setValues] = useState<string[]>(() => step.blanks.map(() => ''))
  const parts = step.template.split('___')
  return (
    <>
      <pre className="fill">
        {parts.map((part, i) => (
          <span key={i}>
            {part}
            {i < step.blanks.length && (
              <input
                className={`blank ${grade ? (gradeFill([values[i] ?? ''], [step.blanks[i]!]) === 'nailed' ? 'right' : 'wrong') : ''}`}
                value={values[i]}
                size={Math.max(6, (values[i] ?? '').length + 1)}
                disabled={!!grade}
                aria-label={`blank ${i + 1}`}
                onChange={(e) => setValues(values.map((v, j) => (j === i ? e.target.value : v)))}
              />
            )}
          </span>
        ))}
      </pre>
      {!grade && (
        <div className="grade-row">
          <button className="btn" onClick={() => settle(gradeFill(values, step.blanks))}>Check</button>
          <button className="btn ghost" onClick={() => settle('missed')}>Show me</button>
        </div>
      )}
      {grade && (
        <div className="reveal fade-up">
          <p><strong>Answers:</strong> {step.blanks.map((b) => b[0]).join('  ·  ')}</p>
          <Rich text={step.explanation} className="prose" />
        </div>
      )}
    </>
  )
}
