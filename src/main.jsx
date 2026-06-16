import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext'

// Initialize dark mode immediately to avoid flash and support login screen
const STORAGE_KEY = 'claritech-dark-mode';
try {
  const saved = localStorage.getItem(STORAGE_KEY);
  const isDark = saved !== null ? saved === 'true' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.classList.toggle('dark', isDark);
} catch (e) {
  console.warn('Dark mode init error:', e);
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
)
