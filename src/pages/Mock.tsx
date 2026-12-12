import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ALL_CHAINS } from '../content'
import { ChainPlayer } from '../components/ChainPlayer'
import type { Chain } from '../content/schema'

function pickRound(): Chain[] {
  const byTopic = new Map<string, Chain[]>()
  for (const { topic, chain } of ALL_CHAINS) byTopic.set(topic.slug, [...(byTopic.get(topic.slug) ?? []), chain])
  const shuffled = [...byTopic.values()].sort(() => Math.random() - 0.5)
  return shuffled.slice(0, 3).map((chains) => chains[Math.floor(Math.random() * chains.length)]!)
}

export function Mock() {
  const [round, setRound] = useState<Chain[] | null>(null)
  const [at, setAt] = useState(0)

  if (!round) {
    return (
      <div className="empty pop">
        <h2>Mock interview</h2>
        <p>Three threads from three different topics, back to back, no peeking at the topic page. Talk out loud.</p>
        <button className="btn primary" onClick={() => { setRound(pickRound()); setAt(0) }}>Begin</button>
      </div>
    )
  }
  if (at >= round.length) {
    return (
      <div className="empty pop">
        <h2>Interview over</h2>
        <p>Misses are in your review queue.</p>
        <button className="btn" onClick={() => setRound(null)}>Another round</button> <Link className="btn primary" to="/review">Go to review</Link>
      </div>
    )
  }
  const chain = round[at]!
  return (
    <>
      <p className="eyebrow">Round {at + 1} of {round.length}</p>
      <h1 className="chain-title">{chain.title}</h1>
      <ChainPlayer key={chain.id} chain={chain} finishLabel={at === round.length - 1 ? 'Finish interview' : 'Next thread'} onFinish={() => setAt(at + 1)} />
    </>
  )
}
