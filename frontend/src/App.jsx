import { Route, Routes } from 'react-router-dom'

import Layout from './components/Layout.jsx'
import { usePageTransition } from './lib/usePageTransition.js'
import AimCheckPage from './pages/AimCheckPage.jsx'
import ClustersPage from './pages/ClustersPage.jsx'
import HistoryPage from './pages/HistoryPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import PlayerDetailPage from './pages/PlayerDetailPage.jsx'
import ResultsPage from './pages/ResultsPage.jsx'
import UploadPage from './pages/UploadPage.jsx'

export default function App() {
  const location = usePageTransition()

  return (
    <Routes location={location}>
      {/* Every page renders inside Layout, so the navbar is always shown. */}
      <Route element={<Layout />}>
        <Route path="/" element={<UploadPage />} />
        <Route path="/results/:analysisId" element={<ResultsPage />} />
        <Route path="/results/:analysisId/player/:playerId" element={<PlayerDetailPage />} />
        <Route path="/clusters" element={<ClustersPage />} />
        <Route path="/aim-check" element={<AimCheckPage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
