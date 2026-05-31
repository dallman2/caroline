// @react-three/fiber and three are intentionally installed but deferred to a future R3F sprint
// (see epic-backlog.md A4). Canvas/WebGL scenes will be layered into depth sections later.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
