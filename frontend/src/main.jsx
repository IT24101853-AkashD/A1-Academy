import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { GoogleOAuthProvider } from '@react-oauth/google';
import './index.css'
import App from './App.jsx'
import { initTheme } from './utils/theme'

initTheme();

async function start() {
  // Demo mode (VITE_DEMO_MODE=true, used for the Vercel deployment) answers API calls in the
  // browser instead of calling the backend. Loaded dynamically so normal builds don't include it.
  let banner = null;
  if (import.meta.env.VITE_DEMO_MODE === 'true') {
    const [{ installMockApi }, { default: DemoBanner }] = await Promise.all([
      import('./demo/mockApi'),
      import('./demo/DemoBanner'),
    ]);
    installMockApi();
    banner = <DemoBanner />;
  }

  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <GoogleOAuthProvider clientId="190171583555-a2qt2e5jabr5nna9vtp9h2jlc27mpira.apps.googleusercontent.com">
        {banner}
        <App />
      </GoogleOAuthProvider>
    </StrictMode>,
  )
}

start();
