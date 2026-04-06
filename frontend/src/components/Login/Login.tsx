import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import './Login.scss'

export default function Login() {
  const [formData, setFormData] = useState({ username: '', password: '' })
  const [isLoginMode, setIsLoginMode] = useState(true)
  const navigate = useNavigate()

  function toggleMode() {
    setIsLoginMode(prev => !prev)
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const url = isLoginMode
      ? 'http://localhost:8000/api/login'
      : 'http://localhost:8000/api/register'
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.message || 'Request failed')
      }
      localStorage.setItem('token', data.token)
      navigate('/game')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error'
      if (isLoginMode) {
        if (message.includes('Invalid credentials')) {
          alert('Identity unknown, Outlaw! Check your spurs.')
        } else {
          alert(`Login failed: ${message}`)
        }
      } else {
        alert(`Registration failed: ${message}`)
      }
    }
  }

  return (
    <div className="saloon-wrapper">
      <div className="wanted-poster">
        <h1 className="wanted-title">WANTED</h1>
        <h2 className="doa">DEAD OR ALIVE</h2>

        {isLoginMode
          ? <p className="subtitle">For crimes against the state... IDENTIFY YOURSELF</p>
          : <p className="subtitle">For future bounties... REGISTER ALIAS</p>
        }

        <form onSubmit={onSubmit}>
          <div className="field">
            <label>USERNAME</label>
            <input
              type="text"
              name="username"
              value={formData.username}
              onChange={handleChange}
              required
              autoComplete="off"
              placeholder="Enter Alias..."
            />
          </div>

          <div className="field">
            <label>PASSWORD</label>
            <input
              type="password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              required
              placeholder="Secret code..."
            />
          </div>

          <div className="reward-section">
            <h3>REWARD</h3>
            <p className="reward-amount">$50,000</p>
          </div>

          <button type="submit" className="sign-btn">
            {isLoginMode ? 'ENTER SALOON' : 'SIGN WARRANT'}
          </button>

          <div style={{ textAlign: 'center', marginTop: 'clamp(4px, 1.5vh, 15px)' }}>
            <button type="button" onClick={toggleMode} className="toggle-btn">
              {isLoginMode ? 'Not Wanted Yet? Register' : 'Already Infamous? Login'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
