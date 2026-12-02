import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || "https://defwsmjeohkktkpiogsh.supabase.co",
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
    "sb_publishable_48qfc89ZFLNUAlSF2Ddvs_Q_UT7XucHz",
);
