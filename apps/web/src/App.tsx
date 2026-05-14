import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './hooks/useAuth';
import { ThemeProvider } from './hooks/useTheme';
import { AudioDeviceProvider } from './contexts/AudioDeviceContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { LoginView } from './views/LoginView';
import { LobbyView } from './views/LobbyView';
import { DashboardView } from './views/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <AudioDeviceProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginView />} />
              
              <Route element={<ProtectedRoute />}>
                <Route path="/" element={<DashboardView />} />
                <Route path="/lobby/:id" element={<LobbyView />} />
              </Route>
            </Routes>
          </BrowserRouter>
          </AudioDeviceProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
