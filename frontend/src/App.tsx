import { useEffect, useRef } from 'react';
import { Routes, Route, useNavigate } from 'react-router-dom'
import './index.css'
import { MainLayout } from './Components/Layout';
import Homepage from './Pages/home';
import LandingPage from './Pages/landing';
import LoginPage from './Pages/login';
import RegisterPage from './Pages/register';
import { AuthProvider, ToastProvider, useAuth, useToast } from './Context';
import ForgotPasswordPage from './Pages/forgotPassword';
import CreateWorldPage from './Pages/createWorld';

function RequireLogIn({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const hasRedirected = useRef(false);

  const shouldRedirect = !isLoading && (!user?.user_id || user.is_guest);

  useEffect(() => {
    if (!shouldRedirect || hasRedirected.current) {
      return;
    }

    hasRedirected.current = true;
    showToast("Log in to create a new world.", "warning");
    navigate("/home", { replace: true });
  }, [navigate, shouldRedirect, showToast]);

  if (isLoading || shouldRedirect) {
    return null;
  }

  return children;
}
import ViewWorldPage from './Pages/viewWorld';

function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route element={<MainLayout />}>
            <Route path="/home" element={<Homepage />} />
            <Route path="/worlds/new" element={<RequireLogIn><CreateWorldPage /></RequireLogIn>} />
            <Route path="/worlds/:worldId/edit" element={<RequireLogIn><CreateWorldPage /></RequireLogIn>} />
            <Route path="/worlds/:worldId" element={<ViewWorldPage />} />
          </Route>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        </Routes>
      </ToastProvider>
    </AuthProvider>
  )
}

export default App
