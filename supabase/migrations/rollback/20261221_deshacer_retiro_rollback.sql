-- Rollback de 20261221130000_deshacer_retiro.sql: saca la RPC. No toca datos.
-- Deja `cupo_del_torneo_excedido` y `equipo_excede_su_tope`: colocar_inscrito_en_grupo (redefinida en esa
-- migración, idéntica salvo esas dos llamadas) los usa; borrarlos la rompería.
-- Sin la RPC, /api/game `reinstate_player` cae a su respaldo (`esFuncionInexistente` → UPDATE directo): antes del
-- inicio funciona como siempre; en juego el trigger aprobar_en_juego lo corta (el 500 de antes del fix).

DROP FUNCTION IF EXISTS public.deshacer_retiro(uuid, uuid[], integer);
DROP FUNCTION IF EXISTS public.deshacer_retiro(uuid, uuid[]);

NOTIFY pgrst, 'reload schema';
