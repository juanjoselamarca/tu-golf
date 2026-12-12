-- Copia de ensayo del LB Open 2026 (pedido de Juanjo, 11-dic-2026): «Borrador Ryder» y «Borrador Padre e Hijo».
--
-- Solo datos; el esquema no cambia. Copia los dos torneos oficiales tal como estén al aplicarse:
-- categorías (con capitán), jugadores (índice, tee, género, estado), grupos/parejas/matches (hora de salida, HCP de
-- comité, valor en copa), jugadores de cada grupo, admins, y los une en el evento «Borrador LB Open 2026».
-- No copia rondas ni scores: las crea «Iniciar» (startTournament), como en un torneo recién armado.
--
-- El ensayo no toca a los jugadores reales:
--  * Todos van como invitados (user_id NULL, pending_user_id nuevo), con el mismo nombre, índice de inscripción
--    (handicap_at_registration, que manda sobre el del perfil), tee y género. Con su cuenta, el borrador les saldría
--    en «Hoy juegas», les sumaría torneos en el perfil y al Iniciar les dejaría una ronda en curso a su nombre.
--  * El anotador de cada grupo es el organizador (Juanjo), así puede ensayar anotando todo sin que a un jugador
--    real le aparezca una tarjeta del borrador.
--  * Quedan en borrador y con afecta_estadisticas = false. Slug y código propios. Los oficiales no se tocan.
--
-- Ojo operativo: un ensayo con hoyos anotados por más de 15 min cuenta como evento en vivo para
-- scripts/ci/evento-en-vivo.mjs (bloquea promover hasta 6 h): promover antes de ensayar.
--
-- Idempotente y segura en una base sin el LB Open (CI, local): si falta un oficial o la copia ya existe, no hace nada.
-- Rollback: borrar las copias por slug (borrador-ryder, borrador-padre-e-hijo); el evento cae en cascada.

DO $$
DECLARE
  v_par   record;
  v_nuevo uuid;
  v_cod   text;
  v_evento_org uuid;
  v_ids   uuid[] := ARRAY[]::uuid[];
BEGIN
  IF (SELECT count(*) FROM public.tournaments WHERE slug IN ('lb-ryder-cup-2026', 'copa-padre-e-hijo-2026')) <> 2 THEN
    RAISE NOTICE 'borrador LB Open: no están los dos torneos oficiales; nada que copiar';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournaments WHERE slug IN ('borrador-ryder', 'borrador-padre-e-hijo'))
     OR EXISTS (SELECT 1 FROM public.torneos_dos_formatos WHERE slug = 'borrador-lb-open-2026') THEN
    RAISE NOTICE 'borrador LB Open: la copia ya existe; nada que hacer';
    RETURN;
  END IF;

  FOR v_par IN
    SELECT t.id AS origen, x.slug_nuevo, x.nombre_nuevo, x.orden
      FROM (VALUES ('lb-ryder-cup-2026', 'borrador-ryder', 'Borrador Ryder', 1),
                   ('copa-padre-e-hijo-2026', 'borrador-padre-e-hijo', 'Borrador Padre e Hijo', 2))
           AS x(slug_origen, slug_nuevo, nombre_nuevo, orden)
      JOIN public.tournaments t ON t.slug = x.slug_origen
     ORDER BY x.orden
  LOOP
    -- Código de 6 caracteres único, mismo alfabeto que los existentes (sin 0/O/1/I).
    LOOP
      SELECT string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
        INTO v_cod FROM generate_series(1, 6);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.tournaments WHERE codigo = v_cod);
    END LOOP;

    INSERT INTO public.tournaments (
      name, slug, organizer_id, course_name, date_start, date_end, format, hole_count, use_handicap, status,
      cover_image_url, slope_rating, course_rating, course_id, tees, modo_juego, afecta_estadisticas, codigo,
      total_rounds, custom_stroke_index, course_snapshot, formato_juego, es_demo, hcp_calc_mode, team_config,
      max_players, description, hcp_pct, cierre_automatico, hoyo_inicio)
    SELECT v_par.nombre_nuevo, v_par.slug_nuevo, organizer_id, course_name, date_start, date_end, format, hole_count,
           use_handicap, 'draft', cover_image_url, slope_rating, course_rating, course_id, tees, modo_juego, false,
           v_cod, total_rounds, custom_stroke_index, course_snapshot, formato_juego, es_demo, hcp_calc_mode,
           team_config, max_players, description, hcp_pct, cierre_automatico, hoyo_inicio
      FROM public.tournaments WHERE id = v_par.origen
    RETURNING id INTO v_nuevo;
    v_ids := v_ids || v_nuevo;

    -- Categorías (sin capitán todavía: el guard exige que el capitán ya sea jugador de esa categoría).
    CREATE TEMP TABLE IF NOT EXISTS _map_cat (viejo uuid PRIMARY KEY, nuevo uuid) ON COMMIT DROP;
    CREATE TEMP TABLE IF NOT EXISTS _map_player (viejo uuid PRIMARY KEY, nuevo uuid) ON COMMIT DROP;
    CREATE TEMP TABLE IF NOT EXISTS _map_group (viejo uuid PRIMARY KEY, nuevo uuid) ON COMMIT DROP;
    TRUNCATE _map_cat, _map_player, _map_group;

    INSERT INTO _map_cat (viejo, nuevo)
      SELECT id, gen_random_uuid() FROM public.categories WHERE tournament_id = v_par.origen;
    INSERT INTO public.categories (id, tournament_id, name, handicap_min, handicap_max, gender, default_tee_color)
      SELECT m.nuevo, v_nuevo, c.name, c.handicap_min, c.handicap_max, c.gender, c.default_tee_color
        FROM public.categories c JOIN _map_cat m ON m.viejo = c.id;

    INSERT INTO _map_player (viejo, nuevo)
      SELECT id, gen_random_uuid() FROM public.players WHERE tournament_id = v_par.origen;
    INSERT INTO public.players (id, tournament_id, user_id, category_id, flight_id, handicap_at_registration, status,
                                tees, status_reason, status_changed_at, pending_user_id, player_name, tee_id, genero)
      SELECT mp.nuevo, v_nuevo, NULL, mc.nuevo, NULL, COALESCE(p.handicap_at_registration, pr.indice), p.status,
             p.tees, p.status_reason, p.status_changed_at, gen_random_uuid(),
             COALESCE(NULLIF(btrim(pr.name), ''), NULLIF(btrim(p.player_name), '')),
             p.tee_id, COALESCE(p.genero, CASE WHEN pr.genero IN ('M', 'F') THEN pr.genero END)
        FROM public.players p
        JOIN _map_player mp ON mp.viejo = p.id
        LEFT JOIN _map_cat mc ON mc.viejo = p.category_id
        LEFT JOIN public.profiles pr ON pr.id = p.user_id;

    UPDATE public.categories c
       SET capitan_player_id = mp.nuevo
      FROM _map_cat mc, public.categories co, _map_player mp
     WHERE c.id = mc.nuevo AND co.id = mc.viejo AND mp.viejo = co.capitan_player_id;

    INSERT INTO _map_group (viejo, nuevo)
      SELECT id, gen_random_uuid() FROM public.tournament_groups WHERE tournament_id = v_par.origen;
    INSERT INTO public.tournament_groups (id, tournament_id, name, tee_time, sort_order, handicap_comite,
                                          anotador_user_id, valor_en_copa, es_capitanes)
      SELECT mg.nuevo, v_nuevo, g.name, g.tee_time, g.sort_order, g.handicap_comite, t.organizer_id,
             g.valor_en_copa, g.es_capitanes
        FROM public.tournament_groups g
        JOIN _map_group mg ON mg.viejo = g.id
        JOIN public.tournaments t ON t.id = v_nuevo;

    INSERT INTO public.tournament_group_players (group_id, player_id)
      SELECT mg.nuevo, mp.nuevo
        FROM public.tournament_group_players gp
        JOIN _map_group mg ON mg.viejo = gp.group_id
        JOIN _map_player mp ON mp.viejo = gp.player_id;

    INSERT INTO public.tournament_members (tournament_id, user_id, role, added_by)
      SELECT v_nuevo, m.user_id, m.role, m.added_by
        FROM public.tournament_members m WHERE m.tournament_id = v_par.origen
    ON CONFLICT (tournament_id, user_id) DO NOTHING;
  END LOOP;

  -- Evento propio que une las dos copias (el oficial sigue apuntando a los oficiales).
  SELECT organizer_id INTO v_evento_org FROM public.tournaments WHERE id = v_ids[1];
  INSERT INTO public.torneos_dos_formatos (slug, nombre, organizer_id, torneo_primero, torneo_segundo)
  VALUES ('borrador-lb-open-2026', 'Borrador LB Open 2026', v_evento_org, v_ids[1], v_ids[2]);
END
$$;
