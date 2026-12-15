import { Link, useParams } from 'react-router-dom'
import { topicBySlug } from '../content'
import { groupById, topicsInGroup } from '../content/groups'
import { verticalOfSlug } from '../content/verticals'
import { topicStats } from '../lib/progress'
import { useProgress } from '../lib/store'

export function GroupPage() {
  const { id = '' } = useParams()
  const group = groupById(id)
  const p = useProgress()
  if (!group) return <p className="empty">No such project. <Link to="/">Back</Link></p>

  const parts = topicsInGroup(group.id)
  const vertical = parts[0] ? verticalOfSlug(parts[0].slug) : undefined
  return (
    <>
      <Link to={vertical ? `/v/${vertical.id}` : '/'} className="back">← {vertical ? vertical.title : 'All verticals'}</Link>
      <header className="topic-head fade-up">
        <span className="emoji big">{group.emoji}</span>
        <div>
          <p className="eyebrow">Project · {parts.length} parts</p>
          <h1>{group.title}</h1>
          <p className="lede">{group.blurb}</p>
        </div>
      </header>
      <div className="grid">
        {parts.map((stub, i) => {
          const topic = topicBySlug(stub.slug)
          const stats = topic ? topicStats(p, topic.chains.map((c) => c.id)) : null
          const body = (
            <>
              <span className="emoji">{stub.emoji}</span>
              <span className="num">Part {i}</span>
              <h3>{stub.title.replace(/^AstriX \d+: /, '')}</h3>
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
    </>
  )
}
