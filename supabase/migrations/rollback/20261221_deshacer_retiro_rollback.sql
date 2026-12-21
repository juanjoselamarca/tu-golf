-- Rollback de 20261221130000_deshacer_retiro.sql: saca la RPC. No toca datos. Ojo: sin ella, /api/game
-- `reinstate_player` vuelve a fallar en un torneo en juego (el trigger aprobar_en_juego corta el UPDATE directo):
-- revertir también el cambio de src/app/api/game/player-status-actions.ts o aceptar ese bug de vuelta.

DROP FUNCTION IF EXISTS public.deshacer_retiro(uuid, uuid[]);

NOTIFY pgrst, 'reload schema';
