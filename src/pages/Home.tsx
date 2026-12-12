import { Link } from 'react-router-dom'
import { TOPICS } from '../content'
import { topicsOf, VERTICALS } from '../content/verticals'
import { dueStepIds } from '../lib/progress'
import { actions, useProgress } from '../lib/store'

export function Home() {
  const p = useProgress()
  const due = dueStepIds(p, Date.now()).length
  const totalChains = TOPICS.reduce((n, t) => n + t.chains.length, 0)
  const doneChains = Object.values(p.chains).filter((c) => c.completedAt).length

  return (
    <>
      <section className="hero fade-up">
        <p className="eyebrow">Interview trainer</p>
        <h1>Get grilled the way real interviewers do it.</h1>
        <p className="lede">Every thread starts with one question, then keeps digging with follow-ups. Read the answer, grade yourself honestly, and what you miss comes back.</p>
        <div className="hero-actions">
          <Link className="btn primary" to="/mock">Start a mock interview</Link>
          <Link className="btn" to="/review">{due > 0 ? `Review ${due} due` : 'Review queue'}</Link>
        </div>
        <ul className="stats">
          <li><b>{doneChains}</b>/{totalChains} threads done</li>
          <li><b>{Object.keys(p.cards).length}</b> questions seen</li>
          <li><b>{p.streak.count}</b> day streak</li>
        </ul>
      </section>

      <section className="tier">
        <h2>Choose a vertical</h2>
        <div className="vgrid">
          {VERTICALS.map((v) => {
            const topics = topicsOf(v)
            const written = topics.filter((t) => TOPICS.some((x) => x.slug === t.slug)).length
            const body = (
              <>
                <span className="emoji">{v.emoji}</span>
                <span className="num">Vertical {v.number}</span>
                <h3>{v.title}</h3>
                <p>{v.blurb}</p>
                <span className="soon">{v.available ? `${written} of ${topics.length} topics written` : 'not written yet'}</span>
              </>
            )
            return (
              <Link key={v.id} to={`/v/${v.id}`} className={`card vcard${v.available ? '' : ' locked'}`}>
                {body}
              </Link>
            )
          })}
        </div>
      </section>

      <footer className="foot">
        <button className="link" onClick={() => confirm('Erase all progress on this browser?') && actions.reset()}>Reset progress</button>
      </footer>
    </>
  )
}
