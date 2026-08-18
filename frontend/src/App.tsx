import { Routes, Route } from 'react-router-dom'
import './index.css'
import { MainLayout } from './Components/Layout';
import Homepage from './Pages/home';
import LoginPage from './Pages/login';
import RegisterPage from './Pages/register';
import { AuthProvider, ToastProvider } from './Context';
import ForgotPasswordPage from './Pages/forgotPassword';

import CreateWorldPage from './Pages/createWorld';

function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/" element={<Homepage />} />
            <Route path="/worlds/new" element={<CreateWorldPage />} />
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

