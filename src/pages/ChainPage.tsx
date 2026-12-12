import { Link, useNavigate, useParams } from 'react-router-dom'
import { chainById } from '../content'
import { ChainPlayer } from '../components/ChainPlayer'

export function ChainPage() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const found = chainById(id)
  if (!found) return <p className="empty">Thread not found. <Link to="/">Back</Link></p>
  const { topic, chain } = found
  return (
    <>
      <Link to={`/topic/${topic.slug}`} className="back">← {topic.title}</Link>
      <h1 className="chain-title">{chain.title}</h1>
      <ChainPlayer key={chain.id} chain={chain} onFinish={() => nav(`/topic/${topic.slug}`)} />
    </>
  )
}
