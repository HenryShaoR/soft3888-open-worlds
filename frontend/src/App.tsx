import { Routes, Route } from 'react-router-dom'
import './index.css'
import Homepage from './Pages/home';
import LoginPage from './Pages/login';

function App() {
  return (
    <Routes>
      <Route path="/" element={<Homepage />} />
      <Route path="/login" element={<LoginPage />} />
    </Routes>
  )
}

export default App
