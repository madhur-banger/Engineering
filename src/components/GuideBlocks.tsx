import type { Block } from '../content/guide-schema'
import { Rich } from '../lib/rich'
import { CodeBlock } from './CodeBlock'

const TONE_LABEL = { example: 'Worked example', practice: 'In practice', warning: 'Watch out', note: 'Note' } as const

export function GuideBlock({ block }: { block: Block }) {
  switch (block.type) {
    case 'p':
      return <Rich text={block.text} className="g-p" />
    case 'code':
      return <CodeBlock code={block} />
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul'
      return (
        <Tag className="g-list">
          {block.items.map((item, i) => (
            <li key={i}>
              <Rich text={item} />
            </li>
          ))}
        </Tag>
      )
    }
    case 'table':
      return (
        <div className="g-table-wrap">
          <table className="g-table">
            {block.caption && <caption>{block.caption}</caption>}
            <thead>
              <tr>{block.head.map((h, i) => <th key={i}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>{row.map((cell, c) => <td key={c}><Rich text={cell} /></td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'terms':
      return (
        <dl className="g-terms">
          {block.items.map((t) => (
            <div key={t.term}>
              <dt>{t.term}</dt>
              <dd><Rich text={t.meaning} /></dd>
            </div>
          ))}
        </dl>
      )
    case 'callout':
      return (
        <aside className={`g-callout ${block.tone}`}>
          <p className="g-callout-label">{TONE_LABEL[block.tone]} · {block.title}</p>
          <Rich text={block.text} />
        </aside>
      )
  }
}
