import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://jchcpqbekeimcdpjlmvi.supabase.co'
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpjaGNwcWJla2VpbWNkcGpsbXZpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU4NDYyNTQsImV4cCI6MjA5MTQyMjI1NH0.PF1bX5BVjNZrGScO5VsutwO4tZFewX5JO3GjyKUcG5I'

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: false,
    detectSessionInUrl: false,
    persistSession: false,
  },
})

// Remove sessions saved by earlier staff-login builds; the uploader is login-free now.
if (typeof window !== 'undefined') {
  try {
    window.localStorage.removeItem('gambit_pdf_to_fen_auth')
  } catch {
    /* ignore storage errors */
  }
}
