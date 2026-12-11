import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { CacheProvider } from './context/CacheContext.jsx'
import Root from './Root.jsx'
import './styles.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <CacheProvider>
      <HashRouter>
        <Root />
      </HashRouter>
    </CacheProvider>
  </StrictMode>,
)
