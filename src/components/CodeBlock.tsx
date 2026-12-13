import type { ReactNode } from 'react'
import type { CodeSnippet } from '../content/schema'

const KEYWORDS = new Set(
  (
    'def class return if elif else for while in not and or is None True False import from as async await try except finally raise with yield lambda pass break continue self ' +
    'const let var function export type interface extends implements new this null undefined true false throw typeof of switch case default enum readonly ' +
    'SELECT FROM WHERE JOIN LEFT RIGHT INNER OUTER ON GROUP BY ORDER LIMIT OFFSET INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE INDEX UNIQUE ALTER ADD COLUMN DROP BEGIN COMMIT ROLLBACK FOR SKIP LOCKED NOT NULL DEFAULT PRIMARY KEY REFERENCES CONCURRENTLY EXPLAIN ANALYZE AND OR IN AS WITH RETURNING HAVING DISTINCT USING INCLUDE ISOLATION LEVEL READ COMMITTED REPEATABLE SERIALIZABLE LOCK NOWAIT CONFLICT DO NOTHING TRANSACTION VIEW CASE WHEN THEN END ' +
    'resource variable module data output provider locals'
  ).split(' '),
)

function commentPattern(lang: CodeSnippet['lang']): string {
  switch (lang) {
    case 'python':
    case 'yaml':
    case 'bash':
    case 'toml':
    case 'dockerfile':
      return '#.*$'
    case 'sql':
      return '--.*$'
    case 'hcl':
      return '#.*$|//.*$'
    default:
      return '//.*$'
  }
}

function highlight(line: string, lang: CodeSnippet['lang']): ReactNode[] {
  const re = new RegExp(
    `(${commentPattern(lang)})|("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|\`[^\`]*\`)|\\b(\\d+(?:\\.\\d+)?)\\b|\\b([A-Za-z_][A-Za-z0-9_]*)\\b`,
    'g',
  )
  const out: ReactNode[] = []
  let last = 0
  for (const m of line.matchAll(re)) {
    const idx = m.index ?? 0
    if (idx > last) out.push(line.slice(last, idx))
    const [text, comment, str, num, word] = m
    if (comment) out.push(<span key={idx} className="tok-c">{text}</span>)
    else if (str) out.push(<span key={idx} className="tok-s">{text}</span>)
    else if (num) out.push(<span key={idx} className="tok-n">{text}</span>)
    else if (word && KEYWORDS.has(lang === 'sql' ? word.toUpperCase() : word)) out.push(<span key={idx} className="tok-k">{text}</span>)
    else out.push(text)
    last = idx + text.length
  }
  if (last < line.length) out.push(line.slice(last))
  return out
}

interface Props {
  code: Pick<CodeSnippet, 'lang' | 'source' | 'caption'>
  selectable?: boolean
  selected?: Set<number>
  onToggle?: (line: number) => void
  revealed?: number[]
}

export function CodeBlock({ code, selectable, selected, onToggle, revealed }: Props) {
  const lines = code.source.split('\n')
  return (
    <figure className="code">
      <div className="code-head">
        <span className="dots" aria-hidden><i /><i /><i /></span>
        <span className="lang">{code.lang}</span>
      </div>
      <pre>
        {lines.map((line, i) => {
          const n = i + 1
          const isSel = selected?.has(n)
          const isBug = revealed?.includes(n)
          const cls = ['line', selectable ? 'selectable' : '', isSel ? 'sel' : '', isBug ? 'bug' : ''].join(' ')
          return (
            <div
              key={i}
              className={cls}
              role={selectable ? 'button' : undefined}
              tabIndex={selectable ? 0 : undefined}
              aria-pressed={selectable ? !!isSel : undefined}
              onClick={selectable ? () => onToggle?.(n) : undefined}
              onKeyDown={selectable ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onToggle?.(n)) : undefined}
            >
              <span className="ln">{n}</span>
              <code>{line.length ? highlight(line, code.lang) : ' '}</code>
            </div>
          )
        })}
      </pre>
      {code.caption && <figcaption>{code.caption}</figcaption>}
    </figure>
  )
}
