import { Link, useParams } from 'react-router-dom'
import { topicBySlug } from '../content'
import { topicsOf, verticalById } from '../content/verticals'
import { topicStats } from '../lib/progress'
import { useProgress } from '../lib/store'

export function VerticalPage() {
  const { id = '' } = useParams()
  const vertical = verticalById(id)
  const p = useProgress()
  if (!vertical) return <p className="empty">No such vertical. <Link to="/">Back</Link></p>

  if (!vertical.available) {
    return (
      <>
        <Link to="/" className="back">← All verticals</Link>
        <header className="topic-head fade-up">
          <span className="emoji big">{vertical.emoji}</span>
          <div>
            <p className="eyebrow">Vertical {vertical.number}</p>
            <h1>{vertical.title}</h1>
            <p className="lede">{vertical.blurb}</p>
          </div>
        </header>
        <div className="notice pop">
          <h3>Not written yet</h3>
          <p>This vertical has no syllabus in the project, so nothing is invented here. Add its guide and it gets its own topics, threads and review queue like the others.</p>
        </div>
      </>
    )
  }

  const topics = topicsOf(vertical)
  const tiers = [...new Set(topics.map((t) => t.tier))]
  return (
    <>
      <Link to="/" className="back">← All verticals</Link>
      <header className="topic-head fade-up">
        <span className="emoji big">{vertical.emoji}</span>
        <div>
          <p className="eyebrow">Vertical {vertical.number}</p>
          <h1>{vertical.title}</h1>
          <p className="lede">{vertical.blurb}</p>
        </div>
      </header>

      {tiers.map((tier) => (
        <section key={tier} className="tier">
          <h2>{tier}</h2>
          <div className="grid">
            {topics.filter((t) => t.tier === tier).map((stub) => {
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
                <Link key={stub.slug} to={`/topic/${stub.slug}`} className="card">{body}</Link>
              ) : (
                <div key={stub.slug} className="card locked">{body}</div>
              )
            })}
          </div>
        </section>
      ))}
    </>
  )
}
