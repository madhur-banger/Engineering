import { Link, useParams } from 'react-router-dom'
import { topicBySlug } from '../content'
import { guideBySlug } from '../content/guides'
import { groupById } from '../content/groups'
import { ROADMAP } from '../content/roadmap'
import { verticalOfSlug } from '../content/verticals'
import { useProgress } from '../lib/store'

const LEVEL = { warmup: 'Warm-up', core: 'Core', deep: 'Deep dive' } as const

export function TopicPage() {
  const { slug = '' } = useParams()
  const topic = topicBySlug(slug)
  const p = useProgress()
  const vertical = verticalOfSlug(slug)
  const guide = guideBySlug(slug)
  const group = groupById(ROADMAP.find((t) => t.slug === slug)?.group ?? '')
  if (!topic) return <p className="empty">That topic isn't written yet. <Link to="/">Back</Link></p>

  return (
    <>
      <Link to={group ? `/group/${group.id}` : vertical ? `/v/${vertical.id}` : '/'} className="back">← {group ? group.title : vertical ? vertical.title : 'All verticals'}</Link>
      <header className="topic-head fade-up">
        <span className="emoji big">{topic.emoji}</span>
        <div>
          <p className="eyebrow">{topic.tier}</p>
          <h1>{topic.title}</h1>
          <p className="lede">{topic.blurb}</p>
        </div>
      </header>
      {guide && (
        <Link to={`/topic/${slug}/guide`} className="guide-card">
          <span className="eyebrow">Start here · about {guide.readingMinutes} min read</span>
          <h3>Read the guide</h3>
          <p>{guide.sections.length} sections with worked examples, real code and sources.{topic.chains.length > 0 ? ' Read it first, then practise below.' : ''}</p>
        </Link>
      )}
      {guide && topic.chains.length > 0 && <h2 className="practice-head">Practice questions</h2>}
      <div className="chain-list">
        {topic.chains.map((c, i) => {
          const prog = p.chains[c.id]
          const grades = Object.values(prog?.grades ?? {})
          return (
            <Link key={c.id} to={`/chain/${c.id}`} className={`chain-card fade-up${prog?.completedAt ? ' completed' : ''}`} style={{ animationDelay: `${i * 40}ms` }}>
              <span className={`level ${c.level}`}>{LEVEL[c.level]}</span>
              <h3>{c.title}</h3>
              <p>{c.setup}</p>
              <div className="chain-foot">
                <span>{c.steps.length} questions</span>
                {prog?.completedAt ? <span className="done">✓ done · {grades.filter((g) => g === 'nailed').length}/{c.steps.length} nailed</span> : <span>not started</span>}
              </div>
            </Link>
          )
        })}
      </div>
    </>
  )
}
