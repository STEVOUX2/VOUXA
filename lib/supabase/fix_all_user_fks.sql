-- =====================================================
-- VOUXA User Tables Foreign Key Fix
-- Repoints user_id foreign keys from auth.users(id) -> public.profiles(id)
-- Run in Supabase SQL Editor if you also want DB-level FKs aligned to Auth.js profiles.
-- =====================================================

DO $$
DECLARE
  tbl TEXT;
  fk_name TEXT;
  target_tables TEXT[] := ARRAY[
    'user_watchlist',
    'user_favorites',
    'user_history',
    'playlists',
    'reviews',
    'review_votes',
    'user_achievements',
    'user_points',
    'user_goals',
    'watch_party_members',
    'watch_party_messages'
  ];
BEGIN
  FOREACH tbl IN ARRAY target_tables LOOP
    IF to_regclass('public.' || tbl) IS NULL THEN
      CONTINUE;
    END IF;

    SELECT tc.constraint_name INTO fk_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
    WHERE tc.table_schema = 'public'
      AND tc.table_name = tbl
      AND kcu.column_name = 'user_id'
      AND tc.constraint_type = 'FOREIGN KEY'
    LIMIT 1;

    IF fk_name IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', tbl, fk_name);
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE NOT VALID',
        tbl,
        tbl || '_user_id_fkey'
      );
      RAISE NOTICE 'Updated FK on %.user_id -> public.profiles(id)', tbl;
    END IF;
  END LOOP;
END $$;
