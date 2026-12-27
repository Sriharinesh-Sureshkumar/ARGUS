import { Route, Routes } from 'react-router-dom'

import Layout from './components/Layout.jsx'
import { usePageTransition } from './lib/usePageTransition.js'
import AboutPage from './pages/AboutPage.jsx'
import AimCheckPage from './pages/AimCheckPage.jsx'
import ClustersPage from './pages/ClustersPage.jsx'
import HelpPage from './pages/HelpPage.jsx'
import HistoryPage from './pages/HistoryPage.jsx'
import HomePage from './pages/HomePage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import PlayerDetailPage from './pages/PlayerDetailPage.jsx'
import PrivacyPage from './pages/PrivacyPage.jsx'
import ResultsPage from './pages/ResultsPage.jsx'
import SettingsPage from './pages/SettingsPage.jsx'
import SignInPage from './pages/SignInPage.jsx'
import TermsPage from './pages/TermsPage.jsx'
import UploadPage from './pages/UploadPage.jsx'

export default function App() {
  const location = usePageTransition()

  return (
    <Routes location={location}>
      {/* Every page renders inside Layout, so the navbar is always shown. */}
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/upload" element={<UploadPage />} />
        <Route path="/results/:analysisId" element={<ResultsPage />} />
        <Route path="/results/:analysisId/player/:playerId" element={<PlayerDetailPage />} />
        <Route path="/clusters" element={<ClustersPage />} />
        <Route path="/aim-check" element={<AimCheckPage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        {/* Previews: there are no accounts on the server. */}
        <Route path="/sign-in" element={<SignInPage key="signIn" mode="signIn" />} />
        <Route path="/sign-up" element={<SignInPage key="signUp" mode="signUp" />} />
        <Route path="/forgot-password" element={<SignInPage key="forgot" mode="forgot" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
