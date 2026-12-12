import { Link } from 'react-router-dom'
import { ROADMAP, TOPICS, topicBySlug } from '../content'
import { dueStepIds, topicStats } from '../lib/progress'
import { actions, useProgress } from '../lib/store'

export function Home() {
  const p = useProgress()
  const due = dueStepIds(p, Date.now()).length
  const tiers = [...new Set(ROADMAP.map((t) => t.tier))]
  const totalChains = TOPICS.reduce((n, t) => n + t.chains.length, 0)
  const doneChains = Object.values(p.chains).filter((c) => c.completedAt).length

  return (
    <>
      <section className="hero fade-up">
        <p className="eyebrow">Vertical 1 · Deep engineering</p>
        <h1>Get grilled the way real interviewers do it.</h1>
        <p className="lede">Every thread starts with one question, then keeps digging with follow-ups. Answer, reveal, grade yourself honestly, and what you miss comes back.</p>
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

      {tiers.map((tier) => (
        <section key={tier} className="tier">
          <h2>{tier}</h2>
          <div className="grid">
            {ROADMAP.filter((t) => t.tier === tier).map((stub, i) => {
              const topic = topicBySlug(stub.slug)
              const stats = topic ? topicStats(p, topic.chains.map((c) => c.id)) : null
              const body = (
                <>
                  <span className="emoji">{stub.emoji}</span>
                  <span className="num">#{stub.number}</span>
                  <h3>{stub.title}</h3>
                  <p>{stub.blurb}</p>
                  {stats ? (
                    <div className="meter" title={`${stats.completed} of ${stats.total} threads`}>
                      <i style={{ width: `${(stats.completed / stats.total) * 100}%` }} />
                    </div>
                  ) : (
                    <span className="soon">coming soon</span>
                  )}
                </>
              )
              return topic ? (
                <Link key={stub.slug} to={`/topic/${stub.slug}`} className={`card c${i % 5}`}>{body}</Link>
              ) : (
                <div key={stub.slug} className="card locked">{body}</div>
              )
            })}
          </div>
        </section>
      ))}

      <footer className="foot">
        <button className="link" onClick={() => confirm('Erase all progress on this browser?') && actions.reset()}>Reset progress</button>
      </footer>
    </>
  )
}
