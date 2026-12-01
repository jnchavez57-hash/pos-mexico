import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { useSession } from '../lib/session'
import { supabase } from '../lib/supabase'
import { Alert, Button, inputClass, Loading } from '../ui'

export function Login() {
  const { session, loading } = useSession()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (loading) return <Loading />
  if (session) return <Navigate to="/" replace />

  async function signIn() {
    if (!supabase) return
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (!error) {
      navigate('/', { replace: true })
    } else if (error.status === 400) {
      setError('Correo o contraseña incorrectos')
    } else {
      setError(`No pude iniciar sesión: ${error.message}`)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form
        className="grid w-full max-w-sm gap-4 rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200"
        onSubmit={(event) => {
          event.preventDefault()
          void signIn()
        }}
      >
        <div>
          <h1 className="text-xl font-semibold text-teal-800">Punto de Venta</h1>
          <p className="text-sm text-slate-500">Entra con tu correo y tu contraseña.</p>
        </div>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Correo</span>
          <input
            type="email"
            autoComplete="email"
            required
            className={inputClass}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Contraseña</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            className={inputClass}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error ? <Alert>{error}</Alert> : null}
        <Button type="submit" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </Button>
      </form>
    </main>
  )
}
