import { useState } from 'react'

// [GenAI Use] Related prompt: See the authentication-flow notes in src/App.jsx.
// [GenAI Use] LLM Response Start
export default function Signup({ onSuccess }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSignup = async (e) => {
    e.preventDefault()
    if (isSubmitting) return
    setIsSubmitting(true)
    setMessage('')

    try {
      const response = await fetch('/api/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      })

      const data = await response.json().catch(() => null)

      if (response.ok && data?.success) {
        onSuccess()
      } else {
        setMessage(response.status >= 500
          ? 'The server is unavailable. Please try again shortly.'
          : data?.message || 'Unable to create your account. Please try again.')
      }
    } catch (error) {
      console.error('Connection error:', error)
      setMessage('Unable to connect to the server. Check your connection and try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div>
      <h2>Sign Up</h2>
      {message && <p className="form-error" role="alert">{message}</p>}

      <form onSubmit={handleSignup} aria-busy={isSubmitting}>
        <div>
          <label htmlFor="signup-username">Username</label>
          <input
            id="signup-username"
            type="text"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            maxLength={50}
          />
        </div>

        <div>
          <label htmlFor="signup-password">Password</label>
          <input
            id="signup-password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            maxLength={128}
          />
          <small className="input-hint">Must be at least 8 characters long.</small>
        </div>

        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Creating account…' : 'Create Account'}
        </button>
      </form>
    </div>
  )
}
// [GenAI Use] LLM Response End
// [GenAI Use] Reflection: Returning to sign-in after registration fits this flow. The recorded signup/login API checks passed. The original signup form and later length limits also include teammate work.
