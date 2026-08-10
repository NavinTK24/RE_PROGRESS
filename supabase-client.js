/* =========================================================================
   Supabase project connection.
   Get these two values from: Supabase Dashboard -> Project Settings -> API.
   Both are meant to be public in client-side code — security is enforced
   by the Row Level Security policies in db/schema.sql, not by hiding these.
   ========================================================================= */
const SUPABASE_URL = "https://rrhjssdsufhdowyhpaai.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJyaGpzc2RzdWZoZG93eWhwYWFpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzNTQzMzUsImV4cCI6MjEwMTkzMDMzNX0.U3nl3-QATr-6XQmOkwXCXpZzymYWPVkh8ZGT--SM76c";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);