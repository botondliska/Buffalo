import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiGet, apiPost, errorMessage } from '../../lib/api'
import { loadGoogleIdentity } from '../../lib/googleIdentity'
import './Login.scss'

export default function Login() {
  const [form, setForm] = useState({ username: '', password: '' })
  const [isLoginMode, setIsLoginMode] = useState(true)
  const [googleEnabled, setGoogleEnabled] = useState(false)
  const googleButtonRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  const signIn = useCallback(async (path: string, body: object) => {
    const { token } = await apiPost<{ token: string }>(path, body, { withAuth: false })
    localStorage.setItem('token', token)
    navigate('/game')
  }, [navigate])

  useEffect(() => {
    let cancelled = false

    apiGet<{ google_client_id: string | null }>('/auth/config', { withAuth: false })
      .then(async ({ google_client_id: clientId }) => {
        if (!clientId) return
        const google = await loadGoogleIdentity()
        if (cancelled || !googleButtonRef.current) return

        google.initialize({
          client_id: clientId,
          callback: ({ credential }) => signIn('/auth/google', { credential })
            .catch(error => alert(`Google sign-in failed: ${errorMessage(error)}`)),
        })
        google.renderButton(googleButtonRef.current, { theme: 'filled_black', size: 'large', shape: 'rectangular', text: 'continue_with', width: 260 })
        setGoogleEnabled(true)
      })
      .catch(error => console.error('Google sign-in unavailable:', error))

    return () => { cancelled = true }
  }, [signIn])

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()

    try {
      await signIn(isLoginMode ? '/login' : '/register', form)
    } catch (error) {
      const message = errorMessage(error)
      alert(!isLoginMode
        ? `Registration failed: ${message}`
        : message.includes('Invalid credentials') ? 'Identity unknown, Outlaw! Check your spurs.' : `Login failed: ${message}`)
    }
  }

  const field = (name: 'username' | 'password', label: string, placeholder: string) => (
    <div className="field">
      <label>{label}</label>
      <input
        type={name === 'password' ? 'password' : 'text'}
        name={name}
        value={form[name]}
        onChange={e => setForm({ ...form, [name]: e.target.value })}
        required
        autoComplete={name === 'username' ? 'off' : undefined}
        placeholder={placeholder}
      />
    </div>
  )

  return (
    <div className="saloon-wrapper">
      <div className="wanted-poster">
        <h1 className="wanted-title">WANTED</h1>
        <h2 className="doa">DEAD OR ALIVE</h2>
        <p className="subtitle">
          {isLoginMode ? 'For crimes against the state... IDENTIFY YOURSELF' : 'For future bounties... REGISTER ALIAS'}
        </p>

        <form onSubmit={onSubmit}>
          {field('username', 'USERNAME', 'Enter Alias...')}
          {field('password', 'PASSWORD', 'Secret code...')}

          <div className="reward-section">
            <h3>REWARD</h3>
            <p className="reward-amount">$50,000</p>
          </div>

          <button type="submit" className="sign-btn">{isLoginMode ? 'ENTER SALOON' : 'SIGN WARRANT'}</button>

          <div className="oauth-divider" hidden={!googleEnabled}>or ride in with</div>
          <div className="google-signin" ref={googleButtonRef} hidden={!googleEnabled} />

          <div className="toggle-row">
            <button type="button" onClick={() => setIsLoginMode(!isLoginMode)} className="toggle-btn">
              {isLoginMode ? 'Not Wanted Yet? Register' : 'Already Infamous? Login'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
