import { createClient } from '@supabase/supabase-js'

// 2026-12-05: some Pakistani networks reset every connection to *.supabase.co, so sign-in failed ("Email ya password
// galat hai") and the app never loaded. The portal reaches Supabase through our own address instead: the worker forwards
// https://api.eneezam.com/sb/... to the project (auth, database, storage, realtime websocket).
const supabaseUrl = 'https://api.eneezam.com/sb'
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpyZG16bWhvZ3lraHRydmpkcWtvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA3MzY0MDksImV4cCI6MjA5NjMxMjQwOX0.gXBNEkD4q40fpc8zjQdh9GCgqJD4S8bpI2xUx2rcPEQ'

// the login stays under the key it had with the old address, so nobody is signed out by the change
export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { storageKey: 'sb-zrdmzmhogykhtrvjdqko-auth-token' },
})
