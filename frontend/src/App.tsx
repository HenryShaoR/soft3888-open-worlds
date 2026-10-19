import { useEffect, useRef } from 'react';
import { Routes, Route, useNavigate } from 'react-router-dom';
import { AuthProvider, ToastProvider, useAuth, useToast } from './Context';
import './index.css';
import { MainLayout } from './Components/Layout';
import Homepage from './Pages/home';
import LandingPage from './Pages/landing.tsx';
import LoginPage from './Pages/login';
import RegisterPage from './Pages/register';
import ForgotPasswordPage from './Pages/forgotPassword';
import CreateWorldPage from './Pages/createWorld';
import ProfilePage from './Pages/profile';
import CreatorProfilePage from './Pages/creatorProfile';
import ViewWorldPage from './Pages/viewWorld';
import ViewWorldDiffPage from './Pages/viewWorldDiff';
import CreateEntityPage from './Pages/createEntity';
import ViewEntityPage from './Pages/viewEntity';
import WorldCollectionPage from './Pages/worldCollection';
import SearchPage from './Pages/search';
import ConversationsPage from './Pages/conversations';

function RequireLogIn({
  children,
  message = "Log in to create a new world.",
}: {
  children: React.ReactNode;
  message?: string;
}) {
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
    showToast(message, "warning");
    navigate("/home", { replace: true });
  }, [message, navigate, shouldRedirect, showToast]);

  if (isLoading || shouldRedirect) {
    return null;
  }

  return children;
}

function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route element={<MainLayout />}>
            <Route path="/home" element={<Homepage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/worlds/liked" element={<RequireLogIn message="Log in to view your liked worlds."><WorldCollectionPage mode="liked" /></RequireLogIn>} />
            <Route path="/worlds/recent" element={<RequireLogIn message="Log in to view your recent worlds."><WorldCollectionPage mode="recent" /></RequireLogIn>} />
            <Route path="/conversations" element={<RequireLogIn message="Log in to view your AI conversation history."><ConversationsPage /></RequireLogIn>} />
            <Route path="/worlds/new" element={<RequireLogIn><CreateWorldPage /></RequireLogIn>} />
            <Route path="/worlds/:worldId/edit" element={<RequireLogIn><CreateWorldPage /></RequireLogIn>} />
            <Route path="/worlds/:worldId" element={<ViewWorldPage />} />
            <Route path="/worlds/:worldId/diff" element={<RequireLogIn message="Log in to view version diff."><ViewWorldDiffPage /></RequireLogIn>} />
            <Route
              path="/worlds/:worldId/entities/new"
              element={
                <RequireLogIn message="Log in to add a codex entry.">
                  <CreateEntityPage />
                </RequireLogIn>
              }
            />
            <Route
              path="/worlds/:worldId/entities/:entityId"
              element={<ViewEntityPage />}
            />
            <Route
              path="/worlds/:worldId/entities/:entityId/wiki"
              element={<ViewEntityPage />}
            />
            <Route
              path="/worlds/:worldId/entities/:entityId/edit"
              element={
                <RequireLogIn message="Log in to edit a codex entry.">
                  <CreateEntityPage />
                </RequireLogIn>
              }
            />
            <Route path="/worlds/:worldId/entities/new" element={<RequireLogIn message="Log in to add a codex entry."><CreateEntityPage /></RequireLogIn>} />
            <Route path="/worlds/:worldId/entities/:entityId" element={<ViewEntityPage />} />
            <Route path="/worlds/:worldId/entities/:entityId/edit" element={<RequireLogIn message="Log in to edit a codex entry."><CreateEntityPage /></RequireLogIn>} />
            <Route path="/profile" element={<RequireLogIn message="Log in to view your profile."><ProfilePage /></RequireLogIn>}/>
            <Route path="/users/:userId" element={<CreatorProfilePage />} />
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
