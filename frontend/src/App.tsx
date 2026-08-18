import { Routes, Route } from 'react-router-dom'
import './index.css'
import MainLayout from './Components/MainLayout';
import Homepage from './Pages/home';
import LoginPage from './Pages/login';
import RegisterPage from './Pages/register';
import { ToastProvider } from './Context/ToastContext';
import ForgotPasswordPage from './Pages/forgotPassword';

function App() {
  return (
    <ToastProvider>
      <Routes>
        <Route element={<MainLayout />}>
          <Route path="/" element={<Homepage />} />
        </Route>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      </Routes>
    </ToastProvider>
  )
}

export default App

