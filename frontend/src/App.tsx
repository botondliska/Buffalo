import { Routes, Route } from 'react-router-dom'
import Login from './components/Login/Login'
import Game from './components/Game/Game'

function App() {
  return (
    <Routes>
      <Route path="/" element={<Login />} />
      <Route path="/game" element={<Game />} />
    </Routes>
  )
}

export default App
