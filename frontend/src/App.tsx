import { Routes, Route } from 'react-router-dom'
import './index.css'
import Homepage from './Pages/home';
import LoginPage from './Pages/login';
import RegisterPage from './Pages/register';

function App() {
  return (
    <Routes>
      <Route path="/" element={<Homepage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
    </Routes>
  )
}

export default App
