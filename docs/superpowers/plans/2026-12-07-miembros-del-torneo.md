# Miembros del torneo con roles y permisos (07-dic-2026)

Origen: Juanjo invitó a Max como colaborador de un borrador; al crearse el torneo («LB RYDER») el colaborador perdió
todo acceso. No existe co-organizador de un torneo creado. Diseño: `refactor-arquitecto` (Fable), plan v2, con las
decisiones de Max. Operador: Max (rama `-max`, label `operador:max`, Co-Authored-By con `Sesión de Max`).

## Decisiones cerradas (Max)

1. Un `admin` puede lo mismo que el dueño. Se invita y quita desde el panel del torneo (`/organizador/[slug]`).
2. Dueño = `tournaments.organizer_id`, sin fila en `tournament_members`; rol implícito `owner`.
3. Roles en TABLA `tournament_roles (role text PK, permissions tournament_permission[] NOT NULL)`.
   Permisos como ENUM `tournament_permission`. Semilla: `owner` y `admin` con los 7 permisos.
4. Los chequeos preguntan por PERMISO, nunca por rol. El mapa rol → permisos vive solo en la base.
5. Paywall: cuenta el plan del DUEÑO.
6. Colaboradores de un borrador pasan a `admin` al crear el torneo, con backfill (en prod: 1 torneo, 1 fila).
7. En un evento de `torneos_dos_formatos`, invitar/quitar aplica a ambos torneos.
8. La paridad de tarjetas de grupo (ex PR-E) entra AHORA, no después del evento.
9. Nada se promueve el 8 ni el 10-dic-2026 (LB OPEN 2026).

## Permisos (enum `tournament_permission`)

`tournament.view`, `tournament.edit`, `tournament.delete`, `players.manage`, `groups.manage`, `play.run`, `members.manage`.
Un permiso nuevo: `ALTER TYPE ... ADD VALUE` en una migración y su uso recién en la siguiente.

## PR 1: migraciones (solo SQL + schema.sql + rollbacks + tests)

Tres archivos, un commit cada uno. Fuente de verdad de las definiciones actuales: `supabase/schema.sql` y el dump de
prod `/private/tmp/claude-501/s/725040390176/scratchpad/organizer_id_live_db.json`. Privado por defecto: cada objeto
nuevo o `CREATE OR REPLACE` repite sus GRANT/REVOKE (`canary-privado-por-defecto.test.ts`). Idempotente.

### M1 (aditiva)
- `CREATE TYPE tournament_permission AS ENUM (...)`.
- `tournament_roles` + semilla. SELECT para authenticated; sin escritura (solo migraciones).
- `tournament_members (tournament_id uuid REFERENCES tournaments ON DELETE CASCADE, user_id uuid REFERENCES auth.users
  ON DELETE CASCADE, role text NOT NULL REFERENCES tournament_roles, added_by uuid REFERENCES auth.users ON DELETE SET
  NULL, created_at timestamptz DEFAULT now(), PRIMARY KEY (tournament_id, user_id), CHECK (role <> 'owner'))`, índice
  `(user_id)`. RLS solo SELECT: `user_id = auth.uid() OR has_tournament_permission(tournament_id, 'tournament.view')`.
- `has_tournament_permission(p_tournament_id uuid, p_permission tournament_permission) RETURNS boolean`, STABLE
  SECURITY DEFINER, `search_path = public, pg_temp`. True si `auth.uid()` no es nulo y el permiso está en el rol
  (`owner` si `organizer_id = auth.uid()`, si no el de su fila). Chequear dueño primero. EXECUTE a anon y authenticated.
- `add_tournament_member(p_tournament_id, p_user_id, p_role)` y `remove_tournament_member(p_tournament_id, p_user_id)`,
  SECURITY DEFINER, atómicas: exigen `members.manage`; anti-escalada `nuevo.permissions <@ mio.permissions` (también
  para quitar); rechazan al dueño como objetivo; tope 4 admins contando al dueño bajo `pg_advisory_xact_lock` por
  torneo; si el torneo está en `torneos_dos_formatos`, aplican al hermano y exigen `members.manage` en ambos.
- Trigger `BEFORE UPDATE OF organizer_id ON tournaments`: solo vía privilegiada. Patrón:
  `supabase/migrations/20261026000000_tournament_drafts_owner_solo_lo_cambia_el_dueno.sql:37-73`.
- Trigger AFTER INSERT en `torneos_dos_formatos`: une los miembros de ambos torneos; con roles distintos gana el de
  `torneo_primero`. Desvincular no quita a nadie.
- Backfill: colaboradores de `tournament_drafts` con `tournament_id` no nulo, distintos del `organizer_id`, como
  `admin` (`ON CONFLICT DO NOTHING`).

### M2 (políticas y funciones; sin miembros el comportamiento es idéntico)
Policies → permiso:
- tournaments "Organizador ve sus torneos" → tournament.view; "Organizador edita torneos" → tournament.edit.
  "Organizador crea torneos" (INSERT) queda igual.
- categories "Organizador gestiona categorias", flights "Organizador gestiona flights", tournament_rounds
  "tournament_rounds_organizer_all" (USING y WITH CHECK) → tournament.edit.
- tournament_groups "Organizer manage tournament_groups", tournament_group_players "Organizer manage
  tournament_group_players" → groups.manage.
- players "Organizador inscribe / elimina / actualiza jugador" → players.manage.
- tournament_prizes "tp_select" (rama organizador) → tournament.view.
- torneos_dos_formatos "Organizador crea / edita / borra sus dos formatos" → tournament.edit en ambos torneos.
Funciones:
- `golpes_tardios_del_torneo` (2 chequeos), `resolver_golpes_tardios`, `cambiar_anotador_de_grupo` → play.run.
- `torneos_dos_formatos_coherencia`: el actor necesita tournament.edit y members.manage en ambos; se conserva
  `count(*) = 2` contra `NEW.organizer_id`.
- `eliminar_cuenta` no cambia.
Performance: medir con EXPLAIN ANALYZE los listados públicos de `tournaments`, con y sin sesión. Si pesa, fundir
"Organizador ve sus torneos" y "Torneos publicos" con `status = ANY(...)` primero.

### M3 (paridad de tarjetas de grupo)
- `is_ronda_manager(p_ronda_id uuid)`: creador de la ronda, o `play.run` en el torneo del grupo dueño de la ronda.
- Usarla en `puede_anotar_ronda` (`schema.sql:3452`), `escribir_handicap_de_equipo_de_club` (`:2601,2606`),
  `liberar_equipo_de_ronda` (`:3165`), `reabrir_equipo_de_ronda` (`:3509`), `terminar_equipo_de_ronda` (`:4416`) y las
  policies de `match_pairings`, `ronda_equipo_jugadores`, `ronda_equipos`, `ronda_libre_jugadores`, `rondas_libres`
  (`:5719-5770`) donde hoy decide el creador. Líneas de referencia del plan; verificar contra el schema actual.

### Rollbacks y tests
- `supabase/migrations/rollback/`: M3 y M2 restauran textualmente las definiciones previas; M1 borra triggers,
  funciones, tablas y tipo. Orden inverso.
- `supabase/schema.sql` regenerado con `node scripts/ci/esquema.mjs`.
- Tests SQL (seguir el patrón existente del repo): admin ve/edita un torneo `draft`; ajeno no; admin no cambia
  `organizer_id`; nadie asigna un rol con más permisos que el suyo; nadie quita al dueño; tope 4; invitar en un evento
  escribe en ambos; vincular une miembros; backfill idempotente; admin anota por un equipo sin anotador.

## PR 2: código (se promueve solo con PR 1 aplicado)
- `src/golf/torneo/permissions.ts`: `TOURNAMENT_PERMISSIONS` (as const), `TournamentPermission`,
  `MAX_TOURNAMENT_ADMINS = 4` (importarlo en `src/app/api/torneos/draft/[id]/collaborators/route.ts:41`).
- `src/lib/data/tournaments/access.ts`: `getTournamentAccess(svc, t, userId)` → `{ role, can(p) }` leyendo la base
  (sin mapa en TS; error → lanza → 503). `fetchMemberTournamentIds(supabase, userId)`.
- Canario: lista TS == valores del enum; literales de permisos en funciones plpgsql existen.
- Gates por permiso, listas «míos + miembro», paywall con el dueño (`cupo/route.ts:55`), `creatorId:
  torneo.organizer_id` en `start/route.ts:193`, copia de colaboradores en `publishDraft.ts` (idempotente), espejos TS
  de la paridad en `src/golf/ronda-libre/anotador-de-equipo.ts` y `permisos.ts:129`. Mapeo detallado en el informe v2
  de Fable (sección 3), a reverificar al tocar cada archivo.

## PR 3: API de miembros y UI
- `src/app/api/torneos/[slug]/members/route.ts` (GET, POST) y `[userId]/route.ts` (DELETE) vía las RPC con el
  cliente del usuario. `TournamentMembersCard` + `useTournamentMembers` en `src/app/organizador/[slug]/jugadores/`,
  con `useProfileSearch`, junto a `TournamentInvitationCard`. En un evento: «aplica a los dos torneos».
