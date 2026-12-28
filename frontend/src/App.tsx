import { useState } from 'react'
import {
  Activity,
  Home,
  AlertTriangle,
  BarChart3,
  BookOpen,
  ChevronDown,
  Gauge,
  Languages,
  Menu,
  Moon,
  PanelLeftClose,
  RefreshCw,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react'
import {
  BrowserRouter,
  Navigate,
  NavLink,
  Link,
  Route,
  Routes,
} from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import DashboardPage from './features/dashboard/dashboard-page'
import DocumentationPage from './features/documentation/documentation-page'

import { languageMetadata, supportedLanguages, type AppLanguage } from './i18n'
import { useTheme } from './app/use-theme'
import { useRefresh } from './app/use-refresh'
import { REFRESH_OPTIONS } from './app/refresh-options'
import './App.css'

const CURRENT_YEAR = new Date().getFullYear()

const navigationItems = [
  { path: '/', key: 'overview', icon: Gauge, end: true },
  { path: '/analytics', key: 'analytics', icon: BarChart3 },
  { path: '/alarms', key: 'alarms', icon: AlertTriangle },
  { path: '/data-quality', key: 'dataQuality', icon: ShieldCheck },
  { path: '/documentation', key: 'documentation', icon: BookOpen },
] as const

function AppSidebar({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()

  return (
    <>
      {open && <button className="sidebar-backdrop" onClick={onClose} aria-label={t('common.close')} />}

      <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">
            <Activity size={25} strokeWidth={2.3} />
          </div>
          <div className="brand-copy">
            <span className="brand-name">IDIP</span>
            <span className="brand-caption">INDUSTRIAL INTELLIGENCE</span>
          </div>
          <button className="icon-button sidebar-close" onClick={onClose} aria-label={t('common.close')}>
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-section-label">{t('navigation.overview')}</div>

        <nav className="navigation" aria-label="Main navigation">
          {navigationItems.map(({ path, key, icon: Icon, ...rest }) => (
            <NavLink
              key={path}
              to={path}
              end={'end' in rest ? rest.end : false}
              onClick={onClose}
              className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}
            >
              <Icon size={19} strokeWidth={1.9} />
              <span>{t(`navigation.${key}`)}</span>
              {key === 'overview' && <span className="nav-active-indicator" />}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-status">
            <span className="status-dot" />
            <div>
              <strong>{t('common.allSystems')}</strong>
              <small>IDIP Platform</small>
            </div>
          </div>
          <div className="sidebar-version">Industrial Data Intelligence Platform</div>
        </div>
      </aside>
    </>
  )
}

function AppHeader({ onMenuClick }: { onMenuClick: () => void }) {
  const { t, i18n } = useTranslation()
  const { theme, toggleTheme } = useTheme()
  const { interval, setInterval } = useRefresh()

  function changeLanguage(language: string) {
    if (supportedLanguages.includes(language as AppLanguage)) {
      void i18n.changeLanguage(language)
    }
  }

  return (
    <header className="topbar">
      <div className="topbar-leading">
        <button className="icon-button mobile-menu-button" onClick={onMenuClick} aria-label={t('common.search')}>
          <Menu size={21} />
        </button>
        <div className="app-identity">
          <div className="app-identity-acronym" dir="ltr">IDIP</div>
          <h1>Industrial Data Intelligence Platform</h1>
          <p>Industrial IoT · Data Engineering · Analytics</p>
        </div>
      </div>

      <div className="topbar-actions">
        <label className="language-control">
          <Languages size={17} />
          <select
            value={i18n.language.split('-')[0]}
            onChange={(event) => changeLanguage(event.target.value)}
            aria-label={t('settings.language')}
          >
            {supportedLanguages.map((language) => (
              <option key={language} value={language}>
                {languageMetadata[language].nativeLabel}
              </option>
            ))}
          </select>
          <ChevronDown className="select-chevron" size={14} />
        </label>

        <span className="topbar-divider" />

        <label className="refresh-control">
          <RefreshCw size={16} />
          <select
            value={interval}
            onChange={(event) => setInterval(Number(event.target.value) as typeof interval)}
            aria-label={t('settings.refreshInterval')}
            title={t('settings.refreshInterval')}
          >
            {REFRESH_OPTIONS.map((seconds) => (
              <option key={seconds} value={seconds}>
                {t(`settings.refresh${seconds}`)}
              </option>
            ))}
          </select>
        </label>

        <span className="topbar-divider" />

        <Link
          to="/"
          className="icon-button home-button"
          title={t('navigation.overview')}
          aria-label={t('navigation.overview')}
        >
          <Home size={19} />
        </Link>

        <button
          className="icon-button theme-toggle"
          onClick={toggleTheme}
          title={t('settings.theme')}
          aria-label={t('settings.theme')}
        >
          {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
        </button>
      </div>
      <div className="refresh-progress-track" aria-hidden="true">
        <div
          key={interval}
          className="refresh-progress-beam"
          style={{ animationDuration: `${interval}s` }}
        />
      </div>
    </header>
  )
}

function PlaceholderPage({ translationKey }: { translationKey: string }) {
  const { t } = useTranslation()

  return (
    <section className="placeholder-page panel">
      <div className="placeholder-icon"><PanelLeftClose size={28} /></div>
      <h2>{t(`navigation.${translationKey}`)}</h2>
      <p>{t('common.comingSoon')}</p>
    </section>
  )
}

function AppLayout() {
  const { t } = useTranslation()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  return (
    <div className="app-shell">
      <AppSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="main-column">
        <AppHeader onMenuClick={() => setSidebarOpen(true)} />
        <main className="main-content">
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/analytics" element={<PlaceholderPage translationKey="analytics" />} />
            <Route path="/alarms" element={<PlaceholderPage translationKey="alarms" />} />
            <Route path="/data-quality" element={<PlaceholderPage translationKey="dataQuality" />} />
            <Route path="/documentation" element={<DocumentationPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <footer className="app-footer">
          <div className="footer-credit">
            <span>{t("footer.designer")}</span>
            <a href="mailto:behrouz.salimi@gmail.com" dir="ltr">
              behrouz.salimi@gmail.com
            </a>
          </div>
          <div className="footer-meta">
            <span>© {CURRENT_YEAR} IDIP</span>
            <span>{t("footer.platform")}</span>
          </div>
        </footer>
      </div>
    </div>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AppLayout />
    </BrowserRouter>
  )
}

export default App
