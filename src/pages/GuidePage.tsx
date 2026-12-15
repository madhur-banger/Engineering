import { Link, useParams } from 'react-router-dom'
import { topicBySlug } from '../content'
import { guideBySlug } from '../content/guides'
import { GuideBlock } from '../components/GuideBlocks'
import { Rich } from '../lib/rich'

export function GuidePage() {
  const { slug = '' } = useParams()
  const topic = topicBySlug(slug)
  const guide = guideBySlug(slug)
  if (!topic || !guide) return <p className="empty">No guide for this topic yet. <Link to="/">Back</Link></p>

  return (
    <article className="guide">
      <Link to={`/topic/${slug}`} className="back">← {topic.title}</Link>
      <header className="guide-head fade-up">
        <p className="eyebrow">{topic.tier} · Guide · about {guide.readingMinutes} min read</p>
        <h1>{topic.emoji} {topic.title}</h1>
        <Rich text={guide.intro} className="lede" />
      </header>

      <nav className="g-toc" aria-label="Sections">
        <p className="g-toc-title">In this guide</p>
        <ol>
          {guide.sections.map((s) => (
            <li key={s.id}><a href={`#/topic/${slug}/guide#${s.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth' }) }}>{s.title}</a></li>
          ))}
        </ol>
      </nav>

      {guide.sections.map((s, i) => (
        <section key={s.id} id={s.id} className="g-section">
          <h2><span className="g-num">{i + 1}</span> {s.title}</h2>
          {s.blocks.map((b, j) => <GuideBlock key={j} block={b} />)}
        </section>
      ))}

      <section className="g-section g-sources">
        <h2>Sources and further reading</h2>
        <ul className="g-list">
          {guide.sources.map((src) => (
            <li key={src.title}>
              {src.url ? <a href={src.url} target="_blank" rel="noreferrer noopener">{src.title}</a> : <strong>{src.title}</strong>} — {src.note}
            </li>
          ))}
        </ul>
      </section>

      <p className="g-next"><Link to={`/topic/${slug}`} className="btn">Practise this topic →</Link></p>
    </article>
  )
}
