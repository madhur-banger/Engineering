import type { ReactNode } from 'react'

const INLINE = /(`[^`]+`|\*\*[^*]+\*\*)/g

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={i}>{part.slice(1, -1)}</code>
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>
    return part
  })
}

/** Renders the tiny markup subset the content uses: paragraphs, `code` and **bold**. */
export function Rich({ text, className }: { text: string; className?: string }) {
  return (
    <div className={className}>
      {text.split(/\n\n+/).map((p, i) => (
        <p key={i}>{inline(p)}</p>
      ))}
    </div>
  )
}
