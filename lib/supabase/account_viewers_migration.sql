-- Run once in the Supabase SQL editor. Auth.js sessions are verified by
-- server actions; browser/anonymous Supabase clients must not access this table.
CREATE TABLE IF NOT EXISTS public.account_viewers (
  account_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  viewers jsonb NOT NULL CHECK (
    jsonb_typeof(viewers) = 'array' AND jsonb_array_length(viewers) BETWEEN 1 AND 5
  ),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0)
);
ALTER TABLE public.account_viewers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_viewers FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.account_viewers TO service_role;
