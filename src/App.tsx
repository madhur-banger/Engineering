import { Link, NavLink, Route, Routes } from 'react-router-dom'
import { dueStepIds } from './lib/progress'
import { useProgress } from './lib/store'
import { ChainPage } from './pages/ChainPage'
import { GroupPage } from './pages/GroupPage'
import { GuidePage } from './pages/GuidePage'
import { Home } from './pages/Home'
import { Mock } from './pages/Mock'
import { Review } from './pages/Review'
import { TopicPage } from './pages/TopicPage'
import { VerticalPage } from './pages/VerticalPage'

export function App() {
  const progress = useProgress()
  const due = dueStepIds(progress, Date.now()).length
  return (
    <>
      <header className="nav">
        <Link to="/" className="brand">Deep<span>Eng</span> <small>interview trainer</small></Link>
        <nav>
          <NavLink to="/" end>Verticals</NavLink>
          <NavLink to="/review">Review{due > 0 && <b className="badge">{due}</b>}</NavLink>
          <NavLink to="/mock">Mock interview</NavLink>
          <span className="streak" title="Days in a row you practised">🔥 {progress.streak.count}</span>
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/v/:id" element={<VerticalPage />} />
          <Route path="/group/:id" element={<GroupPage />} />
          <Route path="/topic/:slug" element={<TopicPage />} />
          <Route path="/topic/:slug/guide" element={<GuidePage />} />
          <Route path="/chain/:id" element={<ChainPage />} />
          <Route path="/review" element={<Review />} />
          <Route path="/mock" element={<Mock />} />
          <Route path="*" element={<p className="empty">Nothing here. <Link to="/">Back home</Link></p>} />
        </Routes>
      </main>
    </>
  )
}
