import { useEffect, useMemo, useState } from 'react'
import {
  exchangeLichessCode,
  fetchLichessAccount,
  getLichessRedirectUri,
  saveLichessAuth,
  takeLichessPkce,
} from './lib/lichess.js'

export default function LichessCallbackApp() {
  const [state, setState] = useState({ status: 'working', message: 'Connecting to Lichess…' })
  const clientId = import.meta.env.VITE_LICHESS_CLIENT_ID || ''
  const redirectUri = useMemo(() => getLichessRedirectUri(undefined, import.meta.env.BASE_URL), [])

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      const params = new URLSearchParams(window.location.search)
      const oauthError = params.get('error')
      const oauthErrorDescription = params.get('error_description')
      const code = params.get('code')

      if (oauthError) throw new Error(oauthErrorDescription || `Lichess authorization failed (${oauthError}).`)
      if (!code) throw new Error('Lichess did not return an authorization code.')
      if (!clientId) throw new Error('Lichess login is not configured: VITE_LICHESS_CLIENT_ID is missing.')

      const pending = takeLichessPkce()
      if (!pending) {
        throw new Error('This Lichess login attempt expired or was started in another browser tab. Go back to the Lichess Import page and press "Connect Lichess" again.')
      }
      const returnedState = params.get('state') || ''
      if (pending.state && returnedState !== pending.state) {
        throw new Error('The Lichess login response did not match this login attempt. Go back and try again.')
      }

      const token = await exchangeLichessCode({
        code,
        codeVerifier: pending.verifier,
        clientId,
        redirectUri,
      })
      const account = await fetchLichessAccount(token.accessToken)
      saveLichessAuth({
        accessToken: token.accessToken,
        username: account.username,
        scope: token.scope,
        connectedAt: Date.now(),
      })
      if (cancelled) return
      setState({ status: 'ok', message: `Signed in as @${account.username}. Returning to the Lichess Import page…` })
      window.setTimeout(() => {
        window.location.replace(`${import.meta.env.BASE_URL}import-studies.html?lichess=connected`)
      }, 700)
    }
    run().catch((error) => {
      if (!cancelled) setState({ status: 'err', message: error && error.message ? error.message : String(error) })
    })
    return () => {
      cancelled = true
    }
  }, [clientId, redirectUri])

  return (
    <div className="app-shell">
      <div className="lichess-callback-wrap">
        <div className="card lichess-callback-card">
          <div className="lichess-modal-icon" aria-hidden="true">♞</div>
          <h1>{state.status === 'err' ? 'Lichess login failed' : state.status === 'ok' ? 'Lichess connected' : 'Connecting to Lichess…'}</h1>
          <p role={state.status === 'err' ? 'alert' : 'status'}>{state.message}</p>
          {state.status === 'err' && (
            <a className="btn btn-primary" href={`${import.meta.env.BASE_URL}import-studies.html`}>← Back to Lichess Import</a>
          )}
        </div>
      </div>
    </div>
  )
}
