import { Link, useParams } from 'react-router-dom'
import { topicBySlug } from '../content'
import { groupById, topicsInGroup } from '../content/groups'
import { guideBySlug } from '../content/guides'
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
            {topics.filter((t) => t.tier === tier).flatMap((stub, i, all) => {
              if (stub.group) {
                if (all.findIndex((t) => t.group === stub.group) !== i) return []
                const group = groupById(stub.group)
                const parts = topicsInGroup(stub.group)
                const chainIds = parts.flatMap((t) => topicBySlug(t.slug)?.chains.map((c) => c.id) ?? [])
                const stats = topicStats(p, chainIds)
                if (!group) return []
                return [
                  <Link key={`group-${group.id}`} to={`/group/${group.id}`} className="card">
                    <span className="emoji">{group.emoji}</span>
                    <span className="num">{parts.length} parts</span>
                    <h3>{group.title}</h3>
                    <p>{group.blurb}</p>
                    {stats.total > 0 ? (
                      <div className="meter" title={`${stats.completed} of ${stats.total} threads`}>
                        <i style={{ width: `${(stats.completed / stats.total) * 100}%` }} />
                      </div>
                    ) : (
                      <span className="soon">coming soon</span>
                    )}
                  </Link>,
                ]
              }
              const topic = topicBySlug(stub.slug)
              const stats = topic ? topicStats(p, topic.chains.map((c) => c.id)) : null
              const body = (
                <>
                  <span className="emoji">{stub.emoji}</span>
                  <span className="num">#{stub.number}</span>
                  <h3>{stub.title}</h3>
                  <p>{stub.blurb}</p>
                  {stats && stats.total > 0 ? (
                    <div className="meter" title={`${stats.completed} of ${stats.total} threads`}>
                      <i style={{ width: `${(stats.completed / stats.total) * 100}%` }} />
                    </div>
                  ) : guideBySlug(stub.slug) ? (
                    <span className="soon">Guide · {guideBySlug(stub.slug)!.readingMinutes} min read</span>
                  ) : (
                    <span className="soon">coming soon</span>
                  )}
                </>
              )
              return [
                topic ? (
                  <Link key={stub.slug} to={`/topic/${stub.slug}`} className="card">{body}</Link>
                ) : (
                  <div key={stub.slug} className="card locked">{body}</div>
                ),
              ]
            })}
          </div>
        </section>
      ))}
    </>
  )
}
