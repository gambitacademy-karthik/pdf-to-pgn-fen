import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://jchcpqbekeimcdpjlmvi.supabase.co'
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpjaGNwcWJla2VpbWNkcGpsbXZpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU4NDYyNTQsImV4cCI6MjA5MTQyMjI1NH0.PF1bX5BVjNZrGScO5VsutwO4tZFewX5JO3GjyKUcG5I'

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    detectSessionInUrl: false,
    persistSession: true,
    // Dedicated key so the staff session never collides with the Student Portal
    // session that shares the gambitacademy-karthik.github.io origin.
    storageKey: 'gambit_pdf_to_fen_staff_auth',
  },
})
