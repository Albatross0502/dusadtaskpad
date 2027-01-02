import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ui/ErrorBoundary.tsx';
import { LanguageProvider } from './contexts/LanguageContext.tsx';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { FirebaseProvider } from './lib/firebase/context.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ThemeProvider>
      <LanguageProvider>
        <FirebaseProvider>
          <App />
        </FirebaseProvider>
      </LanguageProvider>
    </ThemeProvider>
  </ErrorBoundary>
);
