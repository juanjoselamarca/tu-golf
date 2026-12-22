-- Follow a whole tournament, one player of it or one team of it (11-dec-2026). `round_watchers` follows a single card
-- by its code, and the tournament board had no way to follow anything: an iPhone only gets push in the installed PWA,
-- where a shared card link never lands. One row per follow:
--   · player_id and group_id NULL: the whole tournament (leader and top 3, replaced on every closed hole);
--   · player_id: one player. players.id is stable; the board row (ronda_libre_jugadores.id) is rebuilt when the
--     groups are rearranged;
--   · group_id: one team. Team formats build one ronda_equipos per tee group and rebuild it with the groups, so the
--     stable identity is tournament_groups.id.
-- `target` is what is followed: one row per follower and target, with a plain unique key for the upsert.
--
-- Permissions: only the backend (service role) reads or writes it, like push_subscriptions. The identity is the device
-- (push_subscription_id) or the user, exactly one of them, as addWatcher writes round_watchers: a user follow reaches
-- every device of the user and gets the board of a signed-in viewer. The backend checks that player_id and group_id
-- belong to tournament_id before inserting.
--
-- Additive. The code that reads it comes in a later PR and tolerates the table missing.
-- Rollback: supabase/migrations/rollback/20261211_tournament_watchers_rollback.sql

CREATE TABLE IF NOT EXISTS public.tournament_watchers (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid,
  push_subscription_id uuid,
  tournament_id uuid NOT NULL,
  player_id uuid,
  group_id uuid,
  target uuid GENERATED ALWAYS AS (coalesce(player_id, group_id, tournament_id)) STORED,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT tournament_watchers_pkey PRIMARY KEY (id),
  CONSTRAINT tournament_watchers_user_id_fkey FOREIGN KEY (user_id)
    REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT tournament_watchers_push_subscription_id_fkey FOREIGN KEY (push_subscription_id)
    REFERENCES public.push_subscriptions(id) ON DELETE CASCADE,
  CONSTRAINT tournament_watchers_tournament_id_fkey FOREIGN KEY (tournament_id)
    REFERENCES public.tournaments(id) ON DELETE CASCADE,
  CONSTRAINT tournament_watchers_player_id_fkey FOREIGN KEY (player_id)
    REFERENCES public.players(id) ON DELETE CASCADE,
  CONSTRAINT tournament_watchers_group_id_fkey FOREIGN KEY (group_id)
    REFERENCES public.tournament_groups(id) ON DELETE CASCADE,
  CONSTRAINT tournament_watchers_identity_chk CHECK (num_nonnulls(user_id, push_subscription_id) = 1),
  CONSTRAINT tournament_watchers_one_target_chk CHECK (num_nonnulls(player_id, group_id) <= 1),
  -- NULLs never collide: each key applies to the follows of that identity.
  CONSTRAINT tournament_watchers_user_target_key UNIQUE (user_id, target),
  CONSTRAINT tournament_watchers_sub_target_key UNIQUE (push_subscription_id, target)
);

CREATE INDEX IF NOT EXISTS idx_tournament_watchers_tournament ON public.tournament_watchers (tournament_id);
CREATE INDEX IF NOT EXISTS idx_tournament_watchers_player ON public.tournament_watchers (player_id)
  WHERE player_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tournament_watchers_group ON public.tournament_watchers (group_id)
  WHERE group_id IS NOT NULL;

ALTER TABLE public.tournament_watchers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tournament_watchers FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tournament_watchers TO service_role;

NOTIFY pgrst, 'reload schema';
