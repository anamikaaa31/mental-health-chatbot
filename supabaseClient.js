import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm";

const SUPABASE_URL ="https://bwrowfordnbeolpuzhbq.supabase.co";
const SUPABASE_KEY = "sb_publishable_foCWv2J-BbluhVR4qbC7Jg__AelTMOa";
const supabaseAnonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ3cm93Zm9yZG5iZW9scHV6aGJxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI2NjAzNDksImV4cCI6MjA4ODIzNjM0OX0.GCmXtvk3M_Gm74xvhv9U8OsZbP_g4Hbo18xO-x-fehc"

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);